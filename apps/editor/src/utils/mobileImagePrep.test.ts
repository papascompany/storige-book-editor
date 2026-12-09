import { describe, it, expect, vi } from 'vitest'
import {
  computeTargetSize,
  exifSourceOf,
  isResizableImage,
  prepareTouchUpload,
  MOBILE_MAX_FILE_BYTES,
  MAX_INPUT_BYTES,
  type ImageCodec,
} from './mobileImagePrep'

function fakeFile(name: string, type: string, size: number, lastModified = 1_700_000_000_000): File {
  const f = new File(['x'], name, { type, lastModified })
  Object.defineProperty(f, 'size', { value: size })
  return f
}

function fakeCodec(width: number, height: number, opts: { failDecode?: boolean; emptyBlob?: boolean } = {}) {
  const release = vi.fn()
  const encode = vi.fn(async (_draw: unknown, w: number, h: number, type: string) =>
    opts.emptyBlob ? null : new Blob([`${w}x${h}`], { type })
  )
  const codec: ImageCodec = {
    decode: async () => {
      if (opts.failDecode) throw new Error('nope')
      return { width, height, draw: () => {}, release }
    },
    encode: encode as unknown as ImageCodec['encode'],
  }
  return { codec, encode, release }
}

describe('computeTargetSize', () => {
  it('긴 변을 3000 으로 줄이고 비율을 유지한다', () => {
    expect(computeTargetSize(4032, 3024)).toEqual({ width: 3000, height: 2250, scaled: true })
    expect(computeTargetSize(3024, 4032)).toEqual({ width: 2250, height: 3000, scaled: true })
  })
  it('이미 작으면 그대로', () => {
    expect(computeTargetSize(2000, 1500)).toEqual({ width: 2000, height: 1500, scaled: false })
  })
})

describe('isResizableImage', () => {
  it('jpeg/png/webp/heic 는 대상, gif/svg 는 아님', () => {
    expect(isResizableImage(fakeFile('a.jpg', 'image/jpeg', 1))).toBe(true)
    expect(isResizableImage(fakeFile('a.heic', 'image/heic', 1))).toBe(true)
    expect(isResizableImage(fakeFile('a.gif', 'image/gif', 1))).toBe(false)
    expect(isResizableImage(fakeFile('a.svg', 'image/svg+xml', 1))).toBe(false)
  })
  it('type 이 비면 확장자로 판정', () => {
    expect(isResizableImage(fakeFile('IMG_0001.HEIC', '', 1))).toBe(true)
  })
})

describe('prepareTouchUpload', () => {
  it('4MB 이하는 원본 그대로(디코딩 안 함)', async () => {
    const { codec, encode } = fakeCodec(4032, 3024)
    const f = fakeFile('a.jpg', 'image/jpeg', MOBILE_MAX_FILE_BYTES)
    const r = await prepareTouchUpload(f, codec)
    expect(r).toEqual({ ok: true, file: f, resized: false })
    expect(encode).not.toHaveBeenCalled()
  })

  it('4MB 초과 jpeg 는 긴 변 3000 JPEG 로 줄이고 원본을 EXIF 원천으로 기억한다', async () => {
    const { codec, encode, release } = fakeCodec(4032, 3024)
    const f = fakeFile('IMG_1234.JPG', 'image/jpeg', 6 * 1024 * 1024)
    const r = await prepareTouchUpload(f, codec)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.resized).toBe(true)
    expect(r.file.type).toBe('image/jpeg')
    expect(r.file.name).toBe('IMG_1234.jpg')
    expect(r.file.lastModified).toBe(f.lastModified)
    expect(encode).toHaveBeenCalledWith(expect.any(Function), 3000, 2250, 'image/jpeg', 0.88)
    expect(exifSourceOf(r.file)).toBe(f)
    expect(release).toHaveBeenCalled()
  })

  it('PNG 는 PNG 로 유지(투명도 보존)', async () => {
    const { codec, encode } = fakeCodec(5000, 2000)
    const r = await prepareTouchUpload(fakeFile('a.png', 'image/png', 9 * 1024 * 1024), codec)
    expect(r.ok && r.file.type).toBe('image/png')
    expect(encode).toHaveBeenCalledWith(expect.any(Function), 3000, 1200, 'image/png', 0.88)
  })

  it('긴 변이 이미 3000 이하인 큰 파일도 재압축해 용량을 줄인다', async () => {
    const { codec, encode } = fakeCodec(2800, 2100)
    const r = await prepareTouchUpload(fakeFile('a.jpg', 'image/jpeg', 5 * 1024 * 1024), codec)
    expect(r.ok).toBe(true)
    expect(encode).toHaveBeenCalledWith(expect.any(Function), 2800, 2100, 'image/jpeg', 0.88)
  })

  it('HEIC 는 디코딩되면 JPEG 로 바뀐다', async () => {
    const { codec } = fakeCodec(4032, 3024)
    const r = await prepareTouchUpload(fakeFile('IMG.HEIC', 'image/heic', 5 * 1024 * 1024), codec)
    expect(r.ok && r.file.name).toBe('IMG.jpg')
  })

  it('디코딩 실패·빈 결과는 거부', async () => {
    const big = fakeFile('a.heic', 'image/heic', 5 * 1024 * 1024)
    expect(await prepareTouchUpload(big, fakeCodec(1, 1, { failDecode: true }).codec)).toEqual({ ok: false, reason: 'decode-failed' })
    expect(await prepareTouchUpload(big, fakeCodec(4000, 3000, { emptyBlob: true }).codec)).toEqual({ ok: false, reason: 'decode-failed' })
  })

  it('줄일 수 없는 형식(gif)과 지나치게 큰 원본은 거부', async () => {
    const { codec } = fakeCodec(1, 1)
    expect(await prepareTouchUpload(fakeFile('a.gif', 'image/gif', 5 * 1024 * 1024), codec)).toEqual({ ok: false, reason: 'unsupported' })
    expect(await prepareTouchUpload(fakeFile('a.jpg', 'image/jpeg', MAX_INPUT_BYTES + 1), codec)).toEqual({ ok: false, reason: 'too-large-input' })
  })

  it('축소하지 않은 파일의 EXIF 원천은 자기 자신', () => {
    const f = fakeFile('a.jpg', 'image/jpeg', 10)
    expect(exifSourceOf(f)).toBe(f)
  })
})
