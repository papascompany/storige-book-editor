import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import FinishDoneModal, { detectFinishHost } from './FinishDoneModal'

describe('FinishDoneModal 끝 화면', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('D1 iframe: 주문 화면 안내 + 「확인」은 끝 화면만 닫고 「계속 편집하기」는 없다', () => {
    const onClose = vi.fn()
    render(<FinishDoneModal open onClose={onClose} host="iframe" />)
    expect(screen.getByRole('dialog').textContent).toContain('주문 화면에서 다음 단계를')
    expect(screen.queryByRole('button', { name: '계속 편집하기' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '확인' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('D2 새 창: 「확인」은 창 닫기를 시도하고, 닫히지 않으면 "이 창을 닫아 주세요" 로 바뀐다', () => {
    vi.useFakeTimers()
    const close = vi.spyOn(window, 'close').mockImplementation(() => undefined)
    const onClose = vi.fn()
    render(<FinishDoneModal open onClose={onClose} host="popup" />)
    fireEvent.click(screen.getByRole('button', { name: '확인' }))
    expect(close).toHaveBeenCalledTimes(1)
    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(screen.getByRole('status').textContent).toContain('이 창을 닫아 주세요')
    expect(screen.queryByRole('button', { name: '확인' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '계속 편집하기' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('D3 호스트 판정: 최상위 창은 standalone, opener 가 있으면 popup', () => {
    expect(detectFinishHost(window)).toBe('standalone')
    const fake = { parent: null, opener: {} } as unknown as Window
    ;(fake as unknown as { parent: Window }).parent = fake
    expect(detectFinishHost(fake)).toBe('popup')
    const framed = { parent: {}, opener: null } as unknown as Window
    expect(detectFinishHost(framed)).toBe('iframe')
  })
})
