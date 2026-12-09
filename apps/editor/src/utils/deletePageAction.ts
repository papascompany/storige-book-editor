/**
 * 페이지 삭제 공용 로직(비-스프레드 캔버스 경로) — SidePanel '페이지' 섹션과 BookNavigation 하단 바가 같이 쓴다.
 *
 * 종전 SidePanel.handleDeletePage 의 가드를 그대로 옮겼다:
 *  - 캘린더(productProfile pages.kind 'fixed'): 삭제 없음.
 *  - 사진인화: '사진 단위' — 대상 캔버스가 속한 사진 p 의 캔버스 [p·stride .. p·stride+stride−1] 를 함께 지우고
 *    usePhotoPrintStore.removeItem(p) + syncPhotoPrintItemsWithCanvases. 최소 사진 수(settings.page.min) 보호.
 *  - pageStep 단위: 인접 페이지(뒤쪽 우선)를 단위만큼 묶어 지운다. 최소 페이지 수(settings.page.min) 보호.
 * 추가: 주문 고정(utils/pageDeletePolicy)·필수 페이지(useEditorStore.pages 의 required/deleteable=false) 차단.
 *
 * 흐름: planPageDelete(canvasId) → 허용이면 pageDeleteConfirmCopy 로 확인 → executePageDelete(canvasId)
 * (실행 시점에 다시 계획해 확인 대화 사이의 상태 변화에도 가드를 지킨다).
 *
 * 스프레드 모드(표지 있는 책·펼침면 포토북 — SpreadPagePanel)는 planSpreadPageDelete(pageId) /
 * executeSpreadPageDelete(pageId): 종전 SpreadPagePanel.handleDeletePage 가드(useEditorStore.canDeletePage —
 * 필수·제본/호스트 최소·pageStep 인접 묶음 getDeleteGroup)를 그대로 옮겼다. 패널 썸네일 ✕ 와 하단 막대 버튼이 같이 쓴다.
 */
import { useAppStore } from '@/stores/useAppStore'
import { useEditorStore } from '@/stores/useEditorStore'
import { usePhotoPrintStore } from '@/stores/usePhotoPrintStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { showToast } from '@/stores/useToastStore'
import { isOrderFixedPageCount } from '@/utils/pageDeletePolicy'
import { bindingPageBounds } from '@/utils/hostPageLimits'
import { BindingType } from '@storige/types'
import { adjacentDeleteIndices, pageDeleteCanvasCount, pageStepMetric } from '@/utils/pageStep'
import { photoPrintStride } from '@/utils/photoPrintRehydrate'
import { syncPhotoPrintItemsWithCanvases } from '@/utils/photoPrintRehydrateAll'
import { isPhotoPrintProfile } from '@/utils/productProfile'

export const PAGE_DELETE_TITLE = '페이지 삭제'
const PAGE_DELETE_CONTENT_NOTE = '페이지 안의 사진·글자도 함께 지워집니다.'

export type PageDeleteBlockReason =
  | 'order-fixed'
  | 'fixed-count'
  | 'not-found'
  | 'required'
  | 'min-photos'
  | 'min-count'
  | 'step-group'
  | 'binding-min'

// 판별자는 문자열 kind — 이 앱은 strict:false 라 boolean 판별자로는 유니온이 좁혀지지 않는다.
export type PageDeleteAllowed =
  | { kind: 'photo'; canvasIds: string[]; photoIndex: number; stride: number }
  | { kind: 'pages'; canvasIds: string[]; pageStep: number | null }
  /** 스프레드 내지 — removedPages 는 물리 페이지 수(펼침면 캔버스 1장 = 2p) */
  | { kind: 'spread'; canvasIds: string[]; pageStep: number | null; removedPages: number }

export interface PageDeleteBlocked {
  kind: 'blocked'
  reason: PageDeleteBlockReason
  /** 비활성 버튼 옆에 보일 짧은 사유 */
  reasonText: string
  /** 삭제를 눌렀을 때 띄울 토스트(null = 종전처럼 조용히 무시) */
  toast: string | null
}

export type PageDeletePlan = PageDeleteAllowed | PageDeleteBlocked

const blocked = (reason: PageDeleteBlockReason, reasonText: string, toast: string | null): PageDeleteBlocked => ({
  kind: 'blocked',
  reason,
  reasonText,
  toast,
})

/** 대상 캔버스 삭제 계획 — 스토어 스냅샷으로 판정한다(부작용 없음). */
export function planPageDelete(canvasId: string): PageDeletePlan {
  const settings = useSettingsStore.getState()
  const profile = settings.productProfile
  if (isOrderFixedPageCount()) return blocked('order-fixed', '주문 수량이 정해져 삭제할 수 없습니다', null)
  if (profile?.pages.kind === 'fixed') return blocked('fixed-count', '페이지 수가 고정된 상품입니다', null)

  const { allCanvas } = useAppStore.getState()
  const targetIdx = allCanvas.findIndex((c) => c.id === canvasId)
  if (targetIdx < 0) return blocked('not-found', '삭제할 페이지가 없습니다', null)

  const editor = useEditorStore.getState()
  // 스토어 페이지는 캔버스와 1:1(useAppStore.deletePage 와 같은 인덱스 규약)일 때만 필수 여부를 본다.
  const page = editor.pages.length === allCanvas.length ? editor.pages[targetIdx] : undefined
  if (page && (page.required || page.deleteable === false)) {
    return blocked('required', '필수 페이지입니다', '필수 페이지라 삭제할 수 없습니다.')
  }

  const minPages = settings.currentSettings.page?.min || 1

  if (profile?.kind === 'photo-print' && isPhotoPrintProfile(profile)) {
    const stride = photoPrintStride(profile.photoPrint)
    if (allCanvas.length - stride < minPages) {
      return blocked('min-photos', '최소 사진 수라 삭제할 수 없습니다', '최소 사진 수 제한으로 삭제할 수 없습니다.')
    }
    const photoIndex = Math.floor(targetIdx / stride)
    const first = photoIndex * stride
    const canvasIds = allCanvas.slice(first, first + stride).map((c) => c.id)
    return { kind: 'photo', canvasIds, photoIndex, stride }
  }

  const pageStep = editor.pageStep
  let unit = 1
  if (pageStep) {
    const { physical, perCanvas } = pageStepMetric(allCanvas.length, editor.pageStepBasis)
    unit = pageDeleteCanvasCount(physical, pageStep, perCanvas)
  }
  if (allCanvas.length - unit < minPages) {
    return blocked(
      'min-count',
      '최소 페이지 수라 삭제할 수 없습니다',
      unit > 1 ? `${pageStep}페이지 단위 상품이라 최소 페이지 수 제한으로 삭제할 수 없습니다.` : null,
    )
  }
  // 단위만큼 인접 페이지를 함께 삭제(뒤쪽 우선). 순차 삭제 중 인덱스가 밀리므로 id 를 먼저 확정한다.
  const canvasIds =
    unit === 1
      ? [canvasId]
      : adjacentDeleteIndices(
          allCanvas.length,
          targetIdx,
          unit,
          // 스프레드 세션의 0번(표지/첫 펼침면 앵커)은 묶음 삭제에 끌려가지 않게 제외
          (i) => !(editor.pageStepBasis.isSpreadMode && i === 0),
        ).map((i) => allCanvas[i].id)
  if (canvasIds.length === 0) {
    return blocked('step-group', '함께 삭제할 페이지가 부족합니다', null)
  }
  return { kind: 'pages', canvasIds, pageStep }
}

/**
 * 확인 대화 본문 — 비-스프레드·스프레드 패널 공용 문구.
 * photo: 사진 단위, pages: count 장(pageStep 단위면 단위 안내 포함).
 */
export function pageDeleteConfirmMessage(
  target:
    | { kind: 'photo'; photoIndex: number; stride: number }
    | { kind: 'pages'; count: number; pageStep: number | null; innerLabel?: boolean },
): string {
  if (target.kind === 'photo') {
    return `사진 ${target.photoIndex + 1}${target.stride > 1 ? '(앞/뒤)' : ''}을(를) 삭제합니다. ${PAGE_DELETE_CONTENT_NOTE}`
  }
  if (target.count > 1) {
    const unitLabel = `${target.innerLabel ? '내지 ' : ''}${target.pageStep}페이지 단위 상품이라`
    return `${unitLabel} 이 페이지를 포함해 ${target.count}페이지를 삭제합니다. ${PAGE_DELETE_CONTENT_NOTE}`
  }
  return `이 페이지를 삭제합니다. ${PAGE_DELETE_CONTENT_NOTE}`
}

export function pageDeleteConfirmCopy(plan: PageDeleteAllowed): { title: string; message: string } {
  let message: string
  if (plan.kind === 'photo') message = pageDeleteConfirmMessage(plan)
  else if (plan.kind === 'spread') {
    message = pageDeleteConfirmMessage({
      kind: 'pages',
      count: plan.canvasIds.length > 1 ? plan.removedPages : 1,
      pageStep: plan.pageStep,
      innerLabel: true,
    })
  } else message = pageDeleteConfirmMessage({ kind: 'pages', count: plan.canvasIds.length, pageStep: plan.pageStep })
  return { title: PAGE_DELETE_TITLE, message }
}

/** 차단 사유 토스트(있을 때만). 반환: 허용 여부 */
export function notifyIfBlocked(plan: PageDeletePlan): plan is PageDeleteAllowed {
  if (plan.kind !== 'blocked') return true
  if (plan.toast) showToast(plan.toast, 'warning', 2500)
  return false
}

/** 실제 삭제 — 실행 시점에 다시 계획한다. 반환: 삭제했는지 */
export function executePageDelete(canvasId: string): boolean {
  const plan = planPageDelete(canvasId)
  if (!notifyIfBlocked(plan)) return false
  const { deletePage } = useAppStore.getState()
  const isPhotoPrint = useSettingsStore.getState().productProfile?.kind === 'photo-print'
  try {
    for (const id of plan.canvasIds) deletePage(id)
    if (plan.kind === 'photo') {
      // 그 사진 항목만 제거해 뒤 항목의 index/canvasIndex 를 재부여(끝 잘림 금지 — 매수·옵션이 밀리지 않는다)
      usePhotoPrintStore.getState().removeItem(plan.photoIndex)
      syncPhotoPrintItemsWithCanvases()
      showToast(`사진 ${plan.photoIndex + 1}${plan.stride > 1 ? '(앞/뒤)' : ''}이 삭제되었습니다.`, 'info', 2500)
      return true
    }
    // 사진인화: 삭제 뒤 항목 수를 캔버스 수에 맞춘다(metadata.items 와 캔버스 불일치 방지)
    if (isPhotoPrint) syncPhotoPrintItemsWithCanvases()
    if (plan.canvasIds.length > 1) {
      showToast(`${plan.pageStep}페이지 단위 상품이라 인접 페이지까지 ${plan.canvasIds.length}페이지가 삭제되었습니다.`, 'info', 2500)
    }
    return true
  } catch (error) {
    console.error('페이지 삭제 오류:', error)
    return false
  }
}

/** 스프레드 모드 삭제 계획(pageId = useEditorStore.pages[].id) — 스토어 스냅샷으로 판정(부작용 없음). */
export function planSpreadPageDelete(pageId: string): PageDeletePlan {
  if (isOrderFixedPageCount()) return blocked('order-fixed', '주문 수량이 정해져 삭제할 수 없습니다', null)
  const editor = useEditorStore.getState()
  const pageIndex = editor.pages.findIndex((p) => p.id === pageId)
  const page = pageIndex >= 0 ? editor.pages[pageIndex] : undefined
  if (!page) return blocked('not-found', '삭제할 페이지가 없습니다', null)
  const { pageStep, bindingType, hostPageLimitSides } = editor
  if (!editor.canDeletePage(pageId)) {
    if (page.required || page.deleteable === false) {
      return blocked('required', '필수 페이지입니다', '필수 페이지라 삭제할 수 없습니다.')
    }
    const unit = editor.getPageDeleteUnit()
    // 단위 삭제에 필요한 인접 페이지가 부족한 경우(필수 페이지 사이 등) 별도 안내
    if (pageStep && unit > 1 && editor.getDeleteGroup(pageId).length !== unit) {
      return blocked(
        'step-group',
        '함께 삭제할 페이지가 부족합니다',
        `내지 ${pageStep}페이지 단위 상품이라 이 위치에서는 함께 삭제할 페이지가 부족합니다.`,
      )
    }
    // 제본 최소페이지(예: 무선 32p). 호스트 pageCountMin 을 보낸 세션은 제본 최소가 적용되지 않으므로 일반 문구.
    if (bindingType === BindingType.PERFECT && bindingPageBounds(bindingType, hostPageLimitSides).minPages !== undefined) {
      return blocked('binding-min', '무선제본 최소 32페이지라 삭제할 수 없습니다', '무선제본은 최소 32페이지가 필요해 더 삭제할 수 없습니다.')
    }
    return blocked('min-count', '최소 페이지 수라 삭제할 수 없습니다', '최소 페이지 수 제한으로 삭제할 수 없습니다.')
  }
  // 증감 단위만큼 인접 페이지를 함께 삭제(pageStep=null → 대상 1장). pageId → canvasId 를 미리 확정한다.
  const groupIds = pageStep ? editor.getDeleteGroup(pageId) : [pageId]
  const { allCanvas } = useAppStore.getState()
  const canvasIds: string[] = []
  for (const id of groupIds) {
    const idx = editor.pages.findIndex((p) => p.id === id)
    const canvas = idx >= 0 ? allCanvas[idx] : undefined
    if (!canvas) return blocked('not-found', '삭제할 페이지가 없습니다', null)
    canvasIds.push(canvas.id)
  }
  return { kind: 'spread', canvasIds, pageStep, removedPages: canvasIds.length * editor.getPageStepPerCanvas() }
}

/** 스프레드 모드 실제 삭제 — 실행 시점에 다시 계획한다. 반환: 삭제했는지 */
export function executeSpreadPageDelete(pageId: string): boolean {
  const plan = planSpreadPageDelete(pageId)
  if (!notifyIfBlocked(plan) || plan.kind !== 'spread') return false
  const { deletePage } = useAppStore.getState()
  for (const id of plan.canvasIds) deletePage(id)
  if (plan.canvasIds.length > 1) {
    showToast(`내지 ${plan.pageStep}페이지 단위 상품이라 인접 페이지까지 ${plan.removedPages}페이지가 삭제되었습니다.`, 'info', 2500)
  }
  return true
}
