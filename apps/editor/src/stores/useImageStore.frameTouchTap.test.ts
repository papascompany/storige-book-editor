// @vitest-environment happy-dom
//
// 휴대폰 사진틀 탭 — iOS 사파리는 touchend 에서만 파일 선택 창을 허용한다.
//  - 터치 mousedown(touchstart) 에서는 열지 않고, 손을 뗀 mouseup(touchend) 이 탭이면 연다.
//  - 손가락이 끌리면(스크롤·이동) 열지 않는다.
//  - 사진이 채워진 틀은 탭이 선택만 하고(교체는 버튼 줄 「사진 교체」), 마우스 클릭은 종전대로 연다.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const selectFiles = vi.hoisted(() => vi.fn(async () => null))
vi.mock('@storige/canvas-core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@storige/canvas-core')>()),
  selectFiles,
}))

import type { fabric } from 'fabric'
import type { ImageProcessingPlugin } from '@storige/canvas-core'
import { useImageStore } from './useImageStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useAppStore } from '@/stores/useAppStore'
import { useToastStore } from '@/stores/useToastStore'
import type { ProductProfile } from '@storige/types'

const photoProfile = {
  version: 1,
  kind: 'photo-print',
  editorType: 'photo_digital',
  pages: { kind: 'range', min: 1, max: 40, step: 1, labelRule: 'photo' },
  sheet: { faces: 1, canvasLayout: 'canvas-per-face', binding: 'none', pairing: 'same-sheet', backRotation: 0, duplexFlip: 'short-edge' },
  photoPrint: {
    process: 'chemical',
    composition: 'per-photo-free-back',
    sizes: [{ code: 'instax', widthMm: 54, heightMm: 86, minDpi: 200 }],
    options: { border: ['none'], fit: ['paper-full'], finish: ['matte'], brightnessFix: false, dateOverlay: false, grayscale: false },
    copies: { min: 1, max: 999 },
    upload: { maxPhotos: 10, maxMb: 25 },
  },
  output: { mode: 'sheet-map', sheetFiles: 'per-sheet' },
} as unknown as ProductProfile

type Handler = (opt?: { e?: unknown }) => unknown

function setup(objects: unknown[] = []) {
  const handlers = new Map<string, Handler>()
  const frame = {
    id: 'f1',
    extensionType: 'frame',
    width: 100,
    height: 100,
    scaleX: 1,
    scaleY: 1,
    angle: 0,
    set(props: Record<string, unknown>) {
      Object.assign(frame, props)
      return frame
    },
    on(name: string, fn: Handler) {
      handlers.set(name, fn)
    },
    getCenterPoint: () => ({ x: 0, y: 0 }),
  }
  const all = [{ id: 'workspace' }, frame, ...objects]
  const canvas = { getObjects: () => all, add: vi.fn(), remove: vi.fn(), requestRenderAll: vi.fn(), setActiveObject: vi.fn(), discardActiveObject: vi.fn(), fire: vi.fn() }
  useImageStore
    .getState()
    .makeFrameInteractive(canvas as unknown as fabric.Canvas, frame as unknown as fabric.Object, {} as ImageProcessingPlugin)
  const fire = (name: string, e?: unknown) => handlers.get(name)?.({ e })
  return { fire, frame, canvas }
}

const touch = (type: string, x: number, y: number) =>
  type === 'touchend'
    ? { type, touches: [], changedTouches: [{ clientX: x, clientY: y }] }
    : { type, touches: [{ clientX: x, clientY: y }], changedTouches: [] }

describe('사진틀 터치 탭', () => {
  beforeEach(() => {
    selectFiles.mockReset()
    selectFiles.mockImplementation(async () => null)
    useSettingsStore.getState().setProductProfile(null)
    useSettingsStore.setState((s) => ({ currentSettings: { ...s.currentSettings, editMode: false } }))
  })

  it('빈 틀: touchstart 에서는 열지 않고 touchend 탭에서 연다', async () => {
    const { fire } = setup()
    await fire('mousedown', touch('touchstart', 10, 10))
    expect(selectFiles).not.toHaveBeenCalled()
    await fire('mouseup', touch('touchend', 12, 11))
    expect(selectFiles).toHaveBeenCalledTimes(1)
  })

  it('손가락이 끌리면 열지 않는다', async () => {
    const { fire } = setup()
    await fire('mousedown', touch('touchstart', 10, 10))
    await fire('mouseup', touch('touchend', 60, 10))
    expect(selectFiles).not.toHaveBeenCalled()
  })

  it('채워진 틀: 고객 화면은 탭·클릭 모두 사진 편집(파일 창 없음, 2026-12-10), 템플릿 편집은 클릭하면 종전대로 연다', async () => {
    const enterAdjust = vi.fn(() => true)
    useAppStore.setState({ getPlugin: (n: string) => (n === 'FrameInteractionPlugin' ? { enterAdjust } : undefined) } as never)
    const { fire, frame } = setup([{ extensionType: 'fillImage', parentLayerId: 'f1' }])
    await fire('mousedown', touch('touchstart', 10, 10))
    await fire('mouseup', touch('touchend', 10, 10))
    await fire('mousedown', { type: 'mousedown', clientX: 10, clientY: 10 })
    await fire('mouseup', { type: 'mouseup', clientX: 10, clientY: 10 })
    expect(enterAdjust).toHaveBeenCalledTimes(2)
    expect(enterAdjust).toHaveBeenCalledWith(frame)
    expect(selectFiles).not.toHaveBeenCalled()
    // 끌면(허용치 초과) 들어가지 않는다 — 틀 이동은 그대로
    await fire('mousedown', { type: 'mousedown', clientX: 10, clientY: 10 })
    await fire('mouseup', { type: 'mouseup', clientX: 80, clientY: 10 })
    expect(enterAdjust).toHaveBeenCalledTimes(2)
    useSettingsStore.setState((s) => ({ currentSettings: { ...s.currentSettings, editMode: true } }))
    const admin = setup([{ extensionType: 'fillImage', parentLayerId: 'f1' }])
    await admin.fire('mousedown', { type: 'mousedown', clientX: 10, clientY: 10 })
    expect(selectFiles).toHaveBeenCalledTimes(1)
    useSettingsStore.setState((s) => ({ currentSettings: { ...s.currentSettings, editMode: false } }))
  })

  describe('사진인화 사진틀 고정(2026-12-09)', () => {
    it('고객 화면의 사진인화 틀은 이동·크기·회전 잠금, 핸들 숨김, __keepFrame', () => {
      useSettingsStore.getState().setProductProfile(photoProfile)
      const { frame } = setup()
      const f = frame as Record<string, unknown>
      expect(f.lockMovementX).toBe(true)
      expect(f.lockMovementY).toBe(true)
      expect(f.lockScalingX).toBe(true)
      expect(f.lockRotation).toBe(true)
      expect(f.hasControls).toBe(false)
      expect(f.__keepFrame).toBe(true)
      // 위치 고정이지만 잠금은 아님 — LockPlugin 이 선택을 풀지 않게(2026-12-10)
      expect(f.movable).toBe(false)
    })

    it('템플릿 편집(editMode)·사진인화가 아닌 세트에는 걸지 않는다', () => {
      useSettingsStore.getState().setProductProfile(photoProfile)
      useSettingsStore.setState((s) => ({ currentSettings: { ...s.currentSettings, editMode: true } }))
      const a = setup().frame as Record<string, unknown>
      expect(a.__keepFrame).toBeUndefined()
      expect(a.lockMovementX).toBeUndefined()
      useSettingsStore.setState((s) => ({ currentSettings: { ...s.currentSettings, editMode: false } }))
      useSettingsStore.getState().setProductProfile(null)
      const b = setup().frame as Record<string, unknown>
      expect(b.__keepFrame).toBeUndefined()
    })
  })

  describe('사진인화 채워진 틀 탭·클릭 → 사진 편집(2026-12-09)', () => {
    const wirePlugin = () => {
      const enterAdjust = vi.fn(() => true)
      useAppStore.setState({ getPlugin: (n: string) => (n === 'FrameInteractionPlugin' ? { enterAdjust } : undefined) } as never)
      return enterAdjust
    }

    it('터치 탭이면 사진 편집으로 들어가고 파일 창은 열지 않는다', async () => {
      useSettingsStore.getState().setProductProfile(photoProfile)
      const enterAdjust = wirePlugin()
      const { fire, frame } = setup([{ extensionType: 'fillImage', parentLayerId: 'f1' }])
      await fire('mousedown', touch('touchstart', 10, 10))
      await fire('mouseup', touch('touchend', 11, 10))
      expect(enterAdjust).toHaveBeenCalledWith(frame)
      expect(selectFiles).not.toHaveBeenCalled()
    })

    it('마우스 클릭도 사진 편집(교체 창은 버튼 줄로), 끌면 들어가지 않는다', async () => {
      useSettingsStore.getState().setProductProfile(photoProfile)
      const enterAdjust = wirePlugin()
      const { fire } = setup([{ extensionType: 'fillImage', parentLayerId: 'f1' }])
      await fire('mousedown', { type: 'mousedown', clientX: 10, clientY: 10 })
      await fire('mouseup', { type: 'mouseup', clientX: 10, clientY: 10 })
      expect(enterAdjust).toHaveBeenCalledTimes(1)
      expect(selectFiles).not.toHaveBeenCalled()
      await fire('mousedown', { type: 'mousedown', clientX: 10, clientY: 10 })
      await fire('mouseup', { type: 'mouseup', clientX: 90, clientY: 10 })
      expect(enterAdjust).toHaveBeenCalledTimes(1)
    })

    it('사진인화가 아닌 세트(캘린더 등)의 채워진 틀 클릭도 사진 편집(2026-12-10)', async () => {
      const enterAdjust = wirePlugin()
      const { fire, frame } = setup([{ extensionType: 'fillImage', parentLayerId: 'f1' }])
      await fire('mousedown', { type: 'mousedown', clientX: 10, clientY: 10 })
      await fire('mouseup', { type: 'mouseup', clientX: 10, clientY: 10 })
      expect(selectFiles).not.toHaveBeenCalled()
      expect(enterAdjust).toHaveBeenCalledWith(frame)
    })
  })

  describe('사진인화 빈 틀 여러 장 선택(2026-12-09)', () => {
    const fileOf = (n: string) => new File([new Uint8Array([1])], n, { type: 'image/jpeg' })
    const optsOf = (i = 0) => (selectFiles.mock.calls[i] as unknown as [{ multiple?: boolean }])[0]

    it('사진인화 세트의 빈 틀은 여러 장 선택으로 연다', async () => {
      useSettingsStore.getState().setProductProfile(photoProfile)
      const { fire } = setup()
      await fire('mousedown', touch('touchstart', 10, 10))
      await fire('mouseup', touch('touchend', 10, 10))
      expect(optsOf().multiple).toBe(true)
    })

    it('채워진 틀(교체)과 사진인화가 아닌 세트는 1장', async () => {
      useSettingsStore.getState().setProductProfile(photoProfile)
      const filled = setup([{ extensionType: 'fillImage', parentLayerId: 'f1' }])
      // 채워진 사진인화 틀의 클릭은 사진 편집으로 가므로, 교체는 버튼 줄 경로(_openFramePicker)로 연다
      await (filled.frame as unknown as { _openFramePicker: () => Promise<boolean> })._openFramePicker()
      expect(optsOf(0).multiple).toBe(false)
      useSettingsStore.getState().setProductProfile(null)
      const plain = setup()
      await plain.fire('mousedown', { type: 'mousedown', clientX: 10, clientY: 10 })
      expect(optsOf(1).multiple).toBe(false)
    })

    it('여러 장: 첫 장은 탭한 틀, 나머지는 빈 틀에 고른 순서대로, 넘치면 남은 장 수를 알린다', async () => {
      useSettingsStore.getState().setProductProfile(photoProfile)
      const { fire } = setup()
      const picked = [fileOf('a.jpg'), fileOf('b.jpg'), fileOf('c.jpg'), fileOf('d.jpg')]
      selectFiles.mockImplementation(async () => picked as unknown as null)
      // 탭한 틀 자신의 채움은 성공한 것으로 둔다(업로드·로드는 다른 테스트가 다룬다).
      const resolveSpy = vi
        .spyOn(useImageStore.getState(), 'resolveFrameFillImage')
        .mockResolvedValue({ image: { set: vi.fn() } as never, uploaded: true })
      useImageStore.setState({
        resolveFrameFillImage: resolveSpy as never,
        fillImageIntoFrame: vi.fn(async () => ({ set: vi.fn(), id: 'fore' })) as never,
      })
      const fillB = vi.fn(async () => true)
      const fillC = vi.fn(async () => true)
      const emptyB = { extensionType: 'frame', width: 10, height: 10, scaleX: 1, scaleY: 1, _fillFrameWithFiles: fillB }
      const emptyC = { extensionType: 'frame', width: 10, height: 10, scaleX: 1, scaleY: 1, _fillFrameWithFiles: fillC }
      const page2 = { getObjects: () => [emptyB, emptyC] }
      useAppStore.setState({ allCanvas: [page2] as never })
      await fire('mousedown', { type: 'mousedown', clientX: 10, clientY: 10 })
      await vi.waitFor(() => expect(fillC).toHaveBeenCalled())
      expect(resolveSpy.mock.calls[0][1]).toBe(picked[0])
      expect(fillB).toHaveBeenCalledWith([picked[1]])
      expect(fillC).toHaveBeenCalledWith([picked[2]])
      expect(useImageStore.getState().uploading).toBe(false)
      expect(useToastStore.getState().toasts.map((t) => t.message)).toContainEqual(
        expect.stringContaining('3장만 넣었습니다. 남은 1장'),
      )
    })
  })
})
