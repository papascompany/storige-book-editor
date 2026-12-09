import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { EditStatus, TemplateType, BindingType } from '@storige/types'
import type { EditSession, EditPage, CanvasData } from '@storige/types'
import {
  pageAddCanvasCount,
  pageDeleteCanvasCount,
  pageStepMetric,
  DEFAULT_PAGE_STEP_BASIS,
  type PageStepBasis,
} from '@/utils/pageStep'
import { bindingPageBounds, type HostPageLimitSides } from '@/utils/hostPageLimits'
import { isOrderFixedPageCount } from '@/utils/pageDeletePolicy'

/**
 * 에디터 세션 상태 관리
 * - 편집 세션 정보
 * - 페이지 목록
 * - 현재 페이지 인덱스
 * - 편집 상태 (draft/review/submitted)
 */

interface EditorState {
  // 세션 정보
  sessionId: string | null
  session: EditSession | null
  templateSetId: string | null
  orderId: string | null
  userId: string | null

  // 페이지 관리
  pages: EditPage[]
  currentPageIndex: number

  // 편집 상태
  status: EditStatus
  isLocked: boolean
  lockedBy: string | null
  lockedAt: Date | null

  // 로딩/에러 상태
  isLoading: boolean
  error: string | null

  // 템플릿셋 정보
  templateSetName: string | null
  canAddPage: boolean
  pageCountRange: number[]
  // 제본 방식(설정 시에만 제본별 최소/최대 페이지 가드 적용. null=제약 없음 — 비제본/미설정 상품 무영향)
  bindingType: BindingType | null
  /**
   * 호스트 쪽수 범위를 보낸 쪽. min=true 면 제본 최소, max=true 면 제본 최대를 적용하지 않는다
   * (키별 대체 — bindingPageBounds). 스프레드 로더만 설정하며 persist 하지 않는다.
   */
  hostPageLimitSides: HostPageLimitSides
  /**
   * 호스트가 내지 쪽수를 단일 값으로 고정(pageCountMin === pageCountMax)했는가.
   * 단일·스프레드 로더가 검증된 호스트 한도(isHostPageCountFixed)로 설정한다(persist 안 함).
   * 사진인화가 아닌 세트의 「주문 고정」 판정 신호 — utils/pageDeletePolicy.
   */
  hostPageCountFixed: boolean
  /**
   * 캔버스 1장이 담는 **물리 페이지 수**. 낱장 내지=1, 펼침면(2-up) 내지=2.
   * pageCountRange·제본 제약은 물리 페이지 기준이라, 펼침면 세션에서 캔버스 수를 그대로
   * 비교하면 상한/하한이 정확히 절반으로 잘못 걸린다.
   */
  pagesPerCanvas: number
  /**
   * 내지 페이지 증감 단위(templateSet.pageStep, normalizePageStep 적용).
   * null=제약 없음(기존 1장 단위). N 이면 물리 페이지 수가 N 의 배수가 되도록 한 번에 여러 장을
   * 추가/삭제하고, 배수가 아니면 편집완료를 차단한다(utils/pageStep).
   */
  pageStep: number | null
  /**
   * 첨부 내지 PDF(underlay) 빈 페이지 배수 채움(templateSet.padToPageStep).
   * true 면 첨부 모달이 PDF 쪽수가 pageStep 배수가 아닐 때 서버(fix-pagecount/attach)로 끝에 빈 페이지를
   * 붙인 채움본을 만들어 첨부한다. pageStep=null 이면 무의미.
   */
  padToPageStep: boolean
  /**
   * pageStep 산정 기준(스프레드 여부·regionScope). 로더가 pageStep 과 함께 적재한다.
   * 추가/삭제 단위는 pages.length(= allCanvas 1:1)를 완료 가드와 **같은 산식**(pageStepMetric)으로
   * 환산해 계산한다 — 내지 TemplateType(PAGE/SPREAD)에 의존하지 않는다.
   */
  pageStepBasis: PageStepBasis
}

interface EditorActions {
  // 세션 관리
  setSession: (session: EditSession) => void
  clearSession: () => void

  // 페이지 관리
  setPages: (pages: EditPage[]) => void
  setCurrentPageIndex: (index: number) => void
  goToPage: (index: number) => void
  goToNextPage: () => void
  goToPrevPage: () => void

  // 페이지 CRUD
  addPage: (page: EditPage, position?: number) => void
  updatePage: (pageId: string, data: Partial<EditPage>) => void
  updatePageCanvasData: (pageId: string, canvasData: CanvasData) => void
  deletePage: (pageId: string) => void
  reorderPages: (pageIds: string[]) => void

  // 상태 관리
  setStatus: (status: EditStatus) => void
  setLock: (lockedBy: string | null, lockedAt: Date | null) => void

  // 로딩/에러
  setLoading: (isLoading: boolean) => void
  setError: (error: string | null) => void

  // 헬퍼
  getCurrentPage: () => EditPage | null
  getPageById: (pageId: string) => EditPage | null
  getPagesByType: (type: TemplateType) => EditPage[]
  getPageCount: () => number
  canDeletePage: (pageId: string) => boolean
  canAddMorePages: () => boolean
  /** '추가' 1회에 생성할 캔버스 수 (pageStep=null → 1) */
  getPageAddUnit: () => number
  /** '삭제' 1회에 제거할 캔버스 수 (pageStep=null → 1) */
  getPageDeleteUnit: () => number
  /** 캔버스 1장 추가/삭제 시 가드 기준 증감 페이지 수 (내지 전용 펼침면=2, 그 외=1) */
  getPageStepPerCanvas: () => number
  /**
   * pageId 삭제 시 함께 지울 페이지 ID 목록(대상 포함, 삭제 단위만큼).
   * 같은 타입·삭제 가능·비필수인 인접 페이지(뒤 → 앞 순)로 채운다. 부족하면 빈 배열.
   */
  getDeleteGroup: (pageId: string) => string[]
}

const initialState: EditorState = {
  sessionId: null,
  session: null,
  templateSetId: null,
  orderId: null,
  userId: null,
  pages: [],
  currentPageIndex: 0,
  status: EditStatus.DRAFT,
  isLocked: false,
  lockedBy: null,
  lockedAt: null,
  isLoading: false,
  error: null,
  templateSetName: null,
  canAddPage: true,
  pageCountRange: [1, 100],
  bindingType: null,
  hostPageLimitSides: { min: false, max: false },
  hostPageCountFixed: false,
  pagesPerCanvas: 1,
  pageStep: null,
  padToPageStep: false,
  pageStepBasis: DEFAULT_PAGE_STEP_BASIS,
}

/**
 * 내지 캔버스 수. 스프레드 세션은 페이지 유형이 아니라 **위치**로 센다 — 펼침면 내지는
 * TemplateType.SPREAD 라 유형으로 세면 0 이 되어 최소/최대 쪽수가 무력화된다.
 * 표지+내지 스프레드는 0번(표지)만 제외, 내지 전용 펼침면(regionScope='inner')은 전부 내지.
 * 단일 모드는 종전대로 PAGE 유형만 센다.
 */
function innerCanvasCount(state: Pick<EditorState, 'pages' | 'pageStepBasis'>): number {
  const { pages, pageStepBasis } = state
  if (!pageStepBasis.isSpreadMode) return pages.filter((p) => p.templateType === TemplateType.PAGE).length
  return Math.max(0, pages.length - (pageStepBasis.regionScope === 'inner' ? 0 : 1))
}

/** 최소 쪽수 검사 대상(내지)인가 — innerCanvasCount 와 같은 기준. */
function isInnerPage(state: Pick<EditorState, 'pages' | 'pageStepBasis'>, page: EditPage): boolean {
  const { pages, pageStepBasis } = state
  if (!pageStepBasis.isSpreadMode) return page.templateType === TemplateType.PAGE
  return pageStepBasis.regionScope === 'inner' || pages.indexOf(page) !== 0
}

export const useEditorStore = create<EditorState & EditorActions>()(
  persist(
    (set, get) => ({
      ...initialState,

      // 세션 관리
      setSession: (session: EditSession) => {
        set({
          sessionId: session.id,
          session,
          templateSetId: session.templateSetId || null,
          orderId: session.orderId || null,
          userId: session.userId || null,
          pages: session.pages || [],
          status: session.status || EditStatus.DRAFT,
          isLocked: !!session.lockedBy,
          lockedBy: session.lockedBy || null,
          lockedAt: session.lockedAt ? new Date(session.lockedAt) : null,
          currentPageIndex: 0,
          isLoading: false,
          error: null,
        })
      },

      clearSession: () => {
        set(initialState)
      },

      // 페이지 관리
      setPages: (pages: EditPage[]) => {
        set({ pages })
      },

      setCurrentPageIndex: (index: number) => {
        const { pages } = get()
        if (index >= 0 && index < pages.length) {
          set({ currentPageIndex: index })
        }
      },

      goToPage: (index: number) => {
        get().setCurrentPageIndex(index)
      },

      goToNextPage: () => {
        const { currentPageIndex, pages } = get()
        if (currentPageIndex < pages.length - 1) {
          set({ currentPageIndex: currentPageIndex + 1 })
        }
      },

      goToPrevPage: () => {
        const { currentPageIndex } = get()
        if (currentPageIndex > 0) {
          set({ currentPageIndex: currentPageIndex - 1 })
        }
      },

      // 페이지 CRUD
      addPage: (page: EditPage, position?: number) => {
        const { pages } = get()
        const newPages = [...pages]

        if (position !== undefined && position >= 0 && position <= pages.length) {
          newPages.splice(position, 0, page)
        } else {
          newPages.push(page)
        }

        // sortOrder 재계산
        newPages.forEach((p, i) => {
          p.sortOrder = i
        })

        set({ pages: newPages })
      },

      updatePage: (pageId: string, data: Partial<EditPage>) => {
        const { pages } = get()
        const newPages = pages.map((page) =>
          page.id === pageId ? { ...page, ...data } : page
        )
        set({ pages: newPages })
      },

      updatePageCanvasData: (pageId: string, canvasData: CanvasData) => {
        const { pages } = get()
        const newPages = pages.map((page) =>
          page.id === pageId ? { ...page, canvasData } : page
        )
        set({ pages: newPages })
      },

      deletePage: (pageId: string) => {
        // 주문 고정 세션(사진인화 주문 총 매수 / 호스트 쪽수 단일 값)은 어떤 경로로도 페이지를 지우지 않는다.
        if (isOrderFixedPageCount()) return
        const { pages, currentPageIndex } = get()
        const pageIndex = pages.findIndex((p) => p.id === pageId)

        if (pageIndex === -1) return

        const newPages = pages.filter((p) => p.id !== pageId)

        // sortOrder 재계산
        newPages.forEach((p, i) => {
          p.sortOrder = i
        })

        // 현재 페이지 인덱스 조정
        let newCurrentIndex = currentPageIndex
        if (pageIndex <= currentPageIndex && currentPageIndex > 0) {
          newCurrentIndex = currentPageIndex - 1
        }
        if (newCurrentIndex >= newPages.length) {
          newCurrentIndex = newPages.length - 1
        }

        set({
          pages: newPages,
          currentPageIndex: Math.max(0, newCurrentIndex),
        })
      },

      reorderPages: (pageIds: string[]) => {
        const { pages } = get()
        const pageMap = new Map(pages.map((p) => [p.id, p]))

        const reorderedPages: EditPage[] = []
        for (const id of pageIds) {
          const page = pageMap.get(id)
          if (page) {
            reorderedPages.push(page)
          }
        }

        // sortOrder 재계산
        reorderedPages.forEach((p, i) => {
          p.sortOrder = i
        })

        set({ pages: reorderedPages })
      },

      // 상태 관리
      setStatus: (status: EditStatus) => {
        set({ status })
      },

      setLock: (lockedBy: string | null, lockedAt: Date | null) => {
        set({
          isLocked: !!lockedBy,
          lockedBy,
          lockedAt,
        })
      },

      // 로딩/에러
      setLoading: (isLoading: boolean) => {
        set({ isLoading })
      },

      setError: (error: string | null) => {
        set({ error })
      },

      // 헬퍼
      getCurrentPage: () => {
        const { pages, currentPageIndex } = get()
        return pages[currentPageIndex] || null
      },

      getPageById: (pageId: string) => {
        const { pages } = get()
        return pages.find((p) => p.id === pageId) || null
      },

      getPagesByType: (type: TemplateType) => {
        const { pages } = get()
        return pages.filter((p) => p.templateType === type)
      },

      getPageCount: () => {
        return get().pages.length
      },

      canDeletePage: (pageId: string) => {
        const { pages, pageCountRange, bindingType, hostPageLimitSides, pagesPerCanvas, pageStep } = get()
        const page = pages.find((p) => p.id === pageId)

        if (!page) return false
        // 주문 고정 세션은 페이지 삭제 없음(UI 숨김의 스토어 차단)
        if (isOrderFixedPageCount()) return false
        if (!page.deleteable) return false
        if (page.required) return false

        // 증감 단위가 있으면 함께 지울 인접 페이지가 충분해야 한다(단위 미만 삭제 = 배수 깨짐).
        const unit = pageStep ? get().getPageDeleteUnit() : 1
        if (unit > 1 && get().getDeleteGroup(pageId).length !== unit) return false

        // 내지인 경우 최소 수량 체크
        if (isInnerPage(get(), page)) {
          const canvasCount = innerCanvasCount(get())
          // 펼침면 세션은 캔버스 1장 = 2p → 물리 페이지로 환산해 제약과 비교한다.
          const physicalCount = canvasCount * (pagesPerCanvas || 1)
          // 제본 최소페이지(무선 32p 등) — bindingType 설정 시에만 적용(null=제약 없음).
          //   호스트 pageCountMin 이 있으면 제본 최소 대신 그 값(pageCountRange 최소)만 적용(키별 대체).
          //   pageCountRange 최소와 제본 최소 중 큰 값 미만으로는 삭제 불가.
          const bindMin = bindingPageBounds(bindingType, hostPageLimitSides).minPages ?? 0
          const minCount = Math.max(pageCountRange[0] || 1, bindMin)
          // 한 장(단위 unit 장) 지우면 pagesPerCanvas×unit 만큼 줄어든다 — 지운 뒤에도 최소를 만족해야 허용
          return physicalCount - (pagesPerCanvas || 1) * unit >= minCount
        }

        return true
      },

      canAddMorePages: () => {
        const { canAddPage, pageCountRange, bindingType, hostPageLimitSides, pagesPerCanvas } = get()

        if (!canAddPage) return false
        // 주문 고정 세션은 사용자 페이지 추가 없음. 이 게이트는 UI 전용(useCanAddPage — SpreadPagePanel·PagePanel)이고
        // 시스템 증설(로더 시드·복원 증설·내지 PDF 앉히기)은 useAppStore.addPage/addInnerPage 를 직접 불러 영향 없다.
        if (isOrderFixedPageCount()) return false

        const canvasCount = innerCanvasCount(get())
        const per = pagesPerCanvas || 1
        const physicalCount = canvasCount * per
        // 제본 최대페이지(중철 64p 등) — bindingType 설정 시에만 적용(null=제약 없음).
        //   호스트 pageCountMax 가 있으면 제본 최대 대신 그 값(pageCountRange 최대)만 적용(키별 대체).
        const bindMax = bindingPageBounds(bindingType, hostPageLimitSides).maxPages ?? Infinity
        const maxCount = Math.min(pageCountRange[pageCountRange.length - 1] || 100, bindMax)

        // 한 장(단위 unit 장) 추가하면 per×unit 만큼 늘어난다 — 추가 후에도 최대를 넘지 않아야 허용
        return physicalCount + per * get().getPageAddUnit() <= maxCount
      },

      // 단위 산정은 완료 가드(livePhysicalPageCount)와 동일 산식 — 펼침면 내지(TemplateType.SPREAD)도
      // 캔버스로 세므로 "스토어는 0p, 가드는 6p" 같은 불일치로 배수에 도달 못 하는 일이 없다.
      getPageAddUnit: () => {
        const { pages, pageStep, pageStepBasis } = get()
        if (!pageStep) return 1
        const { physical, perCanvas } = pageStepMetric(pages.length, pageStepBasis, get().pagesPerCanvas)
        return pageAddCanvasCount(physical, pageStep, perCanvas)
      },

      getPageDeleteUnit: () => {
        const { pages, pageStep, pageStepBasis } = get()
        if (!pageStep) return 1
        const { physical, perCanvas } = pageStepMetric(pages.length, pageStepBasis, get().pagesPerCanvas)
        return pageDeleteCanvasCount(physical, pageStep, perCanvas)
      },

      getPageStepPerCanvas: () => pageStepMetric(get().pages.length, get().pageStepBasis, get().pagesPerCanvas).perCanvas,

      getDeleteGroup: (pageId: string) => {
        const { pages } = get()
        const idx = pages.findIndex((p) => p.id === pageId)
        if (idx === -1) return []
        const target = pages[idx]
        const unit = get().getPageDeleteUnit()
        const removable = (p: EditPage | undefined) =>
          !!p && p.templateType === target.templateType && !!p.deleteable && !p.required
        if (!removable(target)) return []
        const group = [target.id]
        // 뒤쪽 인접 페이지 우선, 부족하면 앞쪽 — 연속 구간만(사이에 필수/타 타입이 끼면 중단)
        for (let i = idx + 1; group.length < unit && removable(pages[i]); i++) group.push(pages[i].id)
        for (let i = idx - 1; group.length < unit && removable(pages[i]); i--) group.push(pages[i].id)
        return group.length === unit ? group : []
      },
    }),
    {
      name: 'editor-session-storage',
      partialize: (state) => ({
        sessionId: state.sessionId,
        currentPageIndex: state.currentPageIndex,
      }),
    }
  )
)

// Selector hooks
export const useCurrentPage = () =>
  useEditorStore((state) => state.pages[state.currentPageIndex])

export const usePageCount = () =>
  useEditorStore((state) => state.pages.length)

export const useCanAddPage = () =>
  useEditorStore((state) => state.canAddMorePages())

export const useIsLocked = () =>
  useEditorStore((state) => state.isLocked)

export const useEditStatus = () =>
  useEditorStore((state) => state.status)
