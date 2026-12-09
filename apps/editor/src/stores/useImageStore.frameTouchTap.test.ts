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
  const canvas = { getObjects: () => all, add: vi.fn(), remove: vi.fn(), requestRenderAll: vi.fn() }
  useImageStore
    .getState()
    .makeFrameInteractive(canvas as unknown as fabric.Canvas, frame as unknown as fabric.Object, {} as ImageProcessingPlugin)
  const fire = (name: string, e?: unknown) => handlers.get(name)?.({ e })
  return { fire }
}

const touch = (type: string, x: number, y: number) =>
  type === 'touchend'
    ? { type, touches: [], changedTouches: [{ clientX: x, clientY: y }] }
    : { type, touches: [{ clientX: x, clientY: y }], changedTouches: [] }

describe('사진틀 터치 탭', () => {
  beforeEach(() => {
    selectFiles.mockClear()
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

  it('채워진 틀 탭은 선택만 하고, 마우스 클릭은 종전대로 연다', async () => {
    const { fire } = setup([{ extensionType: 'fillImage', parentLayerId: 'f1' }])
    await fire('mousedown', touch('touchstart', 10, 10))
    await fire('mouseup', touch('touchend', 10, 10))
    expect(selectFiles).not.toHaveBeenCalled()
    await fire('mousedown', { type: 'mousedown', clientX: 10, clientY: 10 })
    expect(selectFiles).toHaveBeenCalledTimes(1)
  })
})
