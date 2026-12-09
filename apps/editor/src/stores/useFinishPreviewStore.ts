import { create } from 'zustand'
import type { LowResPhoto } from '@/utils/lowResPhotos'

/** 완료 전 미리보기에 보일 저해상 사진 한 장(쪽 이름 포함) */
export interface FinishPreviewLowRes extends LowResPhoto {
  label: string
}

/** 「완료 전 미리보기」에 보일 페이지 한 장 */
export interface FinishPreviewPage {
  /** 페이지 이미지(data URL). 캡처 실패면 null */
  url: string | null
  label: string
  /** 가로/세로 비 — 카드 높이 계산용(모르면 null) */
  aspect: number | null
}

interface FinishPreviewState {
  open: boolean
  /** 캡처 중(페이지 이미지 만드는 중) */
  preparing: boolean
  pages: FinishPreviewPage[]
  /** 화질이 낮은 사진 — 있으면 목록과 「사진 바꾸러 가기」를 보인다 */
  lowRes: FinishPreviewLowRes[]
  /** 모달을 연다 — 고객이 고르면 true(이대로 완료)/false(수정하러 돌아가기) */
  request: (lowRes?: FinishPreviewLowRes[]) => Promise<boolean>
  setPages: (pages: FinishPreviewPage[]) => void
  resolve: (proceed: boolean) => void
}

let resolver: ((proceed: boolean) => void) | null = null

/**
 * 편집완료 직전 미리보기 모달 상태 — finishPreview.confirmFinishPreview 가 열고 FinishPreviewModal 이 응답한다
 * (RequiredEditConfirmModal 의 promise 배선과 같은 방식).
 */
export const useFinishPreviewStore = create<FinishPreviewState>((set) => ({
  open: false,
  preparing: false,
  pages: [],
  lowRes: [],
  request: (lowRes = []) => {
    // 이미 열린 요청이 있으면 「돌아가기」로 끝낸다(중복 완료 방지)
    if (resolver) resolver(false)
    set({ open: true, preparing: true, pages: [], lowRes })
    return new Promise<boolean>((resolve) => {
      resolver = resolve
    })
  },
  setPages: (pages) => set({ pages, preparing: false }),
  resolve: (proceed) => {
    const r = resolver
    resolver = null
    set({ open: false, preparing: false, pages: [], lowRes: [] })
    r?.(proceed)
  },
}))
