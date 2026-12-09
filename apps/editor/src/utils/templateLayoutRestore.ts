/**
 * 「원래 배치로」— 고객이 실수로 옮긴 템플릿 객체(사진 틀·제목 등)의 위치·크기·회전만 템플릿 원본으로 되돌린다.
 *
 * - 짝 찾기: 템플릿 canvasData 의 top-level 객체 id 와 같은 id 의 캔버스 객체(withTemplateObjectIds 로
 *   id 없는 템플릿 객체도 고정 id 를 가진다).
 * - 되돌리는 값: left·top·scaleX·scaleY·angle·flipX·flipY·skewX·skewY, 글상자는 width(줄바꿈 폭)도.
 *   글 내용·글꼴·색 같은 내용과 스타일, 틀에 넣은 사진은 그대로 둔다. 사진은 틀과 함께 옮겨진다.
 * - 제외: 이동 잠금(movable=false) 객체 — 고객이 옮길 수 없고, 달력 묶음은 다시 그릴 때 값이 달라질 수 있어
 *   잘못 "옮겨졌다"고 볼 수 있다. 채운 사진(fillImage)·고객이 넣은 객체(템플릿에 id 없음)·workspace.
 * - 고객이 지운 템플릿 객체는 되살리지 않는다(위치·크기·회전만).
 */
import type { fabric } from 'fabric'

const LAYOUT_KEYS = ['left', 'top', 'scaleX', 'scaleY', 'angle', 'flipX', 'flipY', 'skewX', 'skewY'] as const
const TEXTBOX_EXTRA_KEYS = ['width'] as const
const TEXTBOX_TYPES = new Set(['textbox'])

type LayoutKey = (typeof LAYOUT_KEYS)[number] | (typeof TEXTBOX_EXTRA_KEYS)[number]
export type LayoutProps = Partial<Record<LayoutKey, number | boolean>>

/** 비교 허용 오차 — 저장 왕복·배율 반올림으로 생기는 미세 차이는 옮긴 것으로 보지 않는다 */
const TOLERANCE: Record<LayoutKey, number> = {
  left: 0.5,
  top: 0.5,
  width: 0.5,
  scaleX: 0.001,
  scaleY: 0.001,
  angle: 0.1,
  skewX: 0.1,
  skewY: 0.1,
  flipX: 0,
  flipY: 0,
}

/** 템플릿 원본 기본값(fabric 기본) — JSON 에 빠진 키는 이 값으로 본다 */
const DEFAULTS: Record<LayoutKey, number | boolean> = {
  left: 0,
  top: 0,
  width: 0,
  scaleX: 1,
  scaleY: 1,
  angle: 0,
  skewX: 0,
  skewY: 0,
  flipX: false,
  flipY: false,
}

interface TemplateObjectLike {
  id?: unknown
  type?: unknown
  [k: string]: unknown
}

interface LiveObjectLike {
  id?: unknown
  type?: string
  extensionType?: unknown
  movable?: unknown
  [k: string]: unknown
}

export interface LayoutChange {
  target: fabric.Object
  props: LayoutProps
}

function keysFor(type: unknown): readonly LayoutKey[] {
  return typeof type === 'string' && TEXTBOX_TYPES.has(type) ? [...LAYOUT_KEYS, ...TEXTBOX_EXTRA_KEYS] : LAYOUT_KEYS
}

function differs(key: LayoutKey, a: unknown, b: unknown): boolean {
  if (typeof b === 'boolean' || typeof a === 'boolean') return Boolean(a) !== Boolean(b)
  const na = typeof a === 'number' ? a : Number(a)
  const nb = typeof b === 'number' ? b : Number(b)
  if (!Number.isFinite(na) || !Number.isFinite(nb)) return false
  return Math.abs(na - nb) > TOLERANCE[key]
}

/**
 * 현재 캔버스 객체 중 템플릿 원본과 위치·크기·회전이 달라진 것과, 되돌릴 값.
 * 순수 함수 — 캔버스를 바꾸지 않는다.
 */
export function findTemplateLayoutChanges(
  liveObjects: readonly fabric.Object[],
  templateObjects: readonly unknown[] | null | undefined,
): LayoutChange[] {
  if (!Array.isArray(templateObjects) || templateObjects.length === 0) return []
  const originals = new Map<string, TemplateObjectLike>()
  for (const t of templateObjects) {
    if (!t || typeof t !== 'object') continue
    const id = (t as TemplateObjectLike).id
    if (typeof id === 'string' && id && id !== 'workspace' && !originals.has(id)) originals.set(id, t as TemplateObjectLike)
  }
  const changes: LayoutChange[] = []
  for (const obj of liveObjects) {
    const live = obj as unknown as LiveObjectLike
    const id = live.id
    if (typeof id !== 'string' || id === 'workspace') continue
    if (live.extensionType === 'fillImage') continue
    if (live.movable === false) continue
    const original = originals.get(id)
    if (!original) continue
    // 종류가 바뀐 객체(교체 등)는 짝으로 보지 않는다
    if (typeof original.type === 'string' && live.type && original.type !== live.type) continue
    const props: LayoutProps = {}
    let changed = false
    for (const key of keysFor(live.type)) {
      const want = key in original ? original[key] : DEFAULTS[key]
      if (want === undefined || want === null) continue
      if (differs(key, live[key], want)) {
        props[key] = want as number | boolean
        changed = true
      }
    }
    if (changed) changes.push({ target: obj, props })
  }
  return changes
}

/** 프레임은 사진과 함께 옮기는 적용기(FrameInteractionPlugin) — 없으면 객체만 옮긴다 */
export interface FrameTransformApplier {
  canAdjust(obj?: fabric.Object | null): boolean
  applyFrameTransform(frame: fabric.Object, props: Partial<fabric.IObjectOptions>): void
}

/**
 * 변경분을 캔버스에 적용한다. 적용한 객체 수를 돌려준다.
 * 되돌리기 기록·자동저장이 잡도록 object:modified 를 한 번 쏜다.
 */
export function applyTemplateLayoutChanges(
  canvas: fabric.Canvas,
  changes: readonly LayoutChange[],
  frames?: FrameTransformApplier | null,
): number {
  if (changes.length === 0) return 0
  for (const { target, props } of changes) {
    const options = props as Partial<fabric.IObjectOptions>
    if (frames && frames.canAdjust(target)) {
      frames.applyFrameTransform(target, options)
    } else {
      target.set(options)
      target.setCoords()
    }
  }
  canvas.discardActiveObject()
  canvas.fire('object:modified', { target: changes[0].target })
  canvas.requestRenderAll()
  return changes.length
}
