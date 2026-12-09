import { useCallback, useEffect } from 'react'
import { useAppStore } from '@/stores/useAppStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { showToast } from '@/stores/useToastStore'
import { isLowResToastSuppressed, lowResToastMessage } from '@/utils/lowResPhotos'
import { type SpreadPlugin, FONT_SUBSTITUTED_EVENT, type FontSubstitutedEvent } from '@storige/canvas-core'
import type { SpreadRegion } from '@storige/types'

/**
 * 표지 region 인식 helper.
 *
 * SpreadPlugin이 활성(spread 모드)일 때 canvas X 좌표 → SpreadRegion 매핑을 반환.
 * spread 모드가 아니면 null.
 *
 * 사용 예 (composite/spread 모드 객체 추가 위치 결정):
 *   const resolveRegion = useCoverRegion()
 *   const region = resolveRegion(canvasX)
 *   if (region) {
 *     newObject.set('meta', { anchor: { kind: 'region', xNorm: ..., yNorm: ... } })
 *   }
 *
 * 활용:
 *   1. 객체 추가 시 마우스 이벤트 좌표 → region 매핑 → ObjectAnchor 저장
 *   2. 객체 드래그 종료(modified) 시 새 region 결정 → 메타 갱신
 *   3. 책등 폭 변경 시 region 객체 자동 재배치 (SpreadPlugin.computeResizedLayout)
 */
export function useCoverRegion() {
  const getPlugin = useAppStore((s) => s.getPlugin)
  const isSpreadMode = useAppStore((s) => s.isSpreadMode)

  return useCallback(
    (canvasX: number): SpreadRegion | null => {
      if (!isSpreadMode) return null
      const plugin = getPlugin<SpreadPlugin>('SpreadPlugin')
      return plugin?.getRegionAtX(canvasX) ?? null
    },
    [getPlugin, isSpreadMode]
  )
}

/**
 * 활성 페이지가 표지 그룹인지 + spreadConfig가 있는지 검사.
 * Composite/Spread 모드의 객체 region 인식 활성 여부 판단에 사용.
 */
export function useIsCoverContext(): boolean {
  const isSpreadMode = useAppStore((s) => s.isSpreadMode)
  const spreadConfig = useSettingsStore((s) => s.spreadConfig)
  return isSpreadMode && spreadConfig != null
}

/**
 * Spread 모드에서 신규 객체에 region 앵커 메타를 자동 부여.
 *
 * SpreadPlugin은 object:modified로 메타를 갱신하지만(3b-iii), 객체가 막 추가된 직후에는
 * meta.regionRef/anchor가 비어 있다. 이 훅이 object:added를 구독해
 * SpreadLayoutEngine.resolveRegionRef로 동일한 히스테리시스 로직을 한 번 적용해
 * 첫 add 시점부터 region 메타가 정확히 부여되도록 보장한다.
 *
 * 비-spread 모드 / SpreadPlugin 미장착 / 시스템 객체에 대해서는 무동작.
 */
export function useSpreadAutoAnchor(ready: boolean): void {
  const isSpreadMode = useAppStore((s) => s.isSpreadMode)
  const editor = useAppStore((s) => s.editor)
  const canvas = useAppStore((s) => s.canvas)

  useEffect(() => {
    if (!ready || !isSpreadMode || !canvas || !editor) return

    const spreadPlugin = editor.getPlugin<SpreadPlugin>('SpreadPlugin')
    if (!spreadPlugin) return

    const handler = (e: { target?: any }) => {
      const target = e?.target
      if (!target) return
      if (target.meta?.system) return
      if (target.meta?.regionRef !== undefined) return

      // ⚠️ 좌표계 주의: `target.getBoundingRect()`
      // (무인자 = viewport 좌표, 줌·팬 의존)를 resolveRegionRef(content 좌표 엔진)에 그대로
      // 넘기면 fit-zoom(≈0.49)에서 front-cover 객체를 back-cover 로 오판/재앵커하고, 오염된
      // anchor 가 다음 책등가변(repositionObjects) 때 객체를 반대편 표지로 텔레포트시킨다.
      // SpreadPlugin.resolveRegionMetaForObject 가 scene bbox(getBoundingRect(true,true))
      // → content 변환을 캡슐화한다 — 외부에서는 반드시 이 API 를 사용.
      const result = spreadPlugin.resolveRegionMetaForObject(target, null)
      if (!result) return

      if (!target.meta) target.meta = {}
      target.meta.regionRef = result.regionRef
      target.meta.primaryRegionHint = result.primaryRegionHint
      target.meta.anchor = result.anchor
    }

    canvas.on('object:added', handler)
    return () => {
      canvas.off('object:added', handler)
    }
  }, [ready, isSpreadMode, canvas, editor])
}

/**
 * 책등 폭 변경 후 캔버스 밖으로 이탈한 객체가 있을 때 toast 알림
 * (책등 폭 변경 후 캔버스 밖 객체 안내).
 *
 * `SpreadPlugin.checkObjectsOutOfBounds`가 `resizeSpine` 마지막에 발행하는
 * `spreadObjectsOutOfBounds` 이벤트를 구독해 사용자에게 warning toast 표시.
 */
export function useSpreadOutOfBoundsToast(ready: boolean): void {
  const isSpreadMode = useAppStore((s) => s.isSpreadMode)
  const editor = useAppStore((s) => s.editor)

  useEffect(() => {
    if (!ready || !isSpreadMode || !editor) return

    const handler = (payload: { count: number; autoRelocated?: boolean }) => {
      const count = payload?.count ?? 0
      if (count <= 0) return
      const msg = payload.autoRelocated
        ? `책등 폭 변경: ${count}개 객체를 작업 영역 안으로 자동 재배치했습니다. 위치를 확인해 주세요.`
        : `책등 폭이 변경되어 ${count}개 객체가 작업 영역을 벗어났습니다. 위치를 확인해 주세요.`
      showToast(msg, payload.autoRelocated ? 'info' : 'warning', 5000)
    }

    // 책등 콘텐츠 오버플로우(책등이 좁아져 책등 객체가 표지 침범) 경고.
    // 텍스트 자동 축소는 하지 않음(폰트품질 보존) — 사용자에게 조정 안내만.
    const spineHandler = (payload: { count: number; spineWidthMm?: number }) => {
      const count = payload?.count ?? 0
      if (count <= 0) return
      showToast(
        `책등 폭(${payload?.spineWidthMm ?? '?'}mm)이 좁아 책등 객체 ${count}개가 표지를 침범합니다. 책등 텍스트/이미지 크기를 줄이거나 위치를 조정해 주세요.`,
        'warning',
        6000,
      )
    }

    editor.on('spreadObjectsOutOfBounds', handler)
    editor.on('spreadSpineOverflow', spineHandler)
    return () => {
      editor.off?.('spreadObjectsOutOfBounds', handler)
      editor.off?.('spreadSpineOverflow', spineHandler)
    }
  }, [ready, isSpreadMode, editor])
}

/**
 * 객체가 재단선(트림박스)을 벗어났을 때 warning toast 알림 (화면 가이드).
 *
 * `WorkspacePlugin`이 object:modified / object:moving / object:scaling 시 발행하는
 * `objectOutOfTrim` { count, objects } 이벤트를 구독해 사용자에게 경고 toast 표시.
 *
 * spread 모드와 무관하게 일반 편집 모드에서도 동작한다 (가드는 ready/editor 만).
 * 출력/저장 동작에는 영향 없음 — 순수 화면 경고.
 *
 * 드래그/리사이즈 중 연속 발행되므로, 동일 메시지를 매 프레임 띄우지 않도록
 * 마지막 표시 후 짧은 쿨다운(throttle)을 둔다.
 */
export function useObjectOutOfTrimToast(ready: boolean): void {
  const editor = useAppStore((s) => s.editor)

  useEffect(() => {
    if (!ready || !editor) return

    let lastShownAt = 0
    const COOLDOWN_MS = 2000

    const handler = (payload: { count: number; objects?: unknown[] }) => {
      const count = payload?.count ?? 0
      if (count <= 0) return
      const now = Date.now()
      if (now - lastShownAt < COOLDOWN_MS) return
      lastShownAt = now
      showToast(
        `재단선을 벗어난 객체가 ${count}개 있습니다 — 인쇄 시 잘릴 수 있습니다.`,
        'warning',
        4000,
      )
    }

    editor.on('objectOutOfTrim', handler)
    return () => {
      editor.off?.('objectOutOfTrim', handler)
    }
  }, [ready, editor])
}

/**
 * 재단/안전영역 침범 실시간 경고 toast (화면 가이드).
 *
 * `SafeZoneWarningPlugin`(canvas-core) 이 object:moving/scaling 중 침범 **진입 전이**
 * 시 1회 발행하는 `safeZoneViolation` 이벤트를 구독해 안내 toast 를 띄운다
 * (경계 강조 오버레이는 플러그인이 캔버스에서 직접 처리 — 여기는 문구만).
 *
 * 플러그인이 전이 기반 디바운스를 하지만, 드래그 반복으로 전이가 잦을 수 있어
 * useObjectOutOfTrimToast 와 동일한 쿨다운을 한 겹 더 둔다.
 */
export function useSafeZoneWarningToast(ready: boolean): void {
  const editor = useAppStore((s) => s.editor)

  useEffect(() => {
    if (!ready || !editor) return

    let lastShownAt = 0
    const COOLDOWN_MS = 2000

    const handler = () => {
      const now = Date.now()
      if (now - lastShownAt < COOLDOWN_MS) return
      lastShownAt = now
      showToast('중요한 내용은 재단 안전선 안쪽에 배치해 주세요.', 'warning', 3500)
    }

    editor.on('safeZoneViolation', handler)
    return () => {
      editor.off?.('safeZoneViolation', handler)
    }
  }, [ready, editor])
}

/**
 * 배치 이미지 유효 DPI 실시간 경고 toast (화면 가이드 — 업계 표준 table stakes).
 *
 * `ImageDpiWarningPlugin`(canvas-core) 이 object:added/modified 시 이미지 유효 DPI 가
 * 인쇄 최소 기준(150DPI) **미만으로 진입하는 전이**에서 1회 발행하는 `imageLowDpi`
 * 이벤트를 구독해 안내 toast 를 띄운다 (판정·객체별 디바운스는 플러그인 담당 — 여기는 문구만).
 *
 * 플러그인이 객체별 전이 디바운스를 하지만, 여러 이미지 동시 배치(세션 로드 등)로
 * 발행이 몰릴 수 있어 useSafeZoneWarningToast 와 동일한 쿨다운을 한 겹 더 둔다.
 * 순수 화면 경고 — 저장/출력/차단 동작 없음. 문구는 단계별(150dpi 미만·100dpi 미만, lowResPhotos).
 */
export function useImageLowDpiToast(ready: boolean): void {
  const editor = useAppStore((s) => s.editor)

  useEffect(() => {
    if (!ready || !editor) return

    let lastShownAt = 0
    const COOLDOWN_MS = 2000

    const handler = (payload: { dpi: number; objectId?: string }) => {
      const dpi = Math.round(payload?.dpi ?? 0)
      if (dpi <= 0) return
      // 관리자 템플릿 작업·편집완료 처리 중(PDF 생성이 객체를 다시 앉힘)에는 알리지 않는다
      if (useSettingsStore.getState().currentSettings.editMode || isLowResToastSuppressed()) return
      const message = lowResToastMessage(dpi)
      if (!message) return
      const now = Date.now()
      if (now - lastShownAt < COOLDOWN_MS) return
      lastShownAt = now
      showToast(message, 'warning', 5000)
    }

    editor.on('imageLowDpi', handler)
    return () => {
      editor.off?.('imageLowDpi', handler)
    }
  }, [ready, editor])
}

/**
 * 미등록 폰트 → 기본 폰트 대체 안내 toast.
 *
 * `FontPlugin` 이 텍스트의 fontFamily 를 라이브러리에서 찾지 못해 기본 폰트로 대체할 때
 * (fabric 기본값 'Times New Roman', 삭제·비활성화된 라이브러리 폰트, 로드 실패 폴백 'Arial' 등)
 * 요청 패밀리당 1회 발행하는 `fontSubstituted` 이벤트를 구독해 사용자에게 알린다.
 * 종전에는 화면은 브라우저 대체 글꼴, PDF 는 저해상 래스터(PNG)로 나가면서 아무 안내가 없었다.
 *
 * 대체는 세션 로드(beforeLoad/afterLoad) 중에 일어나 `ready` 이전일 수 있으므로, 구독 시점에
 * FontPlugin 이 보관한 대체 내역(`getFontSubstitutions`)을 먼저 재생한다.
 * 순수 화면 안내 — 저장/출력/차단 동작 없음(대체 자체는 canvas-core 가 수행).
 */
export function useFontSubstitutionToast(ready: boolean): void {
  const editor = useAppStore((s) => s.editor)

  useEffect(() => {
    if (!ready || !editor) return

    const notified = new Set<string>()
    const notify = (payload: FontSubstitutedEvent) => {
      const requested = payload?.requested?.trim()
      const applied = payload?.applied?.trim()
      if (!requested || !applied || notified.has(requested)) return
      notified.add(requested)
      showToast(
        `등록되지 않은 폰트 '${requested}' 은(는) 기본 폰트 '${applied}' 로 대체되어 인쇄됩니다. 글꼴 메뉴에서 다른 폰트를 선택할 수 있습니다.`,
        'warning',
        6000,
      )
    }

    const fontPlugin = editor.getPlugin?.('FontPlugin') as
      | { getFontSubstitutions?: () => FontSubstitutedEvent[] }
      | undefined
    fontPlugin?.getFontSubstitutions?.().forEach(notify)

    editor.on(FONT_SUBSTITUTED_EVENT, notify)
    return () => {
      editor.off?.(FONT_SUBSTITUTED_EVENT, notify)
    }
  }, [ready, editor])
}

/**
 * 무선제본 얇은 책등 텍스트 배치 경고 toast.
 *
 * 무선 책등이 SPINE_TEXT_MIN_WIDTH_MM(3mm) 미만이면 책등 글자가 접힘·재단
 * 편차로 표지면에 걸릴 수 있어 배치 자체를 권장하지 않는다(제작 안내 관행).
 * 순수 화면 경고 — 출력/저장/차단 동작 없음.
 *
 * 트리거 2종:
 *  (a) spineWidthChange(SpreadPlugin resizeSpine — 종전 구독자 0건 이벤트 활용):
 *      새 폭이 임계 미만 && 책등에 텍스트 객체가 이미 있으면 발화.
 *  (b) canvas object:added/modified: 텍스트 계열 && meta.regionRef==='spine'
 *      (useSpreadAutoAnchor 가 add 직후 보장) && 현재 폭이 임계 미만이면 발화.
 * 게이트: spineConfig.bindingType === 'perfect' (양장은 최소 8mm 라 비대상).
 * 폭 소스: spineWidthChange payload > spineConfig.calculatedSpineWidth 캐시.
 * 임계값 3mm 는 제작처 기준에 맞춰 상수 1곳에서 조정한다.
 */
export const SPINE_TEXT_MIN_WIDTH_MM = 3

export function useSpineNarrowTextWarningToast(ready: boolean): void {
  const isSpreadMode = useAppStore((s) => s.isSpreadMode)
  const editor = useAppStore((s) => s.editor)
  const canvas = useAppStore((s) => s.canvas)

  useEffect(() => {
    if (!ready || !isSpreadMode || !editor || !canvas) return

    let lastShownAt = 0
    const COOLDOWN_MS = 5000

    const isTextType = (t?: string): boolean =>
      t === 'text' || t === 'i-text' || t === 'textbox'

    const isNarrowPerfect = (spineMm: number | null | undefined): spineMm is number => {
      if (useSettingsStore.getState().spineConfig.bindingType !== 'perfect') return false
      return typeof spineMm === 'number' && spineMm > 0 && spineMm < SPINE_TEXT_MIN_WIDTH_MM
    }

    const warn = (spineMm: number): void => {
      const now = Date.now()
      if (now - lastShownAt < COOLDOWN_MS) return
      lastShownAt = now
      showToast(
        `무선제본 책등 폭이 ${spineMm.toFixed(1)}mm로 ${SPINE_TEXT_MIN_WIDTH_MM}mm 미만입니다 — 책등 글자는 접힘·재단 편차로 표지면에 걸릴 수 있어 권장하지 않습니다.`,
        'warning',
        5000,
      )
    }

    const spineHasText = (): boolean =>
      canvas
        .getObjects()
        .some(
          (o: { type?: string; meta?: { regionRef?: string | null } }) =>
            isTextType(o.type) && o.meta?.regionRef === 'spine',
        )

    // (a) 책등 폭 변경 — 이미 배치된 책등 텍스트가 있을 때만
    const onSpineChange = (payload: { newSpineWidth?: number }): void => {
      if (!isNarrowPerfect(payload?.newSpineWidth)) return
      if (!spineHasText()) return
      warn(payload.newSpineWidth as number)
    }

    // (b) 책등에 텍스트 추가/이동 — 현재 폭이 이미 임계 미만일 때
    const onObject = (e: { target?: { type?: string; meta?: { regionRef?: string | null; system?: unknown } } }): void => {
      const target = e?.target
      if (!target || target.meta?.system) return
      if (!isTextType(target.type) || target.meta?.regionRef !== 'spine') return
      const spineMm = useSettingsStore.getState().spineConfig.calculatedSpineWidth
      if (!isNarrowPerfect(spineMm)) return
      warn(spineMm)
    }

    editor.on('spineWidthChange', onSpineChange)
    canvas.on('object:added', onObject)
    canvas.on('object:modified', onObject)
    return () => {
      editor.off?.('spineWidthChange', onSpineChange)
      canvas.off('object:added', onObject)
      canvas.off('object:modified', onObject)
    }
  }, [ready, isSpreadMode, editor, canvas])
}
