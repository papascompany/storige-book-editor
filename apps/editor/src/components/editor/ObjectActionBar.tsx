import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, ImagePlus, Maximize, Move, RotateCw, Trash2 } from 'lucide-react'
import type { CopyPlugin, FrameInteractionPlugin, LockPlugin } from '@storige/canvas-core'
import type { fabric } from 'fabric'
import { useAppStore } from '@/stores/useAppStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useIsCoarsePointer } from '@/hooks/useIsCoarsePointer'

/**
 * ObjectActionBar — 선택 객체 상단 플로팅 액션 바.
 *
 * - 객체 선택 시 선택 경계 상단 중앙에 복제·삭제 버튼 2종(v1)을 띄운다.
 * - selection:created/updated/cleared 구독, 변형 중(moving/scaling/rotating) 숨김
 *   → object:modified/mouse:up 재표시 (TransformFeedback 과 동일 3이벤트 정합).
 * - 뷰포트 clamp: 임베드 소형 뷰포트 포함, 바가 캔버스 영역 밖으로 이탈하지 않는다.
 * - 게이팅 (SidePanel 복제/삭제 가드와 동일 판정):
 *   · 삭제: 비-editMode 에서 deleteable===false 포함 선택이면 숨김
 *   · 복제: CopyPlugin.isCloneProtected() 판정 재사용(움직임/삭제/내용 잠금 + designer+ 고급잠금)
 *   · LockPlugin 4단계: designer/admin/system 잠금 포함 선택은 두 버튼 모두 숨김(방어적 —
 *     통상 해당 객체는 고객 선택 자체가 차단되지만 프로그래매틱 선택 경로를 봉쇄)
 *   · 두 버튼 모두 숨김이면 바 자체 미표시
 * - 멀티 선택(ActiveSelection) 지원: CopyPlugin.clone() 은 copyActiveSelection 경로,
 *   삭제는 requestDeleteSelection(확인 모달) → ObjectPlugin.del() 다중 경로가 실물
 *   지원함을 확인함 — 멤버 전체가 게이트를 통과할 때만 노출.
 * - 액션은 기존 경로 재사용(신규 복제/삭제 로직 없음):
 *   복제 = CopyPlugin.clone() (ctrl+d 핫키·SidePanel 행 버튼과 동일),
 *   삭제 = useAppStore.requestDeleteSelection() (휴지통 버튼·DEL 핫키 공통 삭제 확인 모달 경로).
 * - 플래그 VITE_ENABLE_OBJECT_ACTION_BAR (기본 on) — React 컴포넌트라 createCanvas 가
 *   아닌 렌더 지점 게이팅(컴포넌트 내부 early-return).
 * - 시스템 객체(EmptyCanvasHint 와 동일 정책) 포함 선택에는 표시하지 않는다.
 */

const ENABLE_OBJECT_ACTION_BAR = import.meta.env.VITE_ENABLE_OBJECT_ACTION_BAR !== 'false'

// EmptyCanvasHint 와 동일 정책(+printguide) — 시스템 객체 선택에는 바 미표시
const SYSTEM_IDS = new Set(['workspace', 'cut-border', 'safe-zone-border', 'template-background'])
const SYSTEM_EXTENSION_TYPES = new Set([
  'guideline',
  'background',
  'overlay',
  'outline',
  'moldIcon',
  'clipping',
  'printguide',
])

/** 선택 상단 기준 바 오프셋 (px) */
const BAR_GAP_PX = 8
/** clamp 여백 (px) */
const CLAMP_MARGIN_PX = 4

interface BarPlacement {
  x: number
  y: number
}

/**
 * 뷰포트 clamp — 바 앵커(x=중앙, y=하단: translate(-50%,-100%))가 컨테이너 밖으로
 * 나가지 않도록 좌표를 보정한다. 컨테이너 치수가 0(미측정)이면 원좌표 유지.
 * 순수 함수 — 테스트 대상.
 */
export function clampBarPosition(
  x: number,
  y: number,
  containerWidth: number,
  containerHeight: number,
  barWidth: number,
  barHeight: number,
  margin: number = CLAMP_MARGIN_PX
): BarPlacement {
  let cx = x
  let cy = y
  if (containerWidth > 0) {
    const minX = margin + barWidth / 2
    const maxX = containerWidth - margin - barWidth / 2
    // 컨테이너가 바보다 좁으면(극소형 임베드) 중앙 고정
    cx = maxX < minX ? containerWidth / 2 : Math.min(Math.max(cx, minX), maxX)
  }
  if (containerHeight > 0) {
    const minY = margin + barHeight
    const maxY = containerHeight - margin
    cy = maxY < minY ? containerHeight / 2 : Math.min(Math.max(cy, minY), maxY)
  }
  return { x: cx, y: cy }
}

type ProtectedFlags = {
  deleteable?: boolean
  movable?: boolean
  contentEditable?: boolean
  lockInfo?: { isLocked?: boolean; lockLevel?: string }
  extensionType?: string
  id?: string
  type?: string
}

/**
 * 사진틀 「사진 맞춤」 버튼 상태.
 * - 'enter': 사진이 채워진 프레임 단일 선택 → 틀 안 사진 위치·크기 조정(adjust) 진입.
 *   더블클릭이 없는 터치 기기의 유일한 진입로라, 틀이 이동 잠금(movable=false)이어도 노출한다.
 * - 'exit': adjust 중 → 「완료」로 종료(프레임 재선택).
 */
type AdjustAction = 'enter' | 'exit' | null

/** 틀 안 사진 편집 표시색 — FrameInteractionPlugin.PHOTO_COLOR(사진 테두리·핸들)와 같은 색 */
const PHOTO_MODE_COLOR = '#B45309'

/**
 * 사진틀 단일 선택 시 「사진 넣기」(빈 틀)·「사진 교체」(채워진 틀) 버튼.
 * 휴대폰은 채워진 틀을 탭해도 파일 창을 바로 열지 않으므로(선택만), 교체 진입로가 여기다.
 * 내용편집 잠금(contentEditable=false) 틀은 고객에게 숨긴다.
 */
type PhotoAction = 'fill' | 'replace' | null

type FramePickerHost = fabric.Object & { _openFramePicker?: () => Promise<boolean>; contentEditable?: boolean }

interface BarState extends BarPlacement {
  showClone: boolean
  showDelete: boolean
  /** 삭제가 틀이 아니라 사진만 지우는가(사진인화 사진틀) — 버튼 이름 「사진 삭제」 */
  deletePhotoOnly: boolean
  /** 틀 안 사진 편집 중(사진 우선 틀) 확대 배율(최소 대비 1~8) — 슬라이더. 그 밖에는 null */
  zoom: number | null
  /** 틀 안 사진 편집 중(사진 우선 틀) — 「90° 회전」·「처음 맞춤」 버튼 */
  photoTools: boolean
  /** 지금 다루는 대상 이름표 — 'frame' 사진틀(틀 색) / 'photo' 틀 안 사진(사진 색, 2026-12-10) */
  mode: 'frame' | 'photo' | null
  adjust: AdjustAction
  photo: PhotoAction
}

function isSystemObject(obj: fabric.Object): boolean {
  const o = obj as fabric.Object & ProtectedFlags
  if (o.id && SYSTEM_IDS.has(o.id)) return true
  if (o.extensionType && SYSTEM_EXTENSION_TYPES.has(o.extensionType)) return true
  if (o.type === 'GuideLine') return true
  if (typeof o.id === 'string' && o.id.startsWith('center-guideline-')) return true
  if (obj.excludeFromExport === true) return true
  return false
}

export default function ObjectActionBar() {
  const ready = useAppStore((s) => s.ready)
  const canvas = useAppStore((s) => s.canvas)
  const getPlugin = useAppStore((s) => s.getPlugin)
  const requestDeleteSelection = useAppStore((s) => s.requestDeleteSelection)
  const editMode = useSettingsStore((s) => s.currentSettings.editMode)
  const isCoarse = useIsCoarsePointer()
  // 좁은 화면(휴대폰 폭 브라우저·작은 창)은 마우스여도 사진 편집 줄을 아이콘만으로(2026-12-10 실측: 390px 에서 넘침)
  const compact = isCoarse || (typeof window !== 'undefined' && window.innerWidth < 640)

  const [bar, setBar] = useState<BarState | null>(null)

  // 바 추정 치수 — clamp 계산용 (버튼 2개 + 패딩). coarse 는 44px+ 터치 타깃.
  const buttonSizePx = isCoarse ? 44 : 32
  // 틀 안 사진 편집 줄(2026-12-10): 슬라이더·교체·회전·처음 맞춤·완료(·사진 삭제) — 휴대폰은 아이콘만이라 360px 폭 안에 든다
  const estBarWidth = Math.max(
    buttonSizePx * 2 + 4 /* gap */ + 8 /* padding */ + 88 /* 사진 맞춤 */ + 88 /* 사진 넣기·교체 */,
    compact ? 80 + buttonSizePx * 4 + 64 + 20 + 8 : 96 + 88 + buttonSizePx * 2 + 96 + 60 + 20 + 8,
  )
  const estBarHeight = buttonSizePx + 8

  const computeState = useCallback((): BarState | null => {
    if (!canvas || typeof canvas.getActiveObjects !== 'function') return null
    const selection = canvas.getActiveObjects() as Array<fabric.Object & ProtectedFlags>
    if (!selection || selection.length === 0) return null
    if (selection.some((obj) => isSystemObject(obj))) return null

    // ── 사진 맞춤(adjust) — 잠금 게이트와 독립 ──
    const framePlugin = getPlugin<FrameInteractionPlugin>('FrameInteractionPlugin')
    let adjust: AdjustAction = null
    if (framePlugin && typeof framePlugin.isAdjusting === 'function') {
      if (framePlugin.isAdjusting()) adjust = 'exit'
      else if (selection.length === 1 && framePlugin.canAdjust(selection[0])) adjust = 'enter'
    }

    // ── 사진 넣기·교체 ──
    let photo: PhotoAction = null
    if (adjust !== 'exit' && selection.length === 1) {
      const target = selection[0] as FramePickerHost
      const pickable = typeof target._openFramePicker === 'function'
      const contentLocked = target.contentEditable === false && !editMode
      if (pickable && !contentLocked) photo = adjust === 'enter' ? 'replace' : 'fill'
    }

    // ── 게이팅 (잠금 4단계 규약) ──
    let showClone: boolean
    let showDelete: boolean
    if (editMode) {
      // 관리자(템플릿 제작)는 보호 게이트 면제 — SidePanel/ControlBar 와 동일 규약
      showClone = true
      showDelete = true
    } else {
      const copyPlugin = getPlugin<CopyPlugin>('CopyPlugin')
      const lockPlugin = getPlugin<LockPlugin>('LockPlugin')
      // designer+ 고급잠금(4단계 중 user 제외) 포함 선택 — 두 버튼 모두 차단
      const hasElevatedLock = selection.some((obj) => {
        const info = lockPlugin?.getLockInfo
          ? lockPlugin.getLockInfo(obj)
          : (obj.lockInfo as { isLocked?: boolean; lockLevel?: string } | undefined)
        return info?.isLocked === true && info.lockLevel !== 'user'
      })
      showDelete = !hasElevatedLock && selection.every((obj) => obj.deleteable !== false)
      showClone =
        !hasElevatedLock &&
        copyPlugin != null &&
        selection.every((obj) => !copyPlugin.isCloneProtected(obj))
    }
    // 사진인화 사진틀(__keepFrame, 2026-12-09): 삭제는 사진만 지운다 — 빈 틀이면 지울 것이 없으니 숨기고,
    // 채워진 틀이면 「사진 삭제」로 보인다(ObjectPlugin.del 이 틀을 남김). 복제는 CopyPlugin 이 막는다.
    const keepFrame = !editMode && selection.length === 1 && (selection[0] as { __keepFrame?: boolean }).__keepFrame === true
    if (keepFrame) showDelete = showDelete && adjust === 'enter'
    // 사진인화 틀 안 사진 편집 중(탭으로 진입): 확대 슬라이더·「사진 교체」·「사진 삭제」·「완료」 — 틀 기준으로 띄운다
    const adjustFrame =
      adjust === 'exit' && framePlugin && typeof framePlugin.getAdjustFrame === 'function'
        ? (framePlugin.getAdjustFrame() as (fabric.Object & { __keepFrame?: boolean; _openFramePicker?: () => unknown }) | null)
        : null
    const keepAdjust = !editMode && adjustFrame?.__keepFrame === true
    // 사진 우선 틀(2026-12-10 — 사진인화 고정 틀 + 고객 편집의 모든 사진틀): 확대 슬라이더·교체·회전·처음 맞춤
    const photoFirstAdjust =
      keepAdjust ||
      (!!adjustFrame && !!framePlugin && typeof framePlugin.isPhotoFirstFrame === 'function' && framePlugin.isPhotoFirstFrame(adjustFrame))
    let zoom: number | null = null
    if (adjust === 'exit') {
      // adjust 중엔 사진만 다룬다 — 복제·삭제는 숨기고 「완료」만(사진인화 틀은 아래 예외)
      showClone = false
      showDelete = false
    }
    if (photoFirstAdjust && framePlugin) {
      // 사진만 지우기는 사진인화 고정 틀에만(ObjectPlugin.del 의 __keepFrame) — 그 밖의 틀은 편집을 끝낸 뒤 틀 삭제
      if (keepAdjust) showDelete = true
      if (typeof adjustFrame?._openFramePicker === 'function' && (adjustFrame as FramePickerHost).contentEditable !== false) photo = 'replace'
      zoom = framePlugin.getAdjustZoom?.()?.value ?? null
    }
    if (!showClone && !showDelete && !adjust && !photo) return null
    // 대상 이름표: 사진 편집 중이면 「사진」, 사진틀 하나를 골랐으면 「사진틀」
    const mode: BarState['mode'] =
      adjust === 'exit'
        ? 'photo'
        : selection.length === 1 && (selection[0] as { extensionType?: string }).extensionType === 'frame'
          ? 'frame'
          : null

    // ── 위치: 선택(단일/ActiveSelection) 경계 상단 중앙 → 컨테이너 좌표로 변환 + clamp ──
    const active = (photoFirstAdjust ? adjustFrame : null) ?? canvas.getActiveObject?.() ?? selection[0]
    if (!active || typeof active.getBoundingRect !== 'function') return null
    // getBoundingRect() 기본 호출 = viewport 반영 화면 좌표 (canvas 요소 기준)
    const rect = active.getBoundingRect()

    const upperCanvas = (canvas as fabric.Canvas & { upperCanvasEl?: HTMLElement }).upperCanvasEl
    const containerEl = upperCanvas?.closest('main') ?? null
    let offsetX = 0
    let offsetY = 0
    let containerW = 0
    let containerH = 0
    if (upperCanvas && containerEl) {
      const canvasRect = upperCanvas.getBoundingClientRect()
      const containerRect = containerEl.getBoundingClientRect()
      offsetX = canvasRect.left - containerRect.left
      offsetY = canvasRect.top - containerRect.top
      containerW = containerRect.width
      containerH = containerRect.height
    }

    const rawX = offsetX + rect.left + rect.width / 2
    const rawY = offsetY + rect.top - BAR_GAP_PX
    const { x, y } = clampBarPosition(rawX, rawY, containerW, containerH, estBarWidth, estBarHeight)

    return { x: Math.round(x), y: Math.round(y), showClone, showDelete, adjust, photo, deletePhotoOnly: keepFrame || keepAdjust, zoom, photoTools: photoFirstAdjust, mode }
  }, [canvas, editMode, getPlugin, estBarWidth, estBarHeight])

  useEffect(() => {
    if (!ready || !canvas || !ENABLE_OBJECT_ACTION_BAR) {
      setBar(null)
      return
    }

    // 변형 중 숨김 플래그 — object:modified/mouse:up 에서 해제 (TransformFeedback 정합)
    let transforming = false

    const apply = () => {
      if (transforming) {
        setBar(null)
        return
      }
      // after:render 등 고빈도 이벤트에서 불필요 리렌더 방지 — 동일 상태면 이전 참조 유지
      setBar((prev) => {
        const next = computeState()
        if (prev === null && next === null) return prev
        if (
          prev !== null &&
          next !== null &&
          prev.x === next.x &&
          prev.y === next.y &&
          prev.showClone === next.showClone &&
          prev.showDelete === next.showDelete &&
          prev.deletePhotoOnly === next.deletePhotoOnly &&
          prev.zoom === next.zoom &&
          prev.photoTools === next.photoTools &&
          prev.mode === next.mode &&
          prev.adjust === next.adjust &&
          prev.photo === next.photo
        ) {
          return prev
        }
        return next
      })
    }

    const onTransform = () => {
      transforming = true
      setBar(null)
    }
    const onTransformEnd = () => {
      transforming = false
      apply()
    }

    apply() // 마운트 시점에 이미 선택이 있으면 즉시 표시

    const updateEvents = ['selection:created', 'selection:updated', 'selection:cleared']
    const transformEvents = ['object:moving', 'object:scaling', 'object:rotating']
    const endEvents = ['object:modified', 'mouse:up']
    updateEvents.forEach((ev) => canvas.on(ev, apply))
    transformEvents.forEach((ev) => canvas.on(ev, onTransform))
    endEvents.forEach((ev) => canvas.on(ev, onTransformEnd))
    // 줌/팬으로 객체 화면 위치가 바뀌면 추종 (동일 상태 비교로 렌더 루프 없음 —
    // EmptyCanvasHint 의 after:render 구독 전례)
    canvas.on('after:render', apply)

    return () => {
      updateEvents.forEach((ev) => canvas.off(ev, apply))
      transformEvents.forEach((ev) => canvas.off(ev, onTransform))
      endEvents.forEach((ev) => canvas.off(ev, onTransformEnd))
      canvas.off('after:render', apply)
    }
  }, [ready, canvas, computeState])

  const handleClone = useCallback(() => {
    // 기존 경로 재사용: ctrl+d 핫키·SidePanel 과 동일 — 무인자 clone() 은 active
    // selection(단일/ActiveSelection)을 그대로 복제하고 내부 보호 가드를 한 번 더 거친다.
    getPlugin<CopyPlugin>('CopyPlugin')?.clone()
  }, [getPlugin])

  const handleAdjust = useCallback(() => {
    const framePlugin = getPlugin<FrameInteractionPlugin>('FrameInteractionPlugin')
    if (!framePlugin || !canvas) return
    if (framePlugin.isAdjusting()) framePlugin.exitAdjust()
    else framePlugin.enterAdjust(canvas.getActiveObject?.() ?? null)
    // 진입·종료가 선택을 바꾸면 selection·after:render 구독이 바를 다시 계산한다
  }, [getPlugin, canvas])

  /**
   * 틀 안 사진 편집 중이면 그 틀(편집을 끝내고 틀을 다시 선택한 뒤 돌려준다).
   * onlyKeepFrame: 사진인화 고정 틀일 때만(사진만 삭제 경로) — 교체는 모든 사진 우선 틀(2026-12-10).
   */
  const leaveFrameAdjust = useCallback(
    (onlyKeepFrame: boolean): FramePickerHost | null => {
      const framePlugin = getPlugin<FrameInteractionPlugin>('FrameInteractionPlugin')
      if (!framePlugin?.isAdjusting?.()) return null
      const frame = framePlugin.getAdjustFrame?.() as (FramePickerHost & { __keepFrame?: boolean }) | null
      if (!frame) return null
      const keep = frame.__keepFrame === true
      if (onlyKeepFrame ? !keep : !(keep || framePlugin.isPhotoFirstFrame?.(frame))) return null
      framePlugin.exitAdjust()
      return frame
    },
    [getPlugin],
  )

  // 파일 창은 이 클릭 처리 안에서 바로 연다(iOS 사파리 사용자 동작 규칙)
  const handlePhoto = useCallback(() => {
    const target = (leaveFrameAdjust(false) ?? canvas?.getActiveObject?.()) as FramePickerHost | null | undefined
    void target?._openFramePicker?.()
  }, [canvas, leaveFrameAdjust])

  const handleDelete = useCallback(() => {
    // 사진인화 틀 안 사진 편집 중이면 편집을 끝내 틀을 다시 고른 뒤 같은 확인 경로(사진만 삭제)
    leaveFrameAdjust(true)
    // 기존 경로 재사용: 삭제 확인 모달 → ObjectPlugin.del() (삭제잠금·fillImage 가드 내장)
    requestDeleteSelection()
  }, [requestDeleteSelection, leaveFrameAdjust])

  const handleZoom = useCallback(
    (value: number) => {
      getPlugin<FrameInteractionPlugin>('FrameInteractionPlugin')?.setAdjustZoom?.(value)
    },
    [getPlugin],
  )
  const handleRotate = useCallback(() => {
    getPlugin<FrameInteractionPlugin>('FrameInteractionPlugin')?.rotateAdjustBy?.(90)
  }, [getPlugin])
  const handleReset = useCallback(() => {
    getPlugin<FrameInteractionPlugin>('FrameInteractionPlugin')?.resetAdjust?.()
  }, [getPlugin])
  const commitZoom = useCallback(() => {
    ;(canvas as unknown as { __frameAdjust?: { commit?: () => void } } | null)?.__frameAdjust?.commit?.()
  }, [canvas])

  if (!ENABLE_OBJECT_ACTION_BAR || !ready || !canvas || !bar) return null

  const buttonClass = `${
    isCoarse ? 'h-11 w-11' : 'h-8 w-8'
  } flex items-center justify-center rounded-md text-editor-text-muted hover:bg-editor-hover hover:text-editor-text transition-colors`

  return (
    <div className="absolute inset-0 z-[40] pointer-events-none" role="presentation">
      <div
        data-testid="object-action-bar"
        role="toolbar"
        aria-label="선택 객체 액션"
        className="absolute pointer-events-auto flex items-center gap-1 rounded-lg bg-editor-panel border border-editor-border shadow-md p-1"
        style={{ left: bar.x, top: bar.y, transform: 'translate(-50%, -100%)' }}
      >
        {bar.mode && (
          <span
            data-testid="object-action-bar-mode"
            className={`flex items-center gap-1 px-2 text-xs font-medium whitespace-nowrap select-none ${isCoarse ? 'h-11' : 'h-8'}`}
            style={{ color: bar.mode === 'photo' ? PHOTO_MODE_COLOR : undefined }}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-2 w-2 rounded-full ${bar.mode === 'frame' ? 'bg-editor-accent' : ''}`}
              style={bar.mode === 'photo' ? { background: PHOTO_MODE_COLOR } : undefined}
            />
            <span className={bar.mode === 'frame' ? 'text-editor-accent' : undefined}>{bar.mode === 'photo' ? '사진' : '사진틀'}</span>
          </span>
        )}
        {bar.photo && (
          <button
            type="button"
            aria-label={bar.photo === 'fill' ? '사진 넣기' : '사진 교체'}
            onClick={handlePhoto}
            className={`${buttonClass} gap-1 !w-auto px-2 text-xs font-medium whitespace-nowrap`}
          >
            <ImagePlus className={isCoarse ? 'h-5 w-5' : 'h-4 w-4'} />
            {!(bar.photoTools && compact) && <span>{bar.photo === 'fill' ? '사진 넣기' : '사진 교체'}</span>}
          </button>
        )}
        {bar.adjust === 'enter' && (
          <button
            type="button"
            aria-label="사진 편집"
            title="틀 안 사진 위치·크기·회전 편집"
            onClick={handleAdjust}
            className={`${buttonClass} gap-1 !w-auto px-2 text-xs font-medium whitespace-nowrap`}
          >
            <Move className={isCoarse ? 'h-5 w-5' : 'h-4 w-4'} />
            <span>사진 편집</span>
          </button>
        )}
        {bar.zoom !== null && (
          <label className={`flex items-center gap-1 px-1 ${isCoarse ? 'h-11' : 'h-8'}`}>
            <span className="sr-only">사진 확대</span>
            <input
              type="range"
              aria-label="사진 확대"
              min={1}
              max={8}
              step={0.05}
              value={bar.zoom}
              onChange={(e) => handleZoom(Number(e.target.value))}
              onPointerUp={commitZoom}
              onKeyUp={commitZoom}
              onBlur={commitZoom}
              className={isCoarse ? 'w-20 h-11 accent-editor-accent' : compact ? 'w-20 accent-editor-accent' : 'w-24 accent-editor-accent'}
            />
          </label>
        )}
        {bar.photoTools && (
          <button
            type="button"
            aria-label="사진 90도 회전"
            title="사진을 시계 방향으로 90° 돌립니다"
            onClick={handleRotate}
            className={buttonClass}
          >
            <RotateCw className={isCoarse ? 'h-5 w-5' : 'h-4 w-4'} />
          </button>
        )}
        {bar.photoTools && (
          <button
            type="button"
            aria-label="처음 맞춤"
            title="사진을 틀에 꽉 차게 가운데로 되돌립니다"
            onClick={handleReset}
            className={`${buttonClass} gap-1 !w-auto px-2 text-xs font-medium whitespace-nowrap`}
          >
            <Maximize className={isCoarse ? 'h-5 w-5' : 'h-4 w-4'} />
            {!compact && <span>처음 맞춤</span>}
          </button>
        )}
        {bar.adjust === 'exit' && (
          <button
            type="button"
            aria-label="사진 편집 완료"
            onClick={handleAdjust}
            className={`${buttonClass} gap-1 !w-auto px-2 text-xs font-medium whitespace-nowrap text-editor-accent`}
          >
            <Check className={isCoarse ? 'h-5 w-5' : 'h-4 w-4'} />
            <span>완료</span>
          </button>
        )}
        {bar.showClone && (
          <button type="button" aria-label="복제" onClick={handleClone} className={buttonClass}>
            <Copy className={isCoarse ? 'h-5 w-5' : 'h-4 w-4'} />
          </button>
        )}
        {bar.showDelete && (
          <button
            type="button"
            aria-label={bar.deletePhotoOnly ? '사진 삭제' : '삭제'}
            title={bar.deletePhotoOnly ? '틀은 두고 사진만 지웁니다' : undefined}
            onClick={handleDelete}
            className={buttonClass}
          >
            <Trash2 className={isCoarse ? 'h-5 w-5' : 'h-4 w-4'} />
          </button>
        )}
      </div>
    </div>
  )
}
