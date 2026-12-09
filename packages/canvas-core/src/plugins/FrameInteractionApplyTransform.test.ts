// @vitest-environment jsdom
// FrameInteractionPlugin.applyFrameTransform — 코드로 틀을 옮길 때(「원래 배치로」) 채운 사진이 같은 만큼 따라오는지.
// 이동만 다루므로 행렬은 평행이동 성분만 쓰는 최소 mock.
import { describe, it, expect, vi } from 'vitest'

vi.mock('fabric', () => {
  class Point {
    constructor(public x: number, public y: number) {}
  }
  const mul = (a: number[], b: number[]) => [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ]
  const inv = (m: number[]) => {
    const d = m[0] * m[3] - m[1] * m[2]
    return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]
  }
  return {
    fabric: {
      Canvas: class {},
      Point,
      util: {
        multiplyTransformMatrices: mul,
        invertTransform: inv,
        qrDecompose: (m: number[]) => ({ scaleX: 1, scaleY: 1, skewX: 0, skewY: 0, angle: 0, translateX: m[4], translateY: m[5] }),
      },
    },
  }
})
vi.mock('./PhotoPrintPlugin', () => ({
  resolveFrameWindowFor: () => null,
  FRAME_INSET_PX_RUNTIME_KEY: '__a',
  FRAME_WINDOW_RUNTIME_KEY: '__b',
  PHOTO_PRINT_BLEED_PX_RUNTIME_KEY: '__c',
}))

import FrameInteractionPlugin from './FrameInteractionPlugin'

type O = Record<string, any>
function obj(props: O): O {
  const o: O = { scaleX: 1, scaleY: 1, angle: 0, ...props }
  o.set = (p: O) => Object.assign(o, p)
  o.setCoords = () => {}
  o.calcTransformMatrix = () => [1, 0, 0, 1, o.left, o.top]
  o.getCenterPoint = () => ({ x: o.left, y: o.top })
  o.setPositionByOrigin = (pt: { x: number; y: number }) => {
    o.left = pt.x
    o.top = pt.y
  }
  return o
}

function setup(filled: boolean) {
  const frame = obj({ id: 'frame-1', left: 100, top: 300 })
  const clip = obj({ left: 100, top: 300 })
  const photo = obj({ id: 'p', extensionType: 'fillImage', parentLayerId: 'frame-1', left: 120, top: 310, clipPath: clip })
  const canvas = { on: vi.fn(), off: vi.fn(), getObjects: () => (filled ? [frame, photo] : [frame]), setActiveObject: vi.fn(), requestRenderAll: vi.fn() }
  const plugin = new FrameInteractionPlugin(canvas as never, { emit: vi.fn() } as never, {} as never)
  return { plugin, frame, photo, clip }
}

describe('applyFrameTransform', () => {
  it('채운 틀: 틀이 옮겨진 만큼 사진·마스크 창도 옮겨지고 틀 안 상대 위치는 유지', () => {
    const { plugin, frame, photo, clip } = setup(true)
    plugin.applyFrameTransform(frame as never, { top: 200 } as never)
    expect(frame.top).toBe(200)
    expect(photo.left).toBe(120)
    expect(photo.top).toBe(210) // 310 - 100
    expect(clip.top).toBe(200)
    expect(frame.__frameTxStart).toBeUndefined() // 베이스라인 정리
  })

  it('빈 틀: 변환만 적용', () => {
    const { plugin, frame } = setup(false)
    plugin.applyFrameTransform(frame as never, { left: 50 } as never)
    expect(frame.left).toBe(50)
  })
})
