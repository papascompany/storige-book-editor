import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'

const focusCanvasObject = vi.fn()
vi.mock('@/utils/requiredEditGate', () => ({ focusCanvasObject: (...a: unknown[]) => focusCanvasObject(...a) }))

import { FinishPreviewModal } from './FinishPreviewModal'
import { useFinishPreviewStore, type FinishPreviewLowRes } from '@/stores/useFinishPreviewStore'
import { useLowResReviewStore } from '@/stores/useLowResReviewStore'

const LOW: FinishPreviewLowRes[] = [
  { canvasIndex: 1, focusId: 'frame-a', dpi: 37, level: 'strong', label: '2027년 1월 상단' },
  { canvasIndex: 3, focusId: 'frame-b', dpi: 120, level: 'warn', label: '2027년 2월 상단' },
]

function openWith(lowRes: FinishPreviewLowRes[]) {
  let decision!: Promise<boolean>
  act(() => {
    decision = useFinishPreviewStore.getState().request(lowRes)
    useFinishPreviewStore.getState().setPages([
      { url: null, label: '표지', aspect: 1 },
      { url: null, label: '2027년 1월 상단', aspect: 1 },
    ])
  })
  return decision
}

describe('FinishPreviewModal — 화질이 낮은 사진', () => {
  beforeEach(() => {
    focusCanvasObject.mockClear()
    useLowResReviewStore.getState().close()
  })

  it('P1 저해상 사진이 없으면 종전 버튼(수정하러 돌아가기/이대로 완료)', () => {
    render(<FinishPreviewModal />)
    const decision = openWith([])
    expect(screen.queryByTestId('finish-preview-lowres')).toBeNull()
    expect(screen.getByRole('button', { name: /수정하러 돌아가기/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /이대로 완료/ }))
    return expect(decision).resolves.toBe(true)
  })

  it('P2 목록·쪽 배지를 보이고 「사진 바꾸러 가기」는 완료를 멈추고 첫 사진으로 이동한다', async () => {
    render(<FinishPreviewModal />)
    const decision = openWith(LOW)
    const banner = screen.getByTestId('finish-preview-lowres')
    expect(banner.textContent).toContain('화질이 낮은 사진이 2장')
    expect(banner.textContent).toContain('2027년 1월 상단 — 약 37dpi')
    expect(banner.textContent).toContain('많이 낮음')
    expect(screen.getAllByText('화질 낮음')).toHaveLength(1) // 2쪽(인덱스 1)만 배지 — 3쪽은 카드 없음
    fireEvent.click(screen.getByRole('button', { name: /사진 바꾸러 가기/ }))
    await expect(decision).resolves.toBe(false)
    expect(useLowResReviewStore.getState().open).toBe(true)
    expect(useLowResReviewStore.getState().items).toHaveLength(2)
    expect(focusCanvasObject).toHaveBeenCalledWith(1, 'frame-a')
  })

  it('P3 「이대로 완료」(보조)는 그대로 완료한다', async () => {
    render(<FinishPreviewModal />)
    const decision = openWith(LOW)
    fireEvent.click(screen.getByRole('button', { name: '이대로 완료' }))
    await expect(decision).resolves.toBe(true)
    expect(useLowResReviewStore.getState().open).toBe(false)
  })
})
