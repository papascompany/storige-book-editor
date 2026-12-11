// 사진인화 사진틀(__keepFrame) 삭제 확인(2026-12-09) — 사진만 지운다는 문구, 빈 틀은 창을 띄우지 않음.
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useAppStore } from './useAppStore'

type Obj = { id: string; extensionType?: string; parentLayerId?: string; __keepFrame?: boolean }

function wire(selection: Obj[], objects: Obj[]) {
  useAppStore.setState({
    canvas: { getActiveObjects: () => selection, getObjects: () => objects },
    activeSelection: [],
    deleteConfirmOpen: false,
    deleteConfirmCount: 0,
    deleteConfirmPhotoOnly: false,
  } as never)
}

describe('requestDeleteSelection — 사진인화 사진틀', () => {
  beforeEach(() => useAppStore.setState({ deleteConfirmOpen: false } as never))

  it('채워진 사진틀만 고르면 「사진 삭제」 확인 창', () => {
    const frame = { id: 'f1', extensionType: 'frame', __keepFrame: true }
    wire([frame], [frame, { id: 'img', extensionType: 'fillImage', parentLayerId: 'f1' }])
    useAppStore.getState().requestDeleteSelection()
    expect(useAppStore.getState().deleteConfirmOpen).toBe(true)
    expect(useAppStore.getState().deleteConfirmPhotoOnly).toBe(true)
  })

  it('빈 사진틀만 고르면 창을 띄우지 않는다(지울 것이 없음)', () => {
    const frame = { id: 'f1', extensionType: 'frame', __keepFrame: true }
    wire([frame], [frame])
    useAppStore.getState().requestDeleteSelection()
    expect(useAppStore.getState().deleteConfirmOpen).toBe(false)
  })

  it('일반 객체는 종전대로 「객체 삭제」', () => {
    const obj = { id: 'r1', extensionType: 'shape' }
    wire([obj], [obj])
    useAppStore.getState().requestDeleteSelection()
    expect(useAppStore.getState().deleteConfirmOpen).toBe(true)
    expect(useAppStore.getState().deleteConfirmPhotoOnly).toBe(false)
  })
})

describe('confirmDeleteSelection — 확인 창을 연 시점의 대상(2026-12-10)', () => {
  it('창이 열린 사이 캔버스 선택이 풀렸으면 고정해 둔 대상을 명시해 지운다', () => {
    const frame = { id: 'f1', extensionType: 'frame', __keepFrame: true }
    const objects = [frame, { id: 'img', extensionType: 'fillImage', parentLayerId: 'f1' }]
    let active: unknown[] = [frame]
    const del = vi.fn()
    useAppStore.setState({
      canvas: {
        getActiveObjects: () => active,
        getObjects: () => objects,
        discardActiveObject: vi.fn(),
        requestRenderAll: vi.fn(),
      },
      activeSelection: [],
      getPlugin: (n: string) => (n === 'ObjectPlugin' ? { del } : undefined),
      updateObjects: vi.fn(),
    } as never)
    useAppStore.getState().requestDeleteSelection()
    active = [] // LockPlugin 등이 선택을 해제한 상황
    useAppStore.getState().confirmDeleteSelection()
    expect(del).toHaveBeenCalledWith(frame)
    expect(useAppStore.getState().deleteConfirmTargets).toEqual([])
  })

  it('선택이 그대로면 종전대로 무인자 del()', () => {
    const obj = { id: 'r1', extensionType: 'shape' }
    const del = vi.fn()
    useAppStore.setState({
      canvas: { getActiveObjects: () => [obj], getObjects: () => [obj], discardActiveObject: vi.fn(), requestRenderAll: vi.fn() },
      activeSelection: [],
      getPlugin: (n: string) => (n === 'ObjectPlugin' ? { del } : undefined),
      updateObjects: vi.fn(),
    } as never)
    useAppStore.getState().requestDeleteSelection()
    useAppStore.getState().confirmDeleteSelection()
    expect(del).toHaveBeenCalledWith()
  })
})
