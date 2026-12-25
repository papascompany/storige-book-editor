/**
 * Storige Editor - Embeddable Entry Point
 *
 * PHP 쇼핑몰 등 외부 페이지에서 에디터를 임베딩할 수 있는 진입점
 *
 * 사용 예시:
 * ```html
 * <div id="editor-root"></div>
 * <script src="editor-bundle.js"></script>
 * <script>
 *   const editor = window.StorigeEditor.create({
 *     templateSetId: 'ts-001',
 *     productId: 'PROD-001',
 *     token: 'jwt-token',
 *     onComplete: (result) => console.log(result)
 *   });
 *   editor.mount('editor-root');
 * </script>
 * ```
 */

import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import axios from 'axios'
import { createRoot, Root } from 'react-dom/client'
import { useAppStore } from './stores/useAppStore'
import { rebindFrameInteractivity } from './utils/frameInteractive'
import { normalizeRestoredFonts } from './utils/fontRestore'
import { applyObjectPermissions, applyCoverMaterialLock } from './utils/objectPermissions'
import { trackRequiredEdits, collectUneditedRequiredForCustomer } from './utils/requiredEditGate'
import { getPageStepBlockMessage } from './utils/pageStepGuard'
import { getPhotoPrintCompleteBlockMessage } from './utils/photoPrintCompleteGuard'
import { holdAutosave, isAutosaveSuspended, runWithAutosaveSuspended } from './utils/autosaveSuspend'
import { useAuthStore } from './stores/useAuthStore'
import { useSettingsStore } from './stores/useSettingsStore'
import { useEditorStore } from './stores/useEditorStore'
import { useSaveStore } from './stores/useSaveStore'
import { useEditorContents } from './hooks/useEditorContents'
import { useEmbedAutoSave } from './hooks/useEmbedAutoSave'
import { useEmbedBackGuard } from './hooks/useEmbedBackGuard'
import { useCanvasContainerSizeSync } from './hooks/useCanvasContainerSizeSync'
import { useSnapSettingsSync } from './hooks/useSnapSettingsSync'
import { useObjectOutOfTrimToast, useSafeZoneWarningToast, useImageLowDpiToast, useFontSubstitutionToast } from './hooks/useCoverRegion'
import { createCanvas, safeDisposeCanvas, CanvasInitCancelledError } from './utils/createCanvas'
import { prefetchOriginalDefaultFont, preloadDefaultFont } from './utils/fontManager'
import { buildSpreadSnapshots } from './utils/buildSpreadSnapshots'
import {
  asNonNegativeNumber,
  buildAppliedSpineSnapshot,
  getAppliedSpineWidthMm,
  resolveEffectiveSpineOptions,
} from './utils/hostSpine'
import { resolveHostPageLimits } from './utils/hostPageLimits'
import { buildCoverPdfSizeOpt, buildCoverOutputMeta } from './utils/hardcoverWrap'
import {
  resolveSpreadInnerPdfSizeMm,
  splitSpreadOutputCanvases,
  computeCoverOutputSizeMm,
  computeLivePageCount,
  resolveTemplateSetCoverMeta,
} from './utils/photobookSpread'
import { shouldReemitPricing, type PricingEmitState } from './utils/pricingChangeReemit'
import { computeEmbedPageState, type EmbedPageState } from './utils/embedPageState'
import { collectCanvasData } from './utils/collectCanvasData'
import { isPhotoPrintProfile, resolveProfilePdfExportOptions, resolveProfilePdfRequestSize } from './utils/productProfile'
import { selectSingleModePdfCanvases } from './utils/singleModePdfCanvases'
import { templatesApi, editSessionsApi, filesApi, apiClient, type EditSessionResponse, type TemplateSet } from './api'
import { core, ServicePlugin } from '@storige/canvas-core'
import { summarizeProductProfile, type PhotobookPricing, type PhotoItem, type ProductCompleteSummary, type TemplateSetCoverMeta } from '@storige/types'
// 캘린더: 세션 메타 저장/복원·그리드 재합성 (프로파일 null 이면 전부 no-op)
import { rehydrateCalendarGrids } from './utils/calendarRehydrate'
import { calendarSessionMetadataFields, rehydrateAllCalendarGrids, restoreCalendarSessionMeta } from './utils/calendarRehydrateAll'
import { saveNowRegistry } from './utils/saveNowRegistry'
// 사진인화: 세션 metadata.items 저장/복원·사진틀 옵션 재적용 (프로파일 null 이면 전부 no-op)
import { rehydratePhotoPrint } from './utils/photoPrintRehydrate'
import {
  applyAllPhotoPrint,
  bindPhotoPrintCanvasEvents,
  photoPrintResultFields,
  photoPrintSessionMetadataFields,
  restorePhotoPrintSessionItems,
} from './utils/photoPrintRehydrateAll'
import { restoreMissingPhotoPrintFrames } from './utils/photoPrintSeed'
import type { ApiError } from './api/client'
// './api' 가 아닌 './api/client' 에서 직접 가져온다 — 테스트 하네스가 './api' 를 통째로 mock 한다.
import { parseApiError } from './api/client'
import ToolBar from './components/editor/ToolBar'
import ObjectActionBar from './components/editor/ObjectActionBar'
import LowResReviewBar from '@/components/editor/LowResReviewBar'
import { collectLowResPhotos, summarizeLowRes, type LowResSummary } from '@/utils/lowResPhotos'
import { FitToScreenButton } from './components/editor/FitToScreenButton'
import { RestoreLayoutButton } from './components/editor/RestoreLayoutButton'
import FeatureSidebar from './components/editor/FeatureSidebar'
import ControlBar from './components/editor/ControlBar'
import SidePanel from './components/editor/SidePanel'
import EditorHeader from './components/editor/EditorHeader'
import { BookNavigation } from './components/PageNavigation/BookNavigation'
import { SpreadPagePanel } from './components/PagePanel/SpreadPagePanel'
import { useResolvedPageNavPosition } from './hooks/useResolvedPageNavPosition'
import { WorkspaceModal } from './components/modals'
import { RestoreBackupBanner } from './components/RestoreBackupBanner'
import ObjectDeleteConfirm from './components/editor/ObjectDeleteConfirm'
import { EditorWorkflowControls } from './components/editor/EditorWorkflowControls'
import FinishProgressOverlay, { useFinishLeaveGuard, type FinishProgress } from './components/FinishProgressOverlay'
import { Sentry } from './lib/sentry'
import { ensureSeatExistingContentPdf, UNDERLAY_MAX_PAGES } from './utils/contentPdfGuide'
import {
  classifyOrientation,
  detectOrientationMismatch,
  type OrientationMismatch,
  type OrientationSize,
} from './utils/orientationGuard'
import { useExternalPhotosStore } from './stores/useExternalPhotosStore'
import { reloadOnceForStaleChunk } from './components/EditorErrorBoundary'
import {
  createLoadProfiler,
  formatLoadProfile,
  setActiveLoadProfiler,
  clearActiveLoadProfiler,
} from './utils/loadProfiler'
import { mergeRestoredSession, restoredCanvasCount } from './utils/sessionVersions'
import { getAuthToken, setAuthToken, setEmbedRefreshToken } from './utils/authTokenStorage'
import {
  recallEmbedGuestDraft,
  recallEmbedGuestToken,
  rememberEmbedGuestToken,
  type EmbedGuestDraftKey,
} from './utils/embedGuestTokenStore'
import {
  fetchSessionForReopen,
  isTokenlessGuestItem,
  openGuestItemFromOrderList,
  embedAccessTokenScopeOf,
  openRememberedGuestDraft,
  sessionNotFoundMessage,
  sessionNotFoundReasonOf,
  type OrderListGuestOpenResult,
  type SessionNotFoundReason,
} from './utils/embedSessionReopen'
import {
  EMBED_FAILURE_MESSAGES,
  EmbedInitError,
  canCreateSessionAfterOrderLookupFailure,
  classifyRequestFailure,
  resolveInitFailure,
  resolveTemplateSetLoadFailure,
  isSessionLockedError,
  saveFailureMessage,
  shouldCreateGuestAfterMemberCreateFailure,
} from './utils/embedFailurePolicy'
import { describeError } from './utils/safeErrorLog'
import type { FinishOutcome } from './utils/finishOutcome'
import type { SessionVersionsSource } from './components/editor/HistoryPanel'
import './index.css'

// 배포 후 청크 재해시(stale chunk) 자동 리로드 — 임베드 번들 진입점.
// 새 배포로 lazy 청크(예: AppEdit-<hash>.js) 파일명이 바뀌면, 배포 전 열어둔 호스트 페이지의
// 옛 편집기 번들이 옛 파일명을 dynamic import 하다 404 → EditorErrorBoundary 로 떨어진다.
// vite 의 window 'vite:preloadError' 를 받아 1회 새로고침으로 신규 자산을 받아 자동 복구한다.
// 무한 루프는 sessionStorage 쿨다운(reloadOnceForStaleChunk)으로 차단하며, 자동저장 +
// RestoreBackupBanner 로 편집 손실 없이 복원을 제안한다. 번들이 여러 번 로드돼도 리스너는 1회만.
if (typeof window !== 'undefined' && !(window as unknown as { __storigeStaleChunkGuard?: boolean }).__storigeStaleChunkGuard) {
  ;(window as unknown as { __storigeStaleChunkGuard?: boolean }).__storigeStaleChunkGuard = true
  window.addEventListener('vite:preloadError', (event) => {
    console.error('[vite:preloadError] stale chunk (embed) — attempting one-time reload', event)
    event.preventDefault()
    reloadOnceForStaleChunk()
  })
}

// ============================================================
// 편집완료(finish) 진단 · 안전 유틸
// ============================================================

/**
 * finish 단계 마커.
 * 무거운 PDF 생성이 프로덕션 렌더러를 프리즈시켜도 "마지막으로 통과한 단계"를 알 수 있도록,
 * 각 단계 진입 직전에 호출해 Sentry 로 즉시 전송(await flush)하고 콘솔에도 타임스탬프로 남긴다.
 * Sentry 미설정/네트워크 실패는 무시(throw 하지 않음 — finish 흐름을 막지 않는다).
 */
async function finishMark(phase: string, extra?: Record<string, unknown>): Promise<void> {
  const ts = new Date().toISOString()
  console.log(`[EmbeddedEditor][finish] ${phase}`, extra ?? '', ts)
  try {
    Sentry.captureMessage(`[finish] ${phase}`, { level: 'info', extra: { ...extra, ts } } as any)
    await Sentry.flush(1500)
  } catch {
    /* Sentry 미설정/네트워크 — 무시 */
  }
}

/**
 * 워치독: 비동기 행(hang) 방지. p 가 ms 안에 끝나지 않으면 reject.
 * (주의: 메인스레드 동기 블록은 setTimeout 자체가 지연되어 못 잡는다 — 비동기 행/네트워크 stall 대비용.)
 */
function withWatchdog<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`WATCHDOG_TIMEOUT_${ms}ms:${label}`)), ms),
    ),
  ])
}

// ============================================================
// 단일모드 완료 PDF 방향 정합 헬퍼
// ============================================================

/** '정확히 W↔H 스왑'으로 인정하는 축별 오차(mm) — 이보다 큰 차이는 스왑이 아닌 별개 치수로 본다. */
const PDF_SIZE_SWAP_EPSILON_MM = 0.01

export interface SingleModePdfSizeMm {
  width: number
  height: number
  /** 전달값이 templateSet 판형의 정확한 W↔H 스왑이어서 방향 정규화가 적용됐는지 */
  swapped: boolean
}

/**
 * 단일(비-spread) 완료 PDF 의 페이지 치수 결정.
 *
 * 기본은 현행 그대로 — 호스트 전달값(options.size)을 각 축 독립 `|| 210 / || 297`(A4) 폴백으로
 * 사용한다. 단, templateSet(오리엔트된 판형 권위)이 존재하고 **비정사각**이며, 전달값이
 * templateSet 판형과 **정확히 W↔H 스왑 관계**(각 축 |Δ| < 0.01mm)일 때만 전달값을
 * templateSet 방향으로 스왑 정규화한다(크기값은 전달값 보존, 축만 교환).
 *
 * A안 근거: 워커 validatePageSize 는 무스왑 계약을 유지한다(스왑 허용 시 방향 오업로드가
 * 마스킹되고 fix-bleed innerfit 축소 사고 경로가 열림). 방향 정합은 이 기준값 유도측에서 확정.
 *
 * 정규화는 **PDF 생성 로컬 치수에만** 적용 — 세션 metadata·editor.complete postMessage 의
 * size 는 파트너 전달값 원본을 보존한다(파트너 명시값 계약).
 *
 * 불변(정규화하지 않음) 케이스 — detectOrientationMismatch(utils/orientationGuard)와 의미 정합:
 * - 전달값·templateSet 이 일치(스왑 아님)
 * - 스왑이 아닌 무관 불일치(파트너 명시값 계약대로 원본 유지)
 * - templateSet 정사각(방향 모호 — classifyOrientation 과 동일 기준, 토러런스 1mm)
 * - size 미전달/무효(A4 폴백 — 폴백값으로는 정규화 판정을 하지 않는다)
 * 정규화가 일어나는 조건(비정사각 + 정확한 스왑)은 항상 detectOrientationMismatch 가
 * 불일치를 보고하는 케이스의 부분집합이다.
 */
export function resolveSingleModePdfSizeMm(
  requestedSize: OrientationSize | null | undefined,
  templateSize: OrientationSize | null | undefined,
): SingleModePdfSizeMm {
  // 폴백 시맨틱: 각 축 독립 `|| 210 / || 297` (0/NaN 도 폴백)
  const width = requestedSize?.width || 210
  const height = requestedSize?.height || 297

  const reqW = requestedSize?.width
  const reqH = requestedSize?.height
  const tplW = templateSize?.width
  const tplH = templateSize?.height

  // 전달값 양축이 유효할 때만 스왑 판정 — 폴백(A4)값으로는 정규화하지 않는다.
  if (
    typeof reqW === 'number' && Number.isFinite(reqW) && reqW > 0 &&
    typeof reqH === 'number' && Number.isFinite(reqH) && reqH > 0 &&
    typeof tplW === 'number' && typeof tplH === 'number'
  ) {
    // 정사각(방향 모호)·무효 templateSet 제외 — orientationGuard 의 판정식과 동일 기준
    const templateOrientation = classifyOrientation(tplW, tplH)
    const isExactSwap =
      Math.abs(reqW - tplH) < PDF_SIZE_SWAP_EPSILON_MM &&
      Math.abs(reqH - tplW) < PDF_SIZE_SWAP_EPSILON_MM
    if ((templateOrientation === 'portrait' || templateOrientation === 'landscape') && isExactSwap) {
      // 축만 교환(크기값은 전달값 보존) → templateSet 방향과 일치
      return { width: reqH, height: reqW, swapped: true }
    }
  }

  return { width, height, swapped: false }
}

// ============================================================
// Types
// ============================================================

export interface EditorConfig {
  /** 편집 모드 (외부 쇼핑몰 연동용) */
  mode?: 'cover' | 'content' | 'both' | 'template'
  /** 주문 번호 (외부 쇼핑몰 연동용) */
  orderSeqno?: number
  /** 템플릿셋 ID (필수) */
  templateSetId: string
  /** 쇼핑몰 상품 ID */
  productId?: string
  /** API 인증 토큰 (필수, 없으면 쿠키 기반 인증 사용) */
  token?: string
  /** 리프레시 토큰(30d) — 401 시 사일런트 갱신용(포토북 다일 편집 지원) */
  refreshToken?: string
  /** 기존 편집 세션 ID (재편집시) */
  sessionId?: string
  /**
   * 기존 게스트 세션 재오픈용 게스트 토큰 — sessionId 와 함께일 때만 사용한다.
   * 게스트 조회 경로를 먼저 쓰고, 열리지 않으면 현재 탭에 기억된 토큰, 그다음 기존 조회 경로 순으로 연다.
   */
  guestToken?: string
  /** 표지 파일 ID (외부 쇼핑몰 연동용) */
  coverFileId?: string
  /** 내지 파일 ID (외부 쇼핑몰 연동용) */
  contentFileId?: string
  /** API 기본 URL */
  apiBaseUrl?: string
  /** Worker 완료 시 콜백 URL (연동 사이트 웹훅 수신용) */
  callbackUrl?: string
  /**
   * 부모 페이지 origin.
   *
   * iframe 으로 임베드되는 경우 postMessage 의 targetOrigin 으로 사용된다.
   * 보안 요구: 부모-자식 통신이 필요한 모든 inline embed 배포에서는 반드시 명시.
   * 명시되지 않으면 postMessage 송신을 비활성화 (콜백 함수만 동작).
   */
  parentOrigin?: string
  /** 동적 옵션 */
  options?: {
    /** 페이지 수 */
    pages?: number
    /** 요청된 내지 페이지 수 (자동 맞춤용) */
    pageCount?: number
    /** 종이 타입 (책등 계산용) */
    paperType?: string
    /** 제본 방식 코드 (책등 계산용) */
    bindingType?: string
    /** 부수(수량) — metadata.orderOptions 스냅샷용 */
    quantity?: number
    /** 인쇄제목(작업 제목) — metadata.orderOptions 스냅샷용 */
    title?: string
    /** 상품명 — metadata.orderOptions 스냅샷용 */
    productName?: string
    /** 판형 크기 */
    size?: { width: number; height: number }
    /** 제본 방식 */
    binding?: 'perfect' | 'saddle' | 'spring'
    /** 재단 여백 */
    bleed?: number
    /** 종이 두께 */
    paperThickness?: number
    /**
     * @deprecated 소비처가 없는 필드다(레거시 IIFE 하네스 호환용으로만 유지).
     * 날개는 아래 wingEnabled/wingWidthMm 로 전달한다(SpreadSpec 은 좌우 동일 폭 단일 모델).
     */
    coverWing?: { front: number; back: number }
    /** 표지 날개 사용 여부 — 주문(상품) 옵션. 미전달 시 템플릿 spec 값 사용 */
    wingEnabled?: boolean
    /** 표지 날개 한 쪽 폭(mm) — 주문(상품) 옵션. 미전달 시 템플릿 spec 값 사용 */
    wingWidthMm?: number
    /**
     * 주문 책등 폭(mm, 유한수 ≥ 0). 스프레드 표지(full/flat-spine)에서 초기 책등으로 적용되고
     * 초기 책등 API 계산을 생략한다. paperType·bindingType 이 모두 있고 > 0 이면 편집 중 페이지 증감 시
     * 수식 재계산, 그 외(코드 누락 또는 0)는 값 고정. 미전달이면 기존 수식 경로 그대로.
     * flat-spread·내지 전용 펼침면·낱장(비스프레드) 세트에서는 무시된다.
     */
    spineWidthMm?: number
    /**
     * host page limits: 상품별 내지 쪽수 한도 — 물리 내지 페이지 기준
     * (펼침면 2-up 내지 세트는 캔버스 1장 = 2쪽).
     *
     * - 유효값은 템플릿셋 `pageCountRange` / `pageStep` 보다 우선한다(시드 보정, 추가/삭제 상·하한,
     *   편집완료 배수 검사, 재진입 시드). 제본 방식 최소/최대 쪽수는 pageCountMin 이 있으면 최소를,
     *   pageCountMax 가 있으면 최대를 적용하지 않는다(키별 대체, 재진입 orderOptions 복원 포함).
     *   보내지 않은 쪽은 제본 값이 더 좁으면 적용된다.
     * - pageCountMin / pageCountMax: 정수 1~500 (펼침면 내지 세트는 400 초과 시 400으로 낮춤).
     * - pageStep: 정수 1~500, 0부터 센 N의 배수(2 = 짝수). 1 = 배수 제약 없음(템플릿셋 단위도 쓰지 않음). pageCountMin 이 N의 배수가 아니거나
     *   범위 안에 배수가 없으면 무시. 단일(비스프레드) 모드에서 템플릿에 내지가 아닌 캔버스(표지 등)가
     *   있으면 무시하고 템플릿셋 값을 쓴다(1 은 그대로 적용).
     * - 무효값(정수 아님·범위 밖·min > max)은 console.warn 후 무시 — 진입은 막지 않는다.
     * - 미전달이면 기존 동작 그대로. 신규 세션은 유효값을 metadata.orderOptions 에 기록해
     *   `/embed?sessionId=` 단독 재편집에서 복원한다.
     */
    pageCountMin?: number
    /** 상품별 내지 최대 쪽수(물리 페이지, 정수 1~500). 규약은 pageCountMin 참조. */
    pageCountMax?: number
    /** 상품별 내지 쪽수 배수(0부터 센 N의 배수, 정수 1~500 — 1 = 배수 제약 없음). 규약은 pageCountMin 참조. */
    pageStep?: number
    /** 종이 정보 */
    paper?: { type: string; weight: number }
    /**
     * 내지 PDF 첨부 진입점 노출.
     *
     * book 모드 templateSet 이면 **기본 노출(true)** — 고객이 직접 만든 내지 PDF 를 첨부하면
     * 편집기에 즉시 앉혀 보여준다(표시전용: 인쇄는 첨부 원본 PDF 그대로).
     * 첨부를 쓰지 않는 호스트는 `/embed?contentPdfAttach=0` (또는 이 옵션 false)으로 끈다.
     */
    contentPdfAttach?: boolean
  }
  /** 편집 완료 콜백 */
  onComplete?: (result: EditorResult) => void
  /** 편집 취소 콜백 */
  onCancel?: () => void
  /** 에러 발생 콜백 */
  onError?: (error: Error | EditorError) => void
  /** 저장 완료 콜백 */
  onSave?: (result: SaveResult) => void
  /**
   * 준비 완료 콜백(FREEZE v1.16, additive): 실제로 연 템플릿셋 정보를 선택 인자로 넘긴다.
   * IIFE 번들(window.StorigeEditor)은 번들 재빌드(build:embed:prod) 시점부터 인자가 실린다.
   */
  onReady?: (info?: EditorReadyInfo) => void
}

/**
 * 재편집 템플릿셋 불일치(FREEZE v1.16, additive).
 * 재편집(세션 있음)에서 호스트가 넘긴 templateSetId(requested)와 세션 템플릿셋(session)이 다를 때만 싣는다.
 *   - resolution 'session'  : 세션 세트로 열었다(기본 — 서버 판정 기준과 같다)
 *   - resolution 'requested': 세션 세트 조회가 HTTP 404 라 호스트 세트로 열었다(reason 'SESSION_SET_UNAVAILABLE')
 */
export interface TemplateSetMismatch {
  requested: string
  session: string
  resolution: 'session' | 'requested'
  reason?: 'SESSION_SET_UNAVAILABLE'
}

/** onReady 선택 인자 — editor.ready payload 의 templateSetId·templateSetMismatch 와 같은 값 */
export interface EditorReadyInfo {
  /** 실제로 연 템플릿셋(샘플 폴백이 아닌 요청 세트) */
  templateSetId: string
  templateSetMismatch?: TemplateSetMismatch
}

export interface EditorError {
  code:
    | 'AUTH_EXPIRED'
    | 'NETWORK_ERROR'
    | 'SAVE_FAILED'
    | 'INVALID_DATA'
    | 'SESSION_NOT_FOUND'
    | 'TEMPLATE_SET_NOT_FOUND'
  message: string
  /** SESSION_NOT_FOUND: 조회에 실패한 명시 sessionId */
  sessionId?: string
  /**
   * SESSION_NOT_FOUND 사유 — 404/410=not_found, 403=forbidden, 400/422=invalid_id,
   * guest_token_required=게스트 세션을 게스트 토큰 없이 열려 한 경우(호스트가 게스트 토큰으로 재오픈).
   */
  reason?: SessionNotFoundReason
  /** TEMPLATE_SET_NOT_FOUND 에서만: 로드에 실패한 템플릿셋 ID */
  templateSetId?: string
  /**
   * true = 이 iframe 에서 더 진행 불가(호스트는 닫거나 새 토큰/세션으로 재오픈),
   * false = 편집 계속 가능(호스트는 닫지 말고 비차단 안내)
   */
  fatal?: boolean
  /**
   * SAVE_FAILED 에서만(additive, 2026-12-09): 파트너가 세션을 잠가 서버가 저장·완료를 거부함(409 SESSION_LOCKED).
   * 다시 시도해도 같은 결과 — 호스트는 주문 처리 중 안내를 띄우고, 필요하면 잠금 해제 후 다시 열게 한다.
   */
  locked?: boolean
}

export interface EditorResult {
  sessionId: string
  orderSeqno?: number
  editCode?: string
  /**
   * 게스트 세션 완료 시 true — 로그인 유도 신호.
   * 이 값이 true이면 guestToken도 함께 포함됨. 호스트는 editor.complete.needsAuth로 분기한다.
   */
  needsAuth?: boolean
  /** 게스트 세션 토큰 — needsAuth=true일 때만 포함 */
  guestToken?: string
  pages: {
    initial: number
    final: number
  }
  /**
   * 편집 완료 시점의 현재 총 페이지 수 (포토북 페이지 가변 가격용).
   * 라이브 캔버스 페이지 수(allCanvas.length). pages.final 과 동일 값을 가지나,
   * 파트너 장바구니가 가/감 가격 계산에 사용하는 명시 필드로 별도 노출(additive).
   */
  pageCount?: number
  /**
   * 포토북 페이지 가변 가격 메타. 템플릿셋에 pricing 이 설정된 경우에만 포함.
   * storige 는 가격을 계산하지 않는다 — 이 메타 + pageCount 로 **파트너 장바구니가 가격을 계산**.
   * 미설정(BOOK/LEAFLET 등)이면 생략(기존 동작 비파괴).
   */
  pricing?: PhotobookPricing
  /**
   * 편집 완료 시점의 캔버스 규격(mm, additive).
   * 파트너가 주문 옵션 규격과의 정합 검증에 사용할 수 있는 참고값 — 규격의 권위는
   * 여전히 상품 옵션이며(embed 는 편집기 내 규격 변경을 차단한다), 이 값은 감사/검증용.
   */
  size?: { width: number; height: number; unit: 'mm' }
  /**
   * additive: 완료 시점에 적용된 책등 폭(mm, 0.1 반올림). 스프레드 책(표지 포함)만 포함.
   * 게스트 완료 경로에는 싣지 않는다.
   */
  spineWidthMm?: number
  /**
   * additive: 이번 편집을 앉힌 템플릿셋. 재편집이면 세션 세트와 같고, 세션 세트 조회가
   * 404 라 호스트 세트로 연 경우에만 그 세트다. 샘플 폴백으로 연 편집은 생략한다.
   */
  templateSetId?: string
  /** additive: 재편집 템플릿셋 불일치 — editor.ready 와 같은 값. 불일치가 없으면 생략 */
  templateSetMismatch?: TemplateSetMismatch
  /**
   * ADDITIVE 캘린더: 템플릿셋 productProfile 이 있는 세트의 상품 요약
   * (`summarizeProductProfile`). NULL 프로파일(legacy) 세트·게스트 완료 경로에는 생략한다.
   */
  product?: ProductCompleteSummary
  /**
   * ADDITIVE 사진인화: kind 'photo-print' 세트에서만 사진별 항목(매수·테두리·맞춤·마감·촬영일·흑백,
   * 캔버스 수와 동기화한 완전형 `PhotoItem[]`). 그 밖의 세트·게스트 완료 경로에는 생략한다.
   */
  items?: PhotoItem[]
  /**
   * additive: 화질이 낮은(유효 해상도 150dpi 미만) 사진을 둔 채 완료했을 때만 — 장수와 가장 낮은 값.
   * 세션 metadata.lowResPhotos 에도 같은 값을 남긴다(없으면 null). 없으면 키 생략.
   */
  lowResPhotos?: LowResSummary
  files: {
    coverFileId?: string
    contentFileId?: string
    cover?: string
    content?: string
    thumbnailUrl?: string
    thumbnail?: string
  }
  savedAt: string
}

export interface SaveResult {
  sessionId: string
  savedAt: string
  thumbnail?: string
}

/**
 * `editor.pricingChange` payload — 가격 영향 변경(페이지 증감 등)의 실시간 통지.
 * 가격 계산 주체는 **호스트 서비스** — 편집기는 변경된 값만 전달한다.
 * 발신 조건(보수 기본): 초기화 완료 후 + 회원 세션 + 템플릿셋 pricing 설정 시에만.
 */
export interface PricingChangePayload {
  sessionId: string | null
  /** 현재 총 물리 페이지 수 (포토북 내지 펼침면 = 캔버스 ×2) — editor.complete 의 pageCount 와 동일 산식 */
  pageCount: number
  /** 템플릿셋 가변 가격 메타 (설정된 셋만 — 미설정이면 이벤트 자체가 발신되지 않음) */
  pricing?: PhotobookPricing
  /** 커버 종류 코드 (templateSet.coverType 설정 시에만, string 코드 — 고정 enum 아님) */
  coverType?: string
  /**
   * additive: 발신 시점에 적용돼 있는 책등 폭(mm, 소수 1자리, 스프레드 책만).
   * 페이지 증감 직후의 책등 재계산(debounce + API)이 발신보다 늦게 끝나 적용
   * 책등 폭이 바뀌면 같은 형태의 payload 를 1회 더 발신한다 — 가장 마지막 이벤트의 값이 최종값.
   */
  spineWidthMm?: number
}

/** IIFE 인스턴스 getState() 반환값 */
export interface EditorState {
  ready: boolean
  modified: boolean
  /** 1부터 센 현재 편집 화면 순번(펼침면 세트는 펼침면 단위). 초기화 완료 전·위치를 모르면 0 */
  currentPage: number
  /** 물리 쪽수(회원 세션의 editor.complete pageCount 와 같은 산식). 초기화 완료 전 0 */
  totalPages: number
}

/**
 * getState 명령 응답(editor.state) payload.
 * pageCount·currentPage 는 편집기 초기화가 끝난 뒤에만 싣는다(초기화·변경 이력 복원 중에는 키 없음).
 * currentPage 는 편집 대상 캔버스 위치를 모르면 키를 뺀다. 두 값은 단위가 다르다.
 */
export interface EmbedStatePayload {
  requestId?: string
  ready: boolean
  dirty: boolean
  sessionId: string | null
  pageCount?: number
  currentPage?: number
}

// ============================================================
// Embedded Editor Component
// ============================================================

interface EmbeddedEditorProps extends EditorConfig {
  instanceRef: React.MutableRefObject<EditorInstanceMethods | null>
}

// ============================================================
// postMessage Standard
// ============================================================
// 외부 사이트가 Storige Editor 를 iframe 으로 임베드하는 경우의 부모↔자식 통신 규약.
// 자세한 사양: docs/PHASE_0_CONTRACT_DECISIONS_2026-05-16.md §4

export const EMBED_MESSAGE_SOURCE = 'storige-editor'
export const EMBED_MESSAGE_VERSION = '1'
/** 호스트(파트너 사이트 등)가 편집기로 보내는 명령 메시지의 source 식별자 */
export const EMBED_HOST_MESSAGE_SOURCE = 'storige-host'

export type EmbedMessageEvent =
  | 'editor.ready'
  | 'editor.save'
  | 'editor.complete'
  | 'editor.cancel'
  | 'editor.error'
  | 'editor.needAuth'
  // 호스트 명령(getState/saveNow)에 대한 응답
  | 'editor.state'
  | 'editor.saved'
  // additive — needAuth 선례: 페이지 증감 등 가격 영향 변경 실시간 통지.
  // 수신부는 event 스위치로 미지 이벤트를 무시하므로 비파괴. 게스트 세션·pricing 미설정 셋 미발신.
  | 'editor.pricingChange'
  // additive: 고객이 내지 PDF 를 첨부해 편집기에 앉힌 시점 통지.
  // payload = { sessionId, contentPdfFileId, contentPdfPageCount, mode:'underlay' }.
  // 호스트가 주문 페이지수/가격을 갱신하거나 첨부 사실을 표시하는 데 쓸 수 있다(미수신=무해).
  | 'editor.contentPdfAttached'

/** 호스트 → 편집기 명령 종류 */
export type EmbedHostCommand = 'getState' | 'saveNow' | 'setBackGuard'

/** 호스트 → 편집기 명령 메시지 봉투 */
export interface EmbedHostCommandEnvelope<T = unknown> {
  source: typeof EMBED_HOST_MESSAGE_SOURCE
  version: typeof EMBED_MESSAGE_VERSION
  command: EmbedHostCommand
  /** 응답 매칭용(에디터가 응답 payload 에 그대로 echo) */
  requestId?: string
  payload?: T
}

export interface EmbedMessageEnvelope<T = unknown> {
  source: typeof EMBED_MESSAGE_SOURCE
  version: typeof EMBED_MESSAGE_VERSION
  event: EmbedMessageEvent
  payload: T
  timestamp: string
}

/**
 * 호스트 → 편집기 명령의 신뢰 게이트 (inbound).
 *
 * 통과 조건 3종:
 *   1. `e.origin === parentOrigin`            (기존)
 *   2. `e.source === window.parent`           (**additive**)
 *   3. 봉투 `data.source === 'storige-host'`  (기존)
 *
 * 2번 조건은 parentOrigin 과 **같은 출처의 다른 프레임/윈도우**가 보낸 메시지를 거부한다 —
 * 발신 윈도우가 부모(window.parent)가 아니면 어떤 명령도 처리하지 않는다
 * (`saveNow`, `setBackGuard` 등 전부).
 * 호스트측 SDK(`parseEditorMessage`)의 expectedSource 검사와 대칭이다.
 *
 * 기존 발신자 호환(수신 3종은 GUIDE 에 서술된 방식 그대로 동작한다):
 * - iframe 임베드: 부모가 `iframe.contentWindow.postMessage(...)` 로 보내면 발신 윈도우가
 *   곧 `window.parent` 이므로 **통과**. GUIDE 서술대로 명령을 보내온 파트너는 영향 0.
 * - IIFE 인라인 마운트(top-level, iframe 아님): `window.parent === window` 이므로 호스트가
 *   같은 문서에서 `window.postMessage(...)` 로 보낸 명령도 `e.source === window.parent` → **통과**.
 *   (이 경로는 postToParent 가 top-level 송신을 스킵하므로 응답이 없다 — 기존 동작 그대로.)
 * - 같은 출처의 형제/제3 프레임·팝업·MessagePort 발신 → `e.source !== window.parent` → **차단**.
 *
 * 발신 계약(8종 FROZEN + `editor.pricingChange` ADDITIVE)은 불변 — 수신부만 좁힌다.
 * 미지원 command 의 조용한 no-op(strict additive) 도 호출부 `default: break` 로 그대로 유지된다.
 */
export function isTrustedHostCommandEvent(
  e: Pick<MessageEvent, 'origin' | 'source' | 'data'>,
  parentOrigin: string | undefined,
): boolean {
  if (!parentOrigin) return false
  if (typeof window === 'undefined') return false
  if (e.origin !== parentOrigin) return false
  // 발신 윈도우가 자신의 부모인지 대조 (top-level 이면 window.parent === window).
  if (e.source !== window.parent) return false
  const data = e.data as EmbedHostCommandEnvelope | undefined
  if (!data || data.source !== EMBED_HOST_MESSAGE_SOURCE) return false
  return true
}

/**
 * 부모 페이지로 postMessage 전송.
 *
 * 보안 규칙:
 * - parentOrigin 이 제공되지 않으면 송신하지 않는다 (콜백 함수만 동작).
 * - targetOrigin 은 절대 '*' 사용 금지 — parentOrigin 그대로 사용.
 * - top-level window 인 경우(iframe 아닌 경우) 송신 스킵.
 */
function postToParent<T>(
  parentOrigin: string | undefined,
  event: EmbedMessageEvent,
  payload: T,
): void {
  if (!parentOrigin) return // 콜백 함수만 사용하는 IIFE 마운트 모드
  if (typeof window === 'undefined') return
  if (window.parent === window) return // top-level — iframe 아님

  const envelope: EmbedMessageEnvelope<T> = {
    source: EMBED_MESSAGE_SOURCE,
    version: EMBED_MESSAGE_VERSION,
    event,
    payload,
    timestamp: new Date().toISOString(),
  }

  try {
    // parentOrigin 만 신뢰. '*' 절대 금지.
    window.parent.postMessage(envelope, parentOrigin)
  } catch (err) {
    console.warn('[Editor] postMessage failed:', describeError(err))
  }
}

/**
 * 샘플 템플릿셋 폴백 허용 여부.
 *
 * 템플릿셋 로드 실패 시 사용자 모르게 'sample-8x8-book-24p' 로 바꿔 열면
 * 고객이 잘못된 지오메트리(판형/책등) 위에서 편집·주문할 수 있다.
 * 그래서 DEV 빌드 또는 URL 파라미터 `allowSampleFallback=1` 일 때만 폴백 허용.
 * 프로덕션 기본은 폴백 없이 오류 화면 + editor.error(TEMPLATE_SET_NOT_FOUND) 발신.
 */
function isSampleFallbackAllowed(): boolean {
  if (import.meta.env.DEV === true) return true
  try {
    if (typeof window === 'undefined') return false
    return new URLSearchParams(window.location.search).get('allowSampleFallback') === '1'
  } catch {
    return false
  }
}

// Edit Session API integration
interface EditSessionCreatePayload {
  orderSeqno: number
  mode: 'cover' | 'content' | 'both' | 'template'
  coverFileId?: string
  contentFileId?: string
  templateSetId?: string
  callbackUrl?: string
  metadata?: Record<string, any>
}

export interface EditorInstanceMethods {
  save: () => Promise<SaveResult>
  complete: () => Promise<void>
  cancel: () => void
  undo: () => void
  redo: () => void
  getState: () => EditorState
}

/**
 * 세션 세트 조회 실패 뒤 호스트 세트로 1회 다시 시도할지 — HTTP 404 만.
 * 그 밖의 4xx·HTTP 가 아닌 실패(빈 응답 등)·연결·5xx·408·429·401 은 지오메트리 기준을 바꾸지 않는다.
 */
function isTemplateSetNotFoundResponse(err: unknown): boolean {
  const f = classifyRequestFailure(err)
  return f.kind === 'client' && f.status === 404
}

/** editor.complete 에 싣는 템플릿셋 키(값이 있을 때만) */
function templateSetResultFields(
  loadedTemplateSetId: string | null,
  mismatch: TemplateSetMismatch | null,
): Pick<EditorResult, 'templateSetId' | 'templateSetMismatch'> {
  return {
    ...(loadedTemplateSetId ? { templateSetId: loadedTemplateSetId } : {}),
    ...(mismatch ? { templateSetMismatch: mismatch } : {}),
  }
}

/**
 * ADDITIVE 캘린더: editor.complete 에 싣는 `product` 키 — settings.productProfile 이
 * 있을 때만(`summarizeProductProfile`). NULL 프로파일이면 `{}` 라 기존 result 키 집합이 바뀌지 않는다.
 * `pageCount`·`files`·`pages` 산식과는 독립이다.
 */
function productResultFields(canvasCount: number): Pick<EditorResult, 'product' | 'items'> {
  const profile = useSettingsStore.getState().productProfile
  if (!profile) return {}
  // 사진인화: kind 'photo-print' 면 `items` 동봉(그 밖의 프로파일은 photoPrintResultFields 가 {} — 키 집합 불변)
  return { product: summarizeProductProfile(profile, canvasCount), ...photoPrintResultFields(canvasCount) }
}

/**
 * 완료 직전 화질이 낮은 사진 요약 — 세션 metadata.lowResPhotos 에 남기고(없으면 null 로 지움) 값을 돌려준다.
 * 기록 실패는 완료를 막지 않는다(완료 payload 에는 그대로 싣는다).
 */
async function recordLowResSummary(sessionId: string): Promise<LowResSummary | null> {
  let summary: LowResSummary | null = null
  try {
    const { allCanvas, canvas } = useAppStore.getState()
    const canvases = allCanvas.length > 0 ? allCanvas : canvas ? [canvas] : []
    summary = summarizeLowRes(collectLowResPhotos(canvases as never))
  } catch (e) {
    console.warn('[EmbeddedEditor] 저해상 사진 확인 실패:', e)
    return null
  }
  try {
    await editSessionsApi.update(sessionId, { metadata: { lowResPhotos: summary } })
  } catch (e) {
    console.warn('[EmbeddedEditor] 저해상 요약 기록 실패(완료는 계속):', describeError(e))
  }
  return summary
}

function EmbeddedEditor({
  mode,
  orderSeqno,
  templateSetId,
  productId,
  token,
  refreshToken,
  sessionId,
  guestToken: hostGuestToken,
  coverFileId,
  contentFileId,
  apiBaseUrl,
  callbackUrl,
  parentOrigin,
  options,
  onComplete,
  onCancel,
  onError,
  onSave,
  onReady,
  instanceRef,
}: EmbeddedEditorProps) {
  const canvasContainerRef = useRef<HTMLDivElement>(null)
  const isInitializedRef = useRef(false)
  /**
   * 서버 버전 복원 → in-place 재초기화.
   *  - reinitNonce: 메인 초기화 effect 의 유일한 dep. 증가시키면 cleanup(캔버스 dispose+store reset)
   *    후 동일 초기화 경로가 재실행된다(재진입과 동일 = 시드·복원 루프·앉히기·가이드 전부 재사용).
   *  - reinitSessionRef: 재초기화가 사용할 세션(복원 응답). 세션 재조회/재생성 경로를 건너뛴다
   *    (재초기화는 복원 응답 세션을 그대로 재사용하며, 세션을 다시 조회하거나 새로 만들지 않는다).
   *  - reinitSuppressReadyEmitRef: 재초기화에서는 호스트로 editor.ready 를 다시 쏘지 않는다
   *    (호스트가 ready 에 묶어둔 1회성 로직 재발화 방지). 내부 ready 상태는 정상 세팅.
   */
  const [reinitNonce, setReinitNonce] = useState(0)
  const reinitSessionRef = useRef<EditSessionResponse | null>(null)
  const reinitSuppressReadyEmitRef = useRef(false)
  /** 복원 직전 캔버스 수 — 재초기화 완료 후 페이지 수 변화 시 pricingChange 1회 발신 판단용 */
  const reinitPricingBaselineRef = useRef<number | null>(null)
  /** 복원 핸들러가 재초기화 완료/실패를 기다리는 settle 핸들(성공 토스트를 실제 완료 시점에 맞춘다) */
  const reinitSettleRef = useRef<{ resolve: () => void; reject: (e: Error) => void } | null>(null)
  // 포토북 페이지 가변 가격 메타 — 로드된 템플릿셋의 pricing 을 보관해
  // editor.complete emit 시 현재 총 pageCount 와 함께 파트너로 전달한다(파트너가 가격 계산).
  // null = 가변 가격 미사용(BOOK/LEAFLET 등). 기존 동작 비파괴.
  const templateSetPricingRef = useRef<PhotobookPricing | null>(null)
  // 템플릿셋 커버 메타(coverType varchar + coverConfig.caseBind JSON) —
  // optional 필드라 옵셔널 체이닝으로 읽어 보관. null = 미설정(전 경로 기존 동작).
  const templateSetCoverMetaRef = useRef<TemplateSetCoverMeta | null>(null)
  // 로드된 templateSet 판형(단일 페이지, mm) — 단일모드 완료 PDF 치수의
  // 방향 정합(resolveSingleModePdfSizeMm)에 사용. null = 판형 미보유(현행 폴백 그대로).
  const templateSetSizeRef = useRef<{ width: number; height: number } | null>(null)
  const [screenMode, setScreenMode] = useState<'mobile' | 'tablet' | 'desktop'>('desktop')
  const [isLoading, setIsLoading] = useState(true)
  const [loadingMessage, setLoadingMessage] = useState('에디터를 초기화하는 중...')
  // 편집완료 진행 단계·캔버스 진행 수. null = 편집완료 진행 중 아님(finally 에서 null).
  const [finishProgress, setFinishProgress] = useState<FinishProgress | null>(null)
  // 편집완료 진행 중 beforeunload 경고 — 시작 시 등록, editor.complete / editor.error 발신 직전 해제
  // (완료 이벤트를 받은 호스트의 즉시 이동에 경고가 뜨지 않게 동기 해제), finally·언마운트에서도 해제.
  const finishLeaveGuard = useFinishLeaveGuard()
  const [error, setError] = useState<string | null>(null)
  /** 오류 화면 분기용 코드 — SESSION_NOT_FOUND 는 전용 중단 화면(돌아가기)을 쓴다. null = 기존 화면 */
  const [errorCode, setErrorCode] = useState<EditorError['code'] | null>(null)
  /**
   * 초기화 치명 실패 플래그 — true 면 instance.save/complete 가 PATCH 없이 거부한다
   * (실패한 초기화 위에서 호스트 스크립트가 잘못된/빈 디자인을 저장·완료하는 것을 차단).
   * 초기화 시작 시 false 로 리셋.
   */
  const fatalInitErrorRef = useRef(false)
  /**
   * 인증 만료(AUTH_EXPIRED) 알림 여부 — 같은 토큰 세대 안에서는 1회만 알린다(초기화 중 getMe·주문 조회가
   * 함께 401 이어도 1건). 초기화(재초기화 포함)가 시작될 때 토큰을 다시 정하므로 그때 false 로 되돌린다.
   */
  const authExpiredNotifiedRef = useRef(false)
  const [currentSession, setCurrentSession] = useState<EditSessionResponse | null>(null)
  /**
   * AI 패널의 템플릿셋 전환 차단 — 같은 진입 주소로 다시 열면 기존 세션(세션 세트)으로 열리는 경우.
   * URL 에 sessionId 가 없는 주문번호 진입(회원 세션 재사용·생성)도 포함한다. 초기화의 세션 확정 단계에서 정한다.
   */
  const [aiTemplateSetSwitchBlocked, setAiTemplateSetSwitchBlocked] = useState<boolean>(false)
  /**
   * 내지 PDF 첨부 진입점에 넘길 실효 templateSetId.
   * 초기화 루프가 확정한 `effectiveTemplateSetId` 중 **폴백이 아닌 경우에만** 채운다
   * (샘플 폴백 위에서 첨부하면 판형이 다른 templateSet 기준으로 검증/변환된다).
   */
  const [attachTemplateSetId, setAttachTemplateSetId] = useState<string | null>(null)
  /**
   * editor.complete 에 싣는 템플릿셋 — 초기화가 확정한 실효 세트(샘플 폴백이면 null).
   * 위 attachTemplateSetId 와 같은 규칙(effective === requested)이다.
   */
  const loadedTemplateSetIdRef = useRef<string | null>(null)
  /** 재편집 템플릿셋 불일치 — editor.complete 에 함께 싣는다(없으면 null) */
  const templateSetMismatchRef = useRef<TemplateSetMismatch | null>(null)
  /** 템플릿셋 불일치 경고(console·Sentry)를 이미 남긴 세션 id — 세션당 1회 */
  const mismatchReportedSessionRef = useRef<Set<string>>(new Set())
  const [showWorkspaceModal, setShowWorkspaceModal] = useState(false)
  // 내부 뒤로가기 가드 on/off. 호스트가 storige.setBackGuard{enabled:false} 로 직접 제어를 가져가면 끈다.
  const [internalBackGuard, setInternalBackGuard] = useState(true)

  // Store state
  const {
    ready,
    showSidePanel,
    setShowSidePanel,
    setReady,
    startInitialization,
    cancelInitialization,
    updateObjects,
    editor,
    canvas,
    isSpreadMode,
  } = useAppStore()

  // 페이지 네비게이션 위치 (다중 페이지 템플릿셋에서 표지/내지 전환용) — admin EditorView 와 동일 배선
  const navPosition = useResolvedPageNavPosition()

  // 컨테이너 크기 변화 → 캔버스 dim 동기화 + 워크스페이스 재센터링.
  // init 시 1회 setDimensions 만으로는 객체 선택(ControlBar mount)·iframe 리사이즈에
  // 캔버스가 밀린 채 방치된다 — EditorView 와 동일 훅 배선(iOS Safari 3중 방어 가드 포함).
  useCanvasContainerSizeSync(ready, canvasContainerRef)
  // 스냅 설정 배선 — /embed 도 EditorView 와 동형(부재 시 팝오버 무반응 방지)
  useSnapSettingsSync(ready)
  // 재단/안전영역 경고 toast — EditorView 와 대칭 배선.
  // 종전에는 SafeZoneWarningPlugin 의 주황 오버레이만 뜨고(canvas-core 레벨) 문구 안내가
  // 없어, 파트너 정본 경로(/embed)의 고객이 침범 사실을 알기 어려웠다. 순수 화면 경고 —
  // 저장/출력 무영향, 훅 가드는 ready/editor 뿐이라 embed 에서 그대로 성립.
  useObjectOutOfTrimToast(ready)
  useSafeZoneWarningToast(ready)
  // 사진인화: undo/redo 완료·채운 사진 삭제 뒤 PhotoPrintPlugin.apply 재호출(date-overlay·흑백·clip 창
  // 자가 복구) — kind 'photo-print' 세트에서만 캔버스 이벤트를 바인딩한다(그 밖의 세트는 리스너 자체를 붙이지 않는다).
  const photoPrintCanvases = useAppStore((s) => s.allCanvas)
  const isPhotoPrintSet = useSettingsStore((s) => s.productProfile?.kind === 'photo-print')
  useEffect(() => {
    if (!isPhotoPrintSet || photoPrintCanvases.length === 0) return undefined
    return bindPhotoPrintCanvasEvents(photoPrintCanvases)
  }, [isPhotoPrintSet, photoPrintCanvases])
  // 배치 이미지 유효 DPI(<150) 경고 toast — EditorView 와 대칭 배선 (embed 에서 빠지면 경고가 뜨지 않는다)
  useImageLowDpiToast(ready)
  // 미등록 폰트 → 기본 폰트 대체 안내 toast — EditorView 와 대칭 배선 (FontPlugin fontSubstituted 이벤트 브리지)
  useFontSubstitutionToast(ready)

  const { loadEmptyEditor, loadTemplateSetEditor } = useEditorContents()

  // 자동저장 복원 배너 상태 (비차단 — 사용자 발동 only). 자동 복원은 절대 하지 않는다.
  const [restoreOffer, setRestoreOffer] = useState<{ confident: boolean; backupAt?: Date } | null>(
    null,
  )

  // Auto-save hook integration
  const { saveNow, getLastSaveFailure, restoreFromLocal, evaluateRestore, deleteLocalBackup, markClean, markServerSynced, markCompleted, triggerSave } =
    useEmbedAutoSave({
      sessionId: currentSession?.id || sessionId || null,
      currentSession,
      onSessionUpdate: (updatedSession) => {
        setCurrentSession(updatedSession)
      },
      onError: (error) => {
        console.error('[EmbeddedEditor] Auto-save error:', describeError(error))
        // Don't call onError for auto-save failures to avoid disrupting user flow
      },
      // 복원 완료 전 dirty 마킹 차단 — 무편집 자동저장의 지오메트리 오염 방지
      initializedRef: isInitializedRef,
    })
  // 초기화 완료 시점에 쓰는 최신 markCompleted — init effect 의존성에 넣지 않으려고 ref 로 둔다.
  const markCompletedRef = useRef(markCompleted)
  markCompletedRef.current = markCompleted

  // 브라우저 "뒤로 가기" 데이터 무결성 가드 — 경고 없이 빠져나가 작업 유실되는 것 방지.
  // 변경사항이 있으면 confirm 으로 경고 + 강제 자동저장(flush) 후 이탈, 없으면 그대로 이탈.
  // 재초기화(ready false→true)마다 sentinel 을 재push 하지 않도록 '최초 ready 이후 고정' 값으로 전달.
  const [backGuardArmed, setBackGuardArmed] = useState(false)
  useEffect(() => {
    if (ready) setBackGuardArmed(true)
  }, [ready])
  useEmbedBackGuard({
    enabled: internalBackGuard && backGuardArmed && !!(currentSession?.id || sessionId),
    getIsDirty: () => useSaveStore.getState().isDirty,
    saveNow,
  })
  // 캘린더 디자인(스킨) 적용 직전 저장용 — 훅 바깥 경로(calendarSkinApply)가 같은 saveNow 를 쓰게 등록, 언마운트 시 해제
  useEffect(() => saveNowRegistry.register(saveNow), [saveNow])
  // 캔버스 변경 없이 바뀌는 사용자 편집(사진인화 매수 등)이 자동저장을 예약하게 등록 — 언마운트 시 해제
  useEffect(() => saveNowRegistry.registerScheduled(() => triggerSave()), [triggerSave])

  // getState(editor.state)·IIFE getState 의 쪽수·현재 화면 순번.
  // 초기화 완료(isInitializedRef) 뒤에만 계산한다 — 초기화 중(캔버스 일부만 생성)·변경 이력 복원 중·언마운트 뒤는 null.
  // 계산 중 예외도 null(응답은 기본 키로 계속 나간다).
  const readLivePageState = useCallback((): EmbedPageState | null => {
    if (!isInitializedRef.current) return null
    try {
      const app = useAppStore.getState()
      const cur = app.canvas
      const idx = cur
        ? app.allCanvas.findIndex((c) => c === cur || (c?.id != null && c.id === cur.id))
        : -1
      return computeEmbedPageState({
        canvasCount: app.allCanvas.length,
        currentCanvasIndex: idx,
        isSpreadMode: app.isSpreadMode,
        regionScope: useSettingsStore.getState().spreadConfig?.regionScope,
        pagesPerCanvas: useEditorStore.getState().pagesPerCanvas,
        fallbackPages: options?.pages || 1,
      })
    } catch (err) {
      console.warn('[EmbeddedEditor] getState page fields skipped:', describeError(err))
      return null
    }
  }, [options?.pages])

  // 호스트(파트너 사이트 등) → 편집기 인바운드 명령 핸들러.
  // 호스트가 자체 뒤로가기/이탈 처리를 하려면 이 핸드셰이크로 미저장 여부 확인 + 강제 저장이 가능하다.
  //   · getState     → editor.state { requestId, ready, dirty, sessionId, pageCount?, currentPage? } 응답
  //                    pageCount·currentPage 는 초기화 완료 뒤에만(초기화·변경 이력 복원 중에는 키 없음),
  //                    currentPage 는 편집 대상 캔버스 위치를 모르면 키 없음. 두 값은 단위가 다르다.
  //   · saveNow      → 강제 저장 후 editor.saved { ok, error? } 응답
  //   · setBackGuard → { enabled } 로 편집기 내부 뒤로가기 가드 on/off (호스트가 제어 가져갈 때 off)
  // 보안: parentOrigin 일치 + 발신 윈도우가 부모(window.parent) + 봉투 source==='storige-host' 만 처리.
  //       (e.source 대조로 같은 출처 다른 프레임이 보낸 명령은 거부. isTrustedHostCommandEvent 주석 참조)
  useEffect(() => {
    if (!parentOrigin || typeof window === 'undefined') return
    const onMessage = (e: MessageEvent) => {
      if (!isTrustedHostCommandEvent(e, parentOrigin)) return
      const data = e.data as EmbedHostCommandEnvelope
      const requestId = data.requestId
      switch (data.command) {
        case 'getState': {
          // 기존 4키 순서 유지, 선택 키는 뒤에.
          const pageState = readLivePageState()
          const statePayload: EmbedStatePayload = {
            requestId,
            ready: useAppStore.getState().ready,
            dirty: useSaveStore.getState().isDirty,
            sessionId: currentSession?.id || sessionId || null,
            ...(pageState ? { pageCount: pageState.pageCount } : {}),
            ...(pageState && pageState.currentPage != null ? { currentPage: pageState.currentPage } : {}),
          }
          postToParent(parentOrigin, 'editor.state', statePayload)
          break
        }
        case 'saveNow':
          Promise.resolve()
            .then(() => saveNow())
            // saveNow 가 false 면 ok:false 로 정직하게 응답한다.
            //  - 저장 요청을 보냈으나 실패(네트워크·401·5xx·잠긴 세션) → error:'SAVE_FAILED'(2026-12-09 ADDITIVE)
            //  - 지금은 저장하지 않음(초기화·복원 중, 저장 진행 중) → error:'EDITOR_BUSY'(종전)
            .then((saved) =>
              postToParent(parentOrigin, 'editor.saved', {
                requestId,
                ok: saved !== false,
                ...(saved === false
                  ? { error: getLastSaveFailure() === 'failed' ? 'SAVE_FAILED' : 'EDITOR_BUSY' }
                  : {}),
              }),
            )
            .catch((err) =>
              postToParent(parentOrigin, 'editor.saved', {
                requestId,
                ok: false,
                error: err instanceof Error ? err.message : String(err),
              }),
            )
          break
        case 'setBackGuard':
          setInternalBackGuard(!!(data.payload as { enabled?: boolean })?.enabled)
          break
        default:
          break
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [parentOrigin, saveNow, getLastSaveFailure, currentSession?.id, sessionId, readLivePageState])

  // Screen resize handler
  const handleResize = useCallback(() => {
    const width = window.innerWidth
    if (width < 768) {
      setScreenMode('mobile')
    } else if (width < 1024) {
      setScreenMode('tablet')
    } else {
      setScreenMode('desktop')
    }
  }, [])

  // Handle window resize
  useEffect(() => {
    handleResize()
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [handleResize])

  // 인증 만료 이벤트 핸들링
  useEffect(() => {
    const unsubscribe = apiClient.onAuthExpired(() => {
      if (authExpiredNotifiedRef.current) {
        console.warn('[EmbeddedEditor] Auth token expired — already notified')
        return
      }
      authExpiredNotifiedRef.current = true
      console.warn('[EmbeddedEditor] Auth token expired')
      const errorPayload = {
        code: 'AUTH_EXPIRED' as const,
        message: EMBED_FAILURE_MESSAGES.authExpired,
        fatal: true,
      }
      onError?.(errorPayload)
      postToParent(parentOrigin, 'editor.error', errorPayload)
    })
    return unsubscribe
  }, [onError, parentOrigin])

  // Main initialization
  useEffect(() => {
    if (!canvasContainerRef.current) return
    if (useAppStore.getState().ready) return

    let isMounted = true

    const initializeEditor = async () => {
      // 로드 단계 프로파일 — ready 시점에 1회 요약(콘솔+Sentry info)
      const loadProfile = createLoadProfiler()
      // 로드 구간 동안만 전역 슬롯에 등록 — useAppStore.addPage 등 다른 모듈이 sub-lap 을
      // 남길 수 있게 한다(구간 밖에서는 lap() 이 no-op 이라 평상시 비용 0).
      setActiveLoadProfiler(loadProfile)
      try {
        setIsLoading(true)
        setLoadingMessage('에디터를 초기화하는 중...')
        setError(null)
        setErrorCode(null)
        fatalInitErrorRef.current = false
        authExpiredNotifiedRef.current = false
        loadedTemplateSetIdRef.current = null
        templateSetMismatchRef.current = null

        // ========== 1. 인증 설정 (API 호출 전에 반드시 먼저 실행) ==========
        // API Base URL 설정
        if (apiBaseUrl) {
          const { apiClient } = await import('./api')
          apiClient.setBaseUrl(apiBaseUrl)
          console.log('[EmbeddedEditor] API Base URL set:', apiBaseUrl)
        }

        // 토큰 우선순위 처리: 파라미터 > localStorage > 에러
        let effectiveToken: string | null = null
        // 재초기화에서는 마운트 시점 prop 토큰으로 localStorage 를 되덮지 않는다
        // (사일런트 리프레시로 갱신된 토큰을 만료본으로 교체 → 불필요한 401/리프레시 왕복).
        const isReinit = !!reinitSessionRef.current
        if (token && !(isReinit && getAuthToken())) {
          effectiveToken = token
          setAuthToken(token)
          console.log('[EmbeddedEditor] Using token from parameter')
        } else {
          effectiveToken = getAuthToken()
          if (effectiveToken) {
            console.log('[EmbeddedEditor] Using token from localStorage')
          }
        }

        // 사일런트 리프레시용 refreshToken 저장(있으면). 401 시 client.ts 가 자동 사용
        // → 포토북처럼 며칠에 걸쳐 편집해도 액세스 토큰(1h) 만료 시 자동 갱신.
        if (refreshToken) {
          setEmbedRefreshToken(refreshToken)
        }

        if (!effectiveToken) {
          throw new EmbedInitError('접근 권한이 없습니다. 로그인 후 다시 시도해주세요.')
        }

        // useAuthStore 에 토큰 주입 → checkAuth(getMe) 로 me 채움(role 비동기 세팅).
        // ⚠️ localStorage/apiClient 에만 토큰을 넣고 useAuthStore.setToken 을
        //   호출하지 않으면 me=null → useIsCustomer()=false → 라이브러리 에셋 패널(요소/배경/
        //   프레임)이 isCustomer 게이트로 통째 빈다.
        //   getMe 는 apiClient 인터셉터(localStorage 토큰)를 타므로 위 effectiveToken 으로
        //   인증되어 me.role='customer'(소문자) 세팅 → normalizeRole 로 isCustomer=true.
        //   refreshToken 은 임베드 자체 키('auth_refresh_token')로 관리하므로 미전달
        //   (setToken 의 'refresh_token' 키와 분리 — 기존 사일런트 리프레시 동작 불변).
        try {
          useAuthStore.getState().setToken(effectiveToken)
        } catch (authErr) {
          console.warn('[EmbeddedEditor] useAuthStore.setToken 실패(비차단):', describeError(authErr))
        }
        // ========== 인증 설정 완료 ==========

        // 폰트는 캔버스 생성 뒤에야 요청되고 텍스트를 그리기 전에 기다린다 — 세션·템플릿을 조회하는
        // 동안 미리 받아 그 대기를 줄인다(실패해도 기존 로드 경로가 그대로 처리).
        void preloadDefaultFont()

        // Clean up existing canvas
        const container = document.getElementById('canvas-containers')
        if (container) {
          container.innerHTML = ''
        }
        useAppStore.getState().reset()

        // Start initialization session
        const initId = startInitialization()

        // 2. Fetch or create edit session (if host integration)
        // 재편집 게이트: `if (orderSeqno && mode)` 로 막으면
        // /embed?sessionId&token 만으로는 세션이 로드되지 않아 빈 템플릿으로 시작하고,
        // 이후 자동저장이 기존 저장본을 덮어쓸 위험이 있다.
        // → sessionId 가 있으면 orderSeqno/mode 없이도 세션을 조회·복원하고,
        //   mode/orderSeqno/templateSetId 는 세션에서 도출한다.
        //   (orderSeqno+mode 제공 시 기존 경로 — 주문 검색/생성 폴백 — 동작 불변)
        let editSession: EditSessionResponse | null = null
        // 같은 탭에서 기억한 비회원 초안을 이어 연 경우 그 세션 id 와 사용한 게스트 토큰(기억 갱신용)
        let resumedDraft: { sessionId: string; guestToken: string } | null = null
        // 같은 진입 주소로 다시 열면 이 세션을 다시 찾아 세션 세트로 열리는가(AI 패널 세트 전환 차단 판정).
        //   sessionId 조회·주문 세션 목록에서 고른 세션·회원 세션 생성 → true(다음 주문 조회가 이 세션을 돌려준다).
        //   비회원 주문 초안 재개·비회원 세션 생성 → false(초안 매핑 키에 templateSetId 가 있어 새 세트면 새 세션).
        //   복원 재초기화 → null(진입 주소가 그대로이므로 앞선 판정을 유지).
        let sessionPinsTemplateSet: boolean | null = false
        // 주문 초안 매핑의 호스트 범위(부모 출처·인증 토큰의 사이트)와 회원 토큰 여부
        const accessTokenScope = embedAccessTokenScopeOf(effectiveToken)
        const draftHostScope: Pick<EmbedGuestDraftKey, 'hostOrigin' | 'siteId'> = {
          hostOrigin: parentOrigin ?? null,
          siteId: accessTokenScope.siteId,
        }

        // 세션 조회 실패 → SESSION_NOT_FOUND 전용 중단 화면 + editor.error(fatal) 1회.
        const failSessionNotFound = (failedSessionId: string, reason: SessionNotFoundReason): void => {
          if (!isMounted) return
          const message = sessionNotFoundMessage(reason)
          setError(message)
          setErrorCode('SESSION_NOT_FOUND')
          setIsLoading(false)
          fatalInitErrorRef.current = true
          const errPayload: EditorError = {
            code: 'SESSION_NOT_FOUND',
            message,
            sessionId: failedSessionId,
            reason,
            fatal: true,
          }
          onError?.(errPayload)
          postToParent(parentOrigin, 'editor.error', errPayload)
        }

        // 세션 조회 실패 공통 처리 — SESSION_NOT_FOUND·401 은 화면 처리 후 반환하고,
        // 그 밖(네트워크·타임아웃·408/429/5xx·기타 상태)은 바깥 catch 의 NETWORK_ERROR 매핑으로 던진다.
        const handleSessionLoadFailure = (
          apiErr: ApiError,
          failedSessionId: string,
          notFoundReason: SessionNotFoundReason | null,
        ): void => {
          if (notFoundReason) {
            failSessionNotFound(failedSessionId, notFoundReason)
            return
          }

          if (apiErr?.status === 401 || apiErr?.code === 'AUTH_EXPIRED') {
            // onAuthExpired 리스너가 AUTH_EXPIRED 를 이미 1회 발신했다 — 중복 발신 금지.
            // 화면 문구는 고정 한국어(서버 본문 message 는 쓰지 않는다).
            if (!isMounted) return
            setError(EMBED_FAILURE_MESSAGES.authExpired)
            setIsLoading(false)
            fatalInitErrorRef.current = true
            return
          }

          // message 는 고객에게 그대로 보이므로 서버 원문(영문 등) 대신 고정 한국어 문구를 쓴다.
          const isConnectivity = apiErr?.code === 'TIMEOUT' || apiErr?.code === 'NETWORK_ERROR'
          const rethrown: ApiError = {
            ...apiErr,
            code: isConnectivity ? apiErr.code : 'SERVER_ERROR',
            message: isConnectivity
              ? EMBED_FAILURE_MESSAGES.sessionConnectivity
              : EMBED_FAILURE_MESSAGES.sessionServer,
          }
          throw rethrown
        }

        // 서버 버전 복원 직후 재초기화 — 복원 응답 세션을 그대로 사용(재조회/재생성 금지).
        const reinitSession = reinitSessionRef.current
        if (reinitSession) {
          reinitSessionRef.current = null
          editSession = reinitSession
          sessionPinsTemplateSet = null
          setLoadingMessage('선택한 시점으로 되돌리는 중...')
          console.log('[EmbeddedEditor] Re-init with restored session:', editSession.id)
        } else if (sessionId) {
          setLoadingMessage('편집 세션을 불러오는 중...')
          // 기존 세션 불러오기
          try {
            editSession = await fetchSessionForReopen(sessionId, {
              presented: hostGuestToken || null,
              remembered: recallEmbedGuestToken(sessionId),
            })
            console.log('[EmbeddedEditor] Existing session loaded:', editSession.id)
            sessionPinsTemplateSet = true
          } catch (err) {
            // 명시 sessionId 조회 실패 시 orderSeqno 검색/신규 생성으로 폴백하지 않는다.
            // (폴백은 원본이 아닌 빈 세션을 조용히 열어 그대로 주문·합성될 수 있다.)
            // editSessionsApi.get 은 raw axios 호출이라 AxiosError 로 reject → 여기서 ApiError 로 정규화.
            const apiErr: ApiError = axios.isAxiosError(err) ? parseApiError(err) : (err as ApiError)
            const status = apiErr?.status
            console.warn('[EmbeddedEditor] Session load failed:', sessionId, status, apiErr?.code, describeError(err))

            handleSessionLoadFailure(apiErr, sessionId, sessionNotFoundReasonOf(err, status))
            return
          }
        }

        if (!editSession && orderSeqno && mode) {
          setLoadingMessage('편집 세션을 불러오는 중...')

          // sessionId 없거나 조회 실패 → orderSeqno로 기존 세션 검색
          let orderItem: EditSessionResponse | null = null
          let orderListEmpty = false
          try {
            const { sessions } = await editSessionsApi.findByOrder(orderSeqno)
            // 가장 최근 세션 사용 (canvasData가 있는 것 우선)
            orderItem = sessions.find(s => s.canvasData) || sessions[0] || null
            orderListEmpty = orderItem === null
            if (orderItem) {
              console.log('[EmbeddedEditor] Found existing session for order:', orderItem.id)
            }
          } catch (err) {
            console.warn('[EmbeddedEditor] Failed to find sessions by order:', describeError(err))
            // 연결 실패·타임아웃·5xx·408·429·401 이면 새 세션을 만들지 않고 바깥 처리(NETWORK_ERROR·인증 만료)로 넘긴다.
            // 그 밖의 4xx·HTTP 가 아닌 실패는 주문 세션이 없는 것으로 보고 아래 생성으로 진행한다.
            if (!canCreateSessionAfterOrderLookupFailure(err)) throw err
          }

          // 고른 항목이 게스트 토큰 없이 실린 비회원 세션이면 현재 탭에 기억된 게스트 토큰으로만 연다.
          // 열 수 없으면 SESSION_NOT_FOUND 로 끝낸다(기존 조회 경로·새 세션 생성으로 넘어가지 않는다).
          // 호스트가 넘긴 게스트 토큰은 명시 sessionId 진입에서만 쓴다.
          if (orderItem && isTokenlessGuestItem(orderItem)) {
            let opened: OrderListGuestOpenResult
            try {
              opened = await openGuestItemFromOrderList(orderItem)
            } catch (err) {
              const apiErr: ApiError = axios.isAxiosError(err) ? parseApiError(err) : (err as ApiError)
              console.warn('[EmbeddedEditor] Order guest session load failed:', apiErr?.status, apiErr?.code)
              handleSessionLoadFailure(apiErr, orderItem.id, null)
              return
            }
            if (opened.kind === 'not_opened') {
              console.warn('[EmbeddedEditor] Order guest session not opened:', opened.reason)
              failSessionNotFound(orderItem.id, opened.reason)
              return
            }
            editSession = opened.session
          } else if (orderListEmpty && !accessTokenScope.member) {
            // 비회원 토큰으로 연 주문별 세션 목록이 비었으면(주문 권한이 없는 비회원 토큰 등) 현재 탭에서 같은
            // 주문·mode·templateSetId·호스트 범위로 기억한 비회원 세션을 그 세션의 기억 토큰으로 게스트 조회
            // 경로 1회 열어 이어 쓴다. 회원 토큰은 이 매핑을 쓰지 않고 아래 세션 생성으로 진행한다.
            // 거절(만료·불일치·없음·형식 오류)이나 응답 세션이 매핑 키와 맞지 않으면 기록을 지우고 아래 새 세션
            // 생성으로 진행한다. 그 밖의 실패(5xx·타임아웃·연결 실패)는 새 세션으로 갈라지지 않도록 세션 조회
            // 실패로 끝낸다.
            if (!isMounted) return
            const draftKey: EmbedGuestDraftKey = {
              orderSeqno,
              mode,
              templateSetId: templateSetId || null,
              ...draftHostScope,
            }
            const draft = recallEmbedGuestDraft(draftKey)
            if (draft) {
              try {
                const resumed = await openRememberedGuestDraft(draftKey, draft)
                if (resumed) {
                  editSession = resumed
                  resumedDraft = draft
                  console.log('[EmbeddedEditor] Resumed remembered guest draft for order')
                } else {
                  console.warn('[EmbeddedEditor] Remembered guest draft rejected — creating a new session')
                }
              } catch (err) {
                const apiErr: ApiError = axios.isAxiosError(err) ? parseApiError(err) : (err as ApiError)
                console.warn('[EmbeddedEditor] Remembered guest draft load failed:', apiErr?.status, apiErr?.code)
                handleSessionLoadFailure(apiErr, draft.sessionId, null)
                return
              }
            }
          } else {
            editSession = orderItem
          }
          // 주문 세션 목록에서 고른 세션은 같은 주소로 다시 열어도 같은 목록에서 다시 고른다
          if (orderItem) sessionPinsTemplateSet = true

          // 기존 세션이 없으면 새로 생성
          if (!editSession) {
            // 주문 옵션 스냅샷: 주문 시점 옵션을 metadata.orderOptions 로 기록.
            // 정의된 값만 포함(undefined 키 제외). 기존 metadata 필드
            // (size/pages/binding/bleed/paperThickness/productId)는 호환을 위해 불변 유지.
            const orderOptionsEntries = Object.entries({
              pageCount: options?.pageCount,
              paperType: options?.paperType,
              bindingType: options?.bindingType,
              size: options?.size,
              quantity: options?.quantity,
              title: options?.title,
              productName: options?.productName,
              // 날개: 재편집 진입에서 총폭을 복원하려면 주문 시점 값이 필요하다.
              wingEnabled: options?.wingEnabled,
              wingWidthMm: options?.wingWidthMm,
              // 주문 책등 폭 — 재편집(/embed?sessionId 단독) 사다리의 2순위 소스. 0 허용.
              spineWidthMm: asNonNegativeNumber(options?.spineWidthMm),
              // host page limits: 검증을 통과한 호스트 쪽수 한도만 기록 —
              // 재편집(/embed?sessionId 단독) 사다리의 2순위 소스. 미전달이면 {} → 메타데이터 불변.
              ...resolveHostPageLimits(options, undefined),
              productId,
              orderSeqno,
            }).filter(([, value]) => value !== undefined)

            const createPayload = {
              orderSeqno,
              mode,
              coverFileId,
              contentFileId,
              templateSetId,
              callbackUrl,
              metadata: {
                // 주문 옵션 (Worker 검증에 사용)
                size: options?.size,
                pages: options?.pages,
                binding: options?.binding,
                bleed: options?.bleed,
                paperThickness: options?.paperThickness,
                productId,
                ...(orderOptionsEntries.length > 0
                  ? { orderOptions: Object.fromEntries(orderOptionsEntries) }
                  : {}),
                // 캘린더: 프로파일 스냅샷 + 캘린더 메타(이 시점엔 보통 템플릿셋 미로드라 {} — 이후 PATCH 가 채운다)
                ...(calendarSessionMetadataFields().metadata ?? {}),
                // 사진인화: 프로파일 스냅샷 + items(같은 규칙 — 사진인화 세트가 아니면 {})
                ...(photoPrintSessionMetadataFields().metadata ?? {}),
              },
            }
            try {
              editSession = await editSessionsApi.create(createPayload)
              console.log('[EmbeddedEditor] New session created:', editSession.id)
              // 회원 세션은 주문에 묶여 다음 주문 조회가 이 세션을 돌려준다
              sessionPinsTemplateSet = true
            } catch (createErr) {
              // 회원 세션을 만들 수 없는 토큰(400 MEMBER_REQUIRED·code 없는 400·403 PERMISSION_DENIED)만
              // 게스트 세션으로 폴백: 편집/자동저장은 가능하고, 편집완료 시 로그인 유도(editor.needAuth).
              // 그 밖의 실패(연결·서버 오류·401·다른 거절)는 새 세션 없이 바깥 처리로 넘긴다.
              if (!shouldCreateGuestAfterMemberCreateFailure(createErr)) {
                console.warn('[EmbeddedEditor] Member session create failed:', describeError(createErr))
                throw createErr
              }
              console.warn('[EmbeddedEditor] Member session create failed — falling back to guest:', describeError(createErr))
              editSession = await editSessionsApi.createGuest(createPayload)
              console.log('[EmbeddedEditor] Guest session created (fallback):', editSession.id)
            }
          }
        }

        if (sessionPinsTemplateSet !== null) setAiTemplateSetSwitchBlocked(sessionPinsTemplateSet)
        if (editSession) {
          setCurrentSession(editSession)
          // 게스트 토큰 기억 + 세션의 주문·mode·templateSetId 와 호스트 범위로 주문 초안 매핑(주문번호 0 이면 매핑 없음).
          // 기억한 초안을 이어 연 응답에 토큰이 없으면 조회에 쓴 토큰으로 기억을 갱신한다.
          const guestTokenToRemember =
            editSession.guestToken || (resumedDraft?.sessionId === editSession.id ? resumedDraft.guestToken : null)
          if (guestTokenToRemember) {
            rememberEmbedGuestToken(editSession.id, guestTokenToRemember, editSession.guestExpiresAt ?? null, {
              orderSeqno: editSession.orderSeqno,
              mode: editSession.mode,
              templateSetId: editSession.templateSetId ?? null,
              ...draftHostScope,
            })
          }
          // 재진입 표기 시드 — useSaveStore.lastSavedAt 은 메모리 전용이라 재진입 직후 늘 null 이고,
          // 히스토리 패널이 '마지막 저장: 기록 없음' 을 표시하게 된다. 서버가 진실을 갖고 있으므로 채운다.
          //
          // ⚠️ canvasData 게이트가 필수다 — 방금 생성된 세션은 createPayload 에 canvasData 가 없어
          //    updatedAt == 생성시각이다. 게이트 없이 시드하면 저장한 적 없는 새 세션이
          //    "마지막 저장: 방금 전" 이라는 거짓을 표시한다.
          // ⚠️ 시드는 표시 전용이다 — seedLastSavedAt 은 status·isDirty 를 건드리지 않는다.
          //    "마지막으로 저장된 시각" 과 "지금 편집분이 저장됐는가" 는 다른 명제다.
          if (editSession.canvasData != null && editSession.updatedAt) {
            const savedAt = new Date(editSession.updatedAt)
            if (!Number.isNaN(savedAt.getTime())) {
              useSaveStore.getState().seedLastSavedAt(savedAt)
            }
          }
        }

        if (!isMounted) return

        // 3. Fetch template set info
        // FREEZE v1.16: 재편집은 세션 세트(S) 우선, 없으면 호스트 세트(U, URL/props).
        // 서버는 세션 세트 기준으로 검증·임포지션하므로 편집기 지오메트리도 같은 세트로 연다.
        // 세션의 출처(sessionId 조회·주문 검색·게스트 초안·복원 재초기화)는 구분하지 않는다.
        const hostTemplateSetId = templateSetId || ''
        const sessionTemplateSetId = editSession?.templateSetId || ''
        let effectiveTemplateSetId = sessionTemplateSetId || hostTemplateSetId
        /** S·U 가 모두 있고 다를 때만 — editor.ready·editor.complete 에 additive 동봉 */
        let templateSetMismatch: TemplateSetMismatch | null =
          sessionTemplateSetId && hostTemplateSetId && sessionTemplateSetId !== hostTemplateSetId
            ? { requested: hostTemplateSetId, session: sessionTemplateSetId, resolution: 'session' }
            : null
        let showMappingAlert = false
        let fallbackReason = ''
        // 방향 불일치 가드레일: 호스트 주문 규격(width/height)과 로드된 templateSet
        // 방향이 어긋나면(가로 선택했으나 가로 templateSet 미배선 → 세로 폴백 등) 채워진다. ready emit 에 additive 동봉.
        let orientationMismatch: OrientationMismatch | null = null

        if (!effectiveTemplateSetId) {
          throw new EmbedInitError('템플릿셋 ID가 필요합니다. (templateSetId)')
        }
        /**
         * 샘플 폴백 전 마지막으로 시도한 템플릿셋 ID — 폴백 발생 판정/세션 복원 스킵/실패 payload 에 사용.
         * 세션 세트 404 뒤 호스트 세트로 다시 시도하면 그 세트로 바뀐다(let).
         */
        let requestedTemplateSetId = effectiveTemplateSetId
        const allowSampleFallback = isSampleFallbackAllowed()

        // 템플릿셋 로드 실패 처리(프로덕션 기본): 폴백 없이 오류 화면 표시 + editor.error 발신.
        // 일시 오류(연결·타임아웃·5xx·408·429)는 NETWORK_ERROR, 거절·형식 오류는 TEMPLATE_SET_NOT_FOUND
        // (payload 에 templateSetId). 고객 문구는 고정 한국어(식별자·서버 원문 없음). 401 은 리스너가 알린다.
        // 초기화 취소는 바깥 catch 의 취소 처리로 넘기고, 복원 재초기화 대기는 원래 오류로 실패 처리한다.
        const failTemplateSetLoad = (err: unknown, phase: 'fetch' | 'load'): void => {
          if (err instanceof CanvasInitCancelledError) throw err
          console.error(
            `[EmbeddedEditor] Template set load failed (${phase}, templateSetId=${requestedTemplateSetId}):`,
            describeError(err),
          )
          setIsLoading(false)
          fatalInitErrorRef.current = true
          if (reinitSettleRef.current) {
            reinitSettleRef.current.reject(err instanceof Error ? err : new Error(String(err)))
            reinitSettleRef.current = null
          }
          const resolution = resolveTemplateSetLoadFailure(err)
          if (resolution.action === 'screenOnly') {
            setError(resolution.screenMessage)
            return
          }
          setError(resolution.message)
          const errPayload: EditorError =
            resolution.code === 'TEMPLATE_SET_NOT_FOUND'
              ? {
                  code: 'TEMPLATE_SET_NOT_FOUND',
                  message: resolution.message,
                  templateSetId: requestedTemplateSetId,
                  fatal: true,
                }
              : { code: 'NETWORK_ERROR', message: resolution.message, fatal: true }
          onError?.(errPayload)
          postToParent(parentOrigin, 'editor.error', errPayload)
        }

        let templateSet;
        loadProfile.mark('session:resolved', {
          hasSession: !!editSession,
          savedPages: Array.isArray(editSession?.canvasData) ? editSession.canvasData.length : editSession?.canvasData ? 1 : 0,
        })
        const fetchTemplateSet = async (id: string): Promise<TemplateSet> => {
          const result = await templatesApi.getTemplateSetWithTemplates(id)
          // 응답은 { templateSet, templateDetails } 또는 평평한 템플릿셋 — 종전과 같이 둘 다 받는다.
          const loaded: TemplateSet | undefined =
            result?.templateSet || (result as unknown as TemplateSet | undefined)
          if (!loaded || !loaded.id) {
            throw new Error('템플릿셋을 찾을 수 없습니다.')
          }
          return loaded
        }
        try {
          setLoadingMessage('템플릿셋 정보를 불러오는 중...')
          templateSet = await fetchTemplateSet(effectiveTemplateSetId)
        } catch (err) {
          // 초기화 취소는 다시 시도하지 않고 바깥 취소 처리로 넘긴다.
          if (err instanceof CanvasInitCancelledError) throw err
          let loadErr: unknown = err
          let recovered = false
          // 세션 세트가 HTTP 404(삭제·없음)이고 다른 호스트 세트가 있으면 그 세트로 1회 다시 시도한다
          // (현행 보존). 그 밖의 실패는 다시 시도하지 않고 아래 현행 처리(fatal)로 간다.
          if (templateSetMismatch && isTemplateSetNotFoundResponse(err)) {
            if (!isMounted) return
            console.warn(
              '[EmbeddedEditor] Session template set not found — retrying with host template set:',
              { session: templateSetMismatch.session, requested: templateSetMismatch.requested },
            )
            requestedTemplateSetId = templateSetMismatch.requested
            effectiveTemplateSetId = templateSetMismatch.requested
            templateSetMismatch = {
              ...templateSetMismatch,
              resolution: 'requested',
              reason: 'SESSION_SET_UNAVAILABLE',
            }
            try {
              templateSet = await fetchTemplateSet(effectiveTemplateSetId)
              recovered = true
            } catch (retryErr) {
              if (retryErr instanceof CanvasInitCancelledError) throw retryErr
              loadErr = retryErr
            }
          }
          if (!recovered) {
            // 프로덕션 기본: 무음 샘플 폴백 금지 — 명확히 실패 표시 후 중단
            if (!allowSampleFallback) {
              failTemplateSetLoad(loadErr, 'fetch')
              return
            }
            console.warn('[EmbeddedEditor] Failed to load requested template set. Falling back to sample. (DEV/allowSampleFallback)', describeError(loadErr))
            showMappingAlert = true
            fallbackReason = `템플릿셋 조회 실패: ${loadErr instanceof Error ? loadErr.message : String(loadErr)}`
            effectiveTemplateSetId = 'sample-8x8-book-24p'
            const fallback = await templatesApi.getTemplateSetWithTemplates(effectiveTemplateSetId)
            templateSet = fallback?.templateSet || fallback
            if (!templateSet || !templateSet.id) {
              throw new EmbedInitError('샘플 템플릿셋마저 불러올 수 없습니다.')
            }
          }
        }

        // 템플릿셋 불일치 관측 — 세션당 1회, 복원 재초기화 제외(orientation-mismatch 와 같은 패턴).
        // 기록 실패는 초기화를 막지 않는다.
        if (
          templateSetMismatch &&
          editSession?.id &&
          !reinitSuppressReadyEmitRef.current &&
          !mismatchReportedSessionRef.current.has(editSession.id)
        ) {
          mismatchReportedSessionRef.current.add(editSession.id)
          const mismatchExtra = {
            requested: templateSetMismatch.requested,
            session: templateSetMismatch.session,
            resolution: templateSetMismatch.resolution,
            reason: templateSetMismatch.reason ?? null,
            sessionId: editSession.id,
            orderSeqno: orderSeqno ?? null,
          }
          try {
            console.warn('[EmbeddedEditor] 재편집 템플릿셋 불일치 — 세션 세트 우선 규칙 적용:', mismatchExtra)
            Sentry.captureMessage('[template-set-mismatch]', { level: 'warning', extra: mismatchExtra })
          } catch {
            /* Sentry 미설정/네트워크 — 무시 */
          }
        }
        console.log('[EmbeddedEditor] TemplateSet loaded:', templateSet.name)

        // 포토북 페이지 가변 가격 메타 보관 — editor.complete emit 시 사용.
        // pricing 없으면 null(가변 가격 미사용) → emit 에서 생략(기존 동작 비파괴).
        templateSetPricingRef.current = (templateSet as { pricing?: PhotobookPricing | null }).pricing ?? null

        // 커버 메타(coverType/coverConfig.caseBind) 보관 — pricingChange 의
        // coverType 동봉 + 하드커버 출력 사이즈 계산에 사용. 미설정이면 null(기존 동작).
        templateSetCoverMetaRef.current = resolveTemplateSetCoverMeta(templateSet)

        // templateSet 판형(단일 페이지, mm) 보관 — 단일모드 완료 PDF 치수의
        // 방향 정합에 사용(orientationMismatch 가드와 동일 소스). 비수치면 null(현행 폴백).
        const tplSizeW = (templateSet as { width?: number }).width
        const tplSizeH = (templateSet as { height?: number }).height
        templateSetSizeRef.current =
          typeof tplSizeW === 'number' && typeof tplSizeH === 'number'
            ? { width: tplSizeW, height: tplSizeH }
            : null

        if (!isMounted) return

        loadProfile.mark('templateSet:loaded')
        // 2. Create canvas
        setLoadingMessage('캔버스를 초기화하는 중...')
        const fabricCanvas = await createCanvas({}, canvasContainerRef.current!, initId)
        loadProfile.mark('canvas:created')

        if (!isMounted) {
          safeDisposeCanvas(fabricCanvas)
          return
        }

        // Set canvas dimensions
        const containerWidth = canvasContainerRef.current?.clientWidth || 800
        const containerHeight = canvasContainerRef.current?.clientHeight || 600
        fabricCanvas.setDimensions({
          width: containerWidth,
          height: containerHeight,
        })

        // Event listeners
        fabricCanvas.on('selection:created', () => updateObjects())
        fabricCanvas.on('selection:updated', () => updateObjects())
        fabricCanvas.on('selection:cleared', () => updateObjects())
        fabricCanvas.on('object:added', () => updateObjects())
        fabricCanvas.on('object:removed', () => updateObjects())
        fabricCanvas.on('object:modified', () => updateObjects())

        const appStore = useAppStore.getState()
        const newEditor = appStore.editor

        if (newEditor) {
          newEditor.on('longTask:start', (opts: { message: string }) => {
            setIsLoading(true)
            setLoadingMessage(opts.message)
          })
          newEditor.on('longTask:end', () => {
            setIsLoading(false)
            setLoadingMessage('')
          })
        }

        if (!isMounted) {
          safeDisposeCanvas(fabricCanvas)
          return
        }

        // 3. Load content based on template set
        setLoadingMessage('콘텐츠를 불러오는 중...')
        loadProfile.mark('content:start')
        // 내지 PDF 표시전용(underlay): 첨부 PDF 페이지수만큼 내지 자동 임포지션.
        const underlayPageCount =
          (editSession as any)?.contentPdfMode === 'underlay' &&
          (editSession as any)?.contentPdfPageCount > 0
            ? (editSession as any).contentPdfPageCount
            : undefined

        // 재편집 spine 옵션 복원: /embed?sessionId 단독 진입(호스트 재편집 표준
        // 경로)에서는 URL/props 에 주문 옵션이 없다 → 세션 metadata 에서 도출한다.
        // 우선순위: props/URL > metadata.orderOptions(세션 생성 시 기록 — 자동저장만 된
        // 진행중 세션에도 항상 존재) > metadata.spine(편집완료 시에만 기록되는 스냅샷, 폴백).
        // 세션 canvasData 는 "저장 당시 spine 폭" 기준 지오메트리이므로, 이 값들 없이 기본
        // pageCount(템플릿 내지수)로 책등을 재계산하면 resizeSpine 이 복원된 객체를 흔든다
        // (예: spine 10mm → 0.55mm, 객체 ±649.7px → ±621.9px 재배치).
        // spineWidthMm(스냅샷 결과값)이 아닌 계산 입력값(pageCount/paperType/bindingType)을
        // 복원하는 이유: 이후 내지 추가/삭제 debounce 재계산(spineCalculator)도 같은 입력으로
        // 일관 동작해야 하고, 동일 입력 재계산은 SpreadPlugin.resizeSpine 동일폭 no-op 가드로
        // 객체를 흔들지 않기 때문. (flat-spread 는 spineCalculator 에서 재계산 자체가 skip)
        const sessionMeta = (editSession?.metadata ?? {}) as Record<string, any>
        const sessionOrderOptions = (sessionMeta.orderOptions ?? {}) as Record<string, any>
        const sessionSpineSnapshot = (sessionMeta.spine ?? {}) as Record<string, any>
        const asPositiveNumber = (v: unknown): number | undefined => {
          const n = typeof v === 'string' ? Number(v) : (v as number)
          return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : undefined
        }
        // 저장된 canvasData 배열 = [표지, ...내지] — 실제 복원될 페이지 수의 가장 충실한
        // 실측값(메타데이터 없는 레거시 세션 포함). 편집 중 내지 추가/삭제로 orderOptions 의
        // 주문 시점 pageCount 와 드리프트할 수 있으므로, 명시적 props/URL 다음 순위로 둔다 —
        // 복원 루프(min(saved.length, canvases.length))의 뒷페이지 절단도 함께 방지.
        const restoredInnerPageCount = Array.isArray(editSession?.canvasData)
          ? asPositiveNumber(editSession.canvasData.length - 1)
          : undefined
        // 사진인화: 신규(canvasData 없음)·런처 선생성 세션의 metadata.items 건수 — 로더가 kind 'photo-print'
        // 세트에서만 건수 × stride 로 캔버스를 시드한다(그 밖의 세트는 무시). 재오픈(canvasData 있음)은 저장본 수가 우선.
        const photoItemCount =
          editSession && !editSession.canvasData && Array.isArray(sessionMeta.items) && sessionMeta.items.length > 0
            ? (sessionMeta.items as unknown[]).length
            : undefined
        const effectivePageCount =
          asPositiveNumber(options?.pageCount) ??
          restoredInnerPageCount ??
          asPositiveNumber(sessionOrderOptions.pageCount) ??
          asPositiveNumber(sessionSpineSnapshot.pageCount)
        // 용지/제본/호스트 책등 사다리는 순수 함수로 추출(utils/hostSpine.resolveEffectiveSpineOptions):
        //  - paperType/bindingType: props/URL > orderOptions > metadata.spine — 정규화('-'·빈값 = 미지정)
        //  - spineWidthMm: props/URL > orderOptions.spineWidthMm(≥0) >
        //    metadata.appliedSpine.spineWidthMm (source==='host' 일 때만)
        const effectiveSpineOptions = resolveEffectiveSpineOptions(options, sessionMeta)
        const effectivePaperType = effectiveSpineOptions.paperType
        const effectiveBindingType = effectiveSpineOptions.bindingType
        const effectiveSpineWidthMm = effectiveSpineOptions.spineWidthMm
        // 날개: 책등과 동일한 우선순위 사다리 — props/URL > 세션 orderOptions.
        // 재편집(/embed?sessionId 단독) 진입에서 주문 시점 날개 설정이 유실되면 총폭이 달라져
        // 저장된 아트워크가 어긋나므로 복원이 필수다.
        const effectiveWingEnabled =
          typeof options?.wingEnabled === 'boolean'
            ? options.wingEnabled
            : typeof sessionOrderOptions.wingEnabled === 'boolean'
              ? (sessionOrderOptions.wingEnabled as boolean)
              : undefined
        const effectiveWingWidthMm =
          asPositiveNumber(options?.wingWidthMm) ?? asPositiveNumber(sessionOrderOptions.wingWidthMm)
        // host page limits: 키별 props/URL > metadata.orderOptions > 템플릿셋.
        // 한도가 있으면 로더가 재진입 시드를 저장 쪽수 그대로 두고(범위 클램프 없음) 추가/삭제 한도를 적용한다.
        const effectivePageLimits = resolveHostPageLimits(options, sessionMeta)

        console.log('[EmbeddedEditor] Loading template set with options:', {
          templateSetId: effectiveTemplateSetId,
          pageCount: effectivePageCount,
          underlayPageCount,
          paperType: effectivePaperType,
          bindingType: effectiveBindingType,
          spineWidthMm: effectiveSpineWidthMm,
          pageLimits: effectivePageLimits,
          optionsSource:
            asPositiveNumber(options?.pageCount) != null
              ? 'props/url'
              : restoredInnerPageCount != null
                ? 'session.canvasData(restored pages)'
                : asPositiveNumber(sessionOrderOptions.pageCount) != null
                  ? 'session.metadata.orderOptions'
                  : asPositiveNumber(sessionSpineSnapshot.pageCount) != null
                    ? 'session.metadata.spine'
                    : 'none(template-default)',
        })
        try {
          await loadTemplateSetEditor({
            templateSetId: effectiveTemplateSetId,
            pageCount: effectivePageCount,
            underlayPageCount,
            paperType: effectivePaperType,
            bindingType: effectiveBindingType,
            wingEnabled: effectiveWingEnabled,
            wingWidthMm: effectiveWingWidthMm,
            spineWidthMm: effectiveSpineWidthMm,
            ...effectivePageLimits,
            // 펼침면 세트 재진입 — canvasData 실측 캔버스 수를 시드에 그대로
            // 전달한다. 이 값이 pageCount(물리 페이지 수 시맨틱)로만 흐르면 펼침면 세트에서
            // spreadCountFromPageCount 반감 + pageCountRange 클램프를 거쳐 시드가 저장본보다
            // 적어지고, 아래 복원 루프가 뒷페이지를 무음 절단한다.
            // 낱장 세트는 이 필드를 소비하지 않는다(기존 pageCount 경로 그대로).
            ...(restoredInnerPageCount != null
              ? { restoredInnerCanvasCount: restoredInnerPageCount }
              : {}),
            ...(photoItemCount != null ? { photoItemCount } : {}),
          })
        } catch (loadErr) {
          // 프로덕션 기본: 무음 샘플 폴백 금지 — 명확히 실패 표시 후 중단
          if (!allowSampleFallback) {
            failTemplateSetLoad(loadErr, 'load')
            return
          }
          console.warn('[EmbeddedEditor] Failed to load template set editor. Falling back to sample. (DEV/allowSampleFallback)', describeError(loadErr))
          showMappingAlert = true
          if (!fallbackReason) {
            fallbackReason = `에디터 로드 실패: ${loadErr instanceof Error ? loadErr.message : String(loadErr)}`
          }
          effectiveTemplateSetId = 'sample-8x8-book-24p'
          await loadTemplateSetEditor({
            templateSetId: effectiveTemplateSetId,
            pageCount: effectivePageCount,
            underlayPageCount,
            paperType: effectivePaperType,
            bindingType: effectiveBindingType,
            wingEnabled: effectiveWingEnabled,
            wingWidthMm: effectiveWingWidthMm,
            spineWidthMm: effectiveSpineWidthMm,
            ...effectivePageLimits,
          })
        }

        // templateSet.coverConfig.caseBind 를 스토어 spreadConfig.spec 에 병합.
        // 화면 레이아웃은 computeSpreadDimensions(trim) 기반이라 **불변** — caseBind 는 출력(PDF)
        // 사이즈 계산(computeSpreadOutputDimensions)과 metadata.spread 스냅샷에만 쓰인다.
        // 폴백 템플릿셋(effective≠requested)에는 병합하지 않는다(지오메트리 오염 방지와 동일 원칙).
        {
          const templateSetCaseBind = templateSetCoverMetaRef.current?.coverConfig?.caseBind
          if (templateSetCaseBind && effectiveTemplateSetId === requestedTemplateSetId) {
            const settingsState = useSettingsStore.getState()
            const loadedSpreadConfig = settingsState.spreadConfig
            if (
              loadedSpreadConfig?.spec &&
              loadedSpreadConfig.regionScope !== 'inner' &&
              !loadedSpreadConfig.spec.caseBind
            ) {
              settingsState.setSpreadConfig({
                ...loadedSpreadConfig,
                spec: { ...loadedSpreadConfig.spec, caseBind: templateSetCaseBind },
              })
              console.log('[EmbeddedEditor] caseBind merged into spreadConfig.spec (output-only):', templateSetCaseBind)
            }
          }
        }

        if (showMappingAlert) {
          // 폴백은 DEV/allowSampleFallback=1 에서만 도달 — 실패한 templateSetId 와 사유를 명시.
          const alertMessage =
            `템플릿셋 매핑이 맞지 않아 테스트모드(샘플 템플릿셋)로 구동됩니다.\n` +
            `요청 템플릿셋: ${requestedTemplateSetId}\n` +
            `사유: ${fallbackReason || '알 수 없음'}\n` +
            `편집내용에 대한 주문에 문제가 있을 수 있습니다.`
          setTimeout(() => {
            alert(alertMessage)
          }, 500);
        }

        if (!isMounted) return

        // 기존 세션의 canvasData가 있으면 복원 (재편집)
        // canvasData가 배열이면 멀티페이지 복원, 객체면 단일 캔버스 복원
        // 단, 샘플 폴백으로 다른 템플릿셋이 로드된 경우 복원 스킵 —
        // 다른 spec(판형/책등) 위에 복원하면 지오메트리 오염이 일어난다.
        if (editSession?.canvasData && effectiveTemplateSetId !== requestedTemplateSetId) {
          console.warn(
            '[EmbeddedEditor] 폴백 템플릿셋 위 세션 canvasData 복원 스킵 — 지오메트리 오염 방지:',
            { requested: requestedTemplateSetId, effective: effectiveTemplateSetId, sessionId: editSession.id },
          )
        } else if (editSession?.canvasData) {
          setLoadingMessage('저장된 작업을 복원하는 중...')
          loadProfile.mark('workspace:seeded', { canvases: useAppStore.getState().allCanvas.length })
          const saved = editSession.canvasData
          // 캘린더: 세션 metadata.calendar(시작연월·표기·기념일)를 캔버스 복원 **전**에
          // 스토어로 되돌린다 — 아래 rehydrateCalendarGrids 가 저장값으로 그리드를 다시 그린다.
          // 메타가 없거나 무효면 setFromProfile 기본값 유지. 프로파일 null 이면 no-op.
          if (restoreCalendarSessionMeta(editSession.metadata)) {
            console.log('[EmbeddedEditor] 캘린더 세션 메타 복원:', editSession.id)
          }
          // 사진인화: 세션 metadata.items(런처 PhotoItemInput 부분형 가능)를 캔버스 복원 **전**에
          // 정제·시드한다 — 아래 rehydratePhotoPrint 가 저장값으로 사진틀 옵션을 되살린다. 프로파일 null 이면 no-op.
          if (restorePhotoPrintSessionItems(editSession.metadata)) {
            console.log('[EmbeddedEditor] 사진인화 세션 항목 복원:', editSession.id)
          }

          // 절단 금지: 시드 결과 캔버스 수가 저장본보다 적으면 부족분을 증설한다.
          // 증설하지 않으면 아래 복원 루프가 min(saved.length, canvases.length)로 무음 절단하고, 이후
          // 자동저장이 절단본을 서버 canvas_data 에 영구 덮어쓴다.
          // restoredInnerCanvasCount 로 시드가 이미 맞으면 증설 0 — 심층방어 경로.
          if (Array.isArray(saved) && saved.length > 0) {
            const preState = useAppStore.getState()
            // 비정상 canvasData 폭주 방지 — 총 캔버스 수를 underlay 와 동일 상한으로 제한.
            const rawDeficit = saved.length - preState.allCanvas.length
            const deficit = Math.min(
              rawDeficit,
              Math.max(0, UNDERLAY_MAX_PAGES - preState.allCanvas.length),
            )
            if (rawDeficit > deficit) {
              console.error(
                `[EmbeddedEditor] 복원 캔버스 ${saved.length}장 > 상한 ${UNDERLAY_MAX_PAGES} — 상한까지만 증설`,
              )
            }
            if (deficit > 0 && preState.isSpreadMode) {
              console.warn(`[EmbeddedEditor] 복원 캔버스 부족 ${deficit}장 — 내지 증설 후 전량 복원`)
              // 썸네일 캡처는 구간 종료 후 1회로 접는다 — 증설 1장이 썸네일 debounce(200ms)보다
              // 오래 걸려서, 감싸지 않으면 매 장마다 전 캔버스 재캡처가 돌아 O(N²) 가 된다.
              await useAppStore.getState().runBulkPageOps(async () => {
                for (let k = 0; k < deficit; k++) {
                  const lapEnd = loadProfile.lapStart('restore:grow')
                  await useAppStore.getState().addInnerPage()
                  lapEnd()
                }
              })
              // addInnerPage 는 새 페이지로 전환하므로 첫 페이지(표지/첫 펼침면)로 복귀.
              useAppStore.getState().setPage(0)
            } else if (deficit > 0 && isPhotoPrintProfile(useSettingsStore.getState().productProfile)) {
              // 사진인화(심층방어): 단일 모드 range 세트도 저장본보다 적게 시드됐으면 addPage 로 증설한다 —
              // 아래 복원 루프가 saved[k] 를 그대로 앉히므로 템플릿 시드는 생략. 로더 시드가 맞으면 deficit 0 으로 미작동.
              console.warn(`[EmbeddedEditor] 사진인화 복원 캔버스 부족 ${deficit}장 — 페이지 증설 후 전량 복원`)
              await useAppStore.getState().runBulkPageOps(async () => {
                for (let k = 0; k < deficit; k++) {
                  const lapEnd = loadProfile.lapStart('restore:grow')
                  await useAppStore.getState().addPage()
                  lapEnd()
                }
              })
              useAppStore.getState().setPage(0)
            }
            const grownCount = useAppStore.getState().allCanvas.length
            if (saved.length > grownCount) {
              // 증설 실패/비스프레드 다페이지 — 무음 절단 금지: 명시적으로 표면화한다.
              console.error(
                `[EmbeddedEditor] 세션 복원 캔버스 부족 — 저장본 ${saved.length}장, 캔버스 ${grownCount}장: 뒷페이지가 복원되지 않습니다.`,
              )
              try {
                Sentry.captureMessage('[embed-restore] canvas deficit — saved pages exceed canvases', {
                  level: 'error',
                  extra: {
                    sessionId: editSession.id,
                    savedPages: saved.length,
                    canvases: grownCount,
                    isSpreadMode: preState.isSpreadMode,
                  },
                } as any)
              } catch {
                /* Sentry 미설정/네트워크 — 무시 */
              }
            }
          }

          const { allCanvas: canvases, allEditors } = useAppStore.getState()

          if (Array.isArray(saved) && saved.length > 0) {
            // 멀티페이지: 각 페이지 canvasData를 대응 캔버스에 로드
            for (let i = 0; i < saved.length && i < canvases.length; i++) {
              const lapEnd = loadProfile.lapStart('restore:page')
              if (saved[i]) await core.loadFromJSON(canvases[i], saved[i])
              // 미등록 폰트 → 기본 폰트 정규화 — core.loadFromJSON 은 FontPlugin 을 거치지 않으므로
              // 복원 직후 화면 폰트를 PDF 출력(기본 폰트 벡터화)과 맞춘다(utils/fontRestore 참조).
              normalizeRestoredFonts(allEditors[i], canvases[i])
              // 복원 직후 사진틀 인터랙션 재바인딩 (핸들러는 직렬화 안 됨 → 미재바인딩 시 채우기 불능).
              rebindFrameInteractivity(allEditors[i], canvases[i])
              // 캘린더: 캘린더 세트면 calendar-grid 재합성(프로파일 null 이면 즉시 0, no-op).
              void rehydrateCalendarGrids(allEditors[i], canvases[i], i)
              // 사진인화: 사진인화 세트면 fitMode/유테/흑백 런타임 복구(프로파일 null 이면 즉시 0, no-op).
              void rehydratePhotoPrint(allEditors[i], canvases[i], i)
              // Part B: 고객 임베드 세션 복원 시 객체별 이동/변형 잠금 적용(movable=false).
              applyObjectPermissions(canvases[i], useSettingsStore.getState().currentSettings.editMode)
              applyCoverMaterialLock(
                canvases[i],
                useSettingsStore.getState().coverMaterialLocked && i === 0,
                useSettingsStore.getState().currentSettings.editMode,
              )
              // 필수 편집 touched 추적 부착(멱등) — 로드 완료 지점.
              trackRequiredEdits(canvases[i])
              // 재단선/안전선 가이드 재생성 — excludeFromExport 라 canvasData 에
              // 직렬화되지 않아 loadFromJSON 이 캔버스를 대체하면 사라진다. HistoryPlugin 이
              // undo/redo 후 쓰는 것과 동일 메커니즘(WorkspacePlugin 이 이 이벤트를 구독).
              allEditors[i]?.emit('restoreGuideElements')
              lapEnd()
            }
            loadProfile.mark('restore:done', { pages: saved.length })
            console.log('[EmbeddedEditor] Multi-page canvasData restored:', saved.length, 'pages')
            // 사진인화: 사진틀이 지워져 빈 페이지가 된 캔버스를 템플릿 틀로 복구(2026-12-09, 사진인화·고객 화면만)
            await restoreMissingPhotoPrintFrames()
          } else if (!Array.isArray(saved) && fabricCanvas) {
            // 단일 캔버스 (legacy 및 cover 전용 세션)
            await core.loadFromJSON(fabricCanvas, saved)
            const singleIdx = Math.max(0, canvases.indexOf(fabricCanvas))
            // 미등록 폰트 → 기본 폰트 정규화 (멀티페이지 분기와 동일 사유)
            normalizeRestoredFonts(allEditors[singleIdx], fabricCanvas)
            rebindFrameInteractivity(allEditors[singleIdx], fabricCanvas)
            // 캘린더: 캘린더 세트면 calendar-grid 재합성(프로파일 null 이면 즉시 0, no-op).
            void rehydrateCalendarGrids(allEditors[singleIdx], fabricCanvas, singleIdx)
            // 사진인화: 사진인화 세트면 fitMode/유테/흑백 런타임 복구(프로파일 null 이면 즉시 0, no-op).
            void rehydratePhotoPrint(allEditors[singleIdx], fabricCanvas, singleIdx)
            applyObjectPermissions(fabricCanvas, useSettingsStore.getState().currentSettings.editMode)
            applyCoverMaterialLock(
              fabricCanvas,
              useSettingsStore.getState().coverMaterialLocked,
              useSettingsStore.getState().currentSettings.editMode,
            )
            trackRequiredEdits(fabricCanvas)
            // 단일 캔버스 복원도 가이드 재생성 — 멀티페이지 분기와 동일 사유.
            allEditors[singleIdx]?.emit('restoreGuideElements')
            loadProfile.mark('restore:done', { pages: 1 })
            console.log('[EmbeddedEditor] Single canvasData restored:', editSession.id)
          }
        } else if (restoreCalendarSessionMeta(editSession?.metadata)) {
          // 런처: 파트너 서버가 선생성한 세션은 canvasData 없이 metadata.calendar(시작연월 등)만
          // 갖고 열린다 — 재오픈 분기와 같은 복원을 한 뒤 템플릿 로드로 이미 그려진 그리드를 저장 메타로 다시 그린다.
          // metadata.calendar 가 없거나 무효면 restore 가 false 라 종전 경로 그대로(프로파일 기본 시작연월).
          console.log('[EmbeddedEditor] 캘린더 세션 메타 복원(신규 세션, canvasData 없음):', editSession?.id)
          await rehydrateAllCalendarGrids()
        }
        // 사진인화: 신규/런처 선생성 세션(canvasData 없음)은 metadata.items(PhotoItemInput 부분형)를 정제·시드한 뒤
        // 템플릿 로드로 이미 앉힌 캔버스에 항목 옵션을 적용한다. items 가 없으면 프로파일 기본값(허용 어휘 첫째)만 적용하고
        // dirty 로 만들지 않는다(무편집 세션 유지). 사진인화 세트가 아니면 통째로 건너뛴다(종전 경로 바이트 동일).
        if (editSession && !editSession.canvasData && isPhotoPrintProfile(useSettingsStore.getState().productProfile)) {
          const restoredItems = restorePhotoPrintSessionItems(editSession.metadata)
          if (restoredItems) console.log('[EmbeddedEditor] 사진인화 세션 항목 복원(신규 세션, canvasData 없음):', editSession.id)
          await applyAllPhotoPrint({ markDirty: restoredItems })
        }

        if (!isMounted) return

        // 3-A. 내지 PDF 표시전용 앉히기 (underlay 모드) — 캔버스 복원 후.
        // 가이드는 excludeFromExport 라 export/저장에서 제외, 최종 인쇄는 첨부 원본 PDF 그대로.
        // seat. 주문 화면에서 올린 contentFileId 도 underlay 로 승격해 앉힌다.
        if (editSession) {
          await ensureSeatExistingContentPdf(editSession, effectiveTemplateSetId)
          loadProfile.mark('seat:done')
        }

        // 첨부 진입점이 쓸 실효 templateSetId 확정 (폴백 구동 시에는 첨부 비노출).
        setAttachTemplateSetId(
          effectiveTemplateSetId === requestedTemplateSetId ? effectiveTemplateSetId : null,
        )
        // editor.complete 의 templateSetId·templateSetMismatch 도 같은 규칙으로 확정(샘플 폴백이면 둘 다 생략 —
        // 샘플로 앉힌 편집에 세션·호스트 세트 판정을 싣지 않는다. editor.ready 는 fallback 표시와 함께 요청 세트 기준을 유지).
        loadedTemplateSetIdRef.current =
          effectiveTemplateSetId === requestedTemplateSetId ? effectiveTemplateSetId : null
        templateSetMismatchRef.current = loadedTemplateSetIdRef.current ? templateSetMismatch : null

        // 3-A'. 외부 사진 주입 (EDITOR.md §20.1) — 호스트가 세션 metadata 로
        // 주입한 공유방 사진 목록을 스토어에 적재. 목록이 있으면 이미지 패널에
        // "공유방 사진" 탭이 조건부 렌더된다(없으면 기존 동작 그대로).
        {
          const externalPhotos = (editSession?.metadata as Record<string, unknown> | undefined)
            ?.externalPhotos
          useExternalPhotosStore.getState().setPhotos(
            Array.isArray(externalPhotos) ? (externalPhotos as never[]) : [],
          )
        }

        // 3-B. 로드 직후 자동 선택 해제 — mode='cover'(표지 전용) 등에서 표지 영역이
        // 자동 선택된 채 로드돼 "어두운 박스(앞/뒤 비대칭처럼 보임)"로 표시되는 코스메틱 이슈 방지.
        // 선택 해제만 수행(캔버스 기하/저장 데이터 영향 없음). 일부 로드 경로가 setTimeout
        // 후처리(WorkspacePlugin.setOptions/setZoomAuto)하므로 동기 + 지연 2회 해제.
        const clearLoadSelections = () => {
          try {
            useAppStore.getState().allCanvas.forEach((c: any) => {
              try { c.discardActiveObject(); c.requestRenderAll() } catch { /* noop */ }
            })
            if (fabricCanvas) {
              try { fabricCanvas.discardActiveObject(); fabricCanvas.requestRenderAll() } catch { /* noop */ }
            }
          } catch { /* noop */ }
        }
        clearLoadSelections()
        setTimeout(clearLoadSelections, 200)

        if (!isMounted) return

        // 4. Complete initialization
        loadProfile.mark('ready')
        {
          const profile = loadProfile.summary()
          console.log(`[EmbeddedEditor][load-profile] ${formatLoadProfile(profile)}`, profile)
          // 프로덕션은 console 이 pure-제거되므로(vite esbuild.pure) 실측 조회용으로 window 에도 노출.
          try { (window as any).__storigeLoadProfile = profile } catch { /* noop */ }
          // 30s+ 재진입 실측용 — 단계/반복 집계를 Sentry 에 1회 남긴다(flush 대기 없음).
          // 버전 복원 재초기화는 로드 통계에서 제외(오염 방지).
          if (!reinitSuppressReadyEmitRef.current) try {
            Sentry.captureMessage('[load-profile] embed ready', {
              level: profile.totalMs > 15_000 ? 'warning' : 'info',
              tags: { loadSlow: profile.totalMs > 15_000 ? 'yes' : 'no' },
              extra: { sessionId: editSession?.id ?? null, templateSetId: effectiveTemplateSetId, ...profile },
            } as any)
          } catch { /* Sentry 미설정 — 무시 */ }
        }
        setReady(true)
        isInitializedRef.current = true
        setIsLoading(false)
        // 재편집 상태 규칙(2026-11-28): 편집완료 세션을 다시 열면 사용자 입력 전까지의 캔버스 이벤트
        // (캘린더 격자·사진인화 재합성, 글꼴 재렌더 등 비동기 시스템 발)는 편집으로 세지 않는다 —
        // 편집 완료 직후와 같은 가드. 사용자가 실제로 고쳐 저장할 때만 'editing' 이 된다.
        if (editSession?.status === 'complete') markCompletedRef.current()

        // 방향 불일치 가드레일 — 호스트 주문 규격(width/height)의 방향과 로드된
        // templateSet 방향이 어긋나면(고객이 가로 선택 → 가로 dims 전달했으나 가로 templateSet
        // 미배선으로 세로 셋 로드 등) 조용히 세로로 열리는 사고를 콘솔+Sentry+ready payload 로 표면화.
        // 비차단: 편집은 그대로 진행. 샘플 폴백(showMappingAlert)·size 미전달·정사각은 스킵(오탐 방지).
        if (!showMappingAlert) {
          orientationMismatch = detectOrientationMismatch(options?.size, {
            width: (templateSet as { width?: number }).width,
            height: (templateSet as { height?: number }).height,
          })
          if (orientationMismatch) {
            console.warn(
              `[EmbeddedEditor] ⚠️ 방향 불일치: 주문 규격은 ${orientationMismatch.requested}(${orientationMismatch.requestedSize.width}×${orientationMismatch.requestedSize.height}) 인데 ` +
                `templateSet(${effectiveTemplateSetId}) 은 ${orientationMismatch.template}(${orientationMismatch.templateSize.width}×${orientationMismatch.templateSize.height}) — ` +
                `가로 templateSet 배선(storigeTemplateSetIdLandscape) 누락 가능. 편집은 계속 진행합니다.`,
              orientationMismatch,
            )
            try {
              Sentry.captureMessage('[orientation-mismatch] 주문 규격 ≠ templateSet 방향', {
                level: 'warning',
                extra: {
                  templateSetId: effectiveTemplateSetId,
                  requestedTemplateSetId,
                  orderSeqno,
                  sessionId: editSession?.id,
                  ...orientationMismatch,
                },
              } as any)
            } catch {
              /* Sentry 미설정/네트워크 — 무시 */
            }
          }
        }

        console.log('[EmbeddedEditor] Initialization complete')
        if (reinitSuppressReadyEmitRef.current) {
          // 재초기화: 호스트 ready 핸드셰이크는 최초 1회만. 내부 상태만 갱신하고 종료.
          reinitSuppressReadyEmitRef.current = false
          console.log('[EmbeddedEditor] Re-init complete — editor.ready re-emit suppressed')
          // 복원으로 캔버스 수가 바뀌었으면 가격 이벤트 1회 발신(초기화 게이트로 구독이 침묵했던 구간 보정).
          const baseline = reinitPricingBaselineRef.current
          reinitPricingBaselineRef.current = null
          if (baseline != null && baseline !== useAppStore.getState().allCanvas.length) {
            emitPricingChangeRef.current()
          }
          reinitSettleRef.current?.resolve()
          reinitSettleRef.current = null
          return
        }
        // FREEZE v1.16: templateSetId 는 실제로 연 세트(샘플 폴백 전 요청 세트). 불일치가 없으면
        // 종전 props 값과 같다. 불일치가 있으면 templateSetMismatch 를 additive 동봉.
        const readyInfo: EditorReadyInfo = {
          templateSetId: requestedTemplateSetId,
          ...(templateSetMismatch ? { templateSetMismatch } : {}),
        }
        onReady?.(readyInfo)
        postToParent(parentOrigin, 'editor.ready', {
          sessionId: editSession?.id,
          templateSetId: readyInfo.templateSetId,
          version: '1.0.0',
          // 샘플 폴백 구동 시(DEV/allowSampleFallback) 호스트가 인지할 수 있도록 명시
          ...(showMappingAlert ? { fallback: true, effectiveTemplateSetId } : {}),
          // 방향 불일치 시 호스트가 인지할 수 있도록 additive 동봉
          ...(orientationMismatch ? { orientationMismatch } : {}),
          ...(templateSetMismatch ? { templateSetMismatch } : {}),
        })
        prefetchOriginalDefaultFont()
      } catch (err) {
        if (err instanceof CanvasInitCancelledError) {
          // StrictMode 이중 마운트/라우트 전환으로 교체된 초기화 — 정상 중단.
          // 파트너 호스트로 가짜 editor.error 를 발신하지 않도록 조기 반환.
          console.log('[EmbeddedEditor] Init superseded — cancelled cleanly')
          return
        }
        fatalInitErrorRef.current = true
        console.error('[EmbeddedEditor] Initialization error:', describeError(err))
        // 복원 재초기화 실패 — 대기 중인 복원 Promise 를 실패로 귀결(패널이 토스트로 표시)
        if (reinitSettleRef.current) {
          reinitSettleRef.current.reject(err instanceof Error ? err : new Error(String(err)))
          reinitSettleRef.current = null
        }

        // 실패 분류 → 고정 한국어 문구. 연결·타임아웃·5xx·408·429 는 NETWORK_ERROR, 그 밖의 4xx·런타임 오류는
        // INVALID_DATA(편집기가 직접 던진 안내 오류만 그 문구). 401 은 리스너가 AUTH_EXPIRED 를 알리므로 화면만 처리한다.
        const resolution = resolveInitFailure(err)
        setIsLoading(false)
        if (resolution.action === 'screenOnly') {
          setError(resolution.screenMessage)
          return
        }
        setError(resolution.message)
        const errPayload: EditorError = { code: resolution.code, message: resolution.message, fatal: true }
        onError?.(errPayload)
        postToParent(parentOrigin, 'editor.error', errPayload)
      } finally {
        // 죽은 프로파일러에 lap 이 계속 쌓이지 않도록 반드시 해제(성공/실패/조기 return 공통).
        clearActiveLoadProfiler(loadProfile)
      }
    }

    initializeEditor()

    return () => {
      isMounted = false
      cancelInitialization()

      const { allCanvas: canvases, allEditors: editors, reset } = useAppStore.getState()

      canvases.forEach((cvs) => {
        try {
          if (!cvs) return
          cvs.off()
          cvs.disposed = true
          cvs.dispose()
        } catch (e) {
          // Ignore dispose errors
        }
      })

      editors.forEach((ed) => {
        try {
          ed?.dispose()
        } catch (e) {
          // Ignore dispose errors
        }
      })

      const containerEl = document.getElementById('canvas-containers')
      if (containerEl) {
        containerEl.innerHTML = ''
      }

      reset()
      isInitializedRef.current = false
    }
    // reinitNonce 만 dep — 복원 후 in-place 재초기화 트리거. 나머지 props 는 마운트 시점 고정(종전과 동일).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reinitNonce])

  // 자동저장 복원 제안 — 세션 로드 완료(ready) 후 1회 평가 (자동 복원 금지, 판정만).
  //
  // 데이터 유실 footgun 방어:
  //  - ready 가 true 가 된 뒤에만 평가 → 복원(loadFromJSON)이 발화하는 object:added 가
  //    초기화 중 dirty 마킹으로 오인되지 않는다(useEmbedAutoSave initializedRef 가드와 정합).
  //  - evaluateRestore 는 순수 판정(shouldOfferRestore) — 캔버스는 사용자가 [복원] 을 누른
  //    restoreFromLocal 에서만 변경된다.
  //  - 세션당 1회만 평가(restoreEvaluatedRef) — ready 토글/리렌더로 배너가 깜빡이지 않게.
  const restoreEvaluatedRef = useRef(false)
  useEffect(() => {
    if (!ready) return
    if (restoreEvaluatedRef.current) return
    restoreEvaluatedRef.current = true

    const session = currentSession
      ? {
          id: currentSession.id,
          updatedAt: currentSession.updatedAt,
          // 서버 canvasData 를 함께 전달해야 경량 동등성 억제(시그니처 동일 → offer:false)가
          // 실제로 발동한다 — 미전달 시 시각 비교 폴백만 남아 무편집 배너가 반복된다.
          canvasData: currentSession.canvasData,
        }
      : sessionId
        ? { id: sessionId, updatedAt: null }
        : null

    const decision = evaluateRestore(session)
    if (decision.offer) {
      setRestoreOffer({ confident: decision.confident, backupAt: decision.backupAt })
    }
  }, [ready, currentSession, sessionId, evaluateRestore])

  /**
   * 서버 버전 스냅샷 "여기로 복원".
   * 순서(데이터 유실 방지가 전부):
   *  1. dirty 면 먼저 서버 플러시(saveNow) — 서버가 복원 직전 상태를 reason='restore' 로 보존하므로
   *     최신 편집까지 되돌릴 수 있게 한다. 플러시 실패 시 복원 중단(미저장 편집 유실 금지).
   *  2. 자동저장 차단: isInitializedRef=false(캔버스 이벤트 dirty 마킹 차단) + debounce 취소 + markClean
   *     (인터벌 저장은 isDirty 게이트). ⚠️ runWithAutosaveSuspended 는 쓰지 않는다 — 지연 등록된 저장이
   *     재초기화 도중 반쯤 시드된 캔버스를 PATCH 할 수 있다.
   *  3. 서버 복원(회원/게스트 분기) → 응답 세션(canvasData 포함)으로 in-place 재초기화.
   *  4. 로컬 백업 폐기(옛 상태 복원 배너 방지) + 덮어쓰기 가드 기준선을 복원본 길이로 갱신(shrink 오경고 방지).
   * 실패 시 자동저장 게이트를 원복하고 throw — 패널이 토스트로 표시.
   */
  // 최신 세션/자동저장 함수 참조 — 자동저장마다 currentSession·saveNow 등의 identity 가 바뀌므로
  // 콜백 identity 를 sessionId prop 에만 묶는다(소스 useMemo 가 렌더마다 무효화되어 목록을 재요청하지 않게).
  const currentSessionRef = useRef<EditSessionResponse | null>(null)
  currentSessionRef.current = currentSession
  const autosaveFnsRef = useRef({ saveNow, triggerSave, markClean, markServerSynced })
  autosaveFnsRef.current = { saveNow, triggerSave, markClean, markServerSynced }
  const handleRestoreSessionVersion = useCallback(
    async (versionId: string): Promise<void> => {
      const { saveNow: flush, triggerSave: debounced, markClean: clean, markServerSynced: synced } =
        autosaveFnsRef.current
      // 세션 식별: 로드된 세션 > sessionId prop(자동저장 훅과 동일 규약)
      const loaded = currentSessionRef.current
      const session: Pick<EditSessionResponse, 'id' | 'guestToken'> | null = loaded?.id
        ? loaded
        : sessionId
          ? { id: sessionId, guestToken: null }
          : null
      if (!session?.id) throw new Error('세션이 없어 복원할 수 없습니다.')
      if (useSettingsStore.getState().customerPreview) {
        throw new Error('고객 화면 미리보기 중에는 복원할 수 없어요 — 미리보기를 끄고 다시 시도해주세요.')
      }
      // 진행 중인 서버 저장(PATCH)이 복원 뒤에 착지하면 서버=옛 상태가 된다 — 끝날 때까지 거부.
      if (useSaveStore.getState().status === 'saving') {
        throw new Error('저장이 진행 중입니다. 잠시 후 다시 시도해주세요.')
      }

      if (useSaveStore.getState().isDirty) {
        const flushed = await flush()
        if (!flushed) {
          throw new Error('편집 중인 내용을 먼저 저장하지 못했습니다. 잠시 후 다시 시도해주세요.')
        }
      }

      // 자동저장 차단 창 진입 — 이 시점 이후 캔버스 이벤트는 dirty 로 마킹되지 않고, 대기 중 debounce 는 취소.
      // (플러시를 거쳤거나 원래 clean 이므로 isDirty=false → 인터벌 저장도 침묵, saveToServer 는 거부)
      const wasInitialized = isInitializedRef.current
      isInitializedRef.current = false
      debounced.cancel()

      let restored: EditSessionResponse
      try {
        restored = session.guestToken
          ? await editSessionsApi.restoreGuestVersion(session.id, session.guestToken, versionId)
          : await editSessionsApi.restoreVersion(session.id, versionId)
      } catch (err) {
        // 서버 미교체(또는 응답 실패) — 게이트 원복. 로컬/서버 상태 무접촉.
        isInitializedRef.current = wasInitialized
        const e = err as { response?: { status?: number }; message?: string }
        // 응답 유실(네트워크/5xx)은 서버에서 이미 복원됐을 수 있다 — 사용자에게 확인 경로를 안내.
        if (!e?.response || (e.response.status ?? 0) >= 500) {
          throw new Error(
            `${e?.message ?? '네트워크 오류'} — 서버에는 적용됐을 수 있습니다. 새로고침 후 확인해주세요.`,
          )
        }
        throw err
      }

      // 서버 복원 성공 — 이제부터 라이브(옛 상태)는 버릴 대상. clean 처리 후 재초기화.
      // ⚠️ 로컬 백업(localStorage)은 지우지 않는다 — 서버에 한 번도 반영되지 않은 편집의 유일본일 수 있다
      //   (복원 배너 [복원] 으로 여전히 적용 가능). 다음 재진입 배너는 backup.savedAt <= session.updatedAt
      //   비교가 자연 억제한다(복원으로 updatedAt 갱신).
      clean()
      const merged = mergeRestoredSession(loaded, restored)
      const restoredLen = restoredCanvasCount(merged.canvasData)
      if (restoredLen != null) synced(restoredLen)

      console.log('[EmbeddedEditor] Session version restored — re-init:', {
        sessionId: session.id,
        versionId,
        pages: restoredLen,
      })
      // 재초기화 완료(ready)까지 기다려 "되돌렸습니다" 가 실제 완료 시점에 뜨게 한다. 실패(템플릿 조회 등)는 reject.
      await new Promise<void>((resolve, reject) => {
        reinitSettleRef.current = { resolve, reject }
        reinitSessionRef.current = merged
        reinitSuppressReadyEmitRef.current = true
        reinitPricingBaselineRef.current = useAppStore.getState().allCanvas.length
        setCurrentSession(merged)
        setReinitNonce((n) => n + 1)
      })
    },
    [sessionId],
  )

  /** 헤더 변경 이력 패널에 주입할 세션 버전 소스(세션 확보 + ready 후에만). id/토큰에만 의존. */
  const sessionIdForVersions = currentSession?.id ?? sessionId ?? null
  const guestTokenForVersions = currentSession?.guestToken ?? null
  // 내지 PDF 첨부(replace 모드 — mode 미설정 null 도 서버는 replace 로 본다)는 편집 캔버스가 산출물이
  // 아니므로 비노출. 서버 restoreVersion 도 동일 판정으로 400 PDF_ATTACHED_EXCLUSIVE(1030444) — UI 와 정합.
  const sessionWithPdf = currentSession as (EditSessionResponse & { contentPdfMode?: string | null }) | null
  const pdfExclusiveForVersions =
    !!sessionWithPdf?.contentPdfFileId && (sessionWithPdf?.contentPdfMode ?? 'replace') !== 'underlay'
  const sessionVersionsSource = useMemo<SessionVersionsSource | null>(() => {
    if (!ready || !sessionIdForVersions) return null
    if (pdfExclusiveForVersions) return null
    const id = sessionIdForVersions
    const guestToken = guestTokenForVersions
    return {
      list: () =>
        guestToken ? editSessionsApi.listGuestVersions(id, guestToken) : editSessionsApi.listVersions(id),
      restore: handleRestoreSessionVersion,
    }
  }, [ready, sessionIdForVersions, guestTokenForVersions, pdfExclusiveForVersions, handleRestoreSessionVersion])

  // [복원] — 백업을 캔버스에 로드(멀티페이지 전체). 성공 시 배너 닫고 즉시 서버 저장 1회.
  const handleRestoreBackup = useCallback(async (): Promise<boolean> => {
    const ok = await restoreFromLocal()
    if (ok) {
      setRestoreOffer(null)
      // 복원본을 즉시 서버에 반영 — restoreFromLocal 은 dirty 마킹만 하므로
      // 사용자가 곧바로 이탈하면 복원이 서버 세션에 남지 않는다. 실패해도 비차단
      // (dirty 가드 + 주기 자동저장이 이어서 보호).
      try {
        await saveNow()
      } catch (err) {
        console.warn('[EmbeddedEditor] 복원 직후 서버 저장 실패(비차단):', describeError(err))
      }
    } else {
      // 부분/0건 복원 — 배너는 열어두되(재시도 가능) 무반응으로 보이지 않게 사용자에게 알린다.
      const { showToast } = await import('./stores/useToastStore')
      showToast('복원하지 못한 페이지가 있습니다. 다시 시도하거나 무시를 눌러주세요.', 'warning')
    }
    return ok
  }, [restoreFromLocal, saveNow])

  // [무시] — 백업 삭제 후 배너 닫기. 캔버스는 그대로(서버 세션 유지).
  const handleDismissRestore = useCallback(() => {
    deleteLocalBackup()
    setRestoreOffer(null)
  }, [deleteLocalBackup])

  // editor.pricingChange — 페이지 추가/삭제 실시간 가격 이벤트 (additive).
  //
  // zustand allCanvas.length 구독: 페이지 증감의 모든 경로(BookNavigation 추가/삭제,
  // SpreadPagePanel 의 deletePage 직접 호출 포함)가 스토어 변경으로 수렴하므로 단일 지점에서 잡힌다.
  // 가드(보수 기본):
  //  - isInitializedRef — 초기화(loadSpreadModeEditor 캔버스 생성 루프)·세션 복원 중 0건 발신.
  //  - pricing 미설정 셋(templateSetPricingRef=null) 미발신 — BOOK/LEAFLET 등 기존 셋 무영향.
  //  - 게스트 세션(guestToken 보유) 미발신 — 실제 가격 반영 주체(회원 주문 흐름)에만 통지.
  //  - debounce ~300ms — 연속 증감(다중 삭제 등)을 1건으로 합침.
  // pageCount 는 editor.complete 와 동일 산식(computeLivePageCount 단일 진실원, 내지 펼침면 ×2).
  // 발신 본체를 ref 로 노출 — 서버 버전 복원(재초기화)로 캔버스 수가 바뀐 경우
  // 초기화 게이트(isInitializedRef=false) 때문에 구독이 침묵하므로, 재초기화 완료 지점에서 1회 직접 발신한다.
  // 책등 확정값 재발신 — 페이지 증감이 유발한 책등 재계산(spineCalculator)이 발신보다
  // 늦게 끝나 spreadConfig.spec.spineWidthMm 이 바뀌면, 같은 가드 아래 같은 payload 를 1회 더 발신한다.
  // 중복 방지: 직전 발신 값과 같으면 생략, 페이지 발신 1건당 재발신 최대 1회(armed), 연속 갱신은 300ms 로 합침.
  const emitPricingChangeRef = useRef<() => void>(() => {})
  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null
    let spineDebounceTimer: ReturnType<typeof setTimeout> | null = null
    /** 직전 발신 상태 — 이 effect 수명 동안만 유효(세션 교체 시 초기화) */
    let lastEmitted: PricingEmitState | null = null
    const emitNow = (reason: 'pages' | 'spine' = 'pages') => {
      // 발신 시점 재확인(디바운스 사이 상태 변화 대비 — 보수 기본 유지)
      const pricingMeta = templateSetPricingRef.current
      if (!pricingMeta || !isInitializedRef.current) return
      if (currentSession?.guestToken) return
      const appState = useAppStore.getState()
      const canvasCount = appState.allCanvas.length
      const spreadCfg = useSettingsStore.getState().spreadConfig
      const isInnerSpread = spreadCfg?.regionScope === 'inner'
      // 표지+내지 단일 세션 spread(비-inner)는 표지 캔버스 1장을 물리
      // 페이지에서 제외(21→20). 캔버스 1(표지 단독 세션) 게이트 필수 — physical=0 방지.
      const coverCanvasCount =
        appState.isSpreadMode && spreadCfg?.regionScope !== 'inner' && canvasCount > 1 ? 1 : 0
      const payload: PricingChangePayload = {
        sessionId: currentSession?.id || sessionId || null,
        pageCount: computeLivePageCount(
          canvasCount,
          isInnerSpread,
          options?.pages || 1,
          coverCanvasCount,
          // 표지+내지펼침면: 내지 캔버스 1장 = 2쪽
          appState.isSpreadMode ? useEditorStore.getState().pagesPerCanvas : 1,
        ),
        pricing: pricingMeta,
        ...(templateSetCoverMetaRef.current?.coverType
          ? { coverType: templateSetCoverMetaRef.current.coverType }
          : {}),
      }
      // 발신 시점에 적용돼 있는 책등 폭(스프레드 책만). 책등 재계산(debounce 300ms + API
      // 왕복)이 이 발신보다 늦게 끝나 값이 바뀌면 아래 useSettingsStore 구독이 확정값으로 1회 재발신한다.
      const pricingSpineWidthMm = getAppliedSpineWidthMm(appState.isSpreadMode, spreadCfg)
      if (pricingSpineWidthMm !== undefined) payload.spineWidthMm = pricingSpineWidthMm
      postToParent(parentOrigin, 'editor.pricingChange', payload)
      // 페이지 발신은 재발신 1회를 무장하고, 재발신은 무장을 해제한다(페이지 변경 1건당 추가 발신 ≤ 1).
      lastEmitted = { armed: reason === 'pages', spineWidthMm: pricingSpineWidthMm }
      console.log(
        `[EmbeddedEditor] editor.pricingChange emitted (${reason}):`,
        payload.pageCount,
        payload.spineWidthMm,
      )
    }
    emitPricingChangeRef.current = () => emitNow('pages')
    const unsubscribe = useAppStore.subscribe((state, prevState) => {
      if (state.allCanvas.length === prevState.allCanvas.length) return
      if (!isInitializedRef.current) return
      if (!templateSetPricingRef.current) return
      if (currentSession?.guestToken) return
      if (debounceTimer) clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => {
        debounceTimer = null
        emitNow('pages')
      }, 300)
    })
    // 적용 책등 폭(spreadConfig.spec.spineWidthMm) 변경 구독 — spineCalculator 는 건드리지 않는다.
    const unsubscribeSpine = useSettingsStore.subscribe((state, prevState) => {
      if (state.spreadConfig?.spec?.spineWidthMm === prevState.spreadConfig?.spec?.spineWidthMm) return
      if (!lastEmitted?.armed) return
      if (spineDebounceTimer) clearTimeout(spineDebounceTimer)
      spineDebounceTimer = setTimeout(() => {
        spineDebounceTimer = null
        // 페이지 발신이 대기 중이면 그 발신이 최신 책등 폭을 싣는다 — 재발신 불필요.
        if (debounceTimer) return
        // 발신 가드는 emitNow 가 재확인(pricing 메타·초기화 완료·회원 세션).
        const current = getAppliedSpineWidthMm(
          useAppStore.getState().isSpreadMode,
          useSettingsStore.getState().spreadConfig,
        )
        if (!shouldReemitPricing(lastEmitted, current)) return
        emitNow('spine')
      }, 300)
    })
    return () => {
      unsubscribe()
      unsubscribeSpine()
      if (debounceTimer) clearTimeout(debounceTimer)
      if (spineDebounceTimer) clearTimeout(spineDebounceTimer)
    }
  }, [parentOrigin, currentSession, sessionId, options?.pages])

  // Expose instance methods
  useEffect(() => {
    /**
     * 자동저장 보류 중(캘린더 디자인 적용·PDF 생성 창)에는 캔버스가 중간 상태일 수 있어 저장·완료를 거부한다.
     * 형식은 저장 실패와 같다 — editor.error SAVE_FAILED(fatal:false, 고정 문구) + 원래 오류로 reject.
     */
    const rejectWhileSuspended = (phase: 'save' | 'complete'): never => {
      const err = new Error('작업이 끝나지 않아 지금은 저장할 수 없습니다. 잠시 후 다시 시도해 주세요.')
      console.warn(`[EmbeddedEditor] ${phase} 거부 — 자동저장 보류 중`)
      const errPayload = {
        code: 'SAVE_FAILED' as const,
        message: saveFailureMessage(err, phase),
        fatal: false,
      }
      onError?.(errPayload)
      postToParent(parentOrigin, 'editor.error', errPayload)
      throw err
    }
    instanceRef.current = {
      save: async () => {
        if (isAutosaveSuspended()) rejectWhileSuspended('save')
        if (fatalInitErrorRef.current) throw new Error('편집기를 초기화하지 못해 저장할 수 없습니다.')
        const currentSessionId = currentSession?.id || sessionId

        if (!currentSessionId) {
          throw new Error('편집 세션이 없습니다.')
        }

        try {
          // 재편집 상태 규칙(2026-11-28): 편집완료 세션에 실제 편집이 없으면 PATCH 하지 않는다
          // (호스트 저장 명령만으로 'editing' 이 되지 않게). 저장 완료 알림은 현재 세션 기준으로 보낸다.
          if (currentSession?.status === 'complete' && !useSaveStore.getState().isDirty) {
            const unchanged: SaveResult = {
              sessionId: currentSession.id,
              savedAt: currentSession.updatedAt,
              thumbnail: currentSession.coverFile?.thumbnailUrl || undefined,
            }
            console.log('[EmbeddedEditor] Save skipped (complete, no edits):', unchanged.sessionId)
            onSave?.(unchanged)
            postToParent(parentOrigin, 'editor.save', unchanged)
            return unchanged
          }

          // Get canvas data — 멀티페이지면 전 캔버스 배열(단일 캔버스로 덮어쓰기 방지).
          // allCanvas 0·1장이면 종전과 같은 단일 객체/null.
          const canvasData = collectCanvasData(useAppStore.getState().allCanvas, canvas)

          // Update edit session with canvas data (게스트 세션이면 guestToken 동봉)
          // 캘린더: 캘린더 세트면 metadata.calendar 동봉(얕은 병합), 아니면 {} (payload 키 집합 불변)
          // 사진인화: 사진인화 세트면 metadata.items 동봉(같은 규칙 — 아니면 {})
          const guestToken = currentSession?.guestToken
          const calendarFields = calendarSessionMetadataFields()
          const photoPrintFields = photoPrintSessionMetadataFields()
          const updatedSession = guestToken
            ? await editSessionsApi.updateGuest(currentSessionId, guestToken, { canvasData, status: 'editing', ...calendarFields, ...photoPrintFields })
            : await editSessionsApi.update(currentSessionId, { canvasData, status: 'editing', ...calendarFields, ...photoPrintFields })

          setCurrentSession(updatedSession)

          const result: SaveResult = {
            sessionId: updatedSession.id,
            savedAt: updatedSession.updatedAt,
            thumbnail: updatedSession.coverFile?.thumbnailUrl || undefined,
          }

          console.log('[EmbeddedEditor] Save completed:', result.sessionId)
          onSave?.(result)
          postToParent(parentOrigin, 'editor.save', result)
          return result
        } catch (err) {
          console.error('[EmbeddedEditor] Save failed:', describeError(err))
          const errPayload = {
            code: 'SAVE_FAILED' as const,
            message: saveFailureMessage(err, 'save'),
            fatal: false,
            ...(isSessionLockedError(err) ? { locked: true } : {}),
          }
          onError?.(errPayload)
          postToParent(parentOrigin, 'editor.error', errPayload)
          throw err
        }
      },

      complete: async () => {
        if (isAutosaveSuspended()) rejectWhileSuspended('complete')
        if (fatalInitErrorRef.current) throw new Error('편집기를 초기화하지 못해 저장할 수 없습니다.')
        const currentSessionId = currentSession?.id || sessionId

        if (!currentSessionId) {
          throw new Error('편집 세션이 없습니다.')
        }

        // 내지 페이지 수가 증감 단위(pageStep) 배수가 아니면 완료 차단 — 저장·complete·
        // editor.complete 모두 미수행, editor.error(INVALID_DATA) + reject. pageStep 미설정 셋 무영향.
        {
          // 사진인화 빈 사진틀도 같은 방식으로 차단(빈 칸 = 흰 인화지 출력·매수 포함)
          const pageStepBlock = getPageStepBlockMessage() ?? getPhotoPrintCompleteBlockMessage()
          if (pageStepBlock) {
            const errPayload = { code: 'INVALID_DATA' as const, message: pageStepBlock, fatal: false }
            onError?.(errPayload)
            postToParent(parentOrigin, 'editor.error', errPayload)
            throw new Error(pageStepBlock)
          }
        }

        // 프로그래매틱(파트너 IIFE API) 완료 경로는 모달 없이 경고 로그만 — 파트너의
        // await complete() 가 사용자 응답에 매달리거나 신규 reject 로 계약이 바뀌는 것을 방지.
        // UI '편집완료' 버튼 경로(EditorHeader.handleFinish)는 비차단 확인 모달로 게이트된다.
        {
          const unedited = collectUneditedRequiredForCustomer()
          if (unedited.length > 0) {
            console.warn('[EmbeddedEditor] requiredEdit 미편집 요소', unedited.length, '개 존재 — 프로그래매틱 complete 는 경고 없이 진행:', unedited.map((i) => i.label))
          }
        }

        try {
          // First save current state — handleFinish 와 같은 직렬화(멀티페이지면 배열).
          const canvasData = collectCanvasData(useAppStore.getState().allCanvas, canvas)

          // 게스트 세션: 회원 전용 complete 불가 → 저장만 하고 로그인 유도
          const guestToken = currentSession?.guestToken
          if (guestToken) {
            await editSessionsApi.updateGuest(currentSessionId, guestToken, { canvasData, ...calendarSessionMetadataFields(), ...photoPrintSessionMetadataFields() })
            // editor.complete에 needsAuth/guestToken 인라인 포함
            // 호스트의 완료 처리가 editor.complete.needsAuth 로 분기하므로 이 이벤트를 먼저 emit
            const guestResult: EditorResult = {
              sessionId: currentSessionId,
              needsAuth: true,
              guestToken,
              pages: { initial: options?.pages || 1, final: options?.pages || 1 },
              // additive: 이번 편집을 앉힌 템플릿셋·재편집 불일치(샘플 폴백이면 생략)
              ...templateSetResultFields(loadedTemplateSetIdRef.current, templateSetMismatchRef.current),
              files: {},
              savedAt: new Date().toISOString(),
            }
            onComplete?.(guestResult)
            postToParent(parentOrigin, 'editor.complete', guestResult)
            // 하위호환: editor.needAuth도 유지
            postToParent(parentOrigin, 'editor.needAuth', {
              guestToken,
              reason: 'complete_save',
              ts: new Date().toISOString(),
            })
            console.log('[EmbeddedEditor] Guest complete → editor.complete(needsAuth) + needAuth emitted')
            return
          }

          await editSessionsApi.update(currentSessionId, {
            canvasData,
            // 캘린더: 캘린더 세트면 metadata.calendar 동봉(얕은 병합), 아니면 {} (payload 키 집합 불변)
            ...calendarSessionMetadataFields(),
            // 사진인화: 사진인화 세트면 metadata.items 동봉(같은 규칙)
            ...photoPrintSessionMetadataFields(),
          })

          // Then mark as completed
          const lowResAtComplete = await recordLowResSummary(currentSessionId)
          const completedSession = await editSessionsApi.complete(currentSessionId)
          // 완료 뒤 사용자 입력 전의 캔버스 이벤트(복원·재배치)가 자동저장(status:'editing')으로
          // complete 를 되돌리지 않도록 대기 저장 취소 + 가드(useEmbedAutoSave.markCompleted).
          markCompleted()
          setCurrentSession(completedSession)

          // 현재 총 페이지 수(라이브 캔버스 수) — 포토북 페이지 가변 가격 emit 용.
          // 편집 중 내지 추가/삭제가 반영된 실측값. 없으면 주문 시점 pages 로 폴백(비파괴).
          // 포토북 내지(inner) 펼침면: 한 캔버스=1펼침면=2 물리페이지 → 가격용 pageCount 는 ×2.
          // (비-내지/표지/BOOK 는 캔버스 수 그대로 = 기존 동작 byte-identical.)
          // 산식은 computeLivePageCount 헬퍼가 단일 진실원이다(complete 2경로+pricingChange).
          // 표지+내지 단일 세션 spread(비-inner)는 표지 캔버스 1장 제외(21→20).
          // 캔버스 1(표지 단독 세션) 게이트 필수 — physical=0 방지. 포토북 inner ×2 산식 불변.
          const appStateAtComplete = useAppStore.getState()
          const spreadCfgAtComplete = useSettingsStore.getState().spreadConfig
          const livePageCount = computeLivePageCount(
            appStateAtComplete.allCanvas.length,
            spreadCfgAtComplete?.regionScope === 'inner',
            options?.pages || 1,
            appStateAtComplete.isSpreadMode &&
              spreadCfgAtComplete?.regionScope !== 'inner' &&
              appStateAtComplete.allCanvas.length > 1
              ? 1
              : 0,
            // 표지+내지펼침면: 내지 캔버스 1장 = 2쪽
            appStateAtComplete.isSpreadMode ? useEditorStore.getState().pagesPerCanvas : 1,
          )
          const pricingMeta = templateSetPricingRef.current
          // 적용 책등 폭(스프레드 책만, additive)
          const appliedSpineWidthMm = getAppliedSpineWidthMm(
            appStateAtComplete.isSpreadMode,
            spreadCfgAtComplete,
          )

          // 완료 시점 캔버스 규격(mm) — 파트너 정합 검증용(additive).
          const liveSize = useSettingsStore.getState().currentSettings.size
          const result: EditorResult = {
            sessionId: completedSession.id,
            orderSeqno: Number(completedSession.orderSeqno),
            editCode: `EDIT-${completedSession.id.substring(0, 8).toUpperCase()}`,
            pages: {
              initial: options?.pages || 1,
              // final 은 실측값(라이브 캔버스 기준) — 주문 옵션 pages 가 아니다.
              // pageCount 와 동일 값이다.
              final: livePageCount,
            },
            // 페이지 가변 가격 메타: 현재 총 pageCount 는 항상, pricing 은 설정된 셋만.
            // 파트너 장바구니가 base + max(0, pageCount − includedPages) × perPageUnit 로 가/감 계산.
            pageCount: livePageCount,
            ...(pricingMeta ? { pricing: pricingMeta } : {}),
            ...(liveSize
              ? { size: { width: liveSize.width, height: liveSize.height, unit: 'mm' as const } }
              : {}),
            ...(appliedSpineWidthMm !== undefined ? { spineWidthMm: appliedSpineWidthMm } : {}),
            // additive: 이번 편집을 앉힌 템플릿셋·재편집 불일치(샘플 폴백이면 생략)
            ...templateSetResultFields(loadedTemplateSetIdRef.current, templateSetMismatchRef.current),
            // ADDITIVE 캘린더: 상품 요약(프로파일 있는 세트만)
            ...productResultFields(appStateAtComplete.allCanvas.length),
            ...(lowResAtComplete ? { lowResPhotos: lowResAtComplete } : {}),
            files: {
              coverFileId: completedSession.coverFileId || undefined,
              contentFileId: completedSession.contentFileId || undefined,
              thumbnailUrl: completedSession.coverFile?.thumbnailUrl || undefined,
            },
            savedAt: completedSession.completedAt || completedSession.updatedAt,
          }

          console.log('[EmbeddedEditor] Complete success:', result.sessionId)
          onComplete?.(result)
          postToParent(parentOrigin, 'editor.complete', result)
        } catch (err) {
          console.error('[EmbeddedEditor] Complete failed:', describeError(err))
          const errPayload = {
            code: 'SAVE_FAILED' as const,
            message: saveFailureMessage(err, 'complete'),
            fatal: false,
            ...(isSessionLockedError(err) ? { locked: true } : {}),
          }
          onError?.(errPayload)
          postToParent(parentOrigin, 'editor.error', errPayload)
          throw err
        }
      },

      cancel: () => {
        onCancel?.()
        postToParent(parentOrigin, 'editor.cancel', {
          sessionId: currentSession?.id || sessionId,
        })
      },

      undo: () => {
        editor?.undo()
      },

      redo: () => {
        editor?.redo()
      },

      // totalPages = 물리 쪽수, currentPage = 현재 편집 화면 순번(펼침면 단위). 초기화 완료 전·위치 모름은 0.
      getState: () => {
        const pageState = readLivePageState()
        return {
          ready,
          modified: useSaveStore.getState().isDirty,
          currentPage: pageState?.currentPage ?? 0,
          totalPages: pageState?.pageCount ?? 0,
        }
      },
    }
  }, [ready, canvas, sessionId, currentSession, options, onComplete, onCancel, onSave, onError, instanceRef, parentOrigin, readLivePageState, markCompleted])

  // Loading state handler
  const handleLoadingChange = useCallback((loading: boolean, message?: string) => {
    setIsLoading(loading)
    setLoadingMessage(message || '')
  }, [])

  // 편집완료 핸들러 - EditorHeader에서 호출됨. 결과(completed·needsAuth·skipped)로 헤더가 안내 토스트를 고른다.
  const handleFinish = useCallback(async (): Promise<FinishOutcome> => {
    const currentSessionId = currentSession?.id || sessionId

    if (!currentSessionId) {
      console.log('[EmbeddedEditor] No session, skipping complete')
      return 'skipped'
    }

    // 재편집 게이트 완화: /embed?sessionId 단독 진입 시 mode/orderSeqno 가
    // props 로 전달되지 않으므로 세션에서 도출한다 (props 제공 시 props 우선 — 기존 경로 동작 불변).
    const effectiveMode = mode ?? currentSession?.mode
    const effectiveOrderSeqno =
      orderSeqno ?? (currentSession?.orderSeqno != null ? Number(currentSession.orderSeqno) : undefined)

    setIsLoading(true)
    setFinishProgress({ stage: 'save' })
    finishLeaveGuard.arm()
    // PDF 생성~완료 구간의 자동저장 보류 해제 함수(holdAutosave). 보류 전에는 no-op.
    let releaseFinishAutosave: () => void = () => {}
    try {
      setLoadingMessage('작업을 저장하는 중...')

      // 멀티페이지/스프레드 책: 전체 페이지 배열을 저장(단일 캔버스로 덮어써 다른 페이지 유실 방지)
      const { isSpreadMode, allCanvas, allEditors } = useAppStore.getState()
      const spreadCfg = useSettingsStore.getState().spreadConfig
      // 표지+내지 스프레드 책은 최소 2장(표지1+내지1)이어야 하지만, 내지 전용 펼침면 세트는
      // 캔버스 1장(펼침면 1개)만으로도 유효한 완주 대상이다.
      const isSpreadBook =
        isSpreadMode &&
        !!spreadCfg &&
        (spreadCfg.regionScope === 'inner' ? allCanvas.length >= 1 : allCanvas.length > 1)
      const canvasData = collectCanvasData(allCanvas, canvas)

      // 게스트 세션: PDF 생성/회원 complete 불가 → 저장만 하고 로그인 유도
      const guestToken = currentSession?.guestToken
      if (guestToken) {
        await editSessionsApi.updateGuest(currentSessionId, guestToken, { canvasData, ...calendarSessionMetadataFields(), ...photoPrintSessionMetadataFields() })
        // 서버 저장 성공 — 자동저장 훅과 동일 북키핑(clean 마킹 + 로컬 백업
        // 삭제). 종전엔 이 경로가 dirty/백업을 그대로 둬 unmount 백업이 늘 재작성되고
        // backup.savedAt > session.updatedAt 이 상시 성립 → 재진입마다 복원 배너가 떴다.
        markClean()
        deleteLocalBackup()
        if (Array.isArray(canvasData)) markServerSynced(canvasData.length)
        // editor.complete에 needsAuth/guestToken 인라인 포함
        const guestResult: EditorResult = {
          sessionId: currentSessionId,
          needsAuth: true,
          guestToken,
          pages: { initial: options?.pages || 1, final: options?.pages || 1 },
          // additive: 이번 편집을 앉힌 템플릿셋·재편집 불일치(샘플 폴백이면 생략)
          ...templateSetResultFields(loadedTemplateSetIdRef.current, templateSetMismatchRef.current),
          files: {},
          savedAt: new Date().toISOString(),
        }
        finishLeaveGuard.disarm()
        onComplete?.(guestResult)
        postToParent(parentOrigin, 'editor.complete', guestResult)
        // 하위호환: editor.needAuth도 유지
        postToParent(parentOrigin, 'editor.needAuth', {
          guestToken,
          reason: 'complete_save',
          ts: new Date().toISOString(),
        })
        console.log('[EmbeddedEditor] Guest finish → editor.complete(needsAuth) + needAuth emitted')
        return 'needsAuth'
      }

      // Update edit session with canvas data (멀티페이지면 배열 전체)
      await finishMark('canvasData:save:start', { pages: Array.isArray(canvasData) ? canvasData.length : 1 })
      // 캘린더: 캘린더 세트면 metadata.calendar 동봉(얕은 병합), 아니면 {} (payload 키 집합 불변)
      // 사진인화: 사진인화 세트면 metadata.items 동봉(같은 규칙)
      await editSessionsApi.update(currentSessionId, { canvasData, ...calendarSessionMetadataFields(), ...photoPrintSessionMetadataFields() })
      await finishMark('canvasData:save:done')
      // canvasData 서버 저장 성공 **직후에만** clean 마킹 + 로컬 백업 삭제
      // (이후 PDF/complete 단계 실패와 무관 — 서버 canvasData 는 이미 최신). 종전엔 편집완료가
      // dirty/백업을 그대로 둬 unmount 백업 재작성 → 재진입마다 복원 배너 상시 노출.
      markClean()
      deleteLocalBackup()
      // 덮어쓰기 가드 기준선도 갱신 — 직접 저장 경로가 훅의 saveToServer 를 우회하므로 수동 동기.
      if (Array.isArray(canvasData)) markServerSynced(canvasData.length)

      // Generate PDF
      // PDF 생성·업로드가 실패하면 세션을 완료하지 않는다 — 실패를 모아 두었다가 아래에서 던진다
      // (인쇄 파일 없는 완료가 호스트로 나가지 않게 한다).
      let pdfFailure: unknown = null
      // PDF 생성부터 완료 처리까지 자동저장을 보류한다 — 생성 직후에 나가는 지연 자동저장이
      // "파일 연결" PATCH 와 겹쳐 파일 id 를 되돌리지 않게 한다. 완료 뒤(markCompleted)에 풀면
      // 지연분은 완료 가드에 걸려 버려지고, 실패하면 finally 에서 풀려 그때 저장된다.
      releaseFinishAutosave = holdAutosave()
      try {
        setLoadingMessage('PDF를 생성하는 중...')
        setFinishProgress({ stage: 'generate' })
        const bleed = options?.bleed ?? 3

        // 작업사이즈(재단+블리드)+코너마커+TrimBox 출력 게이팅.
        // templateSet 에서 운반한 printMarkConfig 를 saveMultiPagePDFAsBlob 의 size 에 전달.
        // ServicePlugin 게이트(cropMarkEnabled && bleedMm>0)에서만 작업사이즈 경로 활성.
        // 미설정(null) → undefined → 게이트 OFF(현행 trim 출력 그대로).
        const printMarkCfg = useSettingsStore.getState().printMarkConfig
        const markOpt = {
          bleedMm: printMarkCfg?.bleedMm,
          cropMarkEnabled: printMarkCfg?.cropMarkEnabled,
        }

        if (isSpreadBook) {
          // ── 스프레드 책: 표지(allCanvas[0]) cover PDF + 내지(allCanvas[1..]) 멀티페이지 content PDF ──
          // 표지와 내지는 판형 크기가 달라 한 PDF 로 합칠 수 없으므로 분리 생성/업로드.
          const coverPlugin = allEditors[0]?.getPlugin('ServicePlugin') as ServicePlugin | undefined
          // **내지 전용 펼침면 세트(regionScope='inner')에는 표지가 없다.**
          // 캔버스 0 도 '펼침면 1' 이므로 cover 로 분리하면 첫 펼침면이 content 에서 누락되고
          // (content=N−1) 같은 완료 payload 의 pageCount(=N×2)와 어긋난다.
          // ⚠️ 계약: 이 분기는 regionScope==='inner' 에서만 동작한다 — 표지+내지 스프레드 책의
          //    outputMode='separate'(cover.pdf+content.pdf 2파일) 동결 계약은 무접촉이다.
          const isInnerOnlySpread = spreadCfg?.regionScope === 'inner'
          const { innerCanvases } = splitSpreadOutputCanvases(allCanvas, spreadCfg)
          const { innerCanvases: innerEditors } = splitSpreadOutputCanvases(allEditors, spreadCfg)
          // 진행 수 = 표지(표지 있는 세트만 1장) + 내지 캔버스 — ServicePlugin onProgress 로 갱신
          const spreadCoverCount = isInnerOnlySpread ? 0 : 1
          const spreadGenTotal = spreadCoverCount + innerCanvases.length
          // ⚠️ 스프레드 내지 페이지 에디터는 addInnerPage 에서 WorkspacePlugin 만 등록되어
          //   ServicePlugin 이 없다. saveMultiPagePDFAsBlob 은 this._editor(=표지) 의 FontPlugin 을
          //   쓰고 전달된 canvases 를 순회하므로, 표지 ServicePlugin 으로 내지 PDF 도 생성한다.
          if (coverPlugin && innerCanvases.length > 0) {
            // 양장 싸바리 모드(caseBind 없음): 표지 PDF 페이지 = 총폭/총높이 + 사방 wrapMm.
            const settingsAtFinish = useSettingsStore.getState()
            const hardcoverWrap = settingsAtFinish.hardcoverWrap
            // content.pdf 페이지 크기: innerSpec 2-up(포토북·내지 펼침면, 'content.pdf 1페이지=1펼침면')
            // → (싸바리 모드일 때만) 템플릿셋 판형(pageTrimMm, 낱장 내지 workspace 와 같은 크기)
            // → 기존 폴백(표지 spec 한 면 → 주문 옵션 → 210×297).
            const { widthMm: innerW, heightMm: innerH } = resolveSpreadInnerPdfSizeMm({
              spreadConfig: spreadCfg,
              pageTrimMm: settingsAtFinish.pageTrimMm,
              hardcoverWrapActive: hardcoverWrap != null,
              fallback: {
                widthMm: spreadCfg?.spec?.coverWidthMm ?? options?.size?.width ?? 210,
                heightMm: spreadCfg?.spec?.coverHeightMm ?? options?.size?.height ?? 297,
              },
            })
            // 하드커버(caseBind) 표지는 출력 페이지 크기 = wrap 포함 사이즈.
            // ServicePlugin 의 기존 printSize 메커니즘(페이지=printSize, 콘텐츠 trim 렌더 중앙 배치)
            // 재사용 — canvas-core 무변경. caseBind 미설정이면 null → 기존 호출 byte-parity.
            const coverOutputSize = computeCoverOutputSizeMm(spreadCfg)
            console.log('[EmbeddedEditor] Spread PDF 시작 — pages:', allCanvas.length, 'cover:', spreadCfg!.totalWidthMm, 'x', spreadCfg!.totalHeightMm, 'coverOutput:', coverOutputSize?.widthMm, 'x', coverOutputSize?.heightMm, 'inner:', innerW, 'x', innerH)

            // 표지 cover PDF (스프레드 전체 크기) — 독립 try (실패해도 내지는 시도)
            let coverFileId: string | undefined
            // 표지 PDF 에 넘긴 size 객체 — metadata.coverOutput 이 같은 입력으로 페이지 크기를 산출한다.
            // 싸바리 모드 → wrapMm(printSize·markOpt 없음). caseBind 有 → 페이지=출력(wrap) 사이즈 +
            // 콘텐츠 중앙 오프셋(printSize 경로, markOpt 없음). 그 밖 → markOpt.
            const coverPdfSizeOpt = buildCoverPdfSizeOpt({
              contentWidthMm: spreadCfg!.totalWidthMm,
              contentHeightMm: spreadCfg!.totalHeightMm,
              cutSize: bleed,
              hardcoverWrap,
              caseBindOutput: coverOutputSize,
              markOpt,
            })
            // 내지 전용 세트는 표지 자체가 없으므로 생성/업로드를 건너뛴다.
            if (!isInnerOnlySpread) {
              try {
                await finishMark('spread:cover:gen:start', {
                  w: spreadCfg!.totalWidthMm, h: spreadCfg!.totalHeightMm,
                  ...(coverOutputSize ? { outW: coverOutputSize.widthMm, outH: coverOutputSize.heightMm } : {}),
                })
                // PDF 생성 창(excludeFromExport 임시 플래깅) 동안 autosave suspend —
                // 발화분은 스킵이 아니라 생성 완료 후 1회 지연 실행(autosaveSuspend.ts).
                const coverBlob = await withWatchdog(
                  runWithAutosaveSuspended(() => coverPlugin.saveMultiPagePDFAsBlob(
                    [allCanvas[0]] as any, [allEditors[0]], `cover-${currentSessionId}`,
                    coverPdfSizeOpt,
                    undefined, 300,
                    (page) => setFinishProgress({ stage: 'generate', current: page, total: spreadGenTotal }),
                  )),
                  120000, 'spread-cover-gen',
                )
                await finishMark('spread:cover:gen:done', { bytes: coverBlob.size })
                setLoadingMessage('PDF를 업로드하는 중...')
                const coverUpload = await filesApi.upload({
                  file: coverBlob, type: 'cover', orderSeqno: effectiveOrderSeqno,
                  metadata: { generatedBy: 'editor', editSessionId: currentSessionId, mode: 'spread', isSpreadCover: true },
                })
                coverFileId = coverUpload.id
                console.log('[EmbeddedEditor] Spread cover PDF uploaded:', coverFileId)
              } catch (coverErr) {
                console.error('[EmbeddedEditor] Spread COVER PDF 실패:', (coverErr as Error)?.name, (coverErr as Error)?.message, (coverErr as Error)?.stack)
                try { Sentry.captureException(coverErr, { tags: { finishPhase: 'spread-cover' } } as any) } catch { /* ignore */ }
                await finishMark('spread:cover:gen:FAILED', { name: (coverErr as Error)?.name, message: (coverErr as Error)?.message })
                pdfFailure = pdfFailure ?? coverErr
              }
            }

            // 내지 content 멀티페이지 PDF (내지 면 크기) — 독립 try
            let contentFileId: string | undefined
            try {
              await finishMark('spread:content:gen:start', { pages: innerCanvases.length, w: innerW, h: innerH })
              // 다페이지 내지: 워치독을 페이지수 비례로(고정 180s 는 24p 에서 타임아웃이 난다)
              // + 페이지 진행 메시지(사용자 인지 + 행 지점 진단).
              const contentWatchdogMs = Math.max(180000, innerCanvases.length * 30000)
              const contentBlob = await withWatchdog(
                runWithAutosaveSuspended(() => coverPlugin.saveMultiPagePDFAsBlob(
                  innerCanvases as any, innerEditors, `content-${currentSessionId}`,
                  { width: innerW, height: innerH, cutSize: bleed, ...markOpt },
                  undefined, 300,
                  (page, total) => {
                    setLoadingMessage(`내지 PDF 생성 중 (${page}/${total})...`)
                    setFinishProgress({ stage: 'generate', current: spreadCoverCount + page, total: spreadGenTotal })
                  },
                )),
                contentWatchdogMs, 'spread-content-gen',
              )
              await finishMark('spread:content:gen:done', { bytes: contentBlob.size })
              setFinishProgress({ stage: 'upload' })
              const contentUpload = await filesApi.upload({
                file: contentBlob, type: 'content', orderSeqno: effectiveOrderSeqno,
                metadata: { generatedBy: 'editor', editSessionId: currentSessionId, mode: 'spread', pageCount: innerCanvases.length },
              })
              contentFileId = contentUpload.id
              console.log('[EmbeddedEditor] Spread content PDF uploaded:', contentFileId)
            } catch (contentErr) {
              console.error('[EmbeddedEditor] Spread CONTENT PDF 실패:', (contentErr as Error)?.name, (contentErr as Error)?.message, (contentErr as Error)?.stack)
              try { Sentry.captureException(contentErr, { tags: { finishPhase: 'spread-content' } } as any) } catch { /* ignore */ }
              await finishMark('spread:content:gen:FAILED', { name: (contentErr as Error)?.name, message: (contentErr as Error)?.message })
              pdfFailure = pdfFailure ?? contentErr
            }

            if (coverFileId || contentFileId) {
              // 출력재현 단일소스: metadata.spread/spine 스냅샷 저장(additive). 실패해도 완료 무중단.
              const spineCfgAtFinish = useSettingsStore.getState().spineConfig
              const snapshots = buildSpreadSnapshots(
                spreadCfg,
                spineCfgAtFinish,
                innerCanvases.length,
                { hardcoverWrapMm: hardcoverWrap?.wrapPerSideMm },
              )
              // additive top-level 키 (서버 metadata 는 shallow merge 라 orderOptions 등 기존
              // 객체는 절대 부분 전송하지 않는다):
              //  - appliedSpine: 표지에 쓰인 spec 책등 폭 + 출처(host/formula/template). 표지 스프레드만.
              //  - coverOutput : 생성된 표지 PDF 의 실제 페이지 크기(mm)·사방 블리드 — 표지 PDF 생성 시에만.
              const appliedSpine = isInnerOnlySpread
                ? null
                : buildAppliedSpineSnapshot({
                    isSpreadMode,
                    spreadConfig: spreadCfg,
                    lastAppliedSource: spineCfgAtFinish.appliedSource ?? null,
                  })
              const coverOutput = coverFileId ? buildCoverOutputMeta(coverPdfSizeOpt, hardcoverWrap) : null
              await editSessionsApi.update(currentSessionId, {
                ...(coverFileId ? { coverFileId } : {}),
                ...(contentFileId ? { contentFileId } : {}),
                metadata: {
                  spreadContentPageCount: innerCanvases.length,
                  // 정밀화: 산출물 fileId 기록 → 재진입 시 첨부 오인/underlay 재승격 차단을 값 일치로 좁힘
                  ...(contentFileId ? { editorOutputContentFileId: contentFileId } : {}),
                  ...(snapshots.spread ? { spread: snapshots.spread } : {}),
                  ...(snapshots.spine ? { spine: snapshots.spine } : {}),
                  ...(appliedSpine ? { appliedSpine } : {}),
                  ...(coverOutput ? { coverOutput } : {}),
                },
              })
            }
            console.log('[EmbeddedEditor] Spread PDFs 결과 — cover:', coverFileId, 'content:', contentFileId)
          } else {
            console.warn('[EmbeddedEditor] Spread PDF: 플러그인/내지 캔버스 누락, PDF 생성 스킵')
          }
        } else if (editor && canvas) {
          // ── 단일 페이지(표지/내지/템플릿 등) ──
          const servicePlugin = editor.getPlugin('ServicePlugin') as ServicePlugin | undefined
          if (servicePlugin) {
            // 페이지 치수 — 전달값이 templateSet 판형과 정확히 W↔H 스왑이면
            // templateSet 방향으로 정규화(PDF 생성 로컬 치수만 — 세션 metadata·editor.complete
            // payload 의 size 는 전달값 원본 보존). 일치/무관 불일치/정사각/size 미전달은 현행 그대로.
            // 프로파일 세트(캘린더 등)는 템플릿셋 판형이 인쇄물 크기다 — 호스트가 보낸 size 와 무관하게
            // 템플릿셋 판형으로 생성한다. 프로파일 NULL 세트는 종전 그대로(호스트 size, 미전달이면 A4 폴백).
            const singlePdfSize = resolveSingleModePdfSizeMm(
              resolveProfilePdfRequestSize(options?.size, useSettingsStore.getState().productProfile, templateSetSizeRef.current),
              templateSetSizeRef.current,
            )
            if (singlePdfSize.swapped) {
              console.warn(
                '[EmbeddedEditor] G-E: 단일모드 PDF 치수 방향 정규화 — 전달값이 templateSet 판형의 W↔H 스왑이라 templateSet 방향으로 생성합니다.',
                {
                  requested: options?.size,
                  normalized: { width: singlePdfSize.width, height: singlePdfSize.height },
                  templateSetSize: templateSetSizeRef.current,
                },
              )
            }
            // 낱장 N장 세트(같은 판형 캔버스 N개)는 전 캔버스를 한 PDF 로 생성.
            // 1캔버스·spine/wing 혼재(크기 상이)·길이 불일치는 종전과 같은 [canvas],[editor] 로 폴백.
            const pdfSel = selectSingleModePdfCanvases({
              canvas, editor, allCanvas, allEditors,
              pages: useEditorStore.getState().pages,
            })
            if (pdfSel.reason === 'fallback-mixed-types' || pdfSel.reason === 'fallback-length-mismatch') {
              console.warn('[EmbeddedEditor] 단일모드 PDF: 현재 캔버스 1장으로 폴백 —', pdfSel.reason, { canvasCount: allCanvas.length })
            }
            await finishMark('single:gen:start', {
              mode: effectiveMode,
              ...(singlePdfSize.swapped ? { sizeSwapNormalized: true } : {}),
              canvasSelection: pdfSel.reason,
              canvasCount: pdfSel.canvases.length,
            })
            // 캘린더: 프로파일 세트만 export 옵션(미사용 폰트 생략·워크스페이스 제외·transparent 치환)을
            // 전달한다. 프로파일 NULL 세트는 undefined 로 종전 인자 그대로(옵션 미전달 = 바이트 동일).
            const profilePdfExportOptions = resolveProfilePdfExportOptions(useSettingsStore.getState().productProfile)
            const pdfBlob = await withWatchdog(
              runWithAutosaveSuspended(() => servicePlugin.saveMultiPagePDFAsBlob(
                pdfSel.canvases, pdfSel.editors, `session-${currentSessionId}`,
                { width: singlePdfSize.width, height: singlePdfSize.height, cutSize: bleed, ...markOpt },
                undefined, 300,
                // 캔버스 진행 수(ServicePlugin onProgress — 출력 무영향, 진행 보고 전용)
                (page, total) => setFinishProgress({ stage: 'generate', current: page, total }),
                profilePdfExportOptions,
              )),
              Math.max(120000, 30000 * pdfSel.canvases.length), 'single-gen',
            )
            await finishMark('single:gen:done', { bytes: pdfBlob?.size })
            if (pdfBlob) {
              setLoadingMessage('PDF를 업로드하는 중...')
              setFinishProgress({ stage: 'upload' })
              const fileType: 'cover' | 'content' | 'template' | 'other' =
                effectiveMode === 'cover' ? 'cover'
                : effectiveMode === 'content' ? 'content'
                : effectiveMode === 'template' ? 'template'
                : 'other'
              const uploadResponse = await filesApi.upload({
                file: pdfBlob, type: fileType, orderSeqno: effectiveOrderSeqno,
                metadata: { generatedBy: 'editor', editSessionId: currentSessionId, mode: effectiveMode },
              })
              const updatePayload: {
                coverFileId?: string
                contentFileId?: string
                metadata?: Record<string, unknown>
              } = {}
              if (effectiveMode === 'content') {
                updatePayload.contentFileId = uploadResponse.id
                // 정밀화: 단일모드 내지 산출물도 마커 기록(첨부 오인 방지, API metadata 는 shallow merge)
                updatePayload.metadata = { editorOutputContentFileId: uploadResponse.id }
              } else updatePayload.coverFileId = uploadResponse.id
              await editSessionsApi.update(currentSessionId, updatePayload)
              console.log('[EmbeddedEditor] PDF uploaded:', uploadResponse.id)
            }
          } else {
            console.warn('[EmbeddedEditor] ServicePlugin not found, skipping PDF generation')
          }
        }
      } catch (pdfErr) {
        console.error('[EmbeddedEditor] PDF generation/upload failed:', describeError(pdfErr))
        try { Sentry.captureException(pdfErr, { tags: { finishPhase: 'pdf-outer' } } as any) } catch { /* ignore */ }
        pdfFailure = pdfFailure ?? pdfErr
      }

      // PDF 실패 = 완료 실패. 편집 내용은 위에서 이미 저장됐으므로 고객은 다시 편집완료를 누르면 된다.
      // 아래 catch 가 editor.error SAVE_FAILED(고정 문구)를 보내고 원래 오류로 거부한다.
      if (pdfFailure) {
        await finishMark('pdf:FAILED:abort-complete')
        throw pdfFailure
      }

      // Mark session as completed
      await finishMark('complete:start')
      setLoadingMessage('편집을 완료하는 중...')
      setFinishProgress({ stage: 'complete' })
      const lowResAtFinish = await recordLowResSummary(currentSessionId)
      const completedSession = await editSessionsApi.complete(currentSessionId)
      await finishMark('complete:done', { coverFileId: completedSession.coverFileId, contentFileId: completedSession.contentFileId })
      // 완료 뒤 사용자 입력 전의 캔버스 이벤트(PDF 생성 뒤 복원·재배치)가 자동저장(status:'editing')으로
      // complete 를 되돌리지 않도록 대기 저장 취소 + 가드(useEmbedAutoSave.markCompleted).
      markCompleted()
      releaseFinishAutosave()
      setCurrentSession(completedSession)

      // 이 경로(헤더 '편집완료' = 라이브 임베드 실완료 경로)에도 실측
      // pageCount/size + pricing 동봉 — 인스턴스 complete 경로와 payload 파리티.
      // (pricing 도 싣는다 — 인스턴스 경로에만 실으면 라이브 임베드에서 포토북
      //  가변가격 메타가 파트너에 전달되지 않는다.)
      // 산식은 computeLivePageCount 헬퍼가 단일 진실원이다(complete 2경로+pricingChange).
      // 표지+내지 단일 세션 spread(비-inner)는 표지 캔버스 1장 제외(21→20).
      // 캔버스 1(표지 단독 세션) 게이트 필수 — physical=0 방지. 포토북 inner ×2 산식 불변.
      const appStateAtFinish = useAppStore.getState()
      const spreadCfgAtFinish = useSettingsStore.getState().spreadConfig
      const livePageCount2 = computeLivePageCount(
        appStateAtFinish.allCanvas.length,
        spreadCfgAtFinish?.regionScope === 'inner',
        options?.pages || 1,
        appStateAtFinish.isSpreadMode &&
          spreadCfgAtFinish?.regionScope !== 'inner' &&
          appStateAtFinish.allCanvas.length > 1
          ? 1
          : 0,
        // 표지+내지펼침면: 내지 캔버스 1장 = 2쪽
        appStateAtFinish.isSpreadMode ? useEditorStore.getState().pagesPerCanvas : 1,
      )
      const liveSize2 = useSettingsStore.getState().currentSettings.size
      const pricingMeta2 = templateSetPricingRef.current
      // 적용 책등 폭(스프레드 책만, additive)
      const appliedSpineWidthMm2 = getAppliedSpineWidthMm(
        appStateAtFinish.isSpreadMode,
        spreadCfgAtFinish,
      )
      const result: EditorResult = {
        sessionId: completedSession.id,
        orderSeqno: Number(completedSession.orderSeqno),
        editCode: `EDIT-${completedSession.id.substring(0, 8).toUpperCase()}`,
        pages: {
          initial: options?.pages || 1,
          final: livePageCount2,
        },
        pageCount: livePageCount2,
        ...(pricingMeta2 ? { pricing: pricingMeta2 } : {}),
        ...(liveSize2
          ? { size: { width: liveSize2.width, height: liveSize2.height, unit: 'mm' as const } }
          : {}),
        ...(appliedSpineWidthMm2 !== undefined ? { spineWidthMm: appliedSpineWidthMm2 } : {}),
        // additive: 이번 편집을 앉힌 템플릿셋·재편집 불일치(샘플 폴백이면 생략)
        ...templateSetResultFields(loadedTemplateSetIdRef.current, templateSetMismatchRef.current),
        // ADDITIVE 캘린더: 상품 요약(프로파일 있는 세트만)
        ...productResultFields(appStateAtFinish.allCanvas.length),
        ...(lowResAtFinish ? { lowResPhotos: lowResAtFinish } : {}),
        files: {
          coverFileId: completedSession.coverFileId || undefined,
          contentFileId: completedSession.contentFileId || undefined,
          thumbnailUrl: completedSession.coverFile?.thumbnailUrl || undefined,
        },
        savedAt: completedSession.completedAt || completedSession.updatedAt,
      }

      console.log('[EmbeddedEditor] Complete success:', result.sessionId)
      finishLeaveGuard.disarm()
      onComplete?.(result)
      postToParent(parentOrigin, 'editor.complete', result)
      return 'completed'
    } catch (err) {
      finishLeaveGuard.disarm()
      console.error('[EmbeddedEditor] Complete failed:', describeError(err))
      const errPayload = {
        code: 'SAVE_FAILED' as const,
        message: saveFailureMessage(err, 'complete'),
        fatal: false,
        ...(isSessionLockedError(err) ? { locked: true } : {}),
      }
      onError?.(errPayload)
      postToParent(parentOrigin, 'editor.error', errPayload)
      throw err
    } finally {
      setIsLoading(false)
      setFinishProgress(null)
      finishLeaveGuard.disarm()
      // 실패·조기 반환으로 여기 왔을 때 보류를 푼다(성공 경로는 이미 풀었고 다시 불러도 무해)
      releaseFinishAutosave()
    }
  }, [canvas, editor, sessionId, currentSession, options, mode, orderSeqno, onComplete, onError, parentOrigin, markClean, deleteLocalBackup, markServerSynced, markCompleted, finishLeaveGuard])

  // 내 작업에 저장 핸들러 - EditorHeader에서 호출됨
  const handleSaveWork = useCallback(async () => {
    const currentSessionId = currentSession?.id || sessionId

    if (!currentSessionId) {
      console.log('[EmbeddedEditor] No session, skipping save')
      return
    }

    try {
      // Use auto-save's saveNow for immediate save
      const success = await saveNow()

      if (success) {
        const result: SaveResult = {
          sessionId: currentSessionId,
          savedAt: new Date().toISOString(),
          thumbnail: currentSession?.coverFile?.thumbnailUrl || undefined,
        }

        console.log('[EmbeddedEditor] Manual save completed:', result.sessionId)
        onSave?.(result)
        postToParent(parentOrigin, 'editor.save', result)
      } else {
        throw new Error('저장에 실패했습니다.')
      }
    } catch (err) {
      console.error('[EmbeddedEditor] Save failed:', describeError(err))
      const errPayload = {
        code: 'SAVE_FAILED' as const,
        message: saveFailureMessage(err, 'save'),
        fatal: false,
      }
      onError?.(errPayload)
      postToParent(parentOrigin, 'editor.error', errPayload)
      throw err
    }
  }, [sessionId, currentSession, saveNow, onSave, onError, parentOrigin])

  // 불러오기 핸들러 - 모달 열기
  const handleOpenWorkspace = useCallback(() => {
    setShowWorkspaceModal(true)
  }, [])

  // 세션 불러오기 핸들러 - 선택한 세션으로 편집기 재진입
  //
  // ⚠️ core.loadFromJSON(canvas, session.canvasData) 단일 캔버스 로드만 하면 →
  //   멀티페이지/스프레드 세션의 canvasData 는 "페이지별 배열" 이라 fabric loadFromJSON 이
  //   배열에서 objects 를 못 찾아 캔버스가 비고(워크스페이스까지 유실) → 편집완료 PDF 가
  //   "첫 번째 캔버스에서 워크스페이스를 찾을 수 없습니다" 로 실패.
  // ✅ 수정: 선택 세션의 sessionId/templateSetId 로 **편집기를 재진입**시켜 검증된 초기화 복원
  //   경로(멀티페이지 각 캔버스 복원 + 워크스페이스 보존)를 그대로 재사용한다.
  //   현재 URL 의 token/refreshToken/parentOrigin 등은 유지하고 식별자만 교체.
  const handleLoadSession = useCallback((session: EditSessionResponse) => {
    try {
      setShowWorkspaceModal(false)
      const url = new URL(window.location.href)
      url.searchParams.set('sessionId', session.id)
      if (session.templateSetId) url.searchParams.set('templateSetId', session.templateSetId)
      if (session.orderSeqno != null) url.searchParams.set('orderSeqno', String(session.orderSeqno))
      console.log('[EmbeddedEditor] Reloading editor for session:', session.id)
      // iframe(/embed) 컨텍스트면 iframe 만 재진입(부모 페이지 영향 없음).
      window.location.href = url.toString()
    } catch (err) {
      console.error('[EmbeddedEditor] Failed to load session:', describeError(err))
      // message 는 고정 한국어(레거시 storige:error 도 onError 를 거쳐 같은 문구).
      const errPayload = {
        code: 'INVALID_DATA' as const,
        message: EMBED_FAILURE_MESSAGES.workspaceLoadFailed,
        fatal: false,
      }
      onError?.(errPayload)
      postToParent(parentOrigin, 'editor.error', errPayload)
    }
  }, [onError, parentOrigin])

  // Toggle side panel
  const toggleSidePanel = () => {
    setShowSidePanel(!showSidePanel)
  }

  // Error state
  if (error && errorCode === 'SESSION_NOT_FOUND') {
    // 명시 sessionId 조회 실패 — 새로고침으로는 복구되지 않으므로 '다시 시도' 대신 '돌아가기'(editor.cancel).
    return (
      <div className="flex items-center justify-center h-full bg-editor-bg">
        <div className="bg-white rounded-lg p-6 max-w-md text-center">
          <div className="text-red-500 text-4xl mb-4">!</div>
          <h2 className="text-lg font-semibold mb-2">편집 작업을 불러올 수 없습니다</h2>
          <p className="text-gray-600 mb-4">{error}</p>
          <p className="text-gray-600 mb-4">이전 화면으로 돌아가 다시 열거나, 계속되면 고객센터에 문의해 주세요.</p>
          <button
            onClick={() => {
              onCancel?.()
              postToParent(parentOrigin, 'editor.cancel', { sessionId, reason: 'session_not_found' })
            }}
            className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
          >
            돌아가기
          </button>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-full bg-editor-bg">
        <div className="bg-white rounded-lg p-6 max-w-md text-center">
          <div className="text-red-500 text-4xl mb-4">!</div>
          <h2 className="text-lg font-semibold mb-2">에디터 초기화 실패</h2>
          <p className="text-gray-600 mb-4">{error}</p>
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
          >
            다시 시도
          </button>
        </div>
      </div>
    )
  }

  return (
    <div id="editor" className="flex flex-col h-full w-full">
      <EditorHeader
        screenMode={screenMode}
        onToggleSidePanel={toggleSidePanel}
        onLoadingChange={handleLoadingChange}
        onFinish={handleFinish}
        onSaveWork={handleSaveWork}
        onOpenWorkspace={handleOpenWorkspace}
        /* embed = 주문 컨텍스트 — 작업 사이즈를 읽기전용으로 강등 */
        orderContext
        /* 서버 버전 이력 패널 + 여기로 복원. 임베드는 레거시(/editor/sessions,
           persist 된 useEditorStore.sessionId) 분기를 항상 끈다 — 다른 세션 이력 노출/리로드 복원 방지. */
        sessionVersions={sessionVersionsSource}
        legacySessionVersions={false}
      />

      <div className={`flex-1 flex relative overflow-hidden ${screenMode !== 'desktop' ? 'flex-col' : 'flex-row'}`}>
        {/* ToolBar - horizontal in tablet/mobile mode */}
        <ToolBar horizontal={screenMode !== 'desktop'} />

        {/* 캔버스 + 하단 페이지 네비를 세로로 쌓는 컬럼 (다중 페이지 전환 지원) */}
        <div className="flex-1 flex flex-col relative overflow-hidden min-w-0">
          {/* Content area - always flex-row for sidebar + canvas */}
          <div className="flex-1 flex flex-row relative overflow-hidden">
            <FeatureSidebar aiTemplateSetSwitchBlocked={aiTemplateSetSwitchBlocked} />
            {ready && <ControlBar />}

            <main className="flex-1 relative overflow-hidden bg-editor-workspace">
              {/* 선택 객체 플로팅 액션 바 — 임베드 소형 뷰포트 clamp 는 컴포넌트가 처리 */}
              {ready && <ObjectActionBar />}
              {ready && <LowResReviewBar />}
              {/* 휴대폰·태블릿: 핀치 확대 후 페이지 전체로 되돌리기(데스크톱은 기존 UI 유지) */}
              <FitToScreenButton show={ready && screenMode !== 'desktop'} />
              {/* 템플릿 객체가 옮겨진 페이지에서만: 위치·크기·회전을 템플릿 원본으로 */}
              <RestoreLayoutButton />
              <div id="canvas-wrapper" className="h-full w-full overflow-hidden relative">
                <div id="workspace" className="workspace absolute inset-0 flex items-center justify-center">
                  <div className="inside-shadow absolute inset-0 shadow-inner pointer-events-none" />
                  <div
                    ref={canvasContainerRef}
                    id="canvas-containers"
                    className="relative"
                    style={{ width: '100%', height: '100%' }}
                  />
                </div>
              </div>
            </main>

            {/* 우측 페이지 네비 (스프레드=세로 SpreadPagePanel / 일반=세로 BookNavigation) */}
            {navPosition === 'right' &&
              (isSpreadMode ? (
                <SpreadPagePanel orientation="vertical" guestToken={currentSession?.guestToken ?? null} />
              ) : (
                <BookNavigation orientation="vertical" />
              ))}

            <SidePanel show={showSidePanel} onClose={() => setShowSidePanel(false)} />
          </div>

          {/* 하단 페이지 네비 (스프레드=가로 SpreadPagePanel / 일반=가로 BookNavigation) */}
          {/* iPhone 홈 막대 영역(safe-area) 만큼 띄운다 — viewport-fit=cover 라 맨 아래 줄이 홈 막대와 겹친다 */}
          {navPosition === 'bottom' && (
            <div className="shrink-0 bg-editor-panel" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
              {isSpreadMode ? (
                <SpreadPagePanel orientation="horizontal" guestToken={currentSession?.guestToken ?? null} />
              ) : (
                <BookNavigation orientation="horizontal" />
              )}
            </div>
          )}
        </div>
      </div>

      {/* 편집완료 진행 중에는 단계·캔버스 진행 수 오버레이로 대체(같은 위치·z-index) */}
      <FinishProgressOverlay progress={finishProgress} detail={loadingMessage} />
      {isLoading && !finishProgress && (
        <div className="absolute inset-0 z-[200] flex items-center justify-center bg-black/50">
          <div className="bg-white rounded-lg p-6 flex flex-col items-center gap-4">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-editor-accent" />
            <p className="text-editor-text">{loadingMessage || '로딩 중...'}</p>
          </div>
        </div>
      )}

      {/* 내지 PDF 첨부 진입점 — 파트너 정본 경로(/embed)에 마운트.
          종전엔 레거시 `/`(EditorView)에만 있어 임베드 고객은 PDF 를 첨부할 수 없었다.
          book 모드 templateSet 이면 기본 노출, 호스트가 contentPdfAttach=false 로 끈다.
          세션은 embed 가 소유 — sessionId(+게스트면 guestToken)를 명시 주입해
          컨트롤이 별도 게스트 세션을 만들지 않게 한다. */}
      {ready && attachTemplateSetId && currentSession?.id && options?.contentPdfAttach !== false && (
        <EditorWorkflowControls
          templateSetId={attachTemplateSetId}
          sessionId={currentSession.id}
          guestToken={currentSession.guestToken ?? null}
          /* 우측 세로 페이지 네비(150px) 위에 겹치지 않게 비켜 놓는다 */
          offsetRight={navPosition === 'right' ? 166 : 16}
          onAttached={({ contentPdfFileId, contentPdfPageCount }) => {
            // 로컬 세션 상태 동기화 — 이후 저장/완료·재마운트가 첨부 사실을 그대로 본다.
            setCurrentSession((prev) =>
              prev
                ? ({
                    ...prev,
                    contentPdfFileId,
                    contentPdfPageCount,
                    contentPdfMode: 'underlay',
                  } as EditSessionResponse)
                : prev,
            )
            postToParent(parentOrigin, 'editor.contentPdfAttached', {
              sessionId: currentSession.id,
              contentPdfFileId,
              contentPdfPageCount,
              mode: 'underlay',
            })
          }}
        />
      )}

      {/* 저장된 작업 불러오기 모달 */}
      <WorkspaceModal
        isOpen={showWorkspaceModal}
        onLoad={handleLoadSession}
        onClose={() => setShowWorkspaceModal(false)}
      />

      {/* 자동저장 복원 배너 (비차단 — 사용자 발동 only, 자동 복원 없음) */}
      <RestoreBackupBanner
        open={!!restoreOffer}
        confident={restoreOffer?.confident ?? false}
        backupAt={restoreOffer?.backupAt}
        onRestore={handleRestoreBackup}
        onDismiss={handleDismissRestore}
      />

      {/* 공유: DEL/Backspace·휴지통·ObjectActionBar 삭제 확인 모달 — App.tsx 준용.
          embed 는 독립 엔트리(createRoot)라 App 루트의 마운트가 닿지 않아
          requestDeleteSelection() 이 상태만 세팅하고 소비자가 없다(임베드 삭제 버튼
          무동작). 의존은 useAppStore 뿐이라 embed 에서도 동일 동작. */}
      <ObjectDeleteConfirm />
    </div>
  )
}

// ============================================================
// Editor Instance Class
// ============================================================

class StorigeEditorInstance {
  private root: Root | null = null
  private container: HTMLElement | null = null
  private config: EditorConfig
  private methodsRef = { current: null as EditorInstanceMethods | null }

  constructor(config: EditorConfig) {
    this.config = config
  }

  mount(elementId: string): void {
    this.container = document.getElementById(elementId)
    if (!this.container) {
      throw new Error(`Element #${elementId} not found`)
    }

    // Set container style for full height
    this.container.style.height = '100%'
    this.container.style.position = 'relative'

    this.root = createRoot(this.container)
    // Note: StrictMode disabled for embed build to prevent double initialization of canvas
    // lucide-react는 IconContext 미지원 — 각 아이콘이 size/strokeWidth 직접 지정 (기본 size=24)
    this.root.render(
      <EmbeddedEditor {...this.config} instanceRef={this.methodsRef} />
    )
  }

  unmount(): void {
    if (this.root) {
      this.root.unmount()
      this.root = null
    }
    if (this.container) {
      this.container.innerHTML = ''
    }
  }

  async save(): Promise<SaveResult> {
    if (!this.methodsRef.current) {
      throw new Error('Editor not initialized')
    }
    return this.methodsRef.current.save()
  }

  async complete(): Promise<void> {
    if (!this.methodsRef.current) {
      throw new Error('Editor not initialized')
    }
    return this.methodsRef.current.complete()
  }

  cancel(): void {
    this.methodsRef.current?.cancel()
  }

  undo(): void {
    this.methodsRef.current?.undo()
  }

  redo(): void {
    this.methodsRef.current?.redo()
  }

  getState(): EditorState {
    if (!this.methodsRef.current) {
      return { ready: false, modified: false, currentPage: 0, totalPages: 0 }
    }
    return this.methodsRef.current.getState()
  }
}

// ============================================================
// Global API
// ============================================================

/**
 * 에디터 인스턴스 생성 함수
 * @param config 에디터 설정
 * @returns 에디터 인스턴스
 */
function create(config: EditorConfig): StorigeEditorInstance {
  return new StorigeEditorInstance(config)
}

const version = '1.0.0'

// Export for IIFE bundle - these become window.StorigeEditor.create and window.StorigeEditor.version
// (EditorConfig/EditorResult/SaveResult/EditorState은 이미 위에서 export interface로 노출됨)
export { StorigeEditorInstance, EmbeddedEditor, create, version }
