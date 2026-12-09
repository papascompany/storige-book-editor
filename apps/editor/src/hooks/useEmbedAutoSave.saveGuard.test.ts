import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'

// canvas-core 스텁 — 실제 모듈은 paper.js 2D 컨텍스트를 요구해 happy-dom 에서 로드 불가.
// (useEmbedAutoSave.restore.test.ts 와 동일 패턴)
const { loadFromJSON } = vi.hoisted(() => ({ loadFromJSON: vi.fn(async () => {}) }))
vi.mock('@storige/canvas-core', () => {
  class Stub {}
  return {
    default: Stub, // Editor
    core: { loadFromJSON, extendFabricOption: ['id', 'name'] },
    PluginBase: Stub,
    PointerShiftGuardPlugin: Stub,
    WorkspacePlugin: Stub,
    RenderOptimizer: Stub,
    SelectionType: {},
    createFabricCanvas: vi.fn(),
    configureFabricDefaults: vi.fn(),
  }
})

// useAppStore 셀렉터 스텁 (restore.test 와 동일 패턴 — 주석 참조)
const { appState } = vi.hoisted(() => ({
  appState: {
    canvas: null as any,
    allCanvas: [] as any[],
    allEditors: [] as any[],
    addInnerPage: (async () => {}) as () => Promise<void>,
  },
}))
vi.mock('@/stores/useAppStore', () => {
  const useAppStore = (selector: (s: typeof appState) => unknown) => selector(appState)
  ;(useAppStore as any).getState = () => appState
  ;(useAppStore as any).setState = (patch: Partial<typeof appState>) =>
    Object.assign(appState, patch)
  return { useAppStore }
})

// 서버 저장 API 스텁 — 덮어쓰기 가드는 저장을 차단하지 않고 표면화만 해야 한다.
const { updateMock, updateGuestMock } = vi.hoisted(() => ({
  updateMock: vi.fn(),
  updateGuestMock: vi.fn(),
}))
vi.mock('@/api/edit-sessions', () => ({
  editSessionsApi: { update: updateMock, updateGuest: updateGuestMock },
}))

// Sentry 스텁 — captureMessage 발화 검증용
const { captureMessage } = vi.hoisted(() => ({ captureMessage: vi.fn() }))
vi.mock('@/lib/sentry', () => ({
  Sentry: { captureMessage },
  initSentry: () => false,
}))

import { useEmbedAutoSave, AUTH_EXPIRED_SAVE_MESSAGE } from './useEmbedAutoSave'
import { useSaveStore } from '@/stores/useSaveStore'
import { __resetAutosaveSuspendForTest, runWithAutosaveSuspended } from '@/utils/autosaveSuspend'

const SESSION_ID = 'sess-guard'
const LOCAL_BACKUP_KEY = 'storige_embed_session_backup'

function fakeCanvas(id: string) {
  return {
    id,
    toJSON: () => ({ id, objects: [] }),
    on: vi.fn(),
    off: vi.fn(),
    getObjects: () => [],
    requestRenderAll: vi.fn(),
  } as any
}

function setCanvases(list: any[]) {
  appState.allCanvas = list
  appState.canvas = list[list.length - 1] ?? null
}

function renderGuardHook(currentSession: any = null) {
  return renderHook(() =>
    useEmbedAutoSave({
      sessionId: SESSION_ID,
      currentSession,
    }),
  )
}

describe('useEmbedAutoSave — canvasData 축소 저장 가드 (경고 표면화, 차단 아님)', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    localStorage.clear()
    loadFromJSON.mockClear()
    updateMock.mockReset()
    updateMock.mockResolvedValue({ id: SESSION_ID, updatedAt: new Date().toISOString() })
    updateGuestMock.mockReset()
    captureMessage.mockClear()
    useSaveStore.getState().reset()
    setCanvases([])
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    warnSpy.mockRestore()
  })

  const shrinkWarnCalls = () =>
    warnSpy.mock.calls.filter((c) => String(c[0]).includes('페이지 수 감소 감지'))

  it('세션 로드 기준선(canvasData 배열)보다 짧게 저장하면 — 삭제 액션 없이 — 경고 + Sentry, 저장은 수행', async () => {
    // 재현 대상: 서버 canvas_data 17장 → 재진입 시드 반감으로 9장 직렬화.
    // 여기서는 3장 기준선 → 2장 저장으로 축소 재현. allCanvas 는 한 번도 줄지 않는다
    // (절단은 직렬화 길이만 짧아진다) → 사용자 삭제 관찰 플래그가 서지 않아 경고 대상.
    setCanvases([fakeCanvas('c0'), fakeCanvas('c1')])
    const { result } = renderGuardHook({
      id: SESSION_ID,
      canvasData: [{ objects: [] }, { objects: [] }, { objects: [] }], // 서버 기준선 3장
    })

    let ok = false
    await act(async () => {
      ok = await result.current.saveNow()
    })

    // 보수적 가드: 저장 자체는 수행된다 (2장 배열)
    expect(ok).toBe(true)
    expect(updateMock).toHaveBeenCalledTimes(1)
    const payload = updateMock.mock.calls[0][1]
    expect(Array.isArray(payload.canvasData)).toBe(true)
    expect(payload.canvasData).toHaveLength(2)

    // 표면화: console.warn + Sentry.captureMessage
    expect(shrinkWarnCalls()).toHaveLength(1)
    expect(captureMessage).toHaveBeenCalledTimes(1)
    expect(captureMessage.mock.calls[0][0]).toContain('shrink')
    expect(captureMessage.mock.calls[0][1]).toMatchObject({
      level: 'warning',
      extra: { sessionId: SESSION_ID, prevLen: 3, nextLen: 2 },
    })
  })

  it('저장 성공이 기준선을 갱신한다 — 같은 길이 재저장은 경고 없음', async () => {
    setCanvases([fakeCanvas('c0'), fakeCanvas('c1')])
    const { result } = renderGuardHook({
      id: SESSION_ID,
      canvasData: [{ objects: [] }, { objects: [] }, { objects: [] }],
    })

    await act(async () => {
      await result.current.saveNow() // 3 → 2: 경고 1회 + 기준선 2로 갱신
    })
    await act(async () => {
      await result.current.saveNow() // 2 → 2: 경고 없음
    })

    expect(updateMock).toHaveBeenCalledTimes(2)
    expect(shrinkWarnCalls()).toHaveLength(1)
    expect(captureMessage).toHaveBeenCalledTimes(1)
  })

  it('사용자 페이지 삭제(allCanvas 축소 관찰) 후의 축소 저장은 경고하지 않는다', async () => {
    const c0 = fakeCanvas('c0')
    const c1 = fakeCanvas('c1')
    const c2 = fakeCanvas('c2')
    setCanvases([c0, c1, c2])
    const { result, rerender } = renderGuardHook(null)

    await act(async () => {
      await result.current.saveNow() // 기준선 3 확립 (경고 없음 — 종전 기준선 부재)
    })
    expect(shrinkWarnCalls()).toHaveLength(0)

    // 사용자 페이지 삭제 시뮬레이션: allCanvas 3 → 2 (초기화 이후 구조 축소 관찰)
    setCanvases([c0, c1])
    rerender()

    await act(async () => {
      await result.current.saveNow() // 3 → 2 이지만 삭제 관찰됨 → 경고 없음
    })
    expect(updateMock).toHaveBeenCalledTimes(2)
    expect(shrinkWarnCalls()).toHaveLength(0)
    expect(captureMessage).not.toHaveBeenCalled()
  })

  it('기준선이 없으면(세션 canvasData 비배열/부재) 경고하지 않는다', async () => {
    setCanvases([fakeCanvas('c0'), fakeCanvas('c1')])
    const { result } = renderGuardHook({ id: SESSION_ID, canvasData: null })

    await act(async () => {
      await result.current.saveNow()
    })
    expect(updateMock).toHaveBeenCalledTimes(1)
    expect(shrinkWarnCalls()).toHaveLength(0)
    expect(captureMessage).not.toHaveBeenCalled()
  })

  it('저장 성공 시 로컬 백업이 삭제된다 (기존 동작 회귀 가드)', async () => {
    setCanvases([fakeCanvas('c0'), fakeCanvas('c1')])
    localStorage.setItem(
      LOCAL_BACKUP_KEY,
      JSON.stringify({ sessionId: SESSION_ID, canvasData: [{}], savedAt: new Date().toISOString() }),
    )
    const { result } = renderGuardHook(null)

    await act(async () => {
      await result.current.saveNow()
    })
    expect(localStorage.getItem(LOCAL_BACKUP_KEY)).toBeNull()
  })

  // 초기화/재초기화 창(initializedRef=false)에는 어떤 입구로도 PATCH 하지 않는다 —
  // 호스트 saveNow 가 캔버스 dispose~ready 사이에 오면 collectCanvasData 가 null/부분 배열을 만들어
  // 방금 복원한 서버 canvasData 를 되덮는다. 거부(false)이지 지연이 아니다.
  it('initializedRef=false 동안 saveNow 는 PATCH 없이 false 를 반환하고, true 가 되면 정상 저장한다', async () => {
    setCanvases([fakeCanvas('c0'), fakeCanvas('c1')])
    const initializedRef = { current: false }
    const { result } = renderHook(() =>
      useEmbedAutoSave({ sessionId: SESSION_ID, currentSession: null, initializedRef }),
    )

    let saved: boolean | undefined
    await act(async () => {
      saved = await result.current.saveNow()
    })
    expect(saved).toBe(false)
    expect(updateMock).not.toHaveBeenCalled()
    expect(updateGuestMock).not.toHaveBeenCalled()
    // 저장하지 않은 거부 — 호스트에는 EDITOR_BUSY(실패 아님)
    expect(result.current.getLastSaveFailure()).toBeNull()

    initializedRef.current = true
    await act(async () => {
      saved = await result.current.saveNow()
    })
    expect(saved).toBe(true)
    expect(updateMock).toHaveBeenCalledTimes(1)
  })
})

describe('useEmbedAutoSave — 서버 저장 실패 로그', () => {
  // 픽스처 값은 더미이며 JWT 형태 문자열은 런타임에 조립한다.
  const JWT = ['eyJ' + 'a'.repeat(12), 'b'.repeat(12), 'c'.repeat(8)].join('.')

  function saveRequestError(): AxiosError {
    const headers = new AxiosHeaders()
    headers.set('Authorization', `Bearer ${JWT}`)
    const config = {
      url: `/edit-sessions/${SESSION_ID}`,
      method: 'patch',
      headers,
      data: JSON.stringify({ canvasData: [{ objects: [] }], status: 'editing' }),
    } as InternalAxiosRequestConfig
    return new AxiosError('Request failed with status code 503', 'ERR_BAD_RESPONSE', config, undefined, {
      status: 503,
      data: { message: 'Service Unavailable' },
      statusText: '',
      headers: {},
      config,
    })
  }

  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    localStorage.clear()
    updateMock.mockReset()
    updateGuestMock.mockReset()
    captureMessage.mockClear()
    useSaveStore.getState().reset()
    setCanvases([fakeCanvas('c0')])
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('저장 요청이 AxiosError(503)로 실패하면 로그 인자는 문자열 요약뿐이고 요청 본문·Authorization 값이 없다', async () => {
    updateMock.mockRejectedValue(saveRequestError())
    const { result } = renderGuardHook(null)

    let ok: boolean | undefined
    await act(async () => {
      ok = await result.current.saveNow()
    })
    expect(ok).toBe(false)

    const saveFailCalls = errorSpy.mock.calls.filter((c) => String(c[0]).includes('서버 저장 실패'))
    expect(saveFailCalls).toHaveLength(1)
    const args = saveFailCalls[0]
    for (const arg of args) expect(typeof arg).toBe('string')
    expect(String(args[1]).startsWith('AxiosError status=503')).toBe(true)
    const logged = JSON.stringify(errorSpy.mock.calls)
    expect(logged).not.toContain('canvasData')
    expect(logged).not.toContain('Bearer')
    expect(logged).not.toContain(JWT)
  })

  it('401 이면 「네트워크」 문구 대신 로그인 만료 안내를 남기고 재시도하지 않는다(2026-12-09)', async () => {
    const err = saveRequestError()
    err.response = { ...(err.response as NonNullable<AxiosError['response']>), status: 401, data: { message: 'Unauthorized' } }
    updateMock.mockRejectedValue(err)
    const { result } = renderGuardHook(null)
    await act(async () => {
      await result.current.saveNow()
    })
    const state = useSaveStore.getState()
    expect(state.error).toBe(AUTH_EXPIRED_SAVE_MESSAGE)
    expect(state.error).not.toContain('네트워크')
    expect(state.retryCount).toBe(0)
  })

  it('저장 요청이 실패하면 getLastSaveFailure 가 failed, 다음 성공 뒤에는 null(호스트 SAVE_FAILED 구분, 2026-12-09)', async () => {
    updateMock.mockRejectedValueOnce(saveRequestError())
    const { result } = renderGuardHook(null)
    await act(async () => {
      await result.current.saveNow()
    })
    expect(result.current.getLastSaveFailure()).toBe('failed')
    updateMock.mockResolvedValueOnce({ id: SESSION_ID, updatedAt: new Date().toISOString() })
    await act(async () => {
      await result.current.saveNow()
    })
    expect(result.current.getLastSaveFailure()).toBeNull()
  })
})

describe('useEmbedAutoSave — 자동저장 보류 중 언마운트', () => {
  beforeEach(() => {
    localStorage.clear()
    updateMock.mockReset()
    updateMock.mockResolvedValue({ id: SESSION_ID, updatedAt: new Date().toISOString() })
    updateGuestMock.mockReset()
    useSaveStore.getState().reset()
    __resetAutosaveSuspendForTest()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    __resetAutosaveSuspendForTest()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  // 캔버스가 없으면(캔버스 준비 전 호스트 triggerSave) 캔버스 리스너 정리가 debounce 를 취소하지 않는다 —
  // 언마운트 정리가 보류 판정보다 먼저 취소해야 언마운트 뒤 늦은 PATCH 가 나가지 않는다
  it('보류 중 언마운트하면 대기 중인 debounce 저장을 취소한다(보류가 풀린 뒤에도 PATCH 0회)', async () => {
    vi.useFakeTimers()
    setCanvases([])
    const { result, unmount } = renderGuardHook(null)
    act(() => {
      useSaveStore.getState().markDirty()
    })
    act(() => {
      result.current.triggerSave()
    })
    let release: () => void = () => undefined
    const pending = runWithAutosaveSuspended(() => new Promise<void>((r) => { release = r }))
    unmount()
    release()
    await pending
    await vi.advanceTimersByTimeAsync(5000)
    expect(updateMock).not.toHaveBeenCalled()
    expect(updateGuestMock).not.toHaveBeenCalled()
  })

  it('대조: 언마운트하지 않으면 같은 debounce 저장이 2초 뒤 PATCH 한다', async () => {
    vi.useFakeTimers()
    setCanvases([])
    const { result, unmount } = renderGuardHook(null)
    act(() => {
      useSaveStore.getState().markDirty()
    })
    act(() => {
      result.current.triggerSave()
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500)
    })
    expect(updateMock).toHaveBeenCalledTimes(1)
    unmount()
  })
})
