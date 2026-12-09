// @vitest-environment happy-dom
//
// SpreadPagePanel(표지 있는 책·펼침면 포토북의 휴대폰 하단 막대) 「페이지 삭제」·주문 고정(2026-12-10 오너 결정)
//  - 현재 펼침면/페이지를 공용 스프레드 경로(utils/deletePageAction.planSpreadPageDelete)로 지운다: 확인 모달 → 삭제.
//  - 지울 수 없으면 비활성(aria-disabled) + 짧은 사유. 표지(필수)도 비활성.
//  - 주문 고정(호스트 쪽수 단일 값)이면 「페이지 삭제」·페이지 추가 버튼을 숨기고 스토어 게이트도 false.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { TemplateType } from '@storige/types'

const showToast = vi.fn()
vi.mock('@/stores/useToastStore', () => ({ showToast: (...a: unknown[]) => showToast(...a) }))
vi.mock('./PageStepWarning', () => ({ PageStepWarning: () => null }))

import { SpreadPagePanel } from './SpreadPagePanel'
import { PagePanel } from './PagePanel'
import { useAppStore } from '@/stores/useAppStore'
import { useEditorStore } from '@/stores/useEditorStore'

const deletePageMock = vi.fn()
const addPageMock = vi.fn(async () => {})

function wire(opts: { innerCount: number; current: number; minPages?: number; pageStep?: number | null; hostPageCountFixed?: boolean }) {
  const total = opts.innerCount + 1
  const allCanvas = Array.from({ length: total }, (_, i) => ({ id: `c${i}` }))
  act(() => {
    useAppStore.setState({
      allCanvas,
      screenshots: [],
      setPage: vi.fn(),
      addPage: addPageMock,
      deletePage: deletePageMock,
    } as never)
    useEditorStore.setState({
      pages: allCanvas.map((c, i) => ({
        id: `p${i}`,
        templateId: 't',
        templateType: i === 0 ? TemplateType.SPREAD : TemplateType.PAGE,
        sortOrder: i,
        canvasData: { width: 100, height: 100 },
        required: i === 0,
        deleteable: i !== 0,
      })),
      currentPageIndex: opts.current,
      canAddPage: true,
      pageCountRange: [opts.minPages ?? 1, 100],
      bindingType: null,
      hostPageLimitSides: { min: false, max: false },
      hostPageCountFixed: opts.hostPageCountFixed ?? false,
      pagesPerCanvas: 1,
      pageStep: opts.pageStep ?? null,
      pageStepBasis: { isSpreadMode: true, regionScope: null },
    } as never)
  })
  render(
    <MemoryRouter>
      <SpreadPagePanel orientation="horizontal" />
    </MemoryRouter>,
  )
}

const deleteAction = () => screen.queryByTestId('spread-nav-page-delete')
const addButton = () => screen.queryByTitle('내지 페이지 추가')
const dialog = () => screen.queryByRole('alertdialog', { name: '페이지 삭제' })

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
  act(() => {
    useAppStore.setState({ allCanvas: [], screenshots: [] } as never)
    useEditorStore.setState({
      pages: [],
      currentPageIndex: 0,
      pageCountRange: [1, 100],
      pageStep: null,
      hostPageCountFixed: false,
      pageStepBasis: { isSpreadMode: false, regionScope: null },
    } as never)
  })
})

describe('SpreadPagePanel — 하단 막대 「페이지 삭제」', () => {
  it('현재 내지: 「페이지 삭제」 → 확인 모달(공용 문구) → 그 페이지 캔버스 삭제', () => {
    wire({ innerCount: 4, current: 2 })
    const btn = deleteAction() as HTMLElement
    expect(btn.textContent).toContain('페이지 삭제')
    expect(btn.getAttribute('aria-disabled')).toBeNull()
    fireEvent.click(btn)
    expect(deletePageMock).not.toHaveBeenCalled()
    expect(dialog()?.textContent).toContain('이 페이지를 삭제합니다. 페이지 안의 사진·글자도 함께 지워집니다.')
    fireEvent.click(within(dialog() as HTMLElement).getByRole('button', { name: '삭제' }))
    expect(deletePageMock.mock.calls.map((c) => c[0])).toEqual(['c2'])
    expect(dialog()).toBeNull()
  })

  it('pageStep=2: 인접 묶음 안내 → 대상+뒤 인접 삭제', () => {
    wire({ innerCount: 4, current: 1, pageStep: 2 })
    fireEvent.click(deleteAction() as HTMLElement)
    expect(dialog()?.textContent).toContain('내지 2페이지 단위 상품이라 이 페이지를 포함해 2페이지를 삭제합니다.')
    fireEvent.click(within(dialog() as HTMLElement).getByRole('button', { name: '삭제' }))
    expect(deletePageMock.mock.calls.map((c) => c[0])).toEqual(['c1', 'c2'])
  })

  it('최소 쪽수: 비활성 + 사유, 탭하면 사유 토스트만(모달·삭제 없음)', () => {
    wire({ innerCount: 3, current: 1, minPages: 3 })
    const btn = deleteAction() as HTMLElement
    expect(btn.getAttribute('aria-disabled')).toBe('true')
    expect(btn.getAttribute('title')).toBe('최소 페이지 수라 삭제할 수 없습니다')
    fireEvent.click(btn)
    expect(dialog()).toBeNull()
    expect(deletePageMock).not.toHaveBeenCalled()
    expect(showToast).toHaveBeenCalledWith('최소 페이지 수라 삭제할 수 없습니다', 'info', 2500)
  })

  it('표지 펼침면(필수): 비활성 + "필수 페이지입니다"', () => {
    wire({ innerCount: 3, current: 0 })
    const btn = deleteAction() as HTMLElement
    expect(btn.getAttribute('aria-disabled')).toBe('true')
    expect(btn.getAttribute('title')).toBe('필수 페이지입니다')
  })
})

describe('SpreadPagePanel — 주문 고정(호스트 쪽수 단일 값)', () => {
  it('「페이지 삭제」·페이지 추가 버튼 숨김 + 스토어 게이트 false', () => {
    wire({ innerCount: 4, current: 2, hostPageCountFixed: true })
    expect(deleteAction()).toBeNull()
    expect(addButton()).toBeNull()
    expect(useEditorStore.getState().canAddMorePages()).toBe(false)
    expect(useEditorStore.getState().canDeletePage('p2')).toBe(false)
  })

  it('일반 세션 회귀: 추가 버튼 노출 → 1장 추가', async () => {
    wire({ innerCount: 4, current: 2 })
    expect(useEditorStore.getState().canAddMorePages()).toBe(true)
    await act(async () => {
      fireEvent.click(addButton() as HTMLElement)
    })
    expect(addPageMock).toHaveBeenCalledTimes(1)
  })
})

describe('PagePanel — 주문 고정이면 페이지 추가 숨김', () => {
  it('hostPageCountFixed: 추가 버튼 없음 / 일반: 있음', () => {
    act(() => {
      useEditorStore.setState({ pages: [], hostPageCountFixed: true } as never)
    })
    const { unmount } = render(<PagePanel />)
    expect(screen.queryByTitle('페이지 추가')).toBeNull()
    unmount()
    act(() => {
      useEditorStore.setState({ hostPageCountFixed: false } as never)
    })
    render(<PagePanel />)
    expect(screen.queryByTitle('페이지 추가')).not.toBeNull()
  })
})
