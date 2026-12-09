/**
 * 터치 탭 판정 — 휴대폰에서 파일 선택창 같은 「사용자 동작이 필요한」 작업을 손을 뗄 때 하기 위한 도구.
 *
 * iOS 사파리는 손가락이 닿는 순간(touchstart)에 연 파일 창을 막고, 손을 뗄 때(touchend)만 허용한다.
 * fabric 5 는 touchstart 를 mouse:down 으로 바꿔 보내므로, 터치에서는 mouse:up 에서 판정해야 한다.
 */

/** 이 거리(px) 넘게 움직였으면 탭이 아니라 끌기로 본다 */
export const TAP_MOVE_TOLERANCE_PX = 10

/** 터치(또는 터치 포인터) 이벤트인가 */
export function isTouchLikeEvent(ev: Event | null | undefined): boolean {
  if (!ev) return false
  if (typeof ev.type === 'string' && ev.type.startsWith('touch')) return true
  const pointerType = (ev as PointerEvent).pointerType
  return pointerType === 'touch' || pointerType === 'pen'
}

/** 이벤트의 화면 좌표. touchend 는 changedTouches 에서 읽는다. 모르면 null */
export function eventClientPoint(ev: Event | null | undefined): { x: number; y: number } | null {
  if (!ev) return null
  const t = ev as TouchEvent
  const touch = t.touches?.[0] ?? t.changedTouches?.[0]
  if (touch) return { x: touch.clientX, y: touch.clientY }
  const m = ev as MouseEvent
  if (typeof m.clientX === 'number' && typeof m.clientY === 'number') return { x: m.clientX, y: m.clientY }
  return null
}
