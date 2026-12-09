/**
 * 페이지 삭제 정책 — 「주문 고정」 세션 판정과 스토어 차단(2026-12-09).
 *  - 사진인화: 주문 총 매수(orderTotalCopies)가 있으면 주문 고정.
 *  - 그 밖의 세트: 호스트 쪽수 단일 값(hostPageCountFixed = pageCountMin === pageCountMax).
 *  - 주문 고정이면 canDeletePage=false, useEditorStore/useAppStore deletePage 모두 no-op.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import type { EditPage, ProductProfile } from '@storige/types'
import { TemplateType } from '@storige/types'
import { isOrderFixedPageCount, resolveOrderFixedPageCount } from './pageDeletePolicy'
import { isHostPageCountFixed } from './hostPageLimits'
import { useEditorStore } from '@/stores/useEditorStore'
import { useAppStore } from '@/stores/useAppStore'
import { usePhotoPrintStore } from '@/stores/usePhotoPrintStore'
import { useSettingsStore } from '@/stores/useSettingsStore'

const photoProfile: ProductProfile = {
  version: 1,
  kind: 'photo-print',
  editorType: 'photo_chem',
  pages: { kind: 'range', min: 1, max: 200, labelRule: 'photo' },
  sheet: { faces: 1, canvasLayout: 'canvas-per-sheet', binding: 'none', backRotation: 0, duplexFlip: 'short-edge' },
  photoPrint: {
    process: 'chemical',
    composition: 'per-photo-free-back',
    sizes: [{ code: 'mini', widthMm: 54, heightMm: 86, minDpi: 250 }],
    options: { border: ['none'], fit: ['paper-full'], finish: ['glossy'], brightnessFix: false, dateOverlay: false, grayscale: false },
    copies: { min: 1, max: 99 },
    upload: { maxPhotos: 200, maxMb: 25 },
  },
  output: { mode: 'single-pdf' },
}

const pageOf = (id: string, i: number): EditPage =>
  ({ id, templateType: TemplateType.PAGE, sortOrder: i, deleteable: true, required: false }) as unknown as EditPage

function seedPages(count: number) {
  useEditorStore.setState({
    pages: Array.from({ length: count }, (_, i) => pageOf(`p${i}`, i)),
    pageCountRange: [1, 100],
    pageStep: null,
  })
}

afterEach(() => {
  useEditorStore.setState({ pages: [], hostPageCountFixed: false, pageCountRange: [1, 100], pageStep: null })
  useSettingsStore.getState().setProductProfile(null)
  usePhotoPrintStore.getState().reset()
  useAppStore.setState({ allCanvas: [], allEditors: [] } as never)
})

describe('resolveOrderFixedPageCount', () => {
  it('사진인화는 주문 총 매수만, 그 밖은 호스트 쪽수 고정만 본다', () => {
    expect(resolveOrderFixedPageCount({ productKind: 'photo-print', orderTotalCopies: 10, hostPageCountFixed: false })).toBe(true)
    expect(resolveOrderFixedPageCount({ productKind: 'photo-print', orderTotalCopies: null, hostPageCountFixed: true })).toBe(false)
    expect(resolveOrderFixedPageCount({ productKind: undefined, orderTotalCopies: 10, hostPageCountFixed: false })).toBe(false)
    expect(resolveOrderFixedPageCount({ productKind: undefined, orderTotalCopies: null, hostPageCountFixed: true })).toBe(true)
    expect(resolveOrderFixedPageCount({ productKind: 'calendar', orderTotalCopies: null, hostPageCountFixed: undefined })).toBe(false)
  })

  it('isHostPageCountFixed: min === max 둘 다 있을 때만', () => {
    expect(isHostPageCountFixed({ pageCountMin: 24, pageCountMax: 24 })).toBe(true)
    expect(isHostPageCountFixed({ pageCountMin: 24, pageCountMax: 48 })).toBe(false)
    expect(isHostPageCountFixed({ pageCountMin: 24 })).toBe(false)
    expect(isHostPageCountFixed({ pageCountMax: 24 })).toBe(false)
    expect(isHostPageCountFixed(undefined)).toBe(false)
  })
})

describe('주문 고정 — 스토어 차단', () => {
  it('사진인화 + 주문 총 매수: canDeletePage false, 매수 해제 시 다시 true', () => {
    seedPages(4)
    useSettingsStore.getState().setProductProfile(photoProfile)
    usePhotoPrintStore.getState().setFromProfile(photoProfile)
    expect(useEditorStore.getState().canDeletePage('p1')).toBe(true)
    usePhotoPrintStore.getState().setOrderTotalCopies(10)
    expect(isOrderFixedPageCount()).toBe(true)
    expect(useEditorStore.getState().canDeletePage('p1')).toBe(false)
    usePhotoPrintStore.getState().setOrderTotalCopies(undefined)
    expect(useEditorStore.getState().canDeletePage('p1')).toBe(true)
  })

  it('비사진인화 + 호스트 쪽수 단일 값(min==max): canDeletePage false, deletePage no-op', () => {
    seedPages(4)
    useEditorStore.setState({ hostPageCountFixed: true })
    expect(isOrderFixedPageCount()).toBe(true)
    expect(useEditorStore.getState().canDeletePage('p1')).toBe(false)
    useEditorStore.getState().deletePage('p1')
    expect(useEditorStore.getState().pages.map((p) => p.id)).toEqual(['p0', 'p1', 'p2', 'p3'])
  })

  it('주문 고정이면 useAppStore.deletePage(캔버스 경로)도 캔버스를 건드리지 않는다', () => {
    const clear = vi.fn()
    const allCanvas = ['c0', 'c1'].map((id) => ({ id, clear, dispose: vi.fn() }))
    useAppStore.setState({ allCanvas, allEditors: [{}, {}] } as never)
    useEditorStore.setState({ hostPageCountFixed: true })
    useAppStore.getState().deletePage('c1')
    expect(useAppStore.getState().allCanvas).toHaveLength(2)
    expect(clear).not.toHaveBeenCalled()
  })

  it('주문 고정이면 canAddMorePages(UI 추가 게이트) false, 해제하면 종전 값', () => {
    seedPages(4)
    useEditorStore.setState({ canAddPage: true })
    expect(useEditorStore.getState().canAddMorePages()).toBe(true)
    useEditorStore.setState({ hostPageCountFixed: true })
    expect(useEditorStore.getState().canAddMorePages()).toBe(false)
    useEditorStore.setState({ hostPageCountFixed: false })
    useSettingsStore.getState().setProductProfile(photoProfile)
    usePhotoPrintStore.getState().setFromProfile(photoProfile)
    usePhotoPrintStore.getState().setOrderTotalCopies(5)
    expect(useEditorStore.getState().canAddMorePages()).toBe(false)
  })

  it('호스트 고정이 아니면 종전대로 삭제된다', () => {
    seedPages(4)
    expect(useEditorStore.getState().canDeletePage('p1')).toBe(true)
    useEditorStore.getState().deletePage('p1')
    expect(useEditorStore.getState().pages.map((p) => p.id)).toEqual(['p0', 'p2', 'p3'])
  })
})
