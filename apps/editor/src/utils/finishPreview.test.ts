import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { capturePreviewPage, confirmFinishPreview, PREVIEW_TARGET_WIDTH } from './finishPreview'
import { useAppStore } from '@/stores/useAppStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useFinishPreviewStore } from '@/stores/useFinishPreviewStore'
import { useEditorStore } from '@/stores/useEditorStore'

function fakeCanvas(width = 720, height = 540) {
  const ws = { id: 'workspace', getBoundingRect: () => ({ left: 10, top: 20, width, height }) }
  return { getObjects: () => [ws], toDataURL: vi.fn(() => 'data:image/png;base64,AAA') }
}

describe('capturePreviewPage', () => {
  it('판형 영역만 목표 폭 이하 PNG 로', () => {
    const c = fakeCanvas()
    const page = capturePreviewPage(c as never, '표지')
    expect(page).toEqual({ url: 'data:image/png;base64,AAA', label: '표지', aspect: 720 / 540 })
    expect(c.toDataURL).toHaveBeenCalledWith(
      expect.objectContaining({ format: 'png', left: 10, top: 20, width: 720, height: 540, multiplier: PREVIEW_TARGET_WIDTH / 720 }),
    )
  })

  it('작은 페이지는 키우지 않는다(multiplier 1)', () => {
    const c = fakeCanvas(200, 100)
    capturePreviewPage(c as never, 'p')
    expect(c.toDataURL).toHaveBeenCalledWith(expect.objectContaining({ multiplier: 1 }))
  })

  it('캡처 실패는 url null', () => {
    const c = fakeCanvas()
    c.toDataURL.mockImplementation(() => {
      throw new Error('tainted')
    })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(capturePreviewPage(c as never, 'p').url).toBeNull()
  })
})

describe('confirmFinishPreview', () => {
  beforeEach(() => {
    useSettingsStore.setState((s) => ({ currentSettings: { ...s.currentSettings, editMode: false }, productProfile: null }) as never)
    useEditorStore.setState({ pages: [{ id: 'a', templateType: 'page' }, { id: 'b', templateType: 'page' }] } as never)
    useAppStore.setState({ allCanvas: [fakeCanvas(), fakeCanvas()], canvas: null } as never)
  })
  afterEach(() => {
    useFinishPreviewStore.getState().resolve(false)
    useAppStore.setState({ allCanvas: [], canvas: null } as never)
    vi.restoreAllMocks()
  })

  it('모든 페이지를 모달에 싣고, 「이대로 완료」면 true', async () => {
    const p = confirmFinishPreview()
    await vi.waitFor(() => expect(useFinishPreviewStore.getState().preparing).toBe(false))
    const pages = useFinishPreviewStore.getState().pages
    expect(pages.map((x) => x.label)).toEqual(['1쪽', '2쪽'])
    useFinishPreviewStore.getState().resolve(true)
    await expect(p).resolves.toBe(true)
    expect(useFinishPreviewStore.getState().open).toBe(false)
  })

  it('「돌아가기」면 false', async () => {
    const p = confirmFinishPreview()
    await vi.waitFor(() => expect(useFinishPreviewStore.getState().preparing).toBe(false))
    useFinishPreviewStore.getState().resolve(false)
    await expect(p).resolves.toBe(false)
  })

  it('관리자(editMode)는 모달 없이 통과', async () => {
    useSettingsStore.setState((s) => ({ currentSettings: { ...s.currentSettings, editMode: true } }) as never)
    await expect(confirmFinishPreview()).resolves.toBe(true)
    expect(useFinishPreviewStore.getState().open).toBe(false)
  })
})
