import { describe, it, expect, beforeEach } from 'vitest'
import { findPhotoTargetFrame, isRasterPhotoFile } from './photoTargetFrame'
import { useSettingsStore } from '@/stores/useSettingsStore'

const fill = async () => true
const frame = (id: string, extra: Record<string, unknown> = {}) => ({ id, extensionType: 'frame', _fillFrameWithFiles: fill, ...extra })
const canvas = (objects: unknown[], active: unknown[] = []) => ({ getObjects: () => objects, getActiveObjects: () => active })

describe('findPhotoTargetFrame', () => {
  beforeEach(() => {
    useSettingsStore.setState((s) => ({ currentSettings: { ...s.currentSettings, editMode: false } }) as never)
  })

  it('선택된 틀이 있으면 채워져 있어도 그 틀(교체)', () => {
    const a = frame('a')
    const b = frame('b')
    const filledA = { extensionType: 'fillImage', parentLayerId: 'a' }
    expect(findPhotoTargetFrame(canvas([a, filledA, b], [a]))).toBe(a)
  })

  it('선택이 없으면 첫 빈 틀', () => {
    const a = frame('a')
    const b = frame('b')
    const filledA = { extensionType: 'fillImage', parentLayerId: 'a' }
    expect(findPhotoTargetFrame(canvas([a, filledA, b]))).toBe(b)
  })

  it('빈 틀이 없거나 틀이 없으면 null(자유 사진)', () => {
    const a = frame('a')
    expect(findPhotoTargetFrame(canvas([a, { extensionType: 'fillImage', parentLayerId: 'a' }]))).toBeNull()
    expect(findPhotoTargetFrame(canvas([{ id: 'workspace' }, { type: 'textbox' }]))).toBeNull()
  })

  it('내용편집 잠금 틀은 고객에게 대상이 아니고 관리자는 대상', () => {
    const locked = frame('a', { contentEditable: false })
    expect(findPhotoTargetFrame(canvas([locked], [locked]))).toBeNull()
    useSettingsStore.setState((s) => ({ currentSettings: { ...s.currentSettings, editMode: true } }) as never)
    expect(findPhotoTargetFrame(canvas([locked], [locked]))).toBe(locked)
  })

  it('채우기 경로가 붙지 않은 틀·숨은 틀은 건너뜀', () => {
    const bare = { id: 'x', extensionType: 'frame' }
    const hidden = frame('h', { visible: false })
    const ok = frame('ok')
    expect(findPhotoTargetFrame(canvas([bare, hidden, ok]))).toBe(ok)
  })
})

describe('isRasterPhotoFile', () => {
  it('사진은 true, 벡터·SVG·PDF 는 false', () => {
    expect(isRasterPhotoFile(new File([''], 'a.jpg', { type: 'image/jpeg' }))).toBe(true)
    expect(isRasterPhotoFile(new File([''], 'IMG_1.HEIC', { type: '' }))).toBe(true)
    expect(isRasterPhotoFile(new File([''], 'a.svg', { type: 'image/svg+xml' }))).toBe(false)
    expect(isRasterPhotoFile(new File([''], 'a.pdf', { type: 'application/pdf' }))).toBe(false)
    expect(isRasterPhotoFile(new File([''], 'a.ai', { type: 'application/postscript' }))).toBe(false)
  })
})
