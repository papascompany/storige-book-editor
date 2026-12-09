/**
 * 화질이 낮은 사진(유효 해상도 부족) — 목록·요약·편집 화면 표시.
 *
 * - 유효 DPI 와 대상 판정은 canvas-core ImageDpiWarningPlugin 과 같은 함수(objectEffectiveDpi)를 쓴다.
 *   크기를 바꾸면(사진 맞춤·확대) 값이 달라지므로 표시는 그릴 때마다 다시 계산한다.
 * - 두 단계: 150dpi 미만 = 「화질저하 예상」, 100dpi 미만 = 「화질저하 심함」. 완료를 막지는 않는다
 *   (완료 전 미리보기에서 목록을 보여 주고 고객이 고른다).
 * - 화면 표시는 화면용 컨텍스트(canvas.contextContainer)에 그릴 때만 덧그린다 —
 *   toDataURL·썸네일·완료 전 미리보기·PDF 는 다른 컨텍스트/경로라 표시가 들어가지 않는다(인쇄물 무변경).
 */
import { objectEffectiveDpi } from '@storige/canvas-core'

export const LOW_RES_WARN_DPI = 150
export const LOW_RES_STRONG_DPI = 100

export type LowResLevel = 'warn' | 'strong'

export interface LowResPhoto {
  canvasIndex: number
  /** 이동·선택할 객체 id — 틀에 든 사진이면 틀 id */
  focusId: string
  dpi: number
  level: LowResLevel
}

/** 완료 데이터에 싣는 요약(저해상 사진이 있을 때만) */
export interface LowResSummary {
  count: number
  minDpi: number
}

interface ObjLike {
  id?: string
  type?: string
  frameRef?: string
  parentLayerId?: string
  extensionType?: string
  getBoundingRect?: (absolute?: boolean, calculate?: boolean) => { left: number; top: number; width: number; height: number }
}

interface CanvasLike {
  getObjects: () => unknown[]
}

/** 편집완료 처리 중(PDF 만들며 객체를 다시 앉힘)에는 사진 추가 알림을 띄우지 않는다 */
let toastSuppressed = false
export function setLowResToastSuppressed(v: boolean): void {
  toastSuppressed = v
}
export function isLowResToastSuppressed(): boolean {
  return toastSuppressed
}

/** 사진을 넣거나 키웠을 때 알림 문구 — 단계별 */
export function lowResToastMessage(dpi: number): string | null {
  const level = lowResLevel(dpi)
  if (!level) return null
  return level === 'strong'
    ? `사진 해상도가 많이 낮아 인쇄하면 흐릿하게 나와요(약 ${dpi}dpi, 권장 ${LOW_RES_WARN_DPI}dpi 이상). 더 큰 사진으로 바꿔 주세요.`
    : `사진 해상도가 낮아 인쇄하면 흐릿할 수 있어요(약 ${dpi}dpi, 권장 ${LOW_RES_WARN_DPI}dpi 이상). 더 큰 사진으로 바꾸는 것을 권해요.`
}

export function lowResLevel(dpi: number): LowResLevel | null {
  if (!(dpi > 0)) return null
  if (dpi < LOW_RES_STRONG_DPI) return 'strong'
  if (dpi < LOW_RES_WARN_DPI) return 'warn'
  return null
}

function safeDpi(obj: unknown): number | null {
  try {
    return objectEffectiveDpi(obj as never)
  } catch {
    return null
  }
}

/** 사진이 든 틀 id(틀 채움 사진이면) — 없으면 null */
function containerFrameId(obj: ObjLike): string | null {
  if (obj.frameRef) return obj.frameRef
  if (obj.extensionType === 'fillImage' && obj.parentLayerId) return obj.parentLayerId
  return null
}

/** 모든 페이지의 저해상 사진 — 페이지 순서, 같은 페이지는 위→아래·왼→오른 순 */
export function collectLowResPhotos(canvases: CanvasLike[]): LowResPhoto[] {
  const out: LowResPhoto[] = []
  canvases.forEach((canvas, canvasIndex) => {
    const found: Array<LowResPhoto & { top: number; left: number }> = []
    for (const raw of canvas.getObjects()) {
      const obj = raw as ObjLike
      const dpi = safeDpi(raw)
      if (dpi === null) continue
      const level = lowResLevel(dpi)
      if (!level) continue
      const focusId = containerFrameId(obj) ?? obj.id
      if (!focusId) continue
      const r = obj.getBoundingRect?.(true, true)
      found.push({ canvasIndex, focusId, dpi, level, top: r?.top ?? 0, left: r?.left ?? 0 })
    }
    found.sort((a, b) => a.top - b.top || a.left - b.left)
    for (const { top: _t, left: _l, ...item } of found) out.push(item)
  })
  return out
}

export function summarizeLowRes(items: LowResPhoto[]): LowResSummary | null {
  if (items.length === 0) return null
  return { count: items.length, minDpi: Math.min(...items.map((i) => i.dpi)) }
}

// ── 편집 화면 표시 ─────────────────────────────────────────────

const COLORS: Record<LowResLevel, { fill: string; stroke: string }> = {
  warn: { fill: 'rgba(217, 119, 6, 0.92)', stroke: 'rgba(217, 119, 6, 0.95)' },
  strong: { fill: 'rgba(220, 38, 38, 0.92)', stroke: 'rgba(220, 38, 38, 0.95)' },
}
export const LOW_RES_BADGE_TEXT = '화질저하 예상'

interface Rect {
  left: number
  top: number
  width: number
  height: number
}

function intersect(a: Rect, b: Rect): Rect | null {
  const left = Math.max(a.left, b.left)
  const top = Math.max(a.top, b.top)
  const right = Math.min(a.left + a.width, b.left + b.width)
  const bottom = Math.min(a.top + a.height, b.top + b.height)
  if (right <= left || bottom <= top) return null
  return { left, top, width: right - left, height: bottom - top }
}

/** 화면 좌표(CSS px) 사각형에 테두리와 가운데 알림 띠를 그린다 */
export function drawLowResBadge(ctx: CanvasRenderingContext2D, rect: Rect, level: LowResLevel): void {
  const c = COLORS[level]
  ctx.save()
  ctx.strokeStyle = c.stroke
  ctx.lineWidth = 2
  ctx.setLineDash([6, 4])
  ctx.strokeRect(rect.left + 1, rect.top + 1, Math.max(0, rect.width - 2), Math.max(0, rect.height - 2))
  ctx.setLineDash([])
  ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif'
  const text = `⚠ ${LOW_RES_BADGE_TEXT}`
  const tw = ctx.measureText(text).width
  const padX = 8
  const h = 24
  const w = tw + padX * 2
  const x = rect.left + rect.width / 2 - w / 2
  const y = rect.top + rect.height / 2 - h / 2
  ctx.fillStyle = c.fill
  ctx.beginPath()
  const r = h / 2
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x + padX, y + h / 2 + 0.5)
  ctx.restore()
}

interface BadgeCanvas extends CanvasLike {
  contextContainer?: CanvasRenderingContext2D
  getRetinaScaling?: () => number
  on: (event: string, handler: (e: { ctx?: CanvasRenderingContext2D }) => void) => void
  _lowResBadgeBound?: boolean
}

/**
 * 캔버스가 화면에 그려질 때마다 저해상 사진 위에 「화질저하 예상」을 덧그린다(멱등).
 * enabled() 가 false 면(관리자 템플릿 작업 등) 그리지 않는다.
 */
export function bindLowResBadge(canvas: BadgeCanvas, enabled: () => boolean): void {
  if (canvas._lowResBadgeBound) return
  canvas._lowResBadgeBound = true
  canvas.on('after:render', (e) => {
    const ctx = e?.ctx
    if (!ctx || ctx !== canvas.contextContainer) return
    if (!enabled()) return
    const objects = canvas.getObjects() as ObjLike[]
    let byId: Map<string, ObjLike> | null = null
    const retina = canvas.getRetinaScaling?.() ?? 1
    for (const obj of objects) {
      const dpi = safeDpi(obj)
      if (dpi === null) continue
      const level = lowResLevel(dpi)
      if (!level || !obj.getBoundingRect) continue
      let rect: Rect | null = obj.getBoundingRect(false, true)
      const frameId = containerFrameId(obj)
      if (frameId) {
        byId ??= new Map(objects.filter((o) => o.id).map((o) => [o.id as string, o]))
        const frame = byId.get(frameId)
        const fr = frame?.getBoundingRect?.(false, true)
        if (fr) rect = intersect(rect, fr)
      }
      if (!rect) continue
      ctx.save()
      ctx.setTransform(retina, 0, 0, retina, 0, 0)
      drawLowResBadge(ctx, rect, level)
      ctx.restore()
    }
  })
}
