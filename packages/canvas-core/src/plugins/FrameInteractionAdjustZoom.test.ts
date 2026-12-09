// @vitest-environment happy-dom
// 틀 안 사진 확대·축소(2026-12-09) — 휠·핀치(WorkspacePlugin 위임)·슬라이더 공통 API.
//  - 최소 배율 = 사진이 창을 다 덮는 배율, 최대 = 최소의 8배
//  - 창 중심 기준 확대, 확대·이동 뒤 사진이 창을 벗어나지 않게 보정
//  - 편집 중일 때만 캔버스 위임(__frameAdjust)이 활성
import { describe, it, expect, vi } from 'vitest'

vi.mock('fabric', () => ({
  fabric: {
    Canvas: class {},
    Point: class {
      constructor(public x: number, public y: number) {}
    },
    util: {},
  },
}))
vi.mock('./PhotoPrintPlugin', () => ({
  resolveFrameWindowFor: () => null,
  FRAME_INSET_PX_RUNTIME_KEY: '__a',
  FRAME_WINDOW_RUNTIME_KEY: '__b',
  PHOTO_PRINT_BLEED_PX_RUNTIME_KEY: '__c',
}))

import FrameInteractionPlugin from './FrameInteractionPlugin'

type Box = Record<string, unknown> & {
  left: number
  top: number
  width: number
  height: number
  scaleX: number
  scaleY: number
}

/** 중심 원점 객체(left/top = 중심) — 계산 검증용 최소 구현 */
function mk(props: Partial<Box> & Record<string, unknown>): Box {
  const o = { angle: 0, scaleX: 1, scaleY: 1, ...props } as Box
  Object.assign(o, {
    set: (p: Record<string, unknown>) => Object.assign(o, p),
    setCoords: () => {},
    getCenterPoint: () => ({ x: o.left, y: o.top }),
    getScaledWidth: () => o.width * o.scaleX,
    getScaledHeight: () => o.height * o.scaleY,
    setPositionByOrigin: (pt: { x: number; y: number }) => {
      o.left = pt.x
      o.top = pt.y
    },
  })
  return o
}

function setup() {
  // 창(틀) 100×150, 중심 (200, 300). 사진 원본 400×400 → 덮는 최소 scaleX = max(100/400, 150/400) = 0.375
  const frame = mk({ id: 'f1', left: 200, top: 300, width: 100, height: 150, evented: true, __keepFrame: true })
  const photo = mk({
    id: 'p1',
    extensionType: 'fillImage',
    parentLayerId: 'f1',
    left: 200,
    top: 300,
    width: 400,
    height: 400,
    scaleX: 0.5,
    scaleY: 0.5,
    selectable: false,
    evented: false,
  })
  const handlers = new Map<string, Array<(e: unknown) => void>>()
  const canvas: Record<string, unknown> = {
    on: (ev: string, fn: (e: unknown) => void) => handlers.set(ev, [...(handlers.get(ev) ?? []), fn]),
    off: vi.fn(),
    fire: vi.fn(),
    getObjects: () => [frame, photo],
    setActiveObject: vi.fn(),
    requestRenderAll: vi.fn(),
  }
  const plugin = new FrameInteractionPlugin(canvas as never, { emit: vi.fn() } as never, {} as never)
  const emit = (ev: string, e: unknown) => (handlers.get(ev) ?? []).forEach((fn) => fn(e))
  const delegate = () => canvas.__frameAdjust as { isActive: () => boolean; zoomBy: (r: number) => boolean; commit: () => void }
  return { plugin, frame, photo, canvas, emit, delegate }
}

describe('FrameInteractionPlugin 틀 안 사진 확대', () => {
  it('편집 중이 아니면 확대하지 않고, 위임도 비활성', () => {
    const { plugin, delegate } = setup()
    expect(delegate().isActive()).toBe(false)
    expect(plugin.zoomAdjustBy(2)).toBe(false)
    expect(plugin.getAdjustZoom()).toBeNull()
  })

  it('창 중심 기준 확대, 최소(창을 덮음)~최대(8배)로 묶음', () => {
    const { plugin, frame, photo, delegate } = setup()
    plugin.enterAdjust(frame as never)
    expect(delegate().isActive()).toBe(true)
    expect(photo.hasControls).toBe(false)
    plugin.zoomAdjustBy(2)
    expect(photo.scaleX).toBeCloseTo(1)
    expect(photo.scaleY).toBeCloseTo(1)
    plugin.zoomAdjustBy(0.01)
    expect(photo.scaleX).toBeCloseTo(0.375)
    plugin.zoomAdjustBy(1000)
    expect(photo.scaleX).toBeCloseTo(0.375 * 8)
  })

  it('슬라이더 값은 최소 대비 비(1~8), 값을 정하면 그 배율로', () => {
    const { plugin, frame, photo } = setup()
    plugin.enterAdjust(frame as never)
    expect(plugin.getAdjustZoom()?.value).toBeCloseTo(0.5 / 0.375)
    plugin.setAdjustZoom(4)
    expect(photo.scaleX).toBeCloseTo(1.5)
    expect(plugin.getAdjustZoom()).toMatchObject({ min: 1, max: 8 })
  })

  it('끌어서 옮겨도 사진이 창을 벗어나지 않게 보정', () => {
    const { plugin, frame, photo, emit } = setup()
    plugin.enterAdjust(frame as never)
    // 사진 200×200(scale 0.5), 창 100×150 → 중심 이동 허용 x ±50, y ±25
    photo.left = 400
    photo.top = 0
    emit('object:moving', { target: photo })
    expect(photo.left).toBe(250)
    expect(photo.top).toBe(275)
  })

  it('확대 뒤 commit 은 1회만 object:modified 를 발화', () => {
    const { plugin, frame, canvas, delegate } = setup()
    plugin.enterAdjust(frame as never)
    delegate().zoomBy(1.5)
    delegate().commit()
    delegate().commit()
    expect(canvas.fire).toHaveBeenCalledTimes(1)
    expect((canvas.fire as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe('object:modified')
  })

  it('사진인화 고정 틀이 아니면(포토북 등) 위임 비활성·이동 보정 없음', () => {
    const { plugin, frame, photo, emit, delegate } = setup()
    delete (frame as Record<string, unknown>).__keepFrame
    plugin.enterAdjust(frame as never)
    expect(delegate().isActive()).toBe(false)
    photo.left = 400
    emit('object:moving', { target: photo })
    expect(photo.left).toBe(400)
  })
})
