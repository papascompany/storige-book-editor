import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { CalendarPlugin } from '@storige/canvas-core'
import { useAppStore } from '@/stores/useAppStore'

/** 탭 판정 — 손가락이 거의 움직이지 않고(px) 짧게(ms) 뗀 한 손가락 터치만 탭으로 본다 */
export const TAP_MAX_MOVE_PX = 10
export const TAP_MAX_DURATION_MS = 500

export interface TapSample {
  x: number
  y: number
  t: number
}

/** 화면 좌표(clientX/Y) — 터치는 changedTouches[0], 마우스는 이벤트 자체. 한 손가락이 아니면 null */
export function clientPointOf(e: Event | null | undefined): { x: number; y: number } | null {
  if (!e) return null
  const te = e as TouchEvent
  if (te.changedTouches !== undefined) {
    // touchstart 에 손가락이 둘 이상이면 핀치 — 탭 아님
    if (te.touches && te.touches.length > 1) return null
    const t = te.changedTouches[0]
    return t ? { x: t.clientX, y: t.clientY } : null
  }
  const me = e as MouseEvent
  return typeof me.clientX === 'number' ? { x: me.clientX, y: me.clientY } : null
}

export function isTap(down: TapSample | null, up: TapSample | null): boolean {
  if (!down || !up) return false
  if (up.t - down.t > TAP_MAX_DURATION_MS) return false
  return Math.hypot(up.x - down.x, up.y - down.y) <= TAP_MAX_MOVE_PX
}

function isCoarsePointer(): boolean {
  if (typeof window === 'undefined') return false
  try { return window.matchMedia('(pointer: coarse)').matches } catch { return false }
}

/**
 * useCalendarGridDblClick — 활성 캔버스의 calendar-grid 날짜칸 → 날짜('YYYY-MM-DD') 콜백
 *
 * - 마우스: `mouse:dblclick`(더블클릭). 터치 기기(pointer: coarse): 날짜칸 **한 번 탭**(2026-12-09 오너 요청 —
 *   fabric 5 는 터치의 두 번 탭에 dblclick 을 내지 않아 휴대폰에서는 기념일 입력을 열 수 없었다).
 *   끌기·핀치(움직임 10px 초과, 500ms 초과, 두 손가락)는 탭이 아니다.
 * - target 이 CalendarPlugin.isGrid 인 경우만 `plugin.hitTestDate(target, pointer)` 로 날짜를 얻는다.
 * - 캔버스 전환(useAppStore.canvas 변경) 시 이전 캔버스 구독을 해제하고 새 캔버스에 다시 건다.
 * - 날짜칸 밖(제목·요일 헤더·빈 칸)이나 그리드가 아닌 객체는 무시한다.
 * - 연달력(variant 'year')은 기념일 폼 대상이 아니다 — 칸이 작아 기념일 문구를 그리지 않으므로
 *   hitTestDate 를 부르지 않고 무시한다(플러그인도 'year' 에는 null 을 돌려주지만 훅에서 먼저 막는다).
 */
export function useCalendarGridDblClick(onDate: (date: string) => void, enabled = true): void {
  const canvas = useAppStore((s) => s.canvas)
  const editor = useAppStore((s) => s.editor)

  useEffect(() => {
    if (!enabled || !canvas || !editor) return
    const plugin = editor.getPlugin<CalendarPlugin>('CalendarPlugin')
    if (!plugin) return

    const resolve = (target: fabric.Object | undefined, e: Event) => {
      if (!CalendarPlugin.isGrid(target)) return
      if ((target as { extension?: { variant?: string } }).extension?.variant === 'year') return
      const pointer = canvas.getPointer(e)
      const date = plugin.hitTestDate(target, { x: pointer.x, y: pointer.y })
      if (date) onDate(date)
    }

    const dblHandler = (opt: fabric.IEvent<MouseEvent>) => resolve(opt.target, opt.e)
    canvas.on('mouse:dblclick', dblHandler)

    const touchTap = isCoarsePointer()
    let down: TapSample | null = null
    const downHandler = (opt: fabric.IEvent<Event>) => {
      const p = clientPointOf(opt.e)
      down = p ? { ...p, t: Date.now() } : null
    }
    const upHandler = (opt: fabric.IEvent<Event>) => {
      const start = down
      down = null
      const p = clientPointOf(opt.e)
      if (!isTap(start, p ? { ...p, t: Date.now() } : null)) return
      resolve(opt.target, opt.e)
    }
    if (touchTap) {
      canvas.on('mouse:down', downHandler)
      canvas.on('mouse:up', upHandler)
    }
    return () => {
      canvas.off('mouse:dblclick', dblHandler)
      if (touchTap) {
        canvas.off('mouse:down', downHandler)
        canvas.off('mouse:up', upHandler)
      }
    }
  }, [canvas, editor, enabled, onDate])
}
