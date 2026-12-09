import { fabric } from 'fabric'
import Editor from '../Editor'
import { PluginBase, PluginOption } from '../plugin'
import CanvasHotkey from '../models/CanvasHotkey'
import { mmToPxDisplay } from '../utils/math'
import {
  resolveFrameWindowFor,
  FRAME_INSET_PX_RUNTIME_KEY,
  FRAME_WINDOW_RUNTIME_KEY,
  PHOTO_PRINT_BLEED_PX_RUNTIME_KEY,
} from './PhotoPrintPlugin'

type AnyObj = fabric.Object & { [k: string]: any }

/**
 * 사진틀(프레임) 인터랙션 플러그인 — 표준 web-to-print(Canva/Pixlr) 모델 구현.
 *
 * 배경: 프레임에 사진을 채우면 사진(fillImage)이 inverted/absolutePositioned clipPath 로
 * 마스킹된다. 채운 사진은 캔버스 절대좌표에 고정된 마스크 창 안에서만 보인다. 그 결과
 * 두 가지 상호작용을 명확히 분리해야 한다.
 *
 *  1) 기본 모드 — "프레임이 선택 단위":
 *     프레임을 이동/스케일/회전하면 사진 + 마스크 창이 **함께** 따라온다(시각적 그룹).
 *     채운 사진은 selectable/evented=false(채우기 시 설정)라 클릭이 프레임을 잡는다.
 *
 *  2) adjust(사진 조정) 모드 — 더블클릭으로 진입:
 *     마스크 창은 캔버스에 고정되고 그 안에서 **사진만** pan/zoom 한다(액자 속 사진 위치 조정).
 *     진입 시 사진 evented=true·프레임 evented=false. 빈 곳 클릭/Esc/선택해제 → 종료.
 *
 * 왜 플러그인(캔버스 레벨)인가:
 *  - EditorView 와 embed(iframe) 모두 createCanvas()→initPlugins() 경로라 한 번 등록으로 둘 다 적용.
 *  - canvas.on 리스너는 loadFromJSON(복원) 후에도 유지되므로 rebind 가 불필요(프레임별 바인딩과 달리).
 *  - Editor.dispose() 가 dispose() 를 호출하므로 멀티페이지 누수 없이 정리된다.
 *
 * 프레임↔사진 링크 규약(기존): 사진은 extensionType==='fillImage', parentLayerId===frame.id.
 * 이 규약으로 ObjectPlugin 의 삭제 동반제거·z-order 동기화와 정합한다.
 */
class FrameInteractionPlugin extends PluginBase {
  name = 'FrameInteractionPlugin'
  events = ['frame:adjustEnter', 'frame:adjustExit']

  // 현재 adjust 모드의 프레임 id (없으면 null)
  private _adjustFrameId: string | null = null

  // 바인딩 핸들러 보관 (dispose 시 정확히 같은 참조로 off)
  private readonly _boundBeforeTransform: (e: fabric.IEvent) => void
  private readonly _boundTransform: (e: fabric.IEvent) => void
  private readonly _boundTransformEnd: () => void
  private readonly _boundDblClick: (e: fabric.IEvent) => void
  private readonly _boundMouseDown: (e: fabric.IEvent) => void
  private readonly _boundSelectionCleared: () => void
  private readonly _boundAdjustModified: (e: fabric.IEvent) => void
  private readonly _boundAfterRender: (e: fabric.IEvent) => void
  private _boundKeyDown: ((e: KeyboardEvent) => void) | null = null

  constructor(canvas: fabric.Canvas, editor: Editor, options: PluginOption) {
    super(canvas, editor, options)

    this._boundBeforeTransform = this._onBeforeTransform.bind(this)
    this._boundTransform = this._onTransform.bind(this)
    this._boundTransformEnd = this._onTransformEnd.bind(this)
    this._boundDblClick = this._onDblClick.bind(this)
    this._boundMouseDown = this._onMouseDown.bind(this)
    this._boundSelectionCleared = this._onSelectionCleared.bind(this)
    this._boundAdjustModified = this._onAdjustModified.bind(this)
    this._boundAfterRender = this._onAfterRender.bind(this)

    canvas.on('before:transform', this._boundBeforeTransform)
    canvas.on('object:moving', this._boundTransform)
    canvas.on('object:scaling', this._boundTransform)
    canvas.on('object:rotating', this._boundTransform)
    canvas.on('object:modified', this._boundTransformEnd)
    canvas.on('mouse:up', this._boundTransformEnd)
    canvas.on('mouse:dblclick', this._boundDblClick)
    canvas.on('mouse:down', this._boundMouseDown)
    canvas.on('selection:cleared', this._boundSelectionCleared)
    canvas.on('object:modified', this._boundAdjustModified)
    canvas.on('after:render', this._boundAfterRender)
    // WorkspacePlugin 이 휠·핀치를 페이지 확대 대신 사진 확대로 넘길 수 있게 캔버스에 위임 객체를 둔다(플러그인 간 직접 참조 없음)
    ;(canvas as unknown as { __frameAdjust?: unknown }).__frameAdjust = {
      // 고객 편집의 사진틀 사진 편집 중(2026-12-10 — 사진인화 고정 틀에서 모든 사진틀로 확대). 템플릿 편집(editMode)은 종전 페이지 확대
      isActive: () => this._isPhotoFirstAdjust(),
      zoomBy: (ratio: number) => this.zoomAdjustBy(ratio),
      commit: () => this._commitAdjustZoom(),
    }
  }

  get hotkeys(): CanvasHotkey[] {
    // Esc 종료는 adjust 중에만 window keydown 으로 처리한다(전역 Esc preventDefault 가로채기 방지).
    return []
  }

  // ── 헬퍼 ──────────────────────────────────────────────────────────────

  /** 프레임에 채워진 사진(fillImage) 찾기 — parentLayerId 규약 */
  private _findFore(frame: fabric.Object | null | undefined): AnyObj | undefined {
    const fid = frame ? (frame as AnyObj).id : undefined
    if (!fid) return undefined
    return this._canvas.getObjects().find(
      (o) => (o as AnyObj).extensionType === 'fillImage' && (o as AnyObj).parentLayerId === fid
    ) as AnyObj | undefined
  }

  /** 채워진 프레임인지 (= 사진을 가진 프레임) */
  private _isFilledFrame(obj?: fabric.Object | null): boolean {
    if (!obj) return false
    return !!this._findFore(obj)
  }

  // ── 베이스라인 캡처 (상호작용 시작 시점의 변환행렬) ──────────────────

  private _onBeforeTransform(e: fabric.IEvent) {
    const target = (e as { transform?: { target?: fabric.Object } }).transform?.target
    this._captureBaseline(target)
  }

  /** 프레임/사진의 시작 변환행렬을 저장 — moving/scaling/rotating 델타 계산용 */
  private _captureBaseline(frame?: fabric.Object | null) {
    if (!frame || !this._isFilledFrame(frame)) return
    const fore = this._findFore(frame)
    ;(frame as AnyObj).__frameTxStart = frame.calcTransformMatrix()
    if (fore) (fore as AnyObj).__frameTxStart = fore.calcTransformMatrix()
  }

  // ── 그룹 동기화 (기본 모드: 프레임 변형 → 사진+마스크 동반) ──────────

  private _onTransform(e: fabric.IEvent) {
    // 틀 안 사진 편집(2026-12-09): 끌어서 옮길 때 사진이 틀(창)을 벗어나지 않게 보정.
    // 리스너를 새로 달지 않고 기존 object:moving 처리에 둔다(SmartGuides→FrameInteraction 리스너 순서 계약).
    if ((e as { transform?: { action?: string } }).transform?.action !== 'scale') this._onAdjustMoving(e)
    const frame = e.target as fabric.Object | undefined
    if (!frame) return
    // adjust 모드의 프레임은 evented=false 라 여기 들어오지 않지만 방어적으로 skip.
    if (this._adjustFrameId && (frame as AnyObj).id === this._adjustFrameId) return
    if (!this._isFilledFrame(frame)) return
    try {
      this._syncFromFrame(frame)
    } catch (err) {
      // 동기화 실패가 드래그 자체를 깨지 않도록 방어
      console.warn('[FrameInteractionPlugin] sync error', err)
    }
  }

  /**
   * 프레임이 시작 시점 대비 겪은 변환(델타 행렬)을 사진에 동일 적용하고,
   * 마스크 창(clipPath)은 프레임과 정확히 겹치도록 좌표를 직접 맞춘다.
   * 이동/스케일/회전을 행렬로 일괄 처리해 cover 비율·상대 오프셋을 보존한다.
   */
  private _syncFromFrame(frame: fabric.Object) {
    const fore = this._findFore(frame)
    if (!fore) return

    const start = (frame as AnyObj).__frameTxStart as number[] | undefined
    if (!start) {
      // 베이스라인이 없으면 이번 이벤트는 캡처만 (한 프레임 no-op)
      this._captureBaseline(frame)
      return
    }

    const foreStart = (fore as AnyObj).__frameTxStart as number[] | undefined
    const cur = frame.calcTransformMatrix()
    const delta = fabric.util.multiplyTransformMatrices(cur, fabric.util.invertTransform(start))

    if (foreStart) {
      const newM = fabric.util.multiplyTransformMatrices(delta, foreStart)
      const o = fabric.util.qrDecompose(newM)
      fore.set({
        scaleX: o.scaleX,
        scaleY: o.scaleY,
        skewX: o.skewX,
        skewY: o.skewY,
        angle: o.angle,
      })
      fore.setPositionByOrigin(new fabric.Point(o.translateX, o.translateY), 'center', 'center')
      fore.setCoords()
    }

    // 마스크 창은 absolutePositioned 라 캔버스 좌표를 직접 갱신해야 사진을 따라간다.
    const cp = (fore as AnyObj).clipPath as fabric.Object | undefined
    if (cp) {
      const fc = frame.getCenterPoint()
      // 사진인화: 유테(frameInsetMm)는 마스크 창(window)만 축소한다 — 창은 (프레임 ∩ 재단 상자) 기준이라
      // 도련 세트의 풀블리드 틀에서도 흰 띠가 재단 안에 남는다. inset px 는 PhotoPrintPlugin 이 둔 런타임 키를 쓰고, 틀 인스턴스가
      // undo 로 재생성돼 런타임 키가 없으면 직렬화된 frameInsetMm(mmToPxDisplay) + 캔버스 런타임 bleed 로 다시 계산한다.
      // 둘 다 없거나 0 이면 종전 1:1(scale = frame.scaleX/Y, 중심 = 프레임 중심) 그대로.
      const runtimeInset = (frame as AnyObj)[FRAME_INSET_PX_RUNTIME_KEY] as number | undefined
      const insetMm = (frame as AnyObj).frameInsetMm as number | undefined
      const insetPx =
        typeof runtimeInset === 'number' && Number.isFinite(runtimeInset)
          ? runtimeInset
          : typeof insetMm === 'number' && Number.isFinite(insetMm) && insetMm > 0
            ? mmToPxDisplay(insetMm)
            : 0
      if (insetPx > 0) {
        const bleed = (this._canvas as unknown as Record<string, unknown>)[PHOTO_PRINT_BLEED_PX_RUNTIME_KEY] as
          | number
          | undefined
        const win = resolveFrameWindowFor(frame, this._canvas, insetPx, typeof bleed === 'number' ? bleed : 0)
        ;(frame as AnyObj)[FRAME_WINDOW_RUNTIME_KEY] = win
        cp.set({
          left: win.cx,
          top: win.cy,
          scaleX: win.sx === 1 ? frame.scaleX : (frame.scaleX ?? 1) * win.sx,
          scaleY: win.sy === 1 ? frame.scaleY : (frame.scaleY ?? 1) * win.sy,
          angle: frame.angle,
          flipX: frame.flipX,
          flipY: frame.flipY,
        })
      } else {
        cp.set({
          left: fc.x,
          top: fc.y,
          scaleX: frame.scaleX,
          scaleY: frame.scaleY,
          angle: frame.angle,
          flipX: frame.flipX,
          flipY: frame.flipY,
        })
      }
      cp.setCoords()
    }

    this._canvas.requestRenderAll()
  }

  private _onTransformEnd() {
    // 베이스라인 정리 — 다음 상호작용에서 mouse:down/before:transform 가 재캡처
    this._canvas.getObjects().forEach((o) => {
      if ((o as AnyObj).__frameTxStart) delete (o as AnyObj).__frameTxStart
    })
  }

  // ── adjust(사진 조정) 모드 ────────────────────────────────────────────

  private _onDblClick(e: fabric.IEvent) {
    const target = e.target as fabric.Object | undefined
    if (this._isFilledFrame(target)) {
      this._enterAdjust(target as fabric.Object)
    }
  }

  // ── 공개 API — 더블클릭이 없는 터치 기기용 버튼 진입(ObjectActionBar 「사진 맞춤」) ──

  /** 사진이 채워진 프레임이라 adjust 모드에 들어갈 수 있는지 */
  canAdjust(obj?: fabric.Object | null): boolean {
    return this._isFilledFrame(obj)
  }

  /** adjust 모드 중인지(=선택된 사진이 이 프레임의 fillImage) */
  isAdjusting(): boolean {
    return this._adjustFrameId !== null
  }

  /** 버튼 진입 — 더블클릭과 같은 _enterAdjust 경로. 채워진 프레임이 아니면 false */
  enterAdjust(frame?: fabric.Object | null): boolean {
    if (!frame || !this._isFilledFrame(frame)) return false
    this._enterAdjust(frame)
    return this._adjustFrameId !== null
  }

  /** 버튼 종료(「완료」) — 프레임을 다시 선택 단위로 */
  exitAdjust(): void {
    this._exitAdjust(true)
  }

  /**
   * 프레임에 변환값을 코드로 적용하면서 채운 사진·마스크 창을 함께 옮긴다(「원래 배치로」 등).
   * 드래그와 같은 _syncFromFrame 경로 — 사진의 틀 안 상대 위치·배율은 유지된다.
   * 채워지지 않은 프레임이면 변환만 적용한다.
   */
  applyFrameTransform(frame: fabric.Object, props: Partial<fabric.IObjectOptions>): void {
    if (this._adjustFrameId && (frame as AnyObj).id === this._adjustFrameId) this._exitAdjust(false)
    const filled = this._isFilledFrame(frame)
    if (filled) this._captureBaseline(frame)
    frame.set(props)
    frame.setCoords()
    if (filled) {
      try {
        this._syncFromFrame(frame)
      } finally {
        this._onTransformEnd()
      }
    }
  }

  // ── 틀 안 사진 확대·축소(2026-12-09) — 휠·핀치(WorkspacePlugin 위임)·슬라이더 ──

  /** 사진을 덮을 창(사진 clipPath, 없으면 프레임)의 중심·크기(캔버스 좌표, 회전 없음 가정) */
  private _adjustWindow(frame: fabric.Object, fore: AnyObj): { cx: number; cy: number; w: number; h: number } {
    const cp = fore.clipPath as fabric.Object | undefined
    const box = cp && (cp as AnyObj).absolutePositioned ? cp : frame
    const c = box.getCenterPoint()
    return { cx: c.x, cy: c.y, w: box.getScaledWidth(), h: box.getScaledHeight() }
  }

  /** 사진이 창을 다 덮는 최소 배율(scaleX 기준) */
  private _coverScale(frame: fabric.Object, fore: AnyObj): number {
    const win = this._adjustWindow(frame, fore)
    const w = Number(fore.width) || 0
    const h = Number(fore.height) || 0
    if (!(w > 0) || !(h > 0)) return Number(fore.scaleX) || 1
    const sx = Number(fore.scaleX) || 1
    const sy = Number(fore.scaleY) || sx
    // 사진을 90°·270° 돌렸으면 화면에서 가로·세로가 바뀐다
    if (FrameInteractionPlugin._isQuarterTurned(fore)) return Math.max(win.w / (h * (sy / sx)), win.h / w)
    // 가로·세로 비를 유지한 채(scaleY/scaleX 고정) 두 변이 모두 창 이상이 되는 scaleX
    return Math.max(win.w / w, (win.h / h) * (sx / sy))
  }

  /** 사진이 90°·270° 돌아가 있는가(화면 가로·세로가 바뀜) */
  private static _isQuarterTurned(fore: AnyObj): boolean {
    const a = (((Number(fore.angle) || 0) % 360) + 360) % 360
    return a === 90 || a === 270
  }

  /** 사진 각도가 90° 단위인가(0·90·180·270) */
  private static _isRightAngle(fore: AnyObj): boolean {
    const a = (((Number(fore.angle) || 0) % 360) + 360) % 360
    return a % 90 === 0
  }

  /** 사진 중심을 창을 벗어나지 않는 범위로 보정(회전된 틀·90° 단위가 아닌 사진은 건너뜀) */
  private _clampToWindow(frame: fabric.Object, fore: AnyObj): void {
    if ((frame.angle ?? 0) % 360 !== 0 || !FrameInteractionPlugin._isRightAngle(fore)) return
    const win = this._adjustWindow(frame, fore)
    const turned = FrameInteractionPlugin._isQuarterTurned(fore)
    const fw = turned ? (fore as fabric.Object).getScaledHeight() : (fore as fabric.Object).getScaledWidth()
    const fh = turned ? (fore as fabric.Object).getScaledWidth() : (fore as fabric.Object).getScaledHeight()
    const c = (fore as fabric.Object).getCenterPoint()
    const dx = Math.max(0, (fw - win.w) / 2)
    const dy = Math.max(0, (fh - win.h) / 2)
    const nx = Math.min(win.cx + dx, Math.max(win.cx - dx, c.x))
    const ny = Math.min(win.cy + dy, Math.max(win.cy - dy, c.y))
    if (nx !== c.x || ny !== c.y) {
      ;(fore as fabric.Object).setPositionByOrigin(new fabric.Point(nx, ny), 'center', 'center')
    }
  }

  private _adjustPair(): { frame: fabric.Object; fore: AnyObj } | null {
    if (!this._adjustFrameId) return null
    const frame = this._canvas.getObjects().find((o) => (o as AnyObj).id === this._adjustFrameId)
    const fore = frame ? this._findFore(frame) : undefined
    return frame && fore ? { frame, fore } : null
  }

  /**
   * 「사진 우선」 틀인가 — 사진인화 고정 틀(__keepFrame)이거나 고객 편집(editMode 아님)의 사진틀.
   * 사진 우선 틀은 탭하면 바로 틀 안 사진 편집, 휠·핀치는 사진 확대, 끌어도 틀 안에 빈 곳이 생기지 않게 보정,
   * 사진 핸들은 숨긴다(2026-12-10 — 캘린더 등 모든 사진틀로 확대). 템플릿 편집(editMode)은 종전 동작.
   */
  isPhotoFirstFrame(frame?: fabric.Object | null): boolean {
    if (!frame) return false
    if ((frame as AnyObj).__keepFrame === true) return true
    return !this._isEditMode()
  }

  private _isEditMode(): boolean {
    return !!(this._options as { editMode?: boolean } | undefined)?.editMode
  }

  /** 편집 중인 틀이 사진 우선 틀인가 */
  private _isPhotoFirstAdjust(): boolean {
    const pair = this._adjustPair()
    return !!pair && this.isPhotoFirstFrame(pair.frame)
  }

  private _onAdjustMoving(e: fabric.IEvent) {
    const pair = this._adjustPair()
    if (!pair || !this.isPhotoFirstFrame(pair.frame)) return
    if (e.target !== (pair.fore as unknown as fabric.Object)) return
    this._clampToWindow(pair.frame, pair.fore)
  }

  /** 확대 배율 비(1 = 그대로). 창 중심을 기준으로 확대하고 최소(창을 덮음)~최대(최소의 8배) 사이로 묶는다 */
  zoomAdjustBy(ratio: number): boolean {
    const pair = this._adjustPair()
    if (!pair || !Number.isFinite(ratio) || ratio <= 0) return false
    const { frame, fore } = pair
    const fo = fore as unknown as fabric.Object
    const oldSx = Number(fore.scaleX) || 1
    const oldSy = Number(fore.scaleY) || oldSx
    const min = this._coverScale(frame, fore)
    const max = min * FrameInteractionPlugin.MAX_ZOOM
    const nextSx = Math.min(max, Math.max(min, oldSx * ratio))
    const k = nextSx / oldSx
    if (k === 1) return false
    const win = this._adjustWindow(frame, fore)
    const c = fo.getCenterPoint()
    fo.set({ scaleX: nextSx, scaleY: oldSy * k })
    fo.setPositionByOrigin(new fabric.Point(win.cx + (c.x - win.cx) * k, win.cy + (c.y - win.cy) * k), 'center', 'center')
    this._clampToWindow(frame, fore)
    fo.setCoords()
    this._canvas.requestRenderAll()
    this._zoomDirty = true
    return true
  }

  /** 슬라이더용 — 현재 배율을 최소 대비 비(1~MAX_ZOOM)로. 편집 중이 아니면 null */
  getAdjustZoom(): { value: number; min: number; max: number } | null {
    const pair = this._adjustPair()
    if (!pair) return null
    const min = this._coverScale(pair.frame, pair.fore)
    const value = (Number(pair.fore.scaleX) || 1) / min
    return { value: Math.max(1, Math.min(FrameInteractionPlugin.MAX_ZOOM, value)), min: 1, max: FrameInteractionPlugin.MAX_ZOOM }
  }

  /** 슬라이더용 — 최소 대비 비로 배율을 정한다 */
  setAdjustZoom(value: number): boolean {
    const cur = this.getAdjustZoom()
    if (!cur || !Number.isFinite(value) || value <= 0) return false
    return this.zoomAdjustBy(value / cur.value)
  }

  /** 확대 조작이 끝났을 때 1회 — 저장·되돌리기 기록(object:modified) */
  private _commitAdjustZoom(): void {
    if (!this._zoomDirty) return
    this._zoomDirty = false
    const pair = this._adjustPair()
    if (pair) this._canvas.fire('object:modified', { target: pair.fore as unknown as fabric.Object })
  }

  private _zoomDirty = false
  static readonly MAX_ZOOM = 8

  /**
   * 틀 안 사진을 90° 단위로 돌린다(2026-12-10). 창 중심 기준으로 돌리고, 돌린 뒤 창을 다 덮지 못하면 덮는 배율까지 키운 뒤
   * 빈 곳이 없게 위치를 보정한다. 저장·되돌리기 기록은 1회(object:modified).
   */
  rotateAdjustBy(degrees: number): boolean {
    const pair = this._adjustPair()
    if (!pair || !Number.isFinite(degrees) || degrees % 90 !== 0 || degrees === 0) return false
    const { frame, fore } = pair
    const fo = fore as unknown as fabric.Object
    const win = this._adjustWindow(frame, fore)
    const c = fo.getCenterPoint()
    const rad = fabric.util.degreesToRadians(degrees)
    const p = fabric.util.rotatePoint(new fabric.Point(c.x, c.y), new fabric.Point(win.cx, win.cy), rad)
    const nextAngle = ((((Number(fore.angle) || 0) + degrees) % 360) + 360) % 360
    fo.set({ angle: nextAngle })
    fo.setPositionByOrigin(p, 'center', 'center')
    this._ensureCover(frame, fore)
    this._clampToWindow(frame, fore)
    fo.setCoords()
    this._canvas.requestRenderAll()
    this._canvas.fire('object:modified', { target: fo })
    return true
  }

  /** 「처음 맞춤」 — 회전 없이, 창을 꽉 채우는 배율로 창 가운데에 둔다(2026-12-10) */
  resetAdjust(): boolean {
    const pair = this._adjustPair()
    if (!pair) return false
    const { frame, fore } = pair
    const fo = fore as unknown as fabric.Object
    const win = this._adjustWindow(frame, fore)
    fo.set({ angle: 0 })
    const ratio = (Number(fore.scaleY) || 1) / (Number(fore.scaleX) || 1)
    const sx = this._coverScale(frame, fore)
    fo.set({ scaleX: sx, scaleY: sx * ratio })
    fo.setPositionByOrigin(new fabric.Point(win.cx, win.cy), 'center', 'center')
    fo.setCoords()
    this._canvas.requestRenderAll()
    this._canvas.fire('object:modified', { target: fo })
    return true
  }

  /** 사진이 창을 다 덮지 못하면 덮는 배율까지 키운다(가로·세로 비 유지) */
  private _ensureCover(frame: fabric.Object, fore: AnyObj): void {
    const min = this._coverScale(frame, fore)
    const sx = Number(fore.scaleX) || 1
    if (sx >= min) return
    const k = min / sx
    ;(fore as unknown as fabric.Object).set({ scaleX: min, scaleY: (Number(fore.scaleY) || sx) * k })
  }

  /** 틀 안 사진 편집 표시색(테두리·핸들) — 틀(브랜드색)과 구분 */
  static readonly PHOTO_COLOR = '#F59E0B'
  /** 틀 밖으로 나간 사진의 투명도(화면 전용) */
  static readonly OUTSIDE_ALPHA = 0.35

  /** 핸들로 크기를 바꾼 뒤(놓을 때) 틀을 다 덮지 못하면 꽉 채움으로 키우고, 빈 곳이 없게 위치를 보정한다 */
  private _onAdjustModified(e: fabric.IEvent) {
    const pair = this._adjustPair()
    if (!pair || !this.isPhotoFirstFrame(pair.frame)) return
    if (e.target !== (pair.fore as unknown as fabric.Object)) return
    this._ensureCover(pair.frame, pair.fore)
    this._clampToWindow(pair.frame, pair.fore)
    ;(pair.fore as unknown as fabric.Object).setCoords()
    this._canvas.requestRenderAll()
  }

  /** 창(사진 clipPath, 없으면 틀)의 네 꼭짓점(캔버스 좌표) */
  private _windowCorners(frame: fabric.Object, fore: AnyObj): Array<{ x: number; y: number }> | null {
    const cp = fore.clipPath as fabric.Object | undefined
    const box = cp && (cp as AnyObj).absolutePositioned ? cp : frame
    const util = fabric.util as unknown as {
      transformPoint?: (p: { x: number; y: number }, m: number[]) => { x: number; y: number }
    }
    if (typeof box.calcTransformMatrix !== 'function' || typeof util.transformPoint !== 'function') return null
    const m = box.calcTransformMatrix()
    const w = (Number(box.width) || 0) / 2
    const h = (Number(box.height) || 0) / 2
    return [
      [-w, -h],
      [w, -h],
      [w, h],
      [-w, h],
    ].map(([x, y]) => util.transformPoint!(new fabric.Point(x, y), m))
  }

  /**
   * 화면 전용(내보내기·썸네일·PDF 무영향 — 메인 캔버스 컨텍스트에서만): 틀 안 사진 편집 중이면
   * ① 틀 밖으로 나간 사진을 흐리게 그려 전체 사진을 보며 맞출 수 있게 하고 ② 틀 윤곽을 틀 색 선으로 그린다.
   */
  private _onAfterRender(e: fabric.IEvent) {
    if (!this._adjustFrameId) return
    const ctx = (e as unknown as { ctx?: CanvasRenderingContext2D }).ctx
    const main = (this._canvas as unknown as { contextContainer?: CanvasRenderingContext2D }).contextContainer
    if (!ctx || !main || ctx !== main) return
    const pair = this._adjustPair()
    if (!pair || !this.isPhotoFirstFrame(pair.frame)) return
    const { frame, fore } = pair
    const corners = this._windowCorners(frame, fore)
    const vpt = this._canvas.viewportTransform
    if (!corners || !vpt) return
    const retina =
      typeof (this._canvas as unknown as { getRetinaScaling?: () => number }).getRetinaScaling === 'function'
        ? (this._canvas as unknown as { getRetinaScaling: () => number }).getRetinaScaling()
        : 1
    const zoom = Math.abs(vpt[0]) || 1
    const path = () => {
      ctx.moveTo(corners[0].x, corners[0].y)
      for (let i = 1; i < corners.length; i++) ctx.lineTo(corners[i].x, corners[i].y)
      ctx.closePath()
    }
    ctx.save()
    try {
      ctx.setTransform(retina, 0, 0, retina, 0, 0)
      ctx.transform(vpt[0], vpt[1], vpt[2], vpt[3], vpt[4], vpt[5])
      const el = (fore as AnyObj)._element as (CanvasImageSource & { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number }) | undefined
      const fo = fore as unknown as fabric.Object
      if (el && typeof fo.calcTransformMatrix === 'function') {
        // ① 창 밖만(evenodd) — 창 안은 이미 선명하게 그려져 있다
        ctx.save()
        ctx.beginPath()
        ctx.rect(-1e6, -1e6, 2e6, 2e6)
        path()
        ctx.clip('evenodd')
        ctx.globalAlpha = FrameInteractionPlugin.OUTSIDE_ALPHA
        const m = fo.calcTransformMatrix()
        ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5])
        const w = Number(fore.width) || 0
        const h = Number(fore.height) || 0
        const ew = Number(el.naturalWidth || el.width) || w
        const eh = Number(el.naturalHeight || el.height) || h
        const sx = Math.max(0, Number(fore.cropX) || 0)
        const sy = Math.max(0, Number(fore.cropY) || 0)
        if (w > 0 && h > 0) ctx.drawImage(el, sx, sy, Math.min(ew, w), Math.min(eh, h), -w / 2, -h / 2, w, h)
        ctx.restore()
      }
      // ② 틀 윤곽(틀 색)
      ctx.beginPath()
      path()
      ctx.lineWidth = 1.5 / zoom
      ctx.strokeStyle = ((frame as AnyObj).borderColor as string) || '#2563EB'
      ctx.stroke()
    } catch {
      // 화면 표시용 — 실패해도 편집은 계속
    } finally {
      ctx.restore()
    }
    // fabric 은 핸들을 after:render 전에 그린다 → 흐린 사진이 핸들을 덮지 않게 핸들을 한 번 더 그린다
    if (this._canvas.getActiveObject?.() === (fore as unknown as fabric.Object)) {
      const draw = (this._canvas as unknown as { drawControls?: (c: CanvasRenderingContext2D) => void }).drawControls
      if (typeof draw === 'function') draw.call(this._canvas, ctx)
    }
  }

  /** 편집 중인 사진의 틀 */
  getAdjustFrame(): fabric.Object | null {
    return this._adjustPair()?.frame ?? null
  }

  private _enterAdjust(frame: fabric.Object) {
    const fore = this._findFore(frame)
    if (!fore) return
    const fid = (frame as AnyObj).id as string
    if (this._adjustFrameId === fid) return
    if (this._adjustFrameId) this._exitAdjust(false)

    this._adjustFrameId = fid

    // 직전 상태를 보존했다가 종료 시 복원
    ;(fore as AnyObj).__frameAdjustPrev = {
      selectable: fore.selectable,
      evented: fore.evented,
      hasControls: fore.hasControls,
      borderColor: (fore as AnyObj).borderColor,
      cornerColor: (fore as AnyObj).cornerColor,
      cornerStrokeColor: (fore as AnyObj).cornerStrokeColor,
      lockUniScaling: (fore as AnyObj).lockUniScaling,
      lockScalingFlip: (fore as AnyObj).lockScalingFlip,
      controlsVisibility: (fore as AnyObj)._controlsVisibility ? { ...(fore as AnyObj)._controlsVisibility } : undefined,
    }
    ;(frame as AnyObj).__frameAdjustPrevEvented = frame.evented

    // 사진 우선 틀(2026-12-10): 틀과 구분되는 주황 테두리·모서리 핸들(비율 유지 크기 조절만, 변·회전 핸들 없음).
    // 틀 밖으로 나간 사진은 흐리게, 틀 윤곽은 틀 색으로 보인다(_onAfterRender, 화면 전용). 놓았을 때 틀을 다 덮지 못하면
    // 꽉 채움으로 되돌린다(_onAdjustModified). 템플릿 편집(editMode)의 일반 틀은 종전 핸들 그대로.
    const photoFirst = this.isPhotoFirstFrame(frame)
    fore.set({ selectable: true, evented: true, hasControls: true })
    if (photoFirst) {
      fore.set({
        borderColor: FrameInteractionPlugin.PHOTO_COLOR,
        cornerColor: '#FFFFFF',
        cornerStrokeColor: FrameInteractionPlugin.PHOTO_COLOR,
        lockUniScaling: true,
        lockScalingFlip: true,
      } as Partial<fabric.Object>)
      const setVis = (fore as AnyObj).setControlsVisibility as ((v: Record<string, boolean>) => void) | undefined
      if (typeof setVis === 'function') setVis.call(fore, { mt: false, mb: false, ml: false, mr: false, mtr: false })
    }
    fore.setCoords()
    frame.set({ evented: false })
    this._canvas.setActiveObject(fore)
    this._canvas.requestRenderAll()

    // adjust 중에만 Esc 리스너 활성 (전역 Esc 를 평소엔 가로채지 않음)
    if (!this._boundKeyDown) {
      this._boundKeyDown = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') this._exitAdjust(true)
      }
      window.addEventListener('keydown', this._boundKeyDown)
    }

    this._editor.emit('frame:adjustEnter', { frameId: fid })
  }

  /**
   * @param reselectFrame 종료 후 프레임을 다시 단위 선택할지.
   *   빈 곳/다른 객체 클릭으로 종료할 땐 false(클릭한 대상 선택을 fabric 에 맡김).
   */
  private _exitAdjust(reselectFrame = true) {
    if (!this._adjustFrameId) return
    this._commitAdjustZoom()
    const fid = this._adjustFrameId
    const frame = this._canvas.getObjects().find((o) => (o as AnyObj).id === fid)
    const fore = frame ? this._findFore(frame) : undefined

    if (fore) {
      const prev = (fore as AnyObj).__frameAdjustPrev as
        | {
            selectable?: boolean
            evented?: boolean
            hasControls?: boolean
            borderColor?: string
            cornerColor?: string
            cornerStrokeColor?: string
            lockUniScaling?: boolean
            lockScalingFlip?: boolean
            controlsVisibility?: Record<string, boolean>
          }
        | undefined
      fore.set({
        selectable: prev?.selectable ?? false,
        evented: prev?.evented ?? false,
        hasControls: prev?.hasControls ?? true,
      })
      if (prev) {
        // 편집 중에만 쓴 사진 핸들 모양을 되돌린다(인스턴스 값이 없던 속성은 지워 prototype 기본값으로)
        for (const k of ['borderColor', 'cornerColor', 'cornerStrokeColor', 'lockUniScaling', 'lockScalingFlip'] as const) {
          if (prev[k] === undefined) delete (fore as AnyObj)[k]
          else (fore as Record<string, unknown>)[k] = prev[k]
        }
        if (prev.controlsVisibility) (fore as AnyObj)._controlsVisibility = prev.controlsVisibility
        else delete (fore as AnyObj)._controlsVisibility
      }
      delete (fore as AnyObj).__frameAdjustPrev
      fore.setCoords()
    }
    if (frame) {
      const prevEv = (frame as AnyObj).__frameAdjustPrevEvented
      frame.set({ evented: prevEv === undefined ? true : prevEv })
      delete (frame as AnyObj).__frameAdjustPrevEvented
    }

    this._adjustFrameId = null
    if (this._boundKeyDown) {
      window.removeEventListener('keydown', this._boundKeyDown)
      this._boundKeyDown = null
    }

    if (reselectFrame && frame) {
      this._canvas.setActiveObject(frame)
    }
    this._canvas.requestRenderAll()
    this._editor.emit('frame:adjustExit', { frameId: fid })
  }

  private _onMouseDown(e: fabric.IEvent) {
    if (!this._adjustFrameId) {
      // 평상시: 채워진 프레임을 누르면 베이스라인 캡처(before:transform 보강)
      this._captureBaseline(e.target as fabric.Object | undefined)
      return
    }
    // adjust 중: 사진(fore)이 아닌 곳을 누르면 종료
    const frame = this._canvas.getObjects().find((o) => (o as AnyObj).id === this._adjustFrameId)
    const fore = this._findFore(frame)
    const target = e.target as fabric.Object | undefined
    if (!target || (fore && target !== fore)) {
      // 다른 객체를 눌렀다면 그 객체 선택을 fabric 에 맡기기 위해 재선택 생략
      this._exitAdjust(false)
    }
  }

  private _onSelectionCleared() {
    if (this._adjustFrameId) this._exitAdjust(false)
  }

  // ── 정리 ──────────────────────────────────────────────────────────────

  dispose() {
    const c = this._canvas
    c.off('before:transform', this._boundBeforeTransform)
    c.off('object:moving', this._boundTransform)
    c.off('object:scaling', this._boundTransform)
    c.off('object:rotating', this._boundTransform)
    c.off('object:modified', this._boundTransformEnd)
    c.off('mouse:up', this._boundTransformEnd)
    c.off('mouse:dblclick', this._boundDblClick)
    c.off('mouse:down', this._boundMouseDown)
    c.off('selection:cleared', this._boundSelectionCleared)
    c.off('object:modified', this._boundAdjustModified)
    c.off('after:render', this._boundAfterRender)
    delete (c as unknown as { __frameAdjust?: unknown }).__frameAdjust
    if (this._boundKeyDown) {
      window.removeEventListener('keydown', this._boundKeyDown)
      this._boundKeyDown = null
    }
  }
}

export default FrameInteractionPlugin
