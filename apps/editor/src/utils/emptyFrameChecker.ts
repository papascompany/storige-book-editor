/**
 * 빈 사진틀을 편집 화면에서만 연한 회색·흰색 체크무늬로 보여 준다(포토샵 투명 배경 느낌).
 *
 * - 틀 객체의 render 를 감싸 화면용 캔버스 컨텍스트(canvas.contextContainer)에 그릴 때만 덧그린다.
 *   toDataURL·썸네일·완료 전 미리보기·PDF(SVG) 는 다른 컨텍스트/경로라 체크무늬가 들어가지 않는다 — 인쇄물 무변경.
 * - 틀 자리(z-order)에서 그리므로 틀 위의 글자·도형을 가리지 않는다.
 * - 이미지형 틀(PNG 액자·말풍선 — 투명 창이 있는 그림)은 모양을 가리지 않도록 건너뛴다.
 */

export const CHECKER_CELL_PX = 10
const LIGHT = '#ffffff'
const DARK = '#e6e6e6'

interface FrameLike {
  type?: string
  width?: number
  height?: number
  scaleX?: number
  render: (ctx: CanvasRenderingContext2D) => void
  transform: (ctx: CanvasRenderingContext2D) => void
  _emptyCheckerBound?: boolean
}

interface CanvasLike {
  contextContainer?: CanvasRenderingContext2D
  getZoom?: () => number
}

/** 틀 크기(객체 좌표)와 화면 배율로 체크무늬를 그린다. 칸 크기는 화면에서 CHECKER_CELL_PX 로 일정 */
export function drawChecker(ctx: CanvasRenderingContext2D, w: number, h: number, screenScale: number): void {
  const cell = CHECKER_CELL_PX / Math.max(screenScale, 1e-6)
  const x0 = -w / 2
  const y0 = -h / 2
  ctx.fillStyle = LIGHT
  ctx.fillRect(x0, y0, w, h)
  ctx.fillStyle = DARK
  const cols = Math.ceil(w / cell)
  const rows = Math.ceil(h / cell)
  for (let r = 0; r < rows; r++) {
    for (let c = (r % 2); c < cols; c += 2) {
      const x = x0 + c * cell
      const y = y0 + r * cell
      ctx.fillRect(x, y, Math.min(cell, x0 + w - x), Math.min(cell, y0 + h - y))
    }
  }
}

export function bindEmptyFrameChecker(canvas: CanvasLike, frame: FrameLike, isEmpty: () => boolean): void {
  if (frame._emptyCheckerBound || frame.type === 'image') return
  if (typeof frame.render !== 'function' || typeof frame.transform !== 'function') return
  frame._emptyCheckerBound = true
  const original = frame.render.bind(frame)
  frame.render = (ctx: CanvasRenderingContext2D) => {
    original(ctx)
    if (!canvas.contextContainer || ctx !== canvas.contextContainer) return
    if (!isEmpty()) return
    const w = frame.width ?? 0
    const h = frame.height ?? 0
    if (w <= 0 || h <= 0) return
    ctx.save()
    try {
      frame.transform(ctx)
      const screenScale = (canvas.getZoom?.() ?? 1) * Math.abs(frame.scaleX ?? 1)
      drawChecker(ctx, w, h, screenScale)
    } finally {
      ctx.restore()
    }
  }
}
