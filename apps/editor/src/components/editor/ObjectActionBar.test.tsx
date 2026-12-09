import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import ObjectActionBar, { clampBarPosition } from './ObjectActionBar'
import { useAppStore } from '@/stores/useAppStore'
import { useSettingsStore } from '@/stores/useSettingsStore'

/**
 * ObjectActionBar 스펙:
 *  ① 보호 매트릭스 — 잠금 4단계(user/designer/admin/system) × 보호 플래그 × 버튼 노출
 *  ② 변형 중 숨김(moving/scaling/rotating) → object:modified/mouse:up 재표시
 *  ③ clamp 계산 — 캔버스(컨테이너) 밖 이탈 금지 (임베드 소형 뷰포트 포함)
 *  ④ 액션 배선 — 복제=CopyPlugin.clone() / 삭제=requestDeleteSelection() 기존 경로 재사용
 */

// -- 테스트 더블 ---------------------------------------------------------------

interface FakeObj {
  id?: string
  type?: string
  extensionType?: string
  excludeFromExport?: boolean
  deleteable?: boolean
  movable?: boolean
  contentEditable?: boolean
  lockInfo?: { isLocked: boolean; lockLevel: string }
  getBoundingRect: () => { left: number; top: number; width: number; height: number }
}

function makeObj(overrides: Partial<FakeObj> = {}): FakeObj {
  return {
    id: overrides.id ?? 'obj-1',
    type: 'rect',
    getBoundingRect: () => ({ left: 100, top: 100, width: 50, height: 50 }),
    ...overrides,
  }
}

function makeFakeCanvas(selection: FakeObj[]) {
  const listeners: Record<string, Array<(e?: unknown) => void>> = {}
  return {
    __listeners: listeners,
    on(ev: string, handler: (e?: unknown) => void) {
      ;(listeners[ev] ||= []).push(handler)
    },
    off(ev: string, handler: (e?: unknown) => void) {
      const arr = listeners[ev]
      if (!arr) return
      const idx = arr.indexOf(handler)
      if (idx >= 0) arr.splice(idx, 1)
    },
    fire(ev: string, e?: unknown) {
      ;(listeners[ev] || []).slice().forEach((h) => h(e))
    },
    getActiveObjects: () => selection,
    getActiveObject: () => (selection.length === 1 ? selection[0] : selection[0] ?? null),
    // happy-dom rect 는 0 — 위치 검증은 clampBarPosition 순수 함수로 별도 수행
    upperCanvasEl: undefined,
  }
}

// CopyPlugin.isCloneProtected 실물 판정 규칙과 동일 (canvas-core CopyPlugin.ts 참조)
const fakeCopyPlugin = {
  isCloneProtected: (o: FakeObj) =>
    o.movable === false ||
    o.deleteable === false ||
    o.contentEditable === false ||
    (o as { __keepFrame?: boolean }).__keepFrame === true ||
    (o.lockInfo?.isLocked === true && o.lockInfo.lockLevel !== 'user'),
  clone: vi.fn(),
}

const fakeLockPlugin = {
  getLockInfo: (o: FakeObj) => o.lockInfo ?? { isLocked: false, lockLevel: 'user' },
}

const requestDeleteSelection = vi.fn()

let fakeFramePlugin: Record<string, unknown> | undefined

function wire(selection: FakeObj[], editMode = false) {
  const canvas = makeFakeCanvas(selection)
  useAppStore.setState({
    canvas,
    ready: true,
    requestDeleteSelection,
    getPlugin: (name: string) => {
      if (name === 'CopyPlugin') return fakeCopyPlugin
      if (name === 'LockPlugin') return fakeLockPlugin
      if (name === 'FrameInteractionPlugin') return fakeFramePlugin
      return undefined
    },
  } as never)
  useSettingsStore.setState((s) => ({
    currentSettings: { ...s.currentSettings, editMode },
  }))
  return canvas
}

beforeEach(() => {
  vi.clearAllMocks()
  fakeFramePlugin = undefined
})

afterEach(() => {
  act(() => {
    useAppStore.setState({ canvas: null, ready: false } as never)
    useSettingsStore.setState((s) => ({
      currentSettings: { ...s.currentSettings, editMode: false },
    }))
  })
})

const barQuery = () => screen.queryByTestId('object-action-bar')

// -- ① 보호 매트릭스 -------------------------------------------------------------

describe('ObjectActionBar — 보호 매트릭스 (잠금 레벨 × 버튼 노출)', () => {
  it('무보호 객체: 복제·삭제 모두 노출', () => {
    wire([makeObj()])
    render(<ObjectActionBar />)
    expect(barQuery()).toBeInTheDocument()
    expect(screen.getByLabelText('복제')).toBeInTheDocument()
    expect(screen.getByLabelText('삭제')).toBeInTheDocument()
  })

  it('user 레벨 잠금(내 잠금): 복제·삭제 모두 노출 (mine 판정 정합)', () => {
    wire([makeObj({ lockInfo: { isLocked: true, lockLevel: 'user' } })])
    render(<ObjectActionBar />)
    expect(screen.getByLabelText('복제')).toBeInTheDocument()
    expect(screen.getByLabelText('삭제')).toBeInTheDocument()
  })

  it.each(['designer', 'admin', 'system'])(
    '%s 레벨 잠금: 두 버튼 모두 차단 → 바 자체 미표시',
    (level) => {
      wire([makeObj({ lockInfo: { isLocked: true, lockLevel: level } })])
      render(<ObjectActionBar />)
      expect(barQuery()).not.toBeInTheDocument()
    }
  )

  it('삭제잠금(deleteable=false): 삭제 숨김 + 복제도 보호 판정 → 바 미표시', () => {
    wire([makeObj({ deleteable: false })])
    render(<ObjectActionBar />)
    expect(barQuery()).not.toBeInTheDocument()
  })

  it('위치고정(movable=false): 복제 숨김, 삭제만 노출', () => {
    wire([makeObj({ movable: false })])
    render(<ObjectActionBar />)
    expect(barQuery()).toBeInTheDocument()
    expect(screen.queryByLabelText('복제')).not.toBeInTheDocument()
    expect(screen.getByLabelText('삭제')).toBeInTheDocument()
  })

  it('내용잠금(contentEditable=false): 복제 숨김, 삭제만 노출', () => {
    wire([makeObj({ contentEditable: false })])
    render(<ObjectActionBar />)
    expect(screen.queryByLabelText('복제')).not.toBeInTheDocument()
    expect(screen.getByLabelText('삭제')).toBeInTheDocument()
  })

  it('editMode(관리자): 보호 플래그 무시 — 두 버튼 모두 노출 (SidePanel 규약 정합)', () => {
    wire([makeObj({ deleteable: false, movable: false })], true)
    render(<ObjectActionBar />)
    expect(screen.getByLabelText('복제')).toBeInTheDocument()
    expect(screen.getByLabelText('삭제')).toBeInTheDocument()
  })

  it('멀티 선택: 한 멤버라도 보호되면 해당 버튼 숨김', () => {
    wire([makeObj({ id: 'a' }), makeObj({ id: 'b', movable: false })])
    render(<ObjectActionBar />)
    expect(screen.queryByLabelText('복제')).not.toBeInTheDocument()
    expect(screen.getByLabelText('삭제')).toBeInTheDocument()
  })

  it('시스템 객체(workspace/guideline/printguide/excludeFromExport) 선택에는 미표시', () => {
    wire([makeObj({ id: 'workspace' })])
    const { rerender } = render(<ObjectActionBar />)
    expect(barQuery()).not.toBeInTheDocument()

    // 마운트 상태에서 store 교체는 act 로 감싼다 (재구독 리렌더)
    act(() => {
      wire([makeObj({ extensionType: 'guideline' })])
    })
    rerender(<ObjectActionBar />)
    expect(barQuery()).not.toBeInTheDocument()

    act(() => {
      wire([makeObj({ extensionType: 'printguide' })])
    })
    rerender(<ObjectActionBar />)
    expect(barQuery()).not.toBeInTheDocument()

    act(() => {
      wire([makeObj({ excludeFromExport: true })])
    })
    rerender(<ObjectActionBar />)
    expect(barQuery()).not.toBeInTheDocument()
  })

  it('선택 없음: 미표시', () => {
    wire([])
    render(<ObjectActionBar />)
    expect(barQuery()).not.toBeInTheDocument()
  })
})

// -- ② 변형 중 숨김 --------------------------------------------------------------

describe('ObjectActionBar — 변형 중 숨김/재표시', () => {
  it.each(['object:moving', 'object:scaling', 'object:rotating'])(
    '%s 중 숨김 → object:modified 재표시',
    (transformEvent) => {
      const canvas = wire([makeObj()])
      render(<ObjectActionBar />)
      expect(barQuery()).toBeInTheDocument()

      act(() => canvas.fire(transformEvent))
      expect(barQuery()).not.toBeInTheDocument()

      act(() => canvas.fire('object:modified'))
      expect(barQuery()).toBeInTheDocument()
    }
  )

  it('변형 중 숨김 → mouse:up 재표시 (TransformFeedback 3이벤트 정합)', () => {
    const canvas = wire([makeObj()])
    render(<ObjectActionBar />)

    act(() => canvas.fire('object:moving'))
    expect(barQuery()).not.toBeInTheDocument()

    act(() => canvas.fire('mouse:up'))
    expect(barQuery()).toBeInTheDocument()
  })

  it('selection:cleared 후 미표시, selection:created 재표시', () => {
    const selection = [makeObj()]
    const canvas = wire(selection)
    render(<ObjectActionBar />)
    expect(barQuery()).toBeInTheDocument()

    act(() => {
      selection.length = 0
      canvas.fire('selection:cleared')
    })
    expect(barQuery()).not.toBeInTheDocument()

    act(() => {
      selection.push(makeObj())
      canvas.fire('selection:created')
    })
    expect(barQuery()).toBeInTheDocument()
  })
})

// -- ③ clamp 계산 ---------------------------------------------------------------

describe('clampBarPosition — 뷰포트 이탈 금지', () => {
  const BAR_W = 76
  const BAR_H = 40

  it('컨테이너 안쪽 좌표는 그대로 통과', () => {
    expect(clampBarPosition(400, 300, 800, 600, BAR_W, BAR_H)).toEqual({ x: 400, y: 300 })
  })

  it('좌/우 경계: 바 절반 폭 + 여백 안쪽으로 보정', () => {
    const left = clampBarPosition(0, 300, 800, 600, BAR_W, BAR_H)
    expect(left.x).toBe(4 + BAR_W / 2)
    const right = clampBarPosition(800, 300, 800, 600, BAR_W, BAR_H)
    expect(right.x).toBe(800 - 4 - BAR_W / 2)
  })

  it('상단 경계: 바가 위로 잘리지 않게 y ≥ 바 높이 + 여백 (앵커=하단)', () => {
    const top = clampBarPosition(400, -50, 800, 600, BAR_W, BAR_H)
    expect(top.y).toBe(4 + BAR_H)
  })

  it('하단 경계: y ≤ 컨테이너 높이 - 여백', () => {
    const bottom = clampBarPosition(400, 900, 800, 600, BAR_W, BAR_H)
    expect(bottom.y).toBe(600 - 4)
  })

  it('임베드 극소형 뷰포트(바보다 좁음): 중앙 고정 — NaN/역전 없음', () => {
    const tiny = clampBarPosition(10, 10, 60, 30, BAR_W, BAR_H)
    expect(tiny.x).toBe(30)
    expect(tiny.y).toBe(15)
  })

  it('컨테이너 치수 미측정(0): 원좌표 유지', () => {
    expect(clampBarPosition(123, 456, 0, 0, BAR_W, BAR_H)).toEqual({ x: 123, y: 456 })
  })
})

// -- ④ 액션 배선 ----------------------------------------------------------------

describe('ObjectActionBar — 액션은 기존 경로 재사용', () => {
  it('복제 클릭 → CopyPlugin.clone() (무인자 — 핫키/SidePanel 과 동일 경로)', () => {
    wire([makeObj()])
    render(<ObjectActionBar />)
    fireEvent.click(screen.getByLabelText('복제'))
    expect(fakeCopyPlugin.clone).toHaveBeenCalledTimes(1)
    expect(fakeCopyPlugin.clone).toHaveBeenCalledWith()
    expect(requestDeleteSelection).not.toHaveBeenCalled()
  })

  it('삭제 클릭 → requestDeleteSelection() (삭제 확인 모달 공통 경로)', () => {
    wire([makeObj()])
    render(<ObjectActionBar />)
    fireEvent.click(screen.getByLabelText('삭제'))
    expect(requestDeleteSelection).toHaveBeenCalledTimes(1)
    expect(fakeCopyPlugin.clone).not.toHaveBeenCalled()
  })

  it('언마운트 시 캔버스 리스너 전량 해제', () => {
    const canvas = wire([makeObj()])
    const { unmount } = render(<ObjectActionBar />)
    unmount()
    const listeners = canvas.__listeners
    for (const ev of [
      'selection:created',
      'selection:updated',
      'selection:cleared',
      'object:moving',
      'object:scaling',
      'object:rotating',
      'object:modified',
      'mouse:up',
      'after:render',
    ]) {
      expect(listeners[ev] ?? []).toHaveLength(0)
    }
  })
})

// -- ⑤ 사진 맞춤(사진틀 adjust) — 터치 기기의 유일한 진입로 ------------------------

describe('ObjectActionBar — 사진틀 「사진 맞춤」', () => {
  function makeFramePlugin(filledIds: string[], adjusting = false) {
    const state = { adjusting }
    return {
      canAdjust: (o?: FakeObj | null) => !!o?.id && filledIds.includes(o.id),
      isAdjusting: () => state.adjusting,
      enterAdjust: vi.fn(() => {
        state.adjusting = true
        return true
      }),
      exitAdjust: vi.fn(() => {
        state.adjusting = false
      }),
    }
  }

  it('사진이 채워진 틀 단일 선택 → 사진 맞춤 노출, 누르면 enterAdjust(선택 객체)', () => {
    const frame = makeObj({ id: 'frame-1' })
    const fp = makeFramePlugin(['frame-1'])
    fakeFramePlugin = fp
    wire([frame])
    render(<ObjectActionBar />)
    fireEvent.click(screen.getByLabelText('사진 편집'))
    expect(fp.enterAdjust).toHaveBeenCalledWith(frame)
  })

  it('이동 잠금 틀(복제·삭제 숨김)이어도 사진 맞춤만으로 바 표시', () => {
    fakeFramePlugin = makeFramePlugin(['frame-1'])
    wire([makeObj({ id: 'frame-1', movable: false, deleteable: false })])
    render(<ObjectActionBar />)
    expect(barQuery()).toBeInTheDocument()
    expect(screen.getByLabelText('사진 편집')).toBeInTheDocument()
    expect(screen.queryByLabelText('복제')).toBeNull()
    expect(screen.queryByLabelText('삭제')).toBeNull()
  })

  it('빈 틀·일반 객체·다중 선택에는 사진 맞춤 없음', () => {
    fakeFramePlugin = makeFramePlugin(['frame-1'])
    wire([makeObj({ id: 'frame-1' }), makeObj({ id: 'obj-2' })])
    render(<ObjectActionBar />)
    expect(screen.queryByLabelText('사진 편집')).toBeNull()
  })

  it('adjust 중 → 「완료」만 노출, 누르면 exitAdjust', () => {
    const fp = makeFramePlugin(['frame-1'], true)
    fakeFramePlugin = fp
    wire([makeObj({ id: 'photo-1' })])
    render(<ObjectActionBar />)
    expect(screen.queryByLabelText('복제')).toBeNull()
    expect(screen.queryByLabelText('삭제')).toBeNull()
    fireEvent.click(screen.getByLabelText('사진 편집 완료'))
    expect(fp.exitAdjust).toHaveBeenCalled()
  })
})

// -- ⑥ 사진 넣기·교체 — 휴대폰은 채워진 틀 탭이 선택만 하므로 교체 진입로 ------------------------

describe('ObjectActionBar — 사진틀 「사진 넣기」·「사진 교체」', () => {
  it('빈 틀 단일 선택 → 사진 넣기, 누르면 그 틀의 파일 선택을 연다', () => {
    const open = vi.fn(async () => true)
    const frame = makeObj({ id: 'frame-1', _openFramePicker: open } as Partial<FakeObj>)
    fakeFramePlugin = { canAdjust: () => false, isAdjusting: () => false, enterAdjust: vi.fn(), exitAdjust: vi.fn() }
    wire([frame])
    render(<ObjectActionBar />)
    fireEvent.click(screen.getByLabelText('사진 넣기'))
    expect(open).toHaveBeenCalledTimes(1)
    expect(screen.queryByLabelText('사진 교체')).toBeNull()
  })

  it('채워진 틀 → 사진 교체·사진 맞춤 함께 노출, 내용잠금 틀은 고객에게 숨김', () => {
    const frame = makeObj({ id: 'frame-1', _openFramePicker: vi.fn(async () => true) } as Partial<FakeObj>)
    fakeFramePlugin = { canAdjust: () => true, isAdjusting: () => false, enterAdjust: vi.fn(), exitAdjust: vi.fn() }
    wire([frame])
    const { unmount } = render(<ObjectActionBar />)
    expect(screen.getByLabelText('사진 교체')).toBeTruthy()
    expect(screen.getByLabelText('사진 편집')).toBeTruthy()
    unmount()

    const locked = makeObj({ id: 'frame-2', contentEditable: false, _openFramePicker: vi.fn(async () => true) } as Partial<FakeObj>)
    fakeFramePlugin = { canAdjust: () => false, isAdjusting: () => false, enterAdjust: vi.fn(), exitAdjust: vi.fn() }
    wire([locked])
    render(<ObjectActionBar />)
    expect(screen.queryByLabelText('사진 넣기')).toBeNull()
  })
})

// -- ⑦ 사진인화 사진틀(__keepFrame) — 삭제는 사진만(2026-12-09) ------------------------

describe('ObjectActionBar — 사진인화 사진틀 「사진 삭제」', () => {
  const plugin = (filled: boolean) => ({
    canAdjust: () => filled,
    isAdjusting: () => false,
    enterAdjust: vi.fn(),
    exitAdjust: vi.fn(),
  })

  it('채워진 사진인화 틀 → 「사진 삭제」(틀 유지), 복제 없음', () => {
    fakeFramePlugin = plugin(true)
    wire([makeObj({ id: 'frame-1', __keepFrame: true } as Partial<FakeObj>)])
    render(<ObjectActionBar />)
    expect(screen.getByLabelText('사진 삭제')).toBeTruthy()
    expect(screen.queryByLabelText('삭제')).toBeNull()
    expect(screen.queryByLabelText('복제')).toBeNull()
    fireEvent.click(screen.getByLabelText('사진 삭제'))
    expect(requestDeleteSelection).toHaveBeenCalledTimes(1)
  })

  it('빈 사진인화 틀 → 지울 사진이 없어 삭제 버튼 없음', () => {
    fakeFramePlugin = plugin(false)
    wire([makeObj({ id: 'frame-1', __keepFrame: true, _openFramePicker: vi.fn(async () => true) } as Partial<FakeObj>)])
    render(<ObjectActionBar />)
    expect(screen.queryByLabelText('사진 삭제')).toBeNull()
    expect(screen.queryByLabelText('삭제')).toBeNull()
    expect(screen.getByLabelText('사진 넣기')).toBeTruthy()
  })
})

// -- ⑧ 사진인화 틀 안 사진 편집 중 버튼 줄(2026-12-09) ------------------------

describe('ObjectActionBar — 사진인화 사진 편집 중', () => {
  function adjustingPlugin(frame: FakeObj) {
    return {
      canAdjust: () => false,
      isAdjusting: () => true,
      enterAdjust: vi.fn(),
      exitAdjust: vi.fn(),
      getAdjustFrame: () => frame,
      getAdjustZoom: () => ({ value: 2, min: 1, max: 8 }),
      setAdjustZoom: vi.fn(() => true),
    }
  }

  it('확대 슬라이더·사진 교체·사진 삭제·완료가 보이고, 슬라이더는 setAdjustZoom', () => {
    const open = vi.fn(async () => true)
    const frame = makeObj({ id: 'frame-1', __keepFrame: true, _openFramePicker: open } as Partial<FakeObj>)
    const fp = adjustingPlugin(frame)
    fakeFramePlugin = fp
    wire([makeObj({ id: 'photo-1' })])
    render(<ObjectActionBar />)
    const slider = screen.getByLabelText('사진 확대') as HTMLInputElement
    expect(Number(slider.value)).toBe(2)
    fireEvent.change(slider, { target: { value: '3' } })
    expect(fp.setAdjustZoom).toHaveBeenCalledWith(3)
    expect(screen.getByTestId('object-action-bar-mode').textContent).toBe('사진') // 대상 이름표(2026-12-10)
    expect(screen.getByLabelText('사진 편집 완료')).toBeTruthy()
    expect(screen.queryByLabelText('복제')).toBeNull()

    fireEvent.click(screen.getByLabelText('사진 교체'))
    expect(fp.exitAdjust).toHaveBeenCalledTimes(1)
    expect(open).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByLabelText('사진 삭제'))
    expect(fp.exitAdjust).toHaveBeenCalledTimes(2)
    expect(requestDeleteSelection).toHaveBeenCalledTimes(1)
  })

  it('사진인화가 아닌 틀의 사진 맞춤 중에는 종전대로 「완료」만', () => {
    fakeFramePlugin = adjustingPlugin(makeObj({ id: 'frame-1' }))
    wire([makeObj({ id: 'photo-1' })])
    render(<ObjectActionBar />)
    expect(screen.queryByLabelText('사진 확대')).toBeNull()
    expect(screen.queryByLabelText('사진 삭제')).toBeNull()
    expect(screen.getByLabelText('사진 편집 완료')).toBeTruthy()
  })
})
