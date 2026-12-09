import { describe, it, expect } from 'vitest'
import { resolveFabricDevicePixelRatio, TOUCH_RETINA_MAX_DPR } from './factory'

describe('터치 기기 retina 배율 상한', () => {
  it('터치 기기는 DPR 을 상한으로 묶는다(iPhone 3 → 2)', () => {
    expect(resolveFabricDevicePixelRatio(3, true)).toBe(TOUCH_RETINA_MAX_DPR)
    expect(resolveFabricDevicePixelRatio(2, true)).toBe(2)
    expect(resolveFabricDevicePixelRatio(1.5, true)).toBe(1.5)
  })
  it('마우스 기기는 그대로, 0·음수는 1', () => {
    expect(resolveFabricDevicePixelRatio(3, false)).toBe(3)
    expect(resolveFabricDevicePixelRatio(0, false)).toBe(1)
    expect(resolveFabricDevicePixelRatio(-1, true)).toBe(1)
  })
})
