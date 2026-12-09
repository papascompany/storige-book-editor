import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import type { FinishPreviewLowRes } from '@/stores/useFinishPreviewStore'

const focusCanvasObject = vi.fn()
let fresh: FinishPreviewLowRes[] = []
vi.mock('@/utils/requiredEditGate', () => ({ focusCanvasObject: (...a: unknown[]) => focusCanvasObject(...a) }))
vi.mock('@/utils/finishPreview', () => ({ collectLowResWithLabels: () => fresh }))
const showToast = vi.fn()
vi.mock('@/stores/useToastStore', () => ({ showToast: (...a: unknown[]) => showToast(...a) }))

import { LowResReviewBar } from './LowResReviewBar'
import { useLowResReviewStore } from '@/stores/useLowResReviewStore'

const A: FinishPreviewLowRes = { canvasIndex: 1, focusId: 'a', dpi: 37, level: 'strong', label: '1월 상단' }
const B: FinishPreviewLowRes = { canvasIndex: 3, focusId: 'b', dpi: 120, level: 'warn', label: '2월 상단' }
const C: FinishPreviewLowRes = { canvasIndex: 5, focusId: 'c', dpi: 80, level: 'strong', label: '3월 상단' }

describe('LowResReviewBar 사진 바꾸기 안내', () => {
  beforeEach(() => {
    focusCanvasObject.mockClear()
    showToast.mockClear()
    useLowResReviewStore.getState().close()
  })

  it('R1 1/3 표시 → 다음은 목록을 다시 세어 2번째로 이동, 이전은 끝으로 돈다', () => {
    fresh = [A, B, C]
    act(() => useLowResReviewStore.getState().start(fresh))
    render(<LowResReviewBar />)
    expect(screen.getByTestId('lowres-review-position').textContent).toBe('1/3')
    expect(screen.getByRole('region').textContent).toContain('1월 상단 · 약 37dpi')
    fireEvent.click(screen.getByRole('button', { name: '다음 사진' }))
    expect(screen.getByTestId('lowres-review-position').textContent).toBe('2/3')
    expect(focusCanvasObject).toHaveBeenLastCalledWith(3, 'b')
    fireEvent.click(screen.getByRole('button', { name: '이전 사진' }))
    fireEvent.click(screen.getByRole('button', { name: '이전 사진' }))
    expect(screen.getByTestId('lowres-review-position').textContent).toBe('3/3')
    expect(focusCanvasObject).toHaveBeenLastCalledWith(5, 'c')
  })

  it('R2 사진을 모두 바꾸면 안내를 닫고 편집완료를 다시 누르라고 알린다', () => {
    fresh = [A, B]
    act(() => useLowResReviewStore.getState().start(fresh))
    render(<LowResReviewBar />)
    fresh = []
    fireEvent.click(screen.getByRole('button', { name: '다음 사진' }))
    expect(screen.queryByRole('region')).toBeNull()
    expect(showToast.mock.calls[0][0]).toContain('모두 바꿨어요')
  })

  it('R3 닫기', () => {
    fresh = [A]
    act(() => useLowResReviewStore.getState().start(fresh))
    render(<LowResReviewBar />)
    expect(screen.queryByRole('button', { name: '다음 사진' })).toBeNull() // 1장이면 이동 버튼 없음
    fireEvent.click(screen.getByRole('button', { name: '안내 닫기' }))
    expect(screen.queryByRole('region')).toBeNull()
  })
})
