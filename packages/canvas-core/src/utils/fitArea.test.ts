import { describe, it, expect } from 'vitest'
import { resolveFitArea, resolveFitRatio, MOBILE_FIT_RATIO } from './fitArea'

describe('resolveFitArea', () => {
  it('실측 크기가 있으면 저장된 옛 크기보다 실측을 쓴다', () => {
    // 첫 표시 때 1024x900 으로 저장 → 이후 휴대폰 레이아웃으로 390x480 이 됨
    expect(resolveFitArea(390, 480, 1024, 900)).toEqual({ width: 390, height: 480 })
  })

  it('실측이 0 이면 저장값으로 물러선다', () => {
    expect(resolveFitArea(0, 0, 800, 600)).toEqual({ width: 800, height: 600 })
  })

  it('실측·저장값 모두 없으면 0 을 돌려준다', () => {
    expect(resolveFitArea(0, 0, undefined, undefined)).toEqual({ width: 0, height: 0 })
  })
})

describe('resolveFitRatio', () => {
  it('휴대폰 폭(360~430px)에서는 여백 비율을 올린다', () => {
    expect(resolveFitRatio(360, 0.8)).toBe(MOBILE_FIT_RATIO)
    expect(resolveFitRatio(430, 0.8)).toBe(MOBILE_FIT_RATIO)
  })

  it('데스크톱·태블릿 폭은 기본 비율을 그대로 쓴다', () => {
    expect(resolveFitRatio(768, 0.8)).toBe(0.8)
    expect(resolveFitRatio(1400, 0.8)).toBe(0.8)
  })

  it('측정 불가(0)면 기본 비율', () => {
    expect(resolveFitRatio(0, 0.8)).toBe(0.8)
  })

  it('기본 비율이 더 크면 낮추지 않는다', () => {
    expect(resolveFitRatio(390, 0.95)).toBe(0.95)
  })
})
