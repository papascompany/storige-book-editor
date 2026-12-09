import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  externalizeDataImages,
  hasDataImages,
  dataUrlToBlob,
  isDataImageUrl,
  resetExternalizeCacheForTests,
} from './externalizeDataImages'

const PNG = 'data:image/png;base64,' + btoa('png-bytes')
const JPG = 'data:image/jpeg;base64,' + btoa('jpg-bytes')
const SVG = 'data:image/svg+xml;base64,' + btoa('<svg/>')

describe('externalizeDataImages (2026-12-09 — 저장 본문 base64 제거)', () => {
  beforeEach(() => resetExternalizeCacheForTests())

  it('래스터 data URL 만 대상(svg·http URL 제외)', () => {
    expect(isDataImageUrl(PNG)).toBe(true)
    expect(isDataImageUrl(JPG)).toBe(true)
    expect(isDataImageUrl(SVG)).toBe(false)
    expect(isDataImageUrl('https://api.example/storage/a.jpg')).toBe(false)
  })

  it('바꿀 것이 없으면 입력을 그대로(참조 동일) 돌려주고 업로드하지 않는다', async () => {
    const data = [{ objects: [{ type: 'image', src: 'https://x/a.jpg' }, { type: 'image', src: SVG }] }]
    const upload = vi.fn()
    const r = await externalizeDataImages(data, upload)
    expect(r).toEqual({ data, replaced: 0, failed: 0 })
    expect(r.data).toBe(data)
    expect(upload).not.toHaveBeenCalled()
    expect(hasDataImages(data)).toBe(false)
  })

  it('그룹 안·clipPath·배경 이미지까지 바꾸고 원본은 건드리지 않는다, 같은 data URL 은 한 번만 올린다', async () => {
    const data = [
      {
        objects: [
          { type: 'image', src: PNG },
          { type: 'group', objects: [{ type: 'image', src: PNG }], clipPath: { type: 'image', src: JPG } },
        ],
        backgroundImage: { type: 'image', src: JPG },
      },
    ]
    const snapshot = JSON.stringify(data)
    const upload = vi.fn(async (blob: Blob) => (blob.type === 'image/png' ? 'https://s/p.png' : 'https://s/j.jpg'))
    const r = await externalizeDataImages(data, upload)
    expect(upload).toHaveBeenCalledTimes(2)
    expect(r.replaced).toBe(2)
    expect(r.failed).toBe(0)
    expect(JSON.stringify(r.data)).not.toContain('data:image/')
    expect(r.data[0].objects[0].src).toBe('https://s/p.png')
    expect(r.data[0].objects[1].objects[0].src).toBe('https://s/p.png')
    expect(r.data[0].objects[1].clipPath.src).toBe('https://s/j.jpg')
    expect(r.data[0].backgroundImage.src).toBe('https://s/j.jpg')
    expect(JSON.stringify(data)).toBe(snapshot)

    // 다음 저장에서는 캐시 — 다시 올리지 않는다
    const again = await externalizeDataImages(data, upload)
    expect(upload).toHaveBeenCalledTimes(2)
    expect(again.replaced).toBe(2)
  })

  it('업로드 실패(예외·빈 값)는 failed 로 세고 해당 src 는 그대로 둔다', async () => {
    const data = { objects: [{ type: 'image', src: PNG }, { type: 'image', src: JPG }] }
    const upload = vi.fn(async (blob: Blob) => {
      if (blob.type === 'image/png') throw new Error('offline')
      return null
    })
    const r = await externalizeDataImages(data, upload)
    expect(r.failed).toBe(2)
    expect(r.replaced).toBe(0)
    expect(r.data).toBe(data)
  })

  it('dataUrlToBlob 은 MIME·바이트를 복원한다', async () => {
    const blob = dataUrlToBlob(PNG)
    expect(blob.type).toBe('image/png')
    expect(await blob.text()).toBe('png-bytes')
  })
})
