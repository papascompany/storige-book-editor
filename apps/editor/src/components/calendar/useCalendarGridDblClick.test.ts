import { describe, it, expect } from 'vitest'
import { clientPointOf, isTap, TAP_MAX_DURATION_MS, TAP_MAX_MOVE_PX } from './useCalendarGridDblClick'

describe('달력 날짜칸 터치 탭 판정', () => {
  it('거의 안 움직이고 짧게 뗀 터치 = 탭', () => {
    expect(isTap({ x: 100, y: 100, t: 0 }, { x: 104, y: 103, t: 200 })).toBe(true)
  })
  it('끌기(움직임 초과)·길게 누름(시간 초과)·누락은 탭 아님', () => {
    expect(isTap({ x: 100, y: 100, t: 0 }, { x: 100 + TAP_MAX_MOVE_PX + 1, y: 100, t: 100 })).toBe(false)
    expect(isTap({ x: 100, y: 100, t: 0 }, { x: 100, y: 100, t: TAP_MAX_DURATION_MS + 1 })).toBe(false)
    expect(isTap(null, { x: 1, y: 1, t: 1 })).toBe(false)
    expect(isTap({ x: 1, y: 1, t: 1 }, null)).toBe(false)
  })
  it('clientPointOf: 마우스·한 손가락 터치는 좌표, 두 손가락(핀치)은 null', () => {
    expect(clientPointOf({ clientX: 5, clientY: 6 } as unknown as Event)).toEqual({ x: 5, y: 6 })
    const one = { touches: [{}], changedTouches: [{ clientX: 7, clientY: 8 }] } as unknown as Event
    expect(clientPointOf(one)).toEqual({ x: 7, y: 8 })
    const two = { touches: [{}, {}], changedTouches: [{ clientX: 7, clientY: 8 }] } as unknown as Event
    expect(clientPointOf(two)).toBeNull()
    // touchend: touches 는 비어 있고 changedTouches 에 뗀 손가락
    const end = { touches: [], changedTouches: [{ clientX: 9, clientY: 10 }] } as unknown as Event
    expect(clientPointOf(end)).toEqual({ x: 9, y: 10 })
    expect(clientPointOf(null)).toBeNull()
  })
})
