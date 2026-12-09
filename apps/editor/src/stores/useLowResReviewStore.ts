import { create } from 'zustand'
import type { FinishPreviewLowRes } from '@/stores/useFinishPreviewStore'

interface LowResReviewState {
  /** 「사진 바꾸러 가기」 안내 막대가 떠 있는지 */
  open: boolean
  items: FinishPreviewLowRes[]
  index: number
  /** 목록으로 안내를 시작한다(첫 사진으로 이동은 호출부가 한다) */
  start: (items: FinishPreviewLowRes[]) => void
  /** 사진을 바꾼 뒤 다시 센 목록으로 갈아 끼우고, 보던 순서를 범위 안으로 맞춘다 */
  replace: (items: FinishPreviewLowRes[], index: number) => void
  close: () => void
}

/** 완료 전 미리보기 「사진 바꾸러 가기」 뒤 저해상 사진을 하나씩 짚어 주는 안내 막대 상태 */
export const useLowResReviewStore = create<LowResReviewState>((set) => ({
  open: false,
  items: [],
  index: 0,
  start: (items) => set({ open: items.length > 0, items, index: 0 }),
  replace: (items, index) =>
    set({ items, index: items.length === 0 ? 0 : Math.min(Math.max(index, 0), items.length - 1), open: items.length > 0 }),
  close: () => set({ open: false, items: [], index: 0 }),
}))
