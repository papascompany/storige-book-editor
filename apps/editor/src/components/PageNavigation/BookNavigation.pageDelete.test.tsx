// @vitest-environment happy-dom
//
// BookNavigation 하단 바 「페이지 삭제」(2026-12-09, 오너 승인 UX)
//  - 현재 페이지를 SidePanel 과 같은 공용 로직(utils/deletePageAction)으로 지운다: 확인 모달 → 삭제.
//    사진인화는 사진 단위(stride) + removeItem + 동기화, pageStep 은 인접 묶음.
//  - 지울 수 없으면 비활성(aria-disabled) + 짧은 사유(title·sr-only), 탭하면 사유 토스트·삭제 없음.
//  - 주문 고정(사진인화 주문 총 매수 / 호스트 쪽수 단일 값)·캘린더(고정 캔버스 수)는 버튼 자체를 숨긴다.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ProductProfile } from '@storige/types'

const syncPhotoPrintItemsWithCanvases = vi.fn(() => [])
const showToast = vi.fn()
vi.mock('./PageThumbnail', () => ({
  PageThumbnail: (p: { label: string }) => <span data-testid="thumb">{p.label}</span>,
}))
vi.mock('@/api', () => ({ templateSetsApi: { getTemplateSetWithTemplates: vi.fn(async () => ({ templateDetails: [] })) } }))
vi.mock('@/hooks/useResolvedPageNavPosition', () => ({ useResolvedPageNavPosition: () => 'bottom' as const }))
vi.mock('@/stores/useToastStore', () => ({ showToast: (...a: unknown[]) => showToast(...a) }))
vi.mock('@/utils/photoPrintRehydrateAll', () => ({ syncPhotoPrintItemsWithCanvases: () => syncPhotoPrintItemsWithCanvases() }))

import { BookNavigation } from './BookNavigation'
import { useAppStore } from '@/stores/useAppStore'
import { useEditorStore } from '@/stores/useEditorStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { usePhotoPrintStore } from '@/stores/usePhotoPrintStore'
import { DEFAULT_PAGE_STEP_BASIS } from '@/utils/pageStep'

const digitalProfile: ProductProfile = {
  version: 1,
  kind: 'photo-print',
  editorType: 'photo_digital_free',
  pages: { kind: 'range', min: 2, max: 40, step: 2, labelRule: 'photo' },
  sheet: { faces: 2, canvasLayout: 'canvas-pair', binding: 'none', pairing: 'same-sheet', backRotation: 0, duplexFlip: 'short-edge' },
  photoPrint: {
    process: 'digital',
    composition: 'per-photo-free-back',
    sizes: [{ code: '4x6', widthMm: 102, heightMm: 152, minDpi: 200 }],
    options: { border: ['none'], fit: ['paper-full'], finish: ['matte'], brightnessFix: false, dateOverlay: false, grayscale: false },
    copies: { min: 1, max: 99 },
    upload: { maxPhotos: 20, maxMb: 25 },
  },
  output: { mode: 'sheet-map', sheetFiles: 'per-sheet' },
}

const calendarProfile = {
  version: 1,
  kind: 'calendar',
  pages: { kind: 'fixed', count: 4, labelRule: 'calendar' },
} as unknown as ProductProfile

const deletePageMock = vi.fn()

function wire(opts: {
  canvasCount: number
  current: number
  profile?: ProductProfile | null
  pageStep?: number | null
  min?: number
  requiredIndex?: number
  orderTotalCopies?: number
  hostPageCountFixed?: boolean
}) {
  const allCanvas = Array.from({ length: opts.canvasCount }, (_, i) => ({ id: `c${i}`, on: vi.fn(), off: vi.fn(), getObjects: () => [] }))
  act(() => {
    useAppStore.setState({ allCanvas, isSpreadMode: false, setPage: vi.fn(), deletePage: deletePageMock } as never)
    useEditorStore.setState({
      pages: allCanvas.map((c, i) => ({
        id: c.id,
        templateType: 'page',
        sortOrder: i,
        deleteable: i !== opts.requiredIndex,
        required: i === opts.requiredIndex,
      })),
      currentPageIndex: opts.current,
      goToPage: vi.fn(),
      pageStep: opts.pageStep ?? null,
      pageStepBasis: DEFAULT_PAGE_STEP_BASIS,
      hostPageCountFixed: opts.hostPageCountFixed ?? false,
    } as never)
    useSettingsStore.getState().setProductProfile(opts.profile ?? null)
    useSettingsStore.setState((s) => ({
      currentSettings: { ...s.currentSettings, page: { count: opts.canvasCount, min: opts.min ?? 1, max: 99, interval: 1 } },
    }))
    if (opts.profile?.kind === 'photo-print') {
      const store = usePhotoPrintStore.getState()
      store.setFromProfile(opts.profile)
      store.syncWithCanvasCount(opts.canvasCount)
      store.setCopies(0, 5)
      store.setCopies(1, 2)
      store.setCopies(2, 4)
      if (opts.orderTotalCopies !== undefined) store.setOrderTotalCopies(opts.orderTotalCopies)
    }
  })
  render(
    <MemoryRouter>
      <BookNavigation orientation="horizontal" />
    </MemoryRouter>,
  )
}

const deleteAction = () => screen.queryByTestId('book-nav-page-delete')
const dialog = () => screen.queryByRole('alertdialog', { name: '페이지 삭제' })
const confirm = () => fireEvent.click(within(dialog() as HTMLElement).getByRole('button', { name: '삭제' }))

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
  act(() => {
    useAppStore.setState({ allCanvas: [], isSpreadMode: false } as never)
    useEditorStore.setState({ pages: [], currentPageIndex: 0, pageStep: null, hostPageCountFixed: false } as never)
    useSettingsStore.getState().setProductProfile(null)
    usePhotoPrintStore.getState().reset()
  })
})

describe('BookNavigation — 하단 바 「페이지 삭제」', () => {
  it('일반 세션: 「페이지 삭제」 → 확인 모달(공용 문구) → 현재 페이지 삭제', () => {
    wire({ canvasCount: 4, current: 1 })
    const btn = deleteAction() as HTMLElement
    expect(btn.textContent).toContain('페이지 삭제')
    expect(btn.getAttribute('aria-disabled')).toBeNull()
    fireEvent.click(btn)
    expect(deletePageMock).not.toHaveBeenCalled() // 확인 전에는 지우지 않는다
    expect(dialog()?.textContent).toContain('이 페이지를 삭제합니다. 페이지 안의 사진·글자도 함께 지워집니다.')
    confirm()
    expect(deletePageMock.mock.calls.map((c) => c[0])).toEqual(['c1'])
    expect(dialog()).toBeNull()
  })

  it('취소하면 지우지 않는다', () => {
    wire({ canvasCount: 4, current: 1 })
    fireEvent.click(deleteAction() as HTMLElement)
    fireEvent.click(within(dialog() as HTMLElement).getByRole('button', { name: '취소' }))
    expect(dialog()).toBeNull()
    expect(deletePageMock).not.toHaveBeenCalled()
  })

  it('pageStep=2, 6장 중 3번째: 단위 안내 문구 → 대상+뒤 인접 묶음 삭제(SidePanel 과 같은 결과)', () => {
    wire({ canvasCount: 6, current: 2, pageStep: 2 })
    fireEvent.click(deleteAction() as HTMLElement)
    expect(dialog()?.textContent).toContain('2페이지 단위 상품이라 이 페이지를 포함해 2페이지를 삭제합니다.')
    confirm()
    expect(deletePageMock.mock.calls.map((c) => c[0])).toEqual(['c2', 'c3'])
  })

  it('사진인화(주문 총 매수 없음) digital: 현재 c3(사진 2 뒤) → 사진 2 [c2, c3] + 항목 B 제거 + 동기화', () => {
    wire({ canvasCount: 6, current: 3, profile: digitalProfile, pageStep: 2, min: 2 })
    fireEvent.click(deleteAction() as HTMLElement)
    expect(dialog()?.textContent).toContain('사진 2(앞/뒤)을(를) 삭제합니다.')
    confirm()
    expect(deletePageMock.mock.calls.map((c) => c[0])).toEqual(['c2', 'c3'])
    expect(usePhotoPrintStore.getState().items.map((i) => i.copies)).toEqual([5, 4])
    expect(syncPhotoPrintItemsWithCanvases).toHaveBeenCalledTimes(1)
    expect(showToast).toHaveBeenCalledWith('사진 2(앞/뒤)이 삭제되었습니다.', 'info', 2500)
  })

  it('최소 페이지 수: 비활성 + 사유, 탭하면 사유 토스트만(모달·삭제 없음)', () => {
    wire({ canvasCount: 2, current: 1, min: 2 })
    const btn = deleteAction() as HTMLElement
    expect(btn.getAttribute('aria-disabled')).toBe('true')
    expect(btn.getAttribute('title')).toBe('최소 페이지 수라 삭제할 수 없습니다')
    expect(btn.textContent).toContain('최소 페이지 수라 삭제할 수 없습니다') // sr-only 사유(aria-describedby)
    fireEvent.click(btn)
    expect(dialog()).toBeNull()
    expect(deletePageMock).not.toHaveBeenCalled()
    expect(showToast).toHaveBeenCalledWith('최소 페이지 수라 삭제할 수 없습니다', 'info', 2500)
  })

  it('필수 페이지: 비활성 + "필수 페이지입니다"', () => {
    wire({ canvasCount: 4, current: 0, requiredIndex: 0 })
    const btn = deleteAction() as HTMLElement
    expect(btn.getAttribute('aria-disabled')).toBe('true')
    expect(btn.getAttribute('title')).toBe('필수 페이지입니다')
  })

  it('사진인화 + 주문 총 매수(주문 고정): 「페이지 삭제」 숨김', () => {
    wire({ canvasCount: 6, current: 3, profile: digitalProfile, pageStep: 2, min: 2, orderTotalCopies: 11 })
    expect(screen.getAllByTestId('thumb')).toHaveLength(6)
    expect(deleteAction()).toBeNull()
  })

  it('비사진인화 + 호스트 쪽수 단일 값(주문 고정): 「페이지 삭제」 숨김', () => {
    wire({ canvasCount: 4, current: 1, hostPageCountFixed: true })
    expect(deleteAction()).toBeNull()
  })

  it('캘린더(고정 캔버스 수): 종전대로 삭제 없음', () => {
    wire({ canvasCount: 4, current: 1, profile: calendarProfile })
    expect(screen.getAllByTestId('thumb')).toHaveLength(4)
    expect(deleteAction()).toBeNull()
  })
})
