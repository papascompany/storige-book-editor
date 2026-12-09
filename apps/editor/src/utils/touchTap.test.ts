import { describe, it, expect } from 'vitest'
import { eventClientPoint, isTouchLikeEvent } from './touchTap'

describe('touchTap', () => {
  it('터치·터치 포인터는 터치로, 마우스는 아님', () => {
    expect(isTouchLikeEvent({ type: 'touchstart' } as unknown as Event)).toBe(true)
    expect(isTouchLikeEvent({ type: 'pointerup', pointerType: 'touch' } as unknown as Event)).toBe(true)
    expect(isTouchLikeEvent({ type: 'mousedown' } as unknown as Event)).toBe(false)
    expect(isTouchLikeEvent({ type: 'pointerdown', pointerType: 'mouse' } as unknown as Event)).toBe(false)
    expect(isTouchLikeEvent(undefined)).toBe(false)
  })

  it('touchend 는 changedTouches 좌표를 읽음', () => {
    const end = { type: 'touchend', touches: [], changedTouches: [{ clientX: 5, clientY: 7 }] } as unknown as Event
    expect(eventClientPoint(end)).toEqual({ x: 5, y: 7 })
    expect(eventClientPoint({ type: 'mousedown', clientX: 1, clientY: 2 } as unknown as Event)).toEqual({ x: 1, y: 2 })
    expect(eventClientPoint({ type: 'x' } as unknown as Event)).toBeNull()
  })
})
