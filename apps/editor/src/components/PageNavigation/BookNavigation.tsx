import { Fragment, memo, useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft as CaretLeft, ChevronRight as CaretRight, ChevronUp as CaretUp, ChevronDown as CaretDown } from 'lucide-react'
import { useEditorStore } from '@/stores/useEditorStore'
import { useAppStore } from '@/stores/useAppStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useCalendarStore } from '@/stores/useCalendarStore'
import { makeCalendarLabelResolver, makePhotoLabelResolver } from '@/utils/productProfile'
import { useResolvedPageNavPosition } from '@/hooks/useResolvedPageNavPosition'
import { templateSetsApi } from '@/api'
import { TemplateType } from '@storige/types'
import { PageThumbnail } from './PageThumbnail'
import { cn } from '@/lib/utils'
import { showToast } from '@/stores/useToastStore'
import { computeInnerReorder } from '@/utils/innerPageReorder'
import { useIsOrderFixedPageCount } from '@/utils/pageDeletePolicy'
import { PageDeleteBarButton } from '@/components/PagePanel/PageDeleteConfirm'

// 모바일/터치 환경에서는 native HTML5 drag가 불안정 + long-press와 충돌 → drag 비활성
function isTouchEnv(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  try {
    return window.matchMedia('(pointer: coarse)').matches
  } catch {
    return false
  }
}
const TOUCH_ENV = isTouchEnv()

/**
 * 책자(BOOK) 페이지 네비게이션 — Canva 스타일 썸네일 리스트
 *
 * 레이아웃:
 *   - inline (fixed 아님). 부모 EditorView가 layout에 placement.
 *   - orientation: 'vertical' (우측 패널) | 'horizontal' (하단 패널)
 *   - 가로/세로 모두 동일 카드 컴포넌트(PageThumbnail) 사용
 *
 * 페이지 정보 우선순위:
 *   1. useEditorStore.pages (single/spread mode 모두 setPages 호출됨)
 *   2. ?templateSetId= API fetch (폴백)
 *   3. useAppStore.allCanvas 길이만 (최후 폴백, "1쪽","2쪽"…)
 */

export interface PageMeta {
  index: number
  label: string
  isCover: boolean
  id: string
  /** 표지 그룹 내 좌→우 순서. 내지면 undefined */
  coverPosition?: 'back-wing' | 'back-cover' | 'spine' | 'front-cover' | 'front-wing'
}

/**
 * 표지 페이지 라벨링 — 위치별 추론 규칙
 *
 * 규칙: cover-related 페이지(WING/COVER/SPINE)만 추출하여 좌→우 순서로:
 *   - N=1: 단독 표지
 *   - N=3 (COVER, SPINE, COVER): 뒷표지 / 책등 / 앞표지
 *   - N=5 (WING, COVER, SPINE, COVER, WING): 뒷날개 / 뒷표지 / 책등 / 앞표지 / 앞날개
 *   - 그 외 혼합: 위치 기반 fallback (첫 WING="뒷날개", 마지막 WING="앞날개" 등)
 */
function inferCoverLabel(
  type: TemplateType,
  coverIndex: number,
  totalCovers: number
): { label: string; position: PageMeta['coverPosition'] } {
  if (type === TemplateType.SPREAD) {
    return { label: '표지(펼침면)', position: undefined }
  }

  // N=1 단독 표지
  if (totalCovers === 1) {
    if (type === TemplateType.SPINE) return { label: '책등', position: 'spine' }
    if (type === TemplateType.WING) return { label: '날개', position: undefined }
    return { label: '표지', position: undefined }
  }

  // N=3 패턴: COVER / SPINE / COVER → 뒷표지 / 책등 / 앞표지
  if (totalCovers === 3) {
    if (type === TemplateType.SPINE) return { label: '책등', position: 'spine' }
    return coverIndex === 0
      ? { label: '뒷표지', position: 'back-cover' }
      : { label: '앞표지', position: 'front-cover' }
  }

  // N=5 패턴: WING / COVER / SPINE / COVER / WING → 뒷날개 / 뒷표지 / 책등 / 앞표지 / 앞날개
  if (totalCovers === 5) {
    if (type === TemplateType.SPINE) return { label: '책등', position: 'spine' }
    if (type === TemplateType.WING) {
      return coverIndex === 0
        ? { label: '뒷날개', position: 'back-wing' }
        : { label: '앞날개', position: 'front-wing' }
    }
    // COVER (= 뒷표지 또는 앞표지)
    return coverIndex < totalCovers / 2
      ? { label: '뒷표지', position: 'back-cover' }
      : { label: '앞표지', position: 'front-cover' }
  }

  // Fallback (혼합/비표준): 단순 type 기반 + 좌/우 위치
  const isLeftHalf = coverIndex < totalCovers / 2
  if (type === TemplateType.SPINE) return { label: '책등', position: 'spine' }
  if (type === TemplateType.WING) {
    return isLeftHalf
      ? { label: '뒷날개', position: 'back-wing' }
      : { label: '앞날개', position: 'front-wing' }
  }
  return isLeftHalf
    ? { label: '뒷표지', position: 'back-cover' }
    : { label: '앞표지', position: 'front-cover' }
}

export function isCoverType(type: TemplateType): boolean {
  return (
    type === TemplateType.COVER ||
    type === TemplateType.SPINE ||
    type === TemplateType.WING ||
    type === TemplateType.SPREAD
  )
}

export interface BuildPageMetaOptions {
  /**
   * 세트에 표지 슬롯이 있는지(useSettingsStore.hasCoverSlot && regionScope!=='inner'). 기본 true.
   * 펼침면 내지 세트(포토북/동화책)는 내지도 templateType=SPREAD 로 등록되므로(useEditorContents
   * 펼침면 시드), **첫 SPREAD 만 표지 펼침면**이고 나머지 SPREAD 는 내지 펼침면이다. false 면
   * 모든 SPREAD 가 내지 펼침면(표지 없는 내지 전용 세트).
   */
  hasCoverSlot?: boolean
  /**
   * 캘린더: 인덱스별 라벨 치환(additive). 문자열을 돌려주면 그 라벨을 쓰고
   * undefined 면 기존 규칙(n쪽/펼침면/표지 위치)을 유지한다. isCover 판정은 바꾸지 않는다.
   */
  labelResolver?: (index: number, type?: string) => string | undefined
}

export function buildPageMeta(
  details: Array<{ id: string; type?: string }>,
  options: BuildPageMetaOptions = {},
): PageMeta[] {
  const hasCoverSlot = options.hasCoverSlot !== false
  // 표지 펼침면 = 첫 SPREAD(표지 슬롯이 있을 때만). 그 뒤의 SPREAD 는 내지 펼침면.
  // (모든 SPREAD 를 표지로 간주하면 펼침면 내지가 전부 "표지(펼침면)" 표지
  //  그룹이 되고, 텍스트 패널 "다른 영역으로 이동" 이 내지를 표지 영역으로 나열한다.)
  const firstSpreadIndex = details.findIndex(
    (t) => ((t.type as TemplateType) || TemplateType.PAGE) === TemplateType.SPREAD,
  )
  const coverSpreadIndex = hasCoverSlot ? firstSpreadIndex : -1
  const isCoverAt = (type: TemplateType, i: number): boolean =>
    type === TemplateType.SPREAD ? i === coverSpreadIndex : isCoverType(type)

  // 1차 패스: 표지 관련 페이지 개수 계산 (표지 SPREAD 는 단독 1개로 취급)
  const coverIndices: number[] = []
  details.forEach((t, i) => {
    const type = (t.type as TemplateType) || TemplateType.PAGE
    if (isCoverAt(type, i)) coverIndices.push(i)
  })
  const totalCovers = coverIndices.length

  // 2차 패스: 라벨링
  let pageCounter = 0
  let spreadCounter = 0
  let coverCounter = 0
  const resolver = options.labelResolver
  const withResolved = (meta: PageMeta): PageMeta => {
    if (!resolver) return meta
    const label = resolver(meta.index, details[meta.index]?.type)
    return typeof label === 'string' && label.length > 0 ? { ...meta, label } : meta
  }
  return details.map((t, i) => withResolved(buildOne(t, i)))

  function buildOne(t: { id: string; type?: string }, i: number): PageMeta {
    const type = (t.type as TemplateType) || TemplateType.PAGE

    if (type === TemplateType.PAGE) {
      pageCounter += 1
      return { index: i, label: `${pageCounter}쪽`, isCover: false, id: `${t.id}-${i}` }
    }

    if (type === TemplateType.SPREAD && i !== coverSpreadIndex) {
      // 내지 펼침면 — SpreadPagePanel 의 번호 매김과 동일하게 1부터
      spreadCounter += 1
      return { index: i, label: `펼침면 ${spreadCounter}`, isCover: false, id: `${t.id}-${i}` }
    }

    if (isCoverAt(type, i)) {
      const { label, position } = inferCoverLabel(type, coverCounter, totalCovers)
      coverCounter += 1
      return {
        index: i,
        label,
        isCover: true,
        id: `${t.id}-${i}`,
        coverPosition: position,
      }
    }

    // unknown type — 안전한 fallback
    pageCounter += 1
    return { index: i, label: `${pageCounter}쪽`, isCover: false, id: `${t.id}-${i}` }
  }
}

interface BookNavigationProps {
  orientation?: 'vertical' | 'horizontal'  // caller가 결정. 없으면 hook으로 자체 결정
  className?: string
}

export const BookNavigation = memo(function BookNavigation({
  orientation: forcedOrientation,
  className,
}: BookNavigationProps) {
  const [params] = useSearchParams()
  const templateSetId = params.get('templateSetId')

  const editorStorePages = useEditorStore((s) => s.pages)

  const [fetched, setFetched] = useState<Array<{ id: string; type?: string }> | null>(null)
  useEffect(() => {
    if (!templateSetId) return
    if (editorStorePages.length > 0) return
    let cancelled = false
    templateSetsApi
      .getTemplateSetWithTemplates(templateSetId)
      .then((res) => {
        if (cancelled) return
        const list = (res as any)?.templateDetails as Array<{ id: string; type?: string }> | undefined
        if (Array.isArray(list)) setFetched(list)
      })
      .catch((err) => {
        console.warn('[BookNavigation] templateSet fetch failed:', err?.message ?? err)
      })
    return () => { cancelled = true }
  }, [templateSetId, editorStorePages.length])

  // 캘린더: 캘린더 세트면 "표지 / 2027년 1월 앞면 / … / 에필로그" 라벨 resolver(legacy 세트는 undefined → 기존 라벨).
  // 사진인화: "사진 3 앞/뒤"(digital) · "사진 3"(chemical) 라벨 resolver.
  const productProfile = useSettingsStore((s) => s.productProfile)
  const calendarMeta = useCalendarStore((s) => s.meta)
  const labelResolver = useMemo(() => {
    if (productProfile?.kind === 'calendar') return makeCalendarLabelResolver(productProfile, calendarMeta)
    if (productProfile?.kind === 'photo-print') return makePhotoLabelResolver(productProfile)
    return undefined
  }, [productProfile, calendarMeta])

  const meta = useMemo<PageMeta[]>(() => {
    if (editorStorePages.length > 0) {
      return buildPageMeta(editorStorePages.map((p) => ({ id: p.id, type: p.templateType })), { labelResolver })
    }
    if (fetched && fetched.length > 0) {
      return buildPageMeta(fetched, { labelResolver })
    }
    return []
  }, [editorStorePages, fetched, labelResolver])

  const allCanvas = useAppStore((s) => s.allCanvas)
  const allCanvasLength = allCanvas.length
  const currentPageIndex = useEditorStore((s) => s.currentPageIndex)
  const setPage = useAppStore((s) => s.setPage)
  const goToPage = useEditorStore((s) => s.goToPage)
  const reorderByIndex = useAppStore((s) => s.reorderByIndex)
  const isSpreadMode = useAppStore((s) => s.isSpreadMode)

  const pageCount = meta.length || allCanvasLength

  const handleSelect = useCallback(
    (idx: number) => {
      if (idx < 0 || idx >= pageCount) return
      setPage(idx)
      goToPage(idx)
    },
    [pageCount, setPage, goToPage]
  )
  const handlePrev = useCallback(() => {
    if (currentPageIndex > 0) handleSelect(currentPageIndex - 1)
  }, [currentPageIndex, handleSelect])
  const handleNext = useCallback(() => {
    if (currentPageIndex < pageCount - 1) handleSelect(currentPageIndex + 1)
  }, [currentPageIndex, pageCount, handleSelect])

  const autoOrientation = useResolvedPageNavPosition() === 'right' ? 'vertical' : 'horizontal'
  const orientation = forcedOrientation ?? autoOrientation

  // drag-to-reorder 상태 — sourceIdx는 allCanvas 기준 인덱스
  const [dragSourceIdx, setDragSourceIdx] = useState<number | null>(null)
  const [dragOver, setDragOver] = useState<{ idx: number; before: boolean } | null>(null)

  // 「페이지 삭제」(현재 페이지) — SidePanel '페이지' 섹션과 같은 공용 로직(utils/deletePageAction)·확인 모달.
  // 캘린더(고정 캔버스 수)·주문 고정 세션은 숨긴다. 그 밖에 지울 수 없으면 비활성 + 짧은 사유(PageDeleteBarButton).
  const orderFixedPageCount = useIsOrderFixedPageCount()
  const fixedPageCount = productProfile?.pages.kind === 'fixed'
  const currentCanvasId = allCanvas[currentPageIndex]?.id
  const showPageDelete = !fixedPageCount && !orderFixedPageCount && !!currentCanvasId

  // 드래그 가능 조건 — 모바일/터치 + 스프레드 모드 + 메타 미동기화 시 비활성
  // (items.length !== allCanvasLength면 reorderByIndex가 length mismatch로 거절하므로 사전 차단)
  // 사진인화: 항목(metadata.items)이 캔버스 위치(index×stride)에 묶여 있고 digital 은 2i/2i+1 앞·뒤 쌍이라
  // 1장 단위 재정렬이 옵션·매수·sheet-map 짝을 깨뜨린다 → kind 'photo-print' 세트는 순서 변경을 비활성화한다.
  const dragEnabled =
    !TOUCH_ENV &&
    !isSpreadMode &&
    allCanvasLength > 1 &&
    pageCount === allCanvasLength &&
    productProfile?.kind !== 'photo-print'

  if (pageCount === 0) return null

  // meta 없을 때(어디서도 못 받음) — 캔버스 개수만큼 단순 라벨
  const items: PageMeta[] =
    meta.length > 0
      ? meta
      : Array.from({ length: pageCount }, (_, i) => ({
          index: i,
          label: `${i + 1}쪽`,
          isCover: false,
          id: `canvas-${i}`,
        }))

  // drag handler 모음 — 내지(non-cover) 카드에만 부여
  const handleDragStart = (idx: number) => (e: React.DragEvent<HTMLButtonElement>) => {
    if (!dragEnabled) return
    setDragSourceIdx(idx)
    // dataTransfer는 일부 브라우저에서 setData 호출 안 하면 dragstart 자체가 무시됨
    try {
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', String(idx))
    } catch {
      // 무시
    }
  }

  const handleDragOver = (idx: number) => (e: React.DragEvent<HTMLButtonElement>) => {
    if (!dragEnabled || dragSourceIdx === null) return
    if (idx === dragSourceIdx) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    // 포인터 위치로 before/after 결정 (orientation 별로 X 또는 Y 축 사용)
    const rect = e.currentTarget.getBoundingClientRect()
    const before =
      orientation === 'vertical'
        ? e.clientY < rect.top + rect.height / 2
        : e.clientX < rect.left + rect.width / 2
    setDragOver((prev) =>
      prev && prev.idx === idx && prev.before === before ? prev : { idx, before }
    )
  }

  const handleDragLeave = (idx: number) => () => {
    setDragOver((prev) => (prev && prev.idx === idx ? null : prev))
  }

  const handleDrop = (idx: number) => (e: React.DragEvent<HTMLButtonElement>) => {
    if (!dragEnabled || dragSourceIdx === null) return
    e.preventDefault()
    const before =
      orientation === 'vertical'
        ? e.clientY < e.currentTarget.getBoundingClientRect().top + e.currentTarget.getBoundingClientRect().height / 2
        : e.clientX < e.currentTarget.getBoundingClientRect().left + e.currentTarget.getBoundingClientRect().width / 2
    const newIndices = computeInnerReorder(items, dragSourceIdx, idx, before)
    setDragSourceIdx(null)
    setDragOver(null)
    if (!newIndices) return
    reorderByIndex(newIndices)
    showToast('페이지 순서가 변경되었습니다', 'success', 2000)
  }

  const handleDragEnd = () => {
    setDragSourceIdx(null)
    setDragOver(null)
  }

  // 화살표 아이콘 — 가로면 좌/우, 세로면 위/아래
  const PrevIcon = orientation === 'vertical' ? CaretUp : CaretLeft
  const NextIcon = orientation === 'vertical' ? CaretDown : CaretRight

  return (
    <nav
      className={cn(
        'pointer-events-auto bg-editor-panel shrink-0',
        orientation === 'vertical'
          ? 'h-full w-[112px] flex flex-col items-center gap-2 py-2 border-l border-editor-border'
          : 'w-full h-[100px] flex flex-row items-center gap-2 px-3 border-t border-editor-border',
        className
      )}
      aria-label="페이지 네비게이션"
    >
      {/* 이전 버튼 — 터치 타겟 44px+ 보장 */}
      <button
        onClick={handlePrev}
        disabled={currentPageIndex === 0}
        className={cn(
          'flex-shrink-0 flex items-center justify-center rounded-md hover:bg-editor-hover transition-colors',
          'min-w-[44px] min-h-[44px]',
          orientation === 'vertical' ? 'w-11 h-11' : 'w-11 h-11',
          currentPageIndex === 0 && 'opacity-40 cursor-not-allowed'
        )}
        aria-label="이전 페이지"
        title="이전"
      >
        <PrevIcon className="h-4 w-4" />
      </button>

      {/* 카드 리스트 — 가로/세로 모두 같은 PageThumbnail 사용
          표지 그룹과 내지 사이에 시각 구분선 삽입 */}
      <div
        className={cn(
          'flex-1 flex gap-2 overflow-auto scrollbar-hide',
          orientation === 'vertical'
            ? 'flex-col items-center w-full px-1'
            : 'flex-row items-center px-1'
        )}
      >
        {items.map((m, i) => {
          const prev = items[i - 1]
          const showCoverNonCoverDivider = prev && prev.isCover && !m.isCover
          return (
            <Fragment key={m.id}>
              {showCoverNonCoverDivider && (
                <span
                  aria-hidden
                  className={cn(
                    'flex-shrink-0 bg-editor-border',
                    orientation === 'vertical'
                      ? 'h-px w-12 my-1'
                      : 'w-px h-12 mx-1'
                  )}
                />
              )}
              <PageThumbnail
                canvas={allCanvas[m.index]}
                label={m.label}
                active={m.index === currentPageIndex}
                isCover={m.isCover}
                onClick={() => handleSelect(m.index)}
                orientation={orientation}
                draggable={dragEnabled && !m.isCover}
                onDragStart={!m.isCover ? handleDragStart(m.index) : undefined}
                onDragOver={!m.isCover ? handleDragOver(m.index) : undefined}
                onDragLeave={!m.isCover ? handleDragLeave(m.index) : undefined}
                onDrop={!m.isCover ? handleDrop(m.index) : undefined}
                onDragEnd={!m.isCover ? handleDragEnd : undefined}
                isDragSource={dragSourceIdx === m.index}
                insertHint={
                  dragOver && dragOver.idx === m.index ? (dragOver.before ? 'before' : 'after') : null
                }
              />
            </Fragment>
          )
        })}
      </div>

      {/* 다음 버튼 — 터치 타겟 44px+ 보장 */}
      <button
        onClick={handleNext}
        disabled={currentPageIndex >= pageCount - 1}
        className={cn(
          'flex-shrink-0 flex items-center justify-center rounded-md hover:bg-editor-hover transition-colors',
          'min-w-[44px] min-h-[44px]',
          orientation === 'vertical' ? 'w-11 h-11' : 'w-11 h-11',
          currentPageIndex >= pageCount - 1 && 'opacity-40 cursor-not-allowed'
        )}
        aria-label="다음 페이지"
        title="다음"
      >
        <NextIcon className="h-4 w-4" />
      </button>

      {/* 페이지 삭제 — 현재 페이지(데스크톱 세로 막대·휴대폰 하단 막대 모두 표시) */}
      {showPageDelete && (
        <PageDeleteBarButton targetId={currentCanvasId} mode="canvas" orientation={orientation} idPrefix="book-nav-page-delete" />
      )}
    </nav>
  )
})

export { computeInnerReorder } from '@/utils/innerPageReorder'
