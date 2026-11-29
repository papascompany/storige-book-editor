import { describe, it, expect } from 'vitest'
import { formatOriginList, parseOriginList } from './originList'

describe('parseOriginList', () => {
  it('줄바꿈과 콤마를 나눈다', () => {
    expect(parseOriginList('https://www.shop.example\nhttps://shop.example')).toEqual([
      'https://www.shop.example',
      'https://shop.example',
    ])
    expect(parseOriginList('https://a.com, https://b.com')).toEqual([
      'https://a.com',
      'https://b.com',
    ])
  })

  it('입력 중인 한 줄(아직 두 번째 origin 없음)을 유지한다', () => {
    expect(parseOriginList('https://www.shop.example\n')).toEqual(['https://www.shop.example'])
  })

  it('빈 값과 배열을 처리한다', () => {
    expect(parseOriginList(null)).toEqual([])
    expect(parseOriginList('')).toEqual([])
    expect(parseOriginList([' https://a.com ', ''])).toEqual(['https://a.com'])
  })
})

describe('formatOriginList', () => {
  it('저장값을 줄바꿈 텍스트로 되돌린다', () => {
    expect(formatOriginList(['https://www.shop.example', 'https://shop.example'])).toBe(
      'https://www.shop.example\nhttps://shop.example',
    )
    expect(formatOriginList(null)).toBe('')
    expect(formatOriginList([])).toBe('')
  })
})
