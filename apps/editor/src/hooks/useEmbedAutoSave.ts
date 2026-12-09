import { useCallback, useEffect, useMemo, useRef } from 'react'
import { debounce } from 'lodash-es'
import { useAppStore } from '@/stores/useAppStore'
import { useSaveStore } from '@/stores/useSaveStore'
import { editSessionsApi, type EditSessionResponse } from '@/api/edit-sessions'
import { core } from '@storige/canvas-core'
import { rebindFrameInteractivity } from '@/utils/frameInteractive'
import { normalizeRestoredFonts } from '@/utils/fontRestore'
import { rehydrateCalendarGrids } from '@/utils/calendarRehydrate'
import { calendarSessionMetadataFields } from '@/utils/calendarRehydrateAll'
import { rehydratePhotoPrint } from '@/utils/photoPrintRehydrate'
import { photoPrintSessionMetadataFields } from '@/utils/photoPrintRehydrateAll'
import { applyObjectPermissions, applyCoverMaterialLock } from '@/utils/objectPermissions'
import { trackRequiredEdits } from '@/utils/requiredEditGate'
import { isAutosaveSuspended, deferUntilAutosaveResumed } from '@/utils/autosaveSuspend'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { Sentry } from '@/lib/sentry'
import { isUnauthorizedError } from '@/api/client'
import { storageApi } from '@/api/storage'
import { externalizeDataImages, hasDataImages } from '@/utils/externalizeDataImages'
import { resolveAssetUrl } from '@/utils/resolveAssetUrl'
import { describeError } from '@/utils/safeErrorLog'
import { SESSION_LOCKED_MESSAGE, isSessionLockedError } from '@/utils/embedFailurePolicy'
import {
  shouldOfferRestore,
  type EmbedLocalBackup,
  type RestoreSessionInfo,
  type RestoreDecision,
} from './restoreDecision'

/**
 * 로컬 초안 복원 직전 — 상품 프로파일 세트면 백업 JSON 의 래스터 data URL 이미지를 storage URL 로 바꿔서 캔버스에 올린다
 * (2026-12-09: 휴대폰 메모리·저장 본문 크기). 업로드에 실패한 이미지는 그대로 두고 복원은 계속한다 —
 * 서버 저장 직전(editSessionsApi.update)에 한 번 더 바꾸고, 그때도 실패하면 저장이 실패로 남는다.
 */
async function externalizeBackupImages<T>(canvasData: T): Promise<T> {
  if (!useSettingsStore.getState().productProfile || !hasDataImages(canvasData)) return canvasData
  try {
    const result = await externalizeDataImages(canvasData, async (blob, filename) =>
      resolveAssetUrl((await storageApi.uploadFilePublic(blob, filename))?.url),
    )
    if (result.failed > 0) {
      console.warn(`[EmbedAutoSave] 복원 전 이미지 업로드 일부 실패(${result.failed}개) — 원본 그대로 복원`)
    }
    return result.data
  } catch (e) {
    console.warn('[EmbedAutoSave] 복원 전 이미지 업로드 실패 — 원본 그대로 복원:', describeError(e))
    return canvasData
  }
}

/** 자동저장 401 안내 — 로그인(인증)이 끝나 저장하지 못했다. 변경 내용은 이 기기에 임시 보관된다. */
export const AUTH_EXPIRED_SAVE_MESSAGE =
  '로그인이 만료되어 저장하지 못했습니다. 편집기를 닫고 주문 화면에서 다시 열어 주세요.'

// 로컬 스토리지 키
const LOCAL_BACKUP_KEY = 'storige_embed_session_backup'

interface AutoSaveConfig {
  /** 세션 ID */
  sessionId: string | null
  /** 현재 세션 객체 */
  currentSession: EditSessionResponse | null
  /** 세션 업데이트 콜백 */
  onSessionUpdate?: (session: EditSessionResponse) => void
  /** 에러 콜백 */
  onError?: (error: Error) => void
  /**
   * 초기화(템플릿 로드 + 세션 복원) 완료 신호 — embed 의 isInitializedRef 를 그대로 받는다.
   * ⚠️ useAppStore.ready 로 게이트하면 안 된다: useAppStore.init() 이 캔버스 등록 시마다
   * ready:true 를 set 하므로 복원 시작 전에 이미 true — 복원(loadFromJSON)이 발화하는
   * object:added 가 dirty 로 마킹돼 "무편집 자동저장"이 로드 재계산 지오메트리를 세션에
   * 덮어쓴다.
   */
  initializedRef?: React.RefObject<boolean>
}

/**
 * restoreFromLocalDetailed 결과 (복원 교정).
 * - ok: 백업 전량 복원 완료(이때만 dirty 마킹 + 백업 삭제 후처리 수행).
 * - partial: 페이지 증설 실패 등으로 일부만 복원됨 — 백업 보존, 후처리 없음.
 * - restored / requested: 실제 복원된 캔버스 수 / 백업이 요구한 페이지 수.
 */
export interface RestoreFromLocalOutcome {
  ok: boolean
  requested: number
  restored: number
  partial: boolean
}

/**
 * Embed 에디터용 자동저장 Hook
 * - editSessionsApi 사용 (외부 쇼핑몰 연동)
 * - 주기적 자동저장
 * - 로컬 백업
 * - 네트워크 복구 시 동기화
 */
export function useEmbedAutoSave(config: AutoSaveConfig) {
  const { sessionId, currentSession, onSessionUpdate, onError, initializedRef } = config

  // Refs
  const saveTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const isSavingRef = useRef(false)
  const lastSaveFailureRef = useRef<'failed' | null>(null)
  // 파트너 잠금(409 SESSION_LOCKED)을 한 번 받으면 이 화면에서는 더 저장하지 않는다(재시도해도 같은 거부).
  const sessionLockedRef = useRef(false)
  // suspend 해제 후 지연 재시도가 stale closure 를 잡지 않도록 최신 함수 참조 유지
  const saveToServerRef = useRef<(() => Promise<boolean>) | null>(null)
  const saveToLocalRef = useRef<(() => void) | null>(null)
  /** 지연 저장이 실행 시점의 세션 id 를 읽기 위한 참조(렌더마다 갱신) */
  const sessionIdRef = useRef<string | null>(sessionId)
  /** 저장 성공 처리에서 지연 저장을 다시 거는 데 쓴다(선언 순서상 ref 로 연결) */
  const debouncedSaveRef = useRef<(() => void) | null>(null)
  // 덮어쓰기 가드: 서버에 마지막으로 반영된 canvasData 배열 길이.
  // 세션 로드 응답(currentSession.canvasData)으로 1회 시드 → 이후 저장 성공 시 갱신.
  const lastServerCanvasLenRef = useRef<number | null>(null)
  // 초기화 완료 후 allCanvas 축소 관찰 = 사용자 페이지 삭제로 간주(훅에 명시적 삭제 액션
  // 플래그가 없어 페이지 구조 축소를 프록시로 쓴다). 저장 성공 시 소비(리셋).
  const pageDeleteObservedRef = useRef(false)
  const prevCanvasCountRef = useRef(0)
  // 무편집 백업 억제: 초기화 이후 "실제 사용자 편집" 이벤트가 1건이라도 있었는지.
  // 복원(loadFromJSON)이 발화하는 시스템 이벤트는 세지 않는다(isRestoringRef 가드).
  // 저장 성공 시 리셋(반영된 편집은 더 이상 언마운트 백업 사유가 아님).
  const userEditedRef = useRef(false)
  const isRestoringRef = useRef(false)
  // 완료 뒤 시스템 이벤트 가드: 편집 완료(complete) 성공 직후부터 사용자 입력
  // (pointerdown/keydown/touchstart)이 한 번이라도 들어올 때까지 true. 이 동안 발화하는
  // object:added/modified/removed 는 PDF 생성 뒤 복원·재배치가 내는 시스템 이벤트라 dirty 로
  // 세지 않는다 — 세면 이 이벤트가 debounce 자동저장(status:'editing')을 불러 complete 세션을
  // editing 으로 되돌린다. 사용자 입력이 오면 해제돼 재편집 저장은 종전과 같다.
  const completedAwaitingInputRef = useRef(false)

  // App Store
  const canvas = useAppStore((state) => state.canvas)
  const allCanvas = useAppStore((state) => state.allCanvas)

  // Save Store
  const isDirty = useSaveStore((state) => state.isDirty)
  const isOnline = useSaveStore((state) => state.isOnline)
  const autoSaveEnabled = useSaveStore((state) => state.autoSaveEnabled)
  const autoSaveInterval = useSaveStore((state) => state.autoSaveInterval)
  const setSaving = useSaveStore((state) => state.setSaving)
  const setSaved = useSaveStore((state) => state.setSaved)
  const setFailed = useSaveStore((state) => state.setFailed)
  const markDirty = useSaveStore((state) => state.markDirty)
  const markClean = useSaveStore((state) => state.markClean)
  const setOnline = useSaveStore((state) => state.setOnline)
  const incrementRetry = useSaveStore((state) => state.incrementRetry)
  const resetRetry = useSaveStore((state) => state.resetRetry)
  const canRetry = useSaveStore((state) => state.canRetry)
  const setLocalBackup = useSaveStore((state) => state.setLocalBackup)
  const clearLocalBackup = useSaveStore((state) => state.clearLocalBackup)

  /**
   * 캔버스 데이터 수집 — 멀티페이지면 배열, 단일이면 객체
   * allCanvas가 2+이면 각 캔버스를 JSON 배열로 직렬화 (내지 N페이지 완전 보존)
   */
  const collectCanvasData = useCallback(() => {
    if (allCanvas.length >= 2) {
      // 캔버스 하나라도 직렬화에 실패하면 그 저장을 통째로 실패시킨다(예외 전파 → 호출부 catch → 더티 유지·재시도).
      // 실패 캔버스를 조용히 빼고 짧은 배열을 저장하면 쪽 순서가 밀린 세션이 서버에 남는다
      // (예: 26캔버스 세트가 styles 없는 텍스트 2장 때문에 24장으로 저장).
      return allCanvas.map((cvs, index) => {
        try {
          return cvs.toJSON(core.extendFabricOption)
        } catch (error) {
          console.error(`[EmbedAutoSave] 캔버스 ${index + 1}/${allCanvas.length} 직렬화 실패 — 이번 저장 중단:`, describeError(error))
          try {
            Sentry.captureMessage('[embed-autosave] canvas toJSON failed — save aborted', {
              level: 'error',
              extra: { sessionId, canvasIndex: index, canvasCount: allCanvas.length, error: describeError(error) },
            })
          } catch { /* Sentry 미초기화 등 — 저장 흐름에 영향 금지 */ }
          throw new Error(`CANVAS_SERIALIZE_FAILED:${index}`)
        }
      })
    }
    if (!canvas) return null
    return canvas.toJSON(core.extendFabricOption)
  }, [canvas, allCanvas, sessionId])

  /**
   * 덮어쓰기 가드 기준선 시드 — 세션 로드 응답의 canvasData 배열 길이(최초 1회만).
   * 이후에는 저장 성공 경로가 기준선을 갱신한다.
   */
  useEffect(() => {
    if (lastServerCanvasLenRef.current !== null) return
    const data: unknown = currentSession?.canvasData
    if (Array.isArray(data)) lastServerCanvasLenRef.current = data.length
  }, [currentSession])

  /**
   * 사용자 페이지 삭제 관찰 (덮어쓰기 가드 프록시): 초기화 완료 후 allCanvas 가 줄면
   * 명시적 삭제 액션(BookNavigation 삭제 → deleteInnerPage)으로 간주한다.
   * 캔버스 절단(시드 반감 + 복원 루프 min 절단)은 allCanvas 축소 없이 직렬화 길이만
   * 짧아지므로 이 플래그가 서지 않는다 → 경고 대상으로 정확히 분리된다.
   */
  useEffect(() => {
    const prev = prevCanvasCountRef.current
    prevCanvasCountRef.current = allCanvas.length
    if (allCanvas.length < prev && (!initializedRef || initializedRef.current)) {
      pageDeleteObservedRef.current = true
    }
  }, [allCanvas, initializedRef])

  /**
   * 로컬 백업 저장
   */
  const saveToLocal = useCallback(() => {
    if (!sessionId) return
    // 고객 시점 미리보기 중에는 저장 억제 — 미리보기가 강제한
    // lock 속성(직렬화 등재)이 백업/세션에 영속되는 누수 방지.
    if (useSettingsStore.getState().customerPreview) return
    // PDF 생성 창(excludeFromExport 임시 플래깅) 동안 toJSON 하면 printExclude/moldIcon
    // 객체가 백업에서 누락 — 스킵 대신 생성 완료 후 1회 지연 실행.
    if (isAutosaveSuspended()) {
      deferUntilAutosaveResumed('embedAutoSave.saveToLocal', () => saveToLocalRef.current?.())
      return
    }

    try {
      const canvasData = collectCanvasData()
      const backup = {
        sessionId,
        canvasData,
        savedAt: new Date().toISOString(),
      }

      localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(backup))
      setLocalBackup(true, new Date())
      console.log('[EmbedAutoSave] 로컬 백업 저장됨')
    } catch (error) {
      console.error('[EmbedAutoSave] 로컬 백업 실패:', describeError(error))
    }
  }, [sessionId, collectCanvasData, setLocalBackup])

  /**
   * 로컬 백업 불러오기
   */
  const loadFromLocal = useCallback((): {
    sessionId: string
    canvasData: any
    savedAt: string
  } | null => {
    try {
      const backupString = localStorage.getItem(LOCAL_BACKUP_KEY)
      if (!backupString) return null

      const backup = JSON.parse(backupString)

      // 현재 세션과 일치하는지 확인
      if (backup.sessionId !== sessionId) {
        console.log('[EmbedAutoSave] 다른 세션의 백업 발견, 무시함')
        return null
      }

      return backup
    } catch (error) {
      console.error('[EmbedAutoSave] 로컬 백업 불러오기 실패:', describeError(error))
      return null
    }
  }, [sessionId])

  /**
   * 로컬 백업 삭제
   */
  const deleteLocalBackup = useCallback(() => {
    localStorage.removeItem(LOCAL_BACKUP_KEY)
    clearLocalBackup()
  }, [clearLocalBackup])

  /**
   * 로컬 백업을 캔버스에 복원 (사용자 [복원] 발동 시에만 호출 — 자동 복원 금지).
   *
   * collectCanvasData() 의 역방향 (복원 교정):
   *  - 배열 백업 → allCanvas[i] 에 순서대로 loadFromJSON. 백업이 현재 캔버스 수보다
   *    길면 스프레드 구성(spreadConfig 존재) 세션에 한해 addInnerPage() 로 부족분을
   *    증설한 뒤 전량 복원한다 — 종전 min() 절단은 페이지를 늘릴 수 없어 복원이 체감
   *    no-op 이면서 성공 처리돼 백업만 삭제되던 footgun.
   *  - 객체 백업 → 활성 canvas 에 loadFromJSON (단일/표지전용 세션).
   *
   * 결과 계약:
   *  - ok=true(전량 복원): dirty 마킹 + 백업 삭제(기존 후처리) — 이때만.
   *  - restored=0: 실패 처리 + 백업 보존(markDirty/삭제 없음).
   *  - partial=true(증설 실패로 일부만 복원): 백업 보존 + 후처리 없음 — 부분본이
   *    자동저장으로 서버 canvasData 를 절단 덮어쓰지 않게 dirty 마킹도 하지 않는다.
   */
  const restoreFromLocalDetailed = useCallback(async (): Promise<RestoreFromLocalOutcome> => {
    const backup = loadFromLocal()
    if (!backup || backup.canvasData == null) {
      return { ok: false, requested: 0, restored: 0, partial: false }
    }

    // 복원(loadFromJSON)이 발화하는 object:added 등을 "사용자 편집" 으로 세지 않기 위한
    // 플래그 (무편집 백업 억제와 정합).
    isRestoringRef.current = true
    try {
      const saved = await externalizeBackupImages(backup.canvasData)
      const editMode = () => useSettingsStore.getState().currentSettings.editMode
      if (Array.isArray(saved)) {
        if (saved.length === 0) return { ok: false, requested: 0, restored: 0, partial: false }

        // ② 부족분 증설 — 스프레드 구성 세션에서만(addInnerPage 는 스프레드 전용).
        //    증설이 무진전이면 즉시 중단(무한루프 방지) → 아래 partial 경로로 빠진다.
        if (useSettingsStore.getState().spreadConfig) {
          while (useAppStore.getState().allCanvas.length < saved.length) {
            const before = useAppStore.getState().allCanvas.length
            await useAppStore.getState().addInnerPage()
            if (useAppStore.getState().allCanvas.length <= before) break
          }
        }

        // 증설 이후의 최신 배열 — 클로저 allCanvas 는 증설분을 못 본다(getState 필수).
        const canvases = useAppStore.getState().allCanvas
        const editors = useAppStore.getState().allEditors || []
        let restored = 0
        for (let i = 0; i < saved.length && i < canvases.length; i++) {
          if (saved[i]) {
            await core.loadFromJSON(canvases[i], saved[i])
            // 미등록 폰트 → 기본 폰트 정규화 (embed 세션 복원과 동일 — utils/fontRestore 참조)
            normalizeRestoredFonts(editors[i], canvases[i])
            restored++
          }
          // 복원 직후 사진틀 인터랙션 재바인딩 (핸들러 미직렬화 → 미재바인딩 시 채우기 불능).
          rebindFrameInteractivity(editors[i], canvases[i])
          // 캘린더: 캘린더 세트면 calendar-grid 재합성(프로파일 null 이면 즉시 0, no-op).
          void rehydrateCalendarGrids(editors[i], canvases[i], i)
          // 사진인화: 사진인화 세트면 fitMode/유테/흑백 런타임 복구(프로파일 null 이면 즉시 0, no-op).
          void rehydratePhotoPrint(editors[i], canvases[i], i)
          // Part B: 로컬 백업 복원 시에도 객체별 이동/변형 잠금 적용.
          applyObjectPermissions(canvases[i], editMode())
          applyCoverMaterialLock(
            canvases[i],
            useSettingsStore.getState().coverMaterialLocked && i === 0,
            editMode(),
          )
          trackRequiredEdits(canvases[i]) // 필수 편집 touched 추적(멱등)
        }

        // ① 실제 복원 0건 → 실패 + 백업 보존. 종전에는 빈 루프도 성공 처리돼 배너만 닫히고
        //    백업이 삭제되는 "체감 no-op" 이었다.
        if (restored === 0) {
          console.warn(
            '[EmbedAutoSave] 복원된 캔버스 0건 (백업', saved.length, 'p / 캔버스',
            canvases.length, 'p) — 백업 보존',
          )
          return { ok: false, requested: saved.length, restored: 0, partial: false }
        }

        if (saved.length > canvases.length) {
          console.warn(
            '[EmbedAutoSave] 부분 복원:', restored, '/', saved.length, 'p (증설 불가) — 백업 보존',
          )
          return { ok: false, requested: saved.length, restored, partial: true }
        }

        console.log('[EmbedAutoSave] 멀티페이지 백업 복원:', saved.length, 'pages')
        // ③ 전량 복원 성공 시에만 기존 후처리.
        // 복원된 내용은 아직 서버에 없다 — dirty 로 마킹해 사용자가 저장하면 반영되게 한다.
        // 복원본은 서버 미반영 실사용자 콘텐츠 — '무편집'으로 분류하면 이후 저장 실패 시
        // 언마운트 백업이 생략돼 유일본을 잃는다(userEditedRef 는 isRestoringRef 로 미집계).
        userEditedRef.current = true
        // 복원 직후 사용자가 마지막 증설 페이지에 남지 않게 첫 페이지로 이동.
        useAppStore.getState().setPage(0)
        markDirty()
        // 복원 완료 → 백업 삭제(같은 백업으로 중복 제안 방지). 미저장 상태는 dirty 가드 +
        // beforeunload 경고가 보호하고, 이후 자동저장이 서버에 반영한다.
        deleteLocalBackup()
        return { ok: true, requested: saved.length, restored, partial: false }
      } else if (canvas) {
        await core.loadFromJSON(canvas, saved)
        const canvases = useAppStore.getState().allCanvas
        const editors = useAppStore.getState().allEditors || []
        normalizeRestoredFonts(editors[Math.max(0, canvases.indexOf(canvas))], canvas)
        rebindFrameInteractivity(editors[Math.max(0, canvases.indexOf(canvas))], canvas)
        // 캘린더: 캘린더 세트면 calendar-grid 재합성(프로파일 null 이면 즉시 0, no-op).
        void rehydrateCalendarGrids(editors[Math.max(0, canvases.indexOf(canvas))], canvas, Math.max(0, canvases.indexOf(canvas)))
        // 사진인화: 사진인화 세트면 fitMode/유테/흑백 런타임 복구(프로파일 null 이면 즉시 0, no-op).
        void rehydratePhotoPrint(editors[Math.max(0, canvases.indexOf(canvas))], canvas, Math.max(0, canvases.indexOf(canvas)))
        applyObjectPermissions(canvas, editMode())
        applyCoverMaterialLock(canvas, useSettingsStore.getState().coverMaterialLocked, editMode())
        trackRequiredEdits(canvas) // 필수 편집 추적(멱등)
        console.log('[EmbedAutoSave] 단일 백업 복원')
        userEditedRef.current = true
        markDirty()
        deleteLocalBackup()
        return { ok: true, requested: 1, restored: 1, partial: false }
      }
      // 캔버스가 하나도 없어 복원 불가 — 백업 보존.
      return { ok: false, requested: 1, restored: 0, partial: false }
    } catch (error) {
      console.error('[EmbedAutoSave] 백업 복원 실패:', describeError(error))
      // 실패 시 백업 보존 — 데이터 유실 방지.
      return { ok: false, requested: 0, restored: 0, partial: false }
    } finally {
      isRestoringRef.current = false
    }
  }, [loadFromLocal, canvas, markDirty, deleteLocalBackup])

  /**
   * 기존 boolean 계약 유지 (embed.tsx [복원] 버튼 등) — 전량 복원 성공 시에만 true.
   * 부분/0건 복원은 false + 백업 보존이라 호출부 배너가 닫히지 않는다(재시도 가능).
   */
  const restoreFromLocal = useCallback(async (): Promise<boolean> => {
    return (await restoreFromLocalDetailed()).ok
  }, [restoreFromLocalDetailed])

  /**
   * 서버에 저장
   */
  const saveToServer = useCallback(async (): Promise<boolean> => {
    // 직전 저장 실패 원인 — false 를 돌려줄 때 '저장 요청 실패'(failed)와 '지금은 저장하지 않음'(null)을 가른다.
    lastSaveFailureRef.current = null
    if (!sessionId || isSavingRef.current) return false
    if (sessionLockedRef.current) {
      setFailed(SESSION_LOCKED_MESSAGE)
      lastSaveFailureRef.current = 'failed'
      return false
    }
    // 초기화/재초기화 창(캔버스 dispose~ready 전)에는 어떤 입구(호스트 saveNow·
    // 헤더 저장·지연 저장)로도 PATCH 하지 않는다 — collectCanvasData 가 null/부분 배열을 만들어
    // 방금 복원한 서버 canvasData 를 되덮는다. 지연(defer)이 아니라 거부: 그 시점 상태는 저장 가치가 없다.
    if (initializedRef && !initializedRef.current) {
      console.warn('[EmbedAutoSave] 초기화 중 — 서버 저장 거부(REINITIALIZING)')
      return false
    }
    // 미리보기 강제 상태가 서버 세션 JSON 에 영속되는 누수 방지.
    if (useSettingsStore.getState().customerPreview) return false
    // 재편집 상태 규칙(2026-11-28): 편집완료 세션은 실제 편집(dirty)이 없으면 저장하지 않는다.
    // 열어 보기·저장 버튼만으로 status 가 'editing' 으로 바뀌어 완료 파일이 무효로 보이는 일을 막는다.
    // 저장할 것이 없으니 성공으로 본다(호출부의 저장 완료 알림 계약 유지).
    if (currentSession?.status === 'complete' && !useSaveStore.getState().isDirty) return true
    // PDF 생성 창 동안 toJSON 하면 excludeFromExport 임시 플래깅 객체(printExclude/
    // moldIcon)가 세션 canvasData 에서 영구 누락 — 스킵 대신 생성 완료 후 1회 지연 실행.
    if (isAutosaveSuspended()) {
      deferUntilAutosaveResumed('embedAutoSave.saveToServer', () => {
        // 보류 중 편집 완료가 끝났고 아직 사용자 입력이 없으면 지연 저장을 버린다(complete 되돌림 방지).
        if (completedAwaitingInputRef.current) return
        void saveToServerRef.current?.()
      })
      return false
    }

    isSavingRef.current = true
    // 저장 요청이 가는 동안 온 편집을 가려내기 위한 기준 — markDirty 가 lastModifiedAt 을 새로 쓴다.
    const modifiedAtStart = useSaveStore.getState().lastModifiedAt
    setSaving()

    try {
      const canvasData = collectCanvasData()

      // 덮어쓰기 가드(보수적 — 차단 아님): 직전 서버 반영 길이보다 짧은 배열을 사용자
      // 페이지 삭제 관찰 없이 저장하려 하면 표면화한다. 재진입 시드 반감 + 복원 루프 절단이
      // 자동저장으로 서버 canvas_data 를 영구 축소 덮어쓰는 경우의 탐지용.
      const nextLen = Array.isArray(canvasData) ? canvasData.length : null
      const prevLen = lastServerCanvasLenRef.current
      if (
        nextLen !== null &&
        prevLen !== null &&
        nextLen < prevLen &&
        !pageDeleteObservedRef.current
      ) {
        console.warn(
          `[EmbedAutoSave] canvasData 페이지 수 감소 감지 (${prevLen} → ${nextLen}) — ` +
            '사용자 페이지 삭제 액션 없음. 절단 저장 의심(저장은 수행됨).',
        )
        try {
          Sentry.captureMessage(
            '[embed-autosave] canvasData shrink without user page deletion',
            { level: 'warning', extra: { sessionId, prevLen, nextLen } },
          )
        } catch { /* Sentry 미초기화 등 — 저장 흐름에 영향 금지 */ }
      }

      // 게스트 세션이면 guestToken 동봉(updateGuest), 아니면 회원 update
      // 캘린더: 캘린더 세트면 metadata.calendar 동봉(API 얕은 병합), 아니면 {} (payload 키 집합 불변)
      // 사진인화: 사진인화 세트면 metadata.items 동봉(같은 규칙 — 아니면 {})
      const guestToken = currentSession?.guestToken
      const calendarFields = calendarSessionMetadataFields()
      const photoPrintFields = photoPrintSessionMetadataFields()
      const updatedSession = guestToken
        ? await editSessionsApi.updateGuest(sessionId, guestToken, { canvasData, status: 'editing', ...calendarFields, ...photoPrintFields })
        : await editSessionsApi.update(sessionId, { canvasData, status: 'editing', ...calendarFields, ...photoPrintFields })

      // 성공 시 상태 업데이트
      setSaved()
      resetRetry()
      deleteLocalBackup()
      markClean()

      // 덮어쓰기 가드 기준선 갱신 + 삭제 관찰 플래그 소비.
      if (nextLen !== null) lastServerCanvasLenRef.current = nextLen
      pageDeleteObservedRef.current = false
      if (useSaveStore.getState().lastModifiedAt !== modifiedAtStart && !completedAwaitingInputRef.current) {
        // 요청이 가는 동안 편집이 더 있었다 — 방금 보낸 본문에는 없으므로 저장됨으로 두지 않고 다시 건다.
        // (언마운트 백업 사유 userEditedRef 도 그대로 둔다.) 편집 완료 직후(사용자 입력 전)에는 다시 걸지 않는다.
        markDirty()
        debouncedSaveRef.current?.()
      } else {
        // 서버에 반영된 편집은 더 이상 언마운트 백업 사유가 아니다.
        userEditedRef.current = false
      }

      onSessionUpdate?.(updatedSession)

      console.log('[EmbedAutoSave] 서버 저장 성공')
      return true
    } catch (error) {
      console.error('[EmbedAutoSave] 서버 저장 실패:', describeError(error))
      lastSaveFailureRef.current = 'failed'

      // 실패 시 로컬 백업
      saveToLocal()

      if (isSessionLockedError(error)) {
        // 파트너가 주문 처리를 시작해 세션을 잠갔다 — 재시도하지 않고 안내만 남긴다.
        sessionLockedRef.current = true
        setFailed(SESSION_LOCKED_MESSAGE)
      } else if (isUnauthorizedError(error)) {
        // 401 은 네트워크 문제가 아니다 — 토큰 갱신까지 실패한 상태라 재시도해도 같은 결과다(2026-12-09).
        setFailed(AUTH_EXPIRED_SAVE_MESSAGE)
      } else if (canRetry()) {
        incrementRetry()
        setFailed('저장 실패. 재시도 중...')
      } else {
        // ⚠️ "백업되었습니다" 단정 금지 — localStorage 임시 보관일 뿐 서버에 저장된 것이
        // 아니고, 복원 UI 도 아직 없다(아래 TODO 참조). 사용자가 안심하고 이탈하지 않도록 안내.
        setFailed('저장 실패. 변경사항이 서버에 저장되지 않았습니다 — 네트워크 확인 후 다시 시도해 주세요.')
      }

      onError?.(error instanceof Error ? error : new Error('저장 실패'))

      return false
    } finally {
      isSavingRef.current = false
    }
  }, [
    initializedRef,
    sessionId,
    currentSession,
    collectCanvasData,
    setSaving,
    setSaved,
    setFailed,
    resetRetry,
    incrementRetry,
    canRetry,
    saveToLocal,
    deleteLocalBackup,
    markClean,
    markDirty,
    onSessionUpdate,
    onError,
  ])

  // 지연 재시도용 최신 참조 동기화 (렌더마다 갱신 — ref 라 재렌더 유발 없음)
  saveToServerRef.current = saveToServer
  saveToLocalRef.current = saveToLocal
  sessionIdRef.current = sessionId

  /**
   * Debounced 저장 (캔버스 변경 시 호출)
   *
   * 함수는 훅 수명 동안 하나만 둔다. 저장 조건(isDirty·isOnline·sessionId)은 예약 시점이 아니라
   * 실행 시점에 스토어·ref 에서 읽는다. 종전에는 isDirty 등에 묶여 다시 만들어져, 깨끗한 상태의
   * 첫 편집이 예약한 저장이 (isDirty 변화 → 재렌더 → effect cleanup 으로) 취소됐다 — 편집 1회는
   * 두 번째 편집이나 주기 저장이 올 때까지 서버에 저장되지 않았다.
   */
  const debouncedSave = useMemo(
    () =>
      debounce(() => {
        const { isDirty: dirtyNow, isOnline: onlineNow } = useSaveStore.getState()
        if (dirtyNow && onlineNow && sessionIdRef.current) {
          void saveToServerRef.current?.()
        }
      }, 2000),
    [],
  )
  debouncedSaveRef.current = debouncedSave

  /**
   * 즉시 저장
   */
  const saveNow = useCallback(async () => {
    debouncedSave.cancel()
    return saveToServer()
  }, [debouncedSave, saveToServer])

  /**
   * 직전 saveNow·자동저장이 false 였던 이유 — 'failed' = 저장 요청을 보냈으나 실패(또는 잠긴 세션),
   * null = 저장하지 않았거나(초기화 중·저장 중·보류) 성공. 호스트 `editor.saved` 의 error 구분에 쓴다.
   */
  const getLastSaveFailure = useCallback((): 'failed' | null => lastSaveFailureRef.current, [])

  /**
   * 캔버스 변경 시 dirty 마킹 및 debounced 저장 트리거
   */
  useEffect(() => {
    if (!canvas) return

    const handleChange = () => {
      // 초기화/세션 복원 중 가드: loadJSON/loadFromJSON·가이드 배치가 발화하는
      // object:added 등은 사용자 편집이 아니다. 여기서 dirty 로 마킹되면 "무편집 자동저장"이
      // 로드 시 재계산 지오메트리를 세션 canvasData 에 덮어써 영구 오염시킨다.
      // 게이트는 embed 의 isInitializedRef(복원 완료 시점에만 true) — useAppStore.ready 는
      // 캔버스 등록 시점에 이미 true 라 게이트로 무효(AutoSaveConfig.initializedRef 주석 참조).
      if (initializedRef && !initializedRef.current) return
      // 완료 직후 사용자 입력 전의 캔버스 이벤트는 시스템 발 — dirty·저장 트리거 없음(markCompleted 참조).
      if (completedAwaitingInputRef.current) return
      // 복원(loadFromJSON) 중 발화한 이벤트는 사용자 편집으로 세지 않는다 —
      // 언마운트 백업은 실제 사용자 편집이 1건 이상일 때만 기록한다(dirty 자체는 현행 유지).
      if (!isRestoringRef.current) userEditedRef.current = true
      markDirty()
      debouncedSave()
    }

    // 변경 감지 이벤트 등록
    canvas.on('object:added', handleChange)
    canvas.on('object:removed', handleChange)
    canvas.on('object:modified', handleChange)

    // 예약된 저장은 여기서 취소하지 않는다 — 활성 캔버스가 바뀌어도(쪽 이동) 저장은 전체 캔버스를 모아 보낸다.
    return () => {
      canvas.off('object:added', handleChange)
      canvas.off('object:removed', handleChange)
      canvas.off('object:modified', handleChange)
    }
  }, [canvas, markDirty, debouncedSave])

  /**
   * 완료 뒤 가드 해제 — 실제 사용자 입력이 한 번이라도 오면 캔버스 이벤트를 다시 dirty 로 센다.
   * capture 단계라 fabric 의 upper-canvas 핸들러보다 먼저 플래그가 내려간다(같은 제스처의 편집도 저장 대상).
   */
  useEffect(() => {
    const release = () => {
      completedAwaitingInputRef.current = false
    }
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart']
    for (const type of events) window.addEventListener(type, release, true)
    return () => {
      for (const type of events) window.removeEventListener(type, release, true)
    }
  }, [])

  /**
   * 편집 완료(complete) 성공 직후 호출 — 대기 중 debounce 저장 취소 + clean 마킹 + 시스템 이벤트 가드 설정.
   * 가드는 사용자 입력(pointerdown/keydown/touchstart)이 오면 자동 해제된다.
   */
  const markCompleted = useCallback(() => {
    debouncedSave.cancel()
    markClean()
    completedAwaitingInputRef.current = true
  }, [debouncedSave, markClean])

  /**
   * 네트워크 상태 감지
   */
  useEffect(() => {
    const handleOnline = () => {
      console.log('[EmbedAutoSave] 온라인 전환')
      setOnline(true)

      // 온라인 복귀 시 저장되지 않은 변경사항 동기화
      if (isDirty && sessionId) {
        saveToServer()
      }
    }

    const handleOffline = () => {
      console.log('[EmbedAutoSave] 오프라인 전환')
      setOnline(false)
      saveToLocal()
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    // 초기 상태 설정
    setOnline(navigator.onLine)

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [setOnline, isDirty, sessionId, saveToServer, saveToLocal])

  /**
   * 주기적 자동저장
   */
  useEffect(() => {
    if (!autoSaveEnabled || !sessionId) {
      if (saveTimerRef.current) {
        clearInterval(saveTimerRef.current)
        saveTimerRef.current = null
      }
      return
    }

    saveTimerRef.current = setInterval(() => {
      if (isDirty && isOnline && !isSavingRef.current) {
        saveToServer()
      }
    }, autoSaveInterval)

    return () => {
      if (saveTimerRef.current) {
        clearInterval(saveTimerRef.current)
        saveTimerRef.current = null
      }
    }
  }, [autoSaveEnabled, autoSaveInterval, sessionId, isDirty, isOnline, saveToServer])

  /**
   * 페이지 이탈 시 경고
   */
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault()
        e.returnValue = '저장되지 않은 변경사항이 있습니다. 페이지를 나가시겠습니까?'
        return e.returnValue
      }
    }

    window.addEventListener('beforeunload', handleBeforeUnload)

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  }, [isDirty])

  /**
   * 컴포넌트 언마운트 시 로컬 백업
   * ⚠️ 서버 저장이 아니다 — 언마운트 cleanup 은 동기라 API 호출을 보장할 수 없어
   * localStorage 백업만 수행한다. 미저장 변경은 서버 세션에는 반영되지 않은 상태.
   * collectCanvasData() 사용: 멀티페이지(allCanvas 2+)면 전체 페이지 배열을 직렬화 —
   * canvas.toJSON(현재 페이지 1장)만 백업하면 내지 N페이지가 유실된다.
   */
  // 예약된 저장 취소는 실제 언마운트 때만 한다. 아래 백업 effect 는 isDirty 등이 바뀔 때마다 cleanup 이 돌아,
  // 거기서 취소하면 방금 예약한 저장이 사라진다.
  useEffect(() => {
    return () => {
      debouncedSave.cancel()
    }
  }, [debouncedSave])

  useEffect(() => {
    return () => {
      // 자동저장 보류 중(스킨 적용·PDF 생성 창)의 캔버스는 중간 상태일 수 있어 백업하지 않는다
      if (isAutosaveSuspended()) return

      if (isDirty && sessionId && canvas) {
        // 무편집 백업 억제: 초기화 이후 실제 사용자 편집이 0건이면 백업을 쓰지 않는다.
        // 시스템 발 dirty(복원 직후 markDirty, 프로그램적 객체 변경)만으로 백업이 재작성되면
        // backup.savedAt > session.updatedAt 이 상시 성립해 재진입마다 복원 배너가 뜬다.
        // dirty 메커니즘 자체는 완화하지 않는다 — "백업 파일 기록" 단계만 억제.
        if (!userEditedRef.current) {
          console.log('[EmbedAutoSave] 사용자 편집 0건 — 언마운트 백업 생략')
          return
        }
        // 동기적으로 로컬 백업 (언마운트 시에는 async 불가)
        try {
          const canvasData = collectCanvasData()
          const backup = {
            sessionId,
            canvasData,
            savedAt: new Date().toISOString(),
          }
          localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(backup))
        } catch (error) {
          console.error('[EmbedAutoSave] 언마운트 시 백업 실패:', describeError(error))
        }
      }
    }
  }, [isDirty, sessionId, canvas, collectCanvasData])

  /**
   * 초기화 시 로컬 백업 확인 (상태 플래그만 — 자동 복원 금지).
   *
   * 복원 제안(모달/배너) 노출 판정은 embed 마운트 경로가 세션 로드 완료(isInitializedRef
   * true) 후 evaluateRestore(session) 로 1회 수행한다. 여기서는 hasLocalBackup 플래그와
   * 백업 시각만 스토어에 반영해, 복원 UI 가 없던 시절의 "백업만 쓰고 안 읽음" 상태를
   * 더는 만들지 않는다. 실제 캔버스 변경은 사용자가 [복원] 을 누른 restoreFromLocal 에서만.
   */
  useEffect(() => {
    if (!sessionId || !canvas) return

    const backup = loadFromLocal()
    if (backup && backup.canvasData) {
      const ms = Date.parse(backup.savedAt)
      console.log('[EmbedAutoSave] 로컬 백업 발견:', backup.savedAt)
      setLocalBackup(true, Number.isFinite(ms) ? new Date(ms) : new Date())
    }
  }, [sessionId, canvas, loadFromLocal, setLocalBackup])

  /**
   * 복원 제안 판정 — embed 가 세션 로드 완료 후 1회 호출.
   * 순수 함수 shouldOfferRestore 에 위임(자동 복원 절대 없음, 판정만).
   */
  const evaluateRestore = useCallback(
    (session: RestoreSessionInfo | null | undefined): RestoreDecision => {
      const backup = loadFromLocal() as EmbedLocalBackup | null
      return shouldOfferRestore(backup, session)
    },
    [loadFromLocal],
  )

  /**
   * 덮어쓰기 가드 기준선 수동 갱신 — 훅 밖 직접 저장 경로(handleFinish 의 editSessionsApi.update 등)가
   * 서버 반영에 성공했을 때 호출한다. 미호출 시 finish 이후 가드의 탐지 창이 stale 기준선으로
   * 남는다(오탐 방향은 아님 — 미탐 창만 생김).
   */
  const markServerSynced = useCallback((canvasLen: number): void => {
    if (Number.isFinite(canvasLen) && canvasLen >= 0) {
      lastServerCanvasLenRef.current = canvasLen
    }
  }, [])

  return {
    // Actions
    saveNow,
    getLastSaveFailure,
    saveToLocal,
    loadFromLocal,
    deleteLocalBackup,
    restoreFromLocal,
    restoreFromLocalDetailed,
    evaluateRestore,
    markDirty,
    markClean,
    markServerSynced,
    markCompleted,

    // Trigger debounced save on change
    triggerSave: debouncedSave,
  }
}
