import { describe, it, expect, vi } from 'vitest'

vi.mock('@storige/canvas-core', () => ({
  objectEffectiveDpi: (o: { _dpi?: number | null }) => (o._dpi === undefined ? null : o._dpi),
}))

import {
  bindLowResBadge,
  collectLowResPhotos,
  lowResLevel,
  lowResToastMessage,
  summarizeLowRes,
} from './lowResPhotos'

const rect = (left: number, top: number, width = 100, height = 100) => () => ({ left, top, width, height })

describe('lowResPhotos', () => {
  it('L1 단계: 150 미만 warn, 100 미만 strong, 그 이상·0 은 없음', () => {
    expect(lowResLevel(150)).toBeNull()
    expect(lowResLevel(149)).toBe('warn')
    expect(lowResLevel(99)).toBe('strong')
    expect(lowResLevel(0)).toBeNull()
    expect(lowResToastMessage(37)).toContain('많이 낮아')
    expect(lowResToastMessage(120)).toContain('낮아')
    expect(lowResToastMessage(300)).toBeNull()
  })

  it('L2 목록: 페이지 순·위→아래, 틀에 든 사진은 틀 id 로 짚는다', () => {
    const c0 = {
      getObjects: () => [
        { id: 'b', _dpi: 120, getBoundingRect: rect(0, 200) },
        { id: 'a', _dpi: 40, frameRef: 'frame-1', getBoundingRect: rect(0, 10) },
        { id: 'ok', _dpi: 300, getBoundingRect: rect(0, 0) },
        { id: 'text' },
      ],
    }
    const c1 = { getObjects: () => [{ id: 'fill', _dpi: 90, extensionType: 'fillImage', parentLayerId: 'frame-9', getBoundingRect: rect(0, 0) }] }
    const items = collectLowResPhotos([c0, c1])
    expect(items).toEqual([
      { canvasIndex: 0, focusId: 'frame-1', dpi: 40, level: 'strong' },
      { canvasIndex: 0, focusId: 'b', dpi: 120, level: 'warn' },
      { canvasIndex: 1, focusId: 'frame-9', dpi: 90, level: 'strong' },
    ])
    expect(summarizeLowRes(items)).toEqual({ count: 3, minDpi: 40 })
    expect(summarizeLowRes([])).toBeNull()
  })

  it('L3 화면 표시: 화면용 컨텍스트에만 그리고, 꺼져 있으면 그리지 않는다(내보내기·썸네일 무영향)', () => {
    const handlers: Array<(e: { ctx?: CanvasRenderingContext2D }) => void> = []
    const mkCtx = () =>
      ({
        save: vi.fn(), restore: vi.fn(), setTransform: vi.fn(), strokeRect: vi.fn(), setLineDash: vi.fn(),
        measureText: () => ({ width: 60 }), beginPath: vi.fn(), moveTo: vi.fn(), arcTo: vi.fn(), closePath: vi.fn(),
        fill: vi.fn(), fillText: vi.fn(),
      }) as unknown as CanvasRenderingContext2D
    const screenCtx = mkCtx()
    const exportCtx = mkCtx()
    let enabled = true
    const canvas = {
      contextContainer: screenCtx,
      getRetinaScaling: () => 2,
      getObjects: () => [{ id: 'p', _dpi: 50, getBoundingRect: rect(10, 10) }],
      on: (_e: string, h: (e: { ctx?: CanvasRenderingContext2D }) => void) => handlers.push(h),
    }
    bindLowResBadge(canvas, () => enabled)
    bindLowResBadge(canvas, () => enabled) // 멱등
    expect(handlers).toHaveLength(1)
    handlers[0]({ ctx: exportCtx })
    expect((exportCtx.fillText as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled()
    handlers[0]({ ctx: screenCtx })
    expect((screenCtx.fillText as ReturnType<typeof vi.fn>).mock.calls[0][0]).toContain('화질저하 예상')
    expect(screenCtx.setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0)
    enabled = false
    ;(screenCtx.fillText as ReturnType<typeof vi.fn>).mockClear()
    handlers[0]({ ctx: screenCtx })
    expect(screenCtx.fillText).not.toHaveBeenCalled()
  })
})
