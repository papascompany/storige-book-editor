import { useEffect, useRef, useState, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuthStore, useIsAdmin, useIsCustomer } from '@/stores/useAuthStore'
import { useAppStore } from '@/stores/useAppStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useUiPrefStore } from '@/stores/useUiPrefStore'
import { useEditorContents } from '@/hooks/useEditorContents'
import { looksLikeHeic } from '@/utils/heicConvert'
import { createCanvas, safeDisposeCanvas, CanvasInitCancelledError } from '@/utils/createCanvas'
import type { RulerPlugin } from '@storige/canvas-core'
import ToolBar from '@/components/editor/ToolBar'
import FeatureSidebar from '@/components/editor/FeatureSidebar'
import ControlBar from '@/components/editor/ControlBar'
import SidePanel from '@/components/editor/SidePanel'
import EditorHeader from '@/components/editor/EditorHeader'
import { EditorWorkflowControls } from '@/components/editor/EditorWorkflowControls'
import { CoverFocusBar } from '@/components/editor/CoverFocusBar'
import EmptyCanvasHint from '@/components/editor/EmptyCanvasHint'
import ObjectActionBar from '@/components/editor/ObjectActionBar'
import LowResReviewBar from '@/components/editor/LowResReviewBar'
import { FitToScreenButton } from '@/components/editor/FitToScreenButton'
import { RestoreLayoutButton } from '@/components/editor/RestoreLayoutButton'
import { useImageStore } from '@/stores/useImageStore'
import { showToast } from '@/stores/useToastStore'
import { SpreadPagePanel } from '@/components/PagePanel/SpreadPagePanel'
import { BookNavigation } from '@/components/PageNavigation/BookNavigation'
import { useResolvedPageNavPosition } from '@/hooks/useResolvedPageNavPosition'
import { useSpreadAutoAnchor, useSpreadOutOfBoundsToast, useObjectOutOfTrimToast, useSafeZoneWarningToast, useImageLowDpiToast, useSpineNarrowTextWarningToast, useFontSubstitutionToast } from '@/hooks/useCoverRegion'
import { useCanvasThemeSync } from '@/hooks/useCanvasThemeSync'
import { useCanvasLocalBackup } from '@/hooks/useCanvasLocalBackup'
import { useCanvasContainerSizeSync } from '@/hooks/useCanvasContainerSizeSync'
import { useSnapSettingsSync } from '@/hooks/useSnapSettingsSync'
import { productsApi } from '@/api'
import { getDefaultTemplateSetId } from '@/constants/defaultTemplateSet'
import { getParamCompat } from '@/utils/searchParams'

// Screen mode type
type ScreenMode = 'mobile' | 'tablet' | 'desktop'

// Query parameters type
interface QueryParams {
  productId: string | null
  contentId: string | null
  contentType: string | null
  editMode: string | null
  size: string | null
  templateSetId: string | null
  pageCount: string | null
  paperType: string | null
  bindingType: string | null
  /** 옵션 C: 인쇄 사이즈 직접 지정 (mm). product.allowCustomSize=true 일 때만 적용 */
  width: string | null
  height: string | null
}

const MOBILE_BREAKPOINT = 768
const TABLET_BREAKPOINT = 1024

/**
 * EditorView - Main canvas editor view
 * Handles canvas initialization, use case detection, and layout
 *
 * 초기화 흐름:
 * 1. 마운트 시: 캔버스 초기화 + 콘텐츠 로드 (단일 useEffect)
 * 2. 파라미터 변경 시: 콘텐츠만 재로드 (별도 useEffect)
 */
export default function EditorView() {
  const [searchParams] = useSearchParams()
  const canvasContainerRef = useRef<HTMLDivElement>(null)
  const isFirstRenderRef = useRef(true)
  const isInitializedRef = useRef(false)
  const [screenMode, setScreenMode] = useState<ScreenMode>('desktop')
  const [isLoading, setIsLoading] = useState(false)
  const [loadingMessage, setLoadingMessage] = useState('')

  // 페이지 네비게이션 위치 — 'right' (우측 패널) | 'bottom' (하단 패널)
  const navPosition = useResolvedPageNavPosition()

  // Query parameters — camelCase + snake_case 양쪽 수용.
  // 외부 사이트(특히 PHP)에서 snake_case 로 보내도 그대로 동작.
  const productId = getParamCompat(searchParams, 'productId')
  const contentId = getParamCompat(searchParams, 'contentId')
  const contentType = getParamCompat(searchParams, 'contentType')
  const editMode = getParamCompat(searchParams, 'editMode')
  const token = getParamCompat(searchParams, 'token')
  const size = getParamCompat(searchParams, 'size')
  const templateSetId = getParamCompat(searchParams, 'templateSetId')
  const pageCount = getParamCompat(searchParams, 'pageCount')
  const paperType = getParamCompat(searchParams, 'paperType')
  const bindingType = getParamCompat(searchParams, 'bindingType')
  // 옵션 C: 외부 쇼핑몰의 동적 사이즈 override (mm 단위)
  // product.allowCustomSize=true 일 때만 적용. 둘 다 있어야 적용 (한쪽만이면 무시).
  const width = getParamCompat(searchParams, 'width')
  const height = getParamCompat(searchParams, 'height')
  /**
   * Admin 전용 — 템플릿셋 자체를 디자인하는 모드.
   * Admin "템플릿셋 수정" 버튼이 `?templateSetId=...&adminEdit=templateSet&token=<admin_jwt>` 로 진입.
   * 이 모드에서 저장 시 각 페이지 fabric canvas → 해당 templates.canvas_data 로 PATCH 처리.
   * 고객(외부 쇼핑몰) 흐름은 이 파라미터를 보내지 않으므로 무관.
   */
  const adminEdit = getParamCompat(searchParams, 'adminEdit')
  const isAdminTemplateSetEdit = adminEdit === 'templateSet' && !!templateSetId

  // Stores
  const { setToken, initializeFromStorage } = useAuthStore()
  const isCustomer = useIsCustomer()
  const isAdmin = useIsAdmin()
  const {
    ready,
    showSidePanel,
    setShowSidePanel,
    setReady,
    startInitialization,
    cancelInitialization,
    updateObjects,
    isSpreadMode,
    currentMenu,
    tapMenu,
  } = useAppStore()
  const { getUseCaseFromParams } = useSettingsStore()
  const hasCoverSlot = useSettingsStore((s) => s.hasCoverSlot)
  const usePageStrip = isSpreadMode || !hasCoverSlot
  const showRuler = useUiPrefStore((s) => s.showRuler)

  // editMode 는 URL 파라미터만으로 부여하지 않는다.
  // setupEmptyEditor 가 항상 editMode=false 로 리셋하므로, 관리자 진입
  // (adminEdit=templateSet 또는 ?editMode= 단독 요청)은 checkAuth 로 me.role 이
  // ADMIN/SUPER_ADMIN 임이 확인된 뒤 여기서만 켠다. 고객(embed/외부 쇼핑몰)은
  // role 검증을 통과할 수 없어 관리자 토글·applyObjectPermissions 무력화가 차단된다.
  const storeEditMode = useSettingsStore((s) => s.currentSettings.editMode)
  // 고객 시점 미리보기 중에는 editMode 자동 승격을 억제(미리보기가 즉시 되돌아가는 것 방지)
  const customerPreview = useSettingsStore((s) => s.customerPreview)
  const editModeRequested = isAdminTemplateSetEdit || (!!editMode && !contentId && !productId)
  useEffect(() => {
    if (customerPreview) return
    if (editModeRequested && isAdmin && !storeEditMode && !isLoading) {
      useSettingsStore.getState().updateSettings({ editMode: true })
      // LockPlugin role 은 createCanvas 시점 editMode 스냅샷('user')이라 함께 승격.
      for (const ed of useAppStore.getState().allEditors) {
        ;(ed?.getPlugin?.('LockPlugin') as { setUserRole?: (r: string) => void } | undefined)
          ?.setUserRole?.('admin')
      }
    }
  }, [editModeRequested, isAdmin, storeEditMode, isLoading, customerPreview])

  // Editor contents hook
  const {
    loadEmptyEditor,
    loadContentEditor,
    loadProductBasedEditor,
    loadGeneralEditor,
    loadTemplateSetEditor,
  } = useEditorContents()

  // Product API function ref
  const fetchProductRef = useRef<((productId: string) => Promise<any>) | null>(null)

  // ============================================================
  // 초기화 함수를 useRef로 관리 (최신 상태/함수 참조 보장)
  // ============================================================

  /**
   * 콘텐츠 로드 함수 (useRef로 관리)
   * - 캔버스가 초기화된 후 호출
   * - 파라미터 변경 시에도 호출
   */
  const loadContentRef = useRef<((params: QueryParams) => Promise<void>) | null>(null)

  // 매 렌더링마다 최신 함수를 ref에 저장
  loadContentRef.current = async (params: QueryParams) => {
    const { productId, contentId, contentType, editMode, size, templateSetId, pageCount, paperType, bindingType, width, height } = params

    // 캔버스 유효성 검사
    const currentCanvas = useAppStore.getState().canvas
    if (!currentCanvas || !currentCanvas.getContext()) {
      console.warn('[EditorView] Canvas is not available, skipping content load')
      return
    }

    // 디폴트 진입(URL 파라미터가 templateSetId/productId/contentId/editMode 모두 없음) 시
    // 샘플 8×8 inch 책 템플릿셋(표지+24p)으로 자동 라우팅. 환경변수 override 가능.
    // 기존 빈 100×100mm 캔버스 디폴트 → 표지부터 순서대로 편집 가능한 샘플 책으로 변경.
    let effectiveTemplateSetId = templateSetId
    if (
      !effectiveTemplateSetId &&
      !productId &&
      !contentId &&
      !editMode
    ) {
      const fallbackId = getDefaultTemplateSetId()
      if (fallbackId) {
        console.log('[EditorView] No params provided — loading default sample template set:', fallbackId)
        effectiveTemplateSetId = fallbackId
      }
    }

    // templateSetId가 있으면 template-set 모드로 처리
    if (effectiveTemplateSetId) {
      console.log('[EditorView] Handling template set editor')
      setIsLoading(true)
      setLoadingMessage('템플릿셋을 불러오는 중...')

      try {
        await loadTemplateSetEditor({
          templateSetId: effectiveTemplateSetId,
          pageCount: pageCount ? parseInt(pageCount, 10) : undefined,
          paperType: paperType || undefined,
          bindingType: bindingType || undefined,
        })
      } catch (error) {
        console.error('[EditorView] Template set load error:', error)
      } finally {
        setIsLoading(false)
        setLoadingMessage('')
      }
      return
    }

    const queryParams: Record<string, unknown> = {
      productId,
      contentId,
      contentType,
      editMode,
      size,
    }

    const useCase = getUseCaseFromParams(queryParams)
    console.log(`[EditorView] Loading content for use case: ${useCase}`)

    try {
      switch (useCase) {
        case 'empty':
          console.log('[EditorView] Handling empty editor')
          await loadEmptyEditor({
            name: '새로운 작업',
            size: { width: 100, height: 100, cutSize: 5, safeSize: 5 },
            unit: 'mm',
          })
          break

        case 'content-edit':
          console.log('[EditorView] Handling content editor')
          if (!contentType || isCustomer) {
            console.error('권한이 없습니다.')
            return
          }
          await loadContentEditor({
            contentId: contentId!,
            contentType: contentType,
          })
          break

        case 'product-based':
          console.log('[EditorView] Handling product editor')
          if (!productId) return

          setIsLoading(true)
          setLoadingMessage('상품 정보를 불러오는 중...')

          try {
            // REST API로 상품 정보 조회
            const result = await productsApi.getProduct(productId)

            if (!result.success || !result.data) {
              console.error('[EditorView] Product API error:', result.error?.message)
              throw new Error(result.error?.message || '상품을 찾을 수 없습니다.')
            }

            const product = result.data
            console.log('[EditorView] Product loaded:', product.title)

            // 옵션 C: 상품이 customSize 를 허용하고 width/height 가 둘 다 전달되면 override
            // 정수/실수 모두 허용. 비합리한 값(<=0, NaN, 너무 큰 값)은 무시.
            const customWidthMm = Number(width)
            const customHeightMm = Number(height)
            const productAllowsCustomSize = (product as { allowCustomSize?: boolean })?.allowCustomSize === true
            const isValidCustomSize =
              productAllowsCustomSize &&
              Number.isFinite(customWidthMm) && customWidthMm > 0 && customWidthMm <= 2000 &&
              Number.isFinite(customHeightMm) && customHeightMm > 0 && customHeightMm <= 2000
            if (width != null && height != null && !isValidCustomSize) {
              console.warn('[EditorView] custom size ignored — product.allowCustomSize=false 또는 값 검증 실패', {
                productAllowsCustomSize,
                width,
                height,
              })
            }

            await loadProductBasedEditor({

              product: product as any,
              sizeno: Number(size ?? 0),
              customSize: isValidCustomSize ? { width: customWidthMm, height: customHeightMm } : undefined,
            })
          } finally {
            setIsLoading(false)
            setLoadingMessage('')
          }
          break

        case 'general':
        default:
          console.log('[EditorView] Handling general editor')
          await loadGeneralEditor({
            name: '일반 작업',
            size: { width: 100, height: 100, cutSize: 5, safeSize: 5 },
          })
          break
      }
    } catch (error) {
      console.error('[EditorView] Error loading content:', error)
    }
  }

  // Screen resize handler
  const handleResize = useCallback(() => {
    const width = window.innerWidth
    if (width < MOBILE_BREAKPOINT) {
      setScreenMode('mobile')
    } else if (width < TABLET_BREAKPOINT) {
      setScreenMode('tablet')
    } else {
      setScreenMode('desktop')
    }
  }, [])

  // Initialize auth
  useEffect(() => {
    initializeFromStorage()
    if (token) {
      setToken(token)
    }
  }, [token, setToken, initializeFromStorage])

  // Handle window resize
  useEffect(() => {
    handleResize()
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [handleResize])

  // OpenCV warmup 은 여기서 하지 않는다 — 메뉴 클릭을 차단한다
  // (warmup 함수는 canvas-core 가 export 한다)

  // ============================================================
  // 마운트 시 캔버스 초기화 + 콘텐츠 로드 (단일 useEffect)
  // ============================================================
  useEffect(() => {
    // 컨테이너가 없으면 스킵
    if (!canvasContainerRef.current) return

    // 이미 초기화되었으면 스킵 (Strict Mode 이중 마운트 대응)
    if (useAppStore.getState().ready) {
      console.log('[EditorView] Already initialized, skipping')
      return
    }

    // 마운트 상태 추적
    let isMounted = true

    const initializeEditor = async () => {
      try {
        setIsLoading(true)
        setLoadingMessage('에디터를 초기화하는 중...')

        // 0. 기존 캔버스 정리 (React Strict Mode 이중 마운트 대응)
        const container = document.getElementById('canvas-containers')
        if (container) {
          container.innerHTML = ''
        }
        // 스토어 상태도 초기화
        useAppStore.getState().reset()

        // 초기화 세션 시작 - 고유 ID 생성 (React Strict Mode 대응)
        const initId = startInitialization()

        // 1. 캔버스 초기화 (initId 전달)
        const fabricCanvas = await createCanvas({}, canvasContainerRef.current!, initId)

        // cleanup 후에는 초기화 중단
        if (!isMounted) {
          safeDisposeCanvas(fabricCanvas)
          return
        }

        // 캔버스 크기 조정
        const containerWidth = canvasContainerRef.current?.clientWidth || 800
        const containerHeight = canvasContainerRef.current?.clientHeight || 600
        fabricCanvas.setDimensions({
          width: containerWidth,
          height: containerHeight,
        })

        // 스토어에서 editor 가져오기
        const appStore = useAppStore.getState()
        const newEditor = appStore.editor

        // 이벤트 리스너 등록
        fabricCanvas.on('selection:created', () => updateObjects())
        fabricCanvas.on('selection:updated', () => updateObjects())
        fabricCanvas.on('selection:cleared', () => updateObjects())
        fabricCanvas.on('object:added', () => updateObjects())
        fabricCanvas.on('object:removed', () => updateObjects())
        fabricCanvas.on('object:modified', () => updateObjects())

        // Long task 이벤트 리스너
        if (newEditor) {
          newEditor.on('longTask:start', (options: { message: string }) => {
            setIsLoading(true)
            setLoadingMessage(options.message)
          })

          newEditor.on('longTask:end', () => {
            setIsLoading(false)
            setLoadingMessage('')
          })
        }

        // cleanup 체크
        if (!isMounted) {
          safeDisposeCanvas(fabricCanvas)
          return
        }

        // 2. 콘텐츠 로드 (캔버스 초기화 직후)
        const params: QueryParams = {
          productId,
          contentId,
          contentType,
          editMode,
          size,
          templateSetId,
          pageCount,
          paperType,
          bindingType,
          width,
          height,
        }

        await loadContentRef.current?.(params)

        // cleanup 체크
        if (!isMounted) return

        // 3. 초기화 완료
        setReady(true)
        isInitializedRef.current = true

        console.log('[EditorView] Editor initialized and content loaded successfully')
      } catch (error) {
        if (error instanceof CanvasInitCancelledError) {
          // StrictMode 이중 마운트/라우트 전환으로 교체된 초기화 — 정상 중단
          console.log('[EditorView] Init superseded — cancelled cleanly')
          return
        }
        console.error('[EditorView] Failed to initialize editor:', error)
      } finally {
        if (isMounted) {
          setIsLoading(false)
          setLoadingMessage('')
        }
      }
    }

    initializeEditor()

    // Cleanup
    return () => {
      isMounted = false

      // 먼저 초기화 세션을 취소하여 진행 중인 비동기 init() 차단
      cancelInitialization()

      const { allCanvas: canvases, allEditors: editors, reset } = useAppStore.getState()

      // 캔버스 정리
      canvases.forEach((cvs) => {
        try {
          if (!cvs) return
          cvs.off()
          cvs.disposed = true
          cvs.dispose()
        } catch (e) {
          if (!(e instanceof TypeError && String(e).includes('clearRect'))) {
            console.error('Canvas dispose error:', e)
          }
        }
      })

      // 에디터 정리
      editors.forEach((ed) => {
        try {
          ed?.dispose()
        } catch (e) {
          console.error('Editor dispose error:', e)
        }
      })

      // DOM 정리
      const container = document.getElementById('canvas-containers')
      if (container) {
        container.innerHTML = ''
      }

      // 스토어 리셋
      reset()
      isInitializedRef.current = false

      console.log('[EditorView] Editor cleanup completed')
    }
    // 의존성 배열 비움 - 마운트 시 1회만 실행
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ============================================================
  // 파라미터 변경 시 콘텐츠 재로드 (마운트 이후에만)
  // ============================================================
  useEffect(() => {
    // 첫 렌더링은 스킵 (마운트 useEffect에서 처리)
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false
      return
    }

    // 초기화가 완료되지 않았으면 스킵
    if (!isInitializedRef.current || !ready) {
      return
    }

    console.log('[EditorView] Parameters changed, reloading content')

    const params: QueryParams = {
      productId,
      contentId,
      contentType,
      editMode,
      size,
      templateSetId,
      pageCount,
      paperType,
      bindingType,
      width,
      height,
    }

    // ref를 통해 최신 함수 호출
    loadContentRef.current?.(params)
  }, [productId, contentId, contentType, editMode, size, templateSetId, pageCount, paperType, bindingType, width, height, ready])

  // Spread 모드 신규 객체 region 메타 자동 부여
  useSpreadAutoAnchor(ready)
  // 책등 폭 변경 후 캔버스 밖 객체 toast
  useSpreadOutOfBoundsToast(ready)
  // 재단선(트림박스) 이탈 객체 경고 toast (화면 가이드 — 일반/스프레드 공통)
  useObjectOutOfTrimToast(ready)
  // 재단/안전영역 침범 실시간 경고 toast (SafeZoneWarningPlugin 이벤트 브리지)
  useSafeZoneWarningToast(ready)
  // 배치 이미지 유효 DPI(<150) 실시간 경고 toast (ImageDpiWarningPlugin 이벤트 브리지)
  useImageLowDpiToast(ready)
  // 미등록 폰트 → 기본 폰트 대체 안내 toast (FontPlugin fontSubstituted 이벤트 브리지, embed 와 대칭)
  useFontSubstitutionToast(ready)
  // 무선 얇은 책등(3mm 미만) 텍스트 배치 경고 toast
  useSpineNarrowTextWarningToast(ready)
  // 캔버스 측 다크 모드 동기화 — 룰러 + 객체 선택 핸들
  useCanvasThemeSync(ready)
  // 5초마다 캔버스를 localStorage 에 백업 — iOS Safari WebContent 크래시 후 reload 시
  // 사용자 작업 회복용. sessionKey 는 contentId/templateSetId/'session-default' 우선순위.
  useCanvasLocalBackup(contentId || templateSetId || (productId ? `product-${productId}` : 'default'), ready)

  // 룰러 표시 토글 — useUiPrefStore.showRuler 변화에 반응해 모든 캔버스의 RulerPlugin enable/disable
  useEffect(() => {
    if (!ready) return
    const editors = useAppStore.getState().allEditors
    editors.forEach((ed) => {
      if (!ed) return
      try {
        const ruler = ed.getPlugin<RulerPlugin>('RulerPlugin')
        if (!ruler) return
        if (showRuler) {
          ruler.enable()
        } else {
          ruler.rulerDisable()
        }
      } catch (e) {
        console.warn('[EditorView] ruler toggle error:', e)
      }
    })
  }, [showRuler, ready])

  // 컨테이너 크기 변화 감지 → 모든 캔버스 dim 동기화 + 워크스페이스 재센터링.
  // 로직을 useCanvasContainerSizeSync 훅으로 무변경 추출 —
  // /template·/embed 와 공유 (iOS Safari 3중 방어 가드 포함).
  useCanvasContainerSizeSync(ready, canvasContainerRef)

  // 스냅 설정(useUiPrefStore) → 플러그인 setter 배선(전 에디터). embed/Template 과 동형.
  useSnapSettingsSync(ready)

  // Toggle side panel
  const toggleSidePanel = () => {
    setShowSidePanel(!showSidePanel)
  }

  // Loading state handler for EditorHeader
  const handleLoadingChange = useCallback((loading: boolean, message?: string) => {
    setIsLoading(loading)
    setLoadingMessage(message || '')
  }, [])

  // 드래그 앤 드롭 이미지 업로드
  const [dragActive, setDragActive] = useState(false)
  const uploadFile = useImageStore((s) => s.uploadFile)
  const dragCounterRef = useRef(0)

  const handleDragOver = useCallback((e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
    }
  }, [])

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault()
      dragCounterRef.current += 1
      setDragActive(true)
    }
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1)
    if (dragCounterRef.current === 0) setDragActive(false)
  }, [])

  const handleDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault()
      dragCounterRef.current = 0
      setDragActive(false)
      const files = Array.from(e.dataTransfer.files || [])
      // HEIC 는 OS·브라우저에 따라 type 이 비어 있어 확장자로도 받는다(업로드 때 JPG 로 바뀜)
      const imageFiles = files.filter((f) => f.type.startsWith('image/') || looksLikeHeic(f))
      if (imageFiles.length === 0) {
        if (files.length > 0) showToast('이미지 파일만 지원됩니다.', 'warning', 3000)
        return
      }
      const cv = useAppStore.getState().canvas
      if (!cv) {
        showToast('캔버스가 준비되지 않았습니다.', 'error', 3000)
        return
      }
      // 여러 파일 순차 업로드 + cascade 오프셋(겹쳐 쌓이지 않도록 i*20px씩 어긋나게)
      const CASCADE_STEP = 20
      let successCount = 0
      let failCount = 0
      for (let i = 0; i < imageFiles.length; i++) {
        const file = imageFiles[i]
        try {
          const obj = await uploadFile(cv, file)
          if (obj) {
            if (i > 0) {
              const off = i * CASCADE_STEP
              obj.set({ left: (obj.left ?? 0) + off, top: (obj.top ?? 0) + off })
              obj.setCoords?.()
            }
            successCount++
          } else {
            failCount++
          }
        } catch (err) {
          console.warn('[EditorView] multi-drop upload failed:', file.name, err)
          failCount++
        }
      }
      cv.requestRenderAll?.()
      if (successCount > 0 && failCount === 0) {
        showToast(
          imageFiles.length === 1
            ? `이미지 추가됨: ${imageFiles[0].name}`
            : `이미지 ${successCount}개 추가됨`,
          'success',
          2500
        )
      } else if (successCount > 0) {
        showToast(`이미지 ${successCount}개 추가 / ${failCount}개 실패`, 'warning', 4000)
      } else {
        showToast(
          imageFiles.length === 1
            ? `이미지 추가 실패: ${imageFiles[0].name}`
            : `이미지 ${imageFiles.length}개 모두 실패`,
          'error',
          3000
        )
      }
    },
    [uploadFile]
  )

  return (
    <div id="editor" className="flex flex-col h-full w-full absolute">
      {/* Top Navigation Bar */}
      <EditorHeader
        screenMode={screenMode}
        onLoadingChange={handleLoadingChange}
        isAdminTemplateSetEdit={isAdminTemplateSetEdit}
        /* 헤더 Layers 버튼과 연결 — EditorView 에도 레이어 패널 진입점 */
        onToggleSidePanel={toggleSidePanel}
      />

      {/* 인쇄 워크플로우 v1 — 면지/PDF첨부/레더커버 floating controls.
          캔버스/페이지 로직과 분리된 우측 상단 floating UI. */}
      {!isAdminTemplateSetEdit && templateSetId && (
        <EditorWorkflowControls
          templateSetId={templateSetId}
          /* 우측 세로 페이지 네비(150px) 위에 겹치지 않게 비켜 놓는다 */
          offsetRight={navPosition === 'right' ? 166 : 16}
        />
      )}

      {/* Admin "템플릿셋 수정" 모드 안내 배너 — 일반 사용자/PHP 흐름과 시각적 구분.
          저장 동작 + 자동저장 비활성 + 영향 범위까지 한눈에 안내. */}
      {isAdminTemplateSetEdit && (
        <div
          role="alert"
          className="px-4 py-2 bg-amber-50 dark:bg-amber-900/20 border-b border-amber-200 dark:border-amber-700/50 text-[12.5px] leading-snug text-amber-900 dark:text-amber-200 flex flex-wrap items-center gap-x-3 gap-y-1"
        >
          <span aria-hidden className="font-semibold whitespace-nowrap">⚠ 관리자 모드 — 템플릿셋 수정</span>
          <span className="opacity-90">
            저장 시 각 페이지 캔버스가 해당
            <code className="mx-1 px-1 rounded bg-amber-100 dark:bg-amber-800/40 font-mono text-[11px]">templates.canvas_data</code>
            로 PATCH 됩니다. 갱신 후 같은 templateSetId 로 진입하는 모든 사용자에게 새 디자인이 보입니다.
          </span>
          <span className="text-amber-700/80 dark:text-amber-300/80 whitespace-nowrap">
            <span className="font-semibold">저장</span>: 창 유지 ·
            <span className="font-semibold ml-1">저장 후 닫기</span>: 저장+종료 ·
            <span className="font-semibold ml-1">⌘S</span>: 저장 단축키 · 자동저장 없음 (수동)
          </span>
        </div>
      )}

      {/* CoverFocusBar — 활성 페이지가 표지 그룹일 때만 표시 */}
      {!isSpreadMode && <CoverFocusBar />}

      {/* Main Layout */}
      <div className={`flex-1 flex ${screenMode !== 'desktop' ? 'flex-col' : 'flex-row'} relative overflow-hidden`}>
        {/* Tool Sidebar - horizontal in tablet/mobile mode */}
        <ToolBar horizontal={screenMode !== 'desktop'} />

        {/* Content area - flex-col로 캔버스 영역 + 하단 패널 배치 */}
        <div className="flex-1 flex flex-col relative overflow-hidden">
          {/* Upper row: sidebar + canvas + (옵션) 우측 페이지 네비 */}
          <div className="flex-1 flex flex-row relative overflow-hidden">
            {/* Feature Sidebar
                - mobile: 오버레이 (캔버스 위로) + 백드롭
                - tablet/desktop: 기존 inline 배치 */}
            {screenMode !== 'desktop' && currentMenu && (
              <div
                className="fixed inset-0 z-[105] bg-black/40 backdrop-blur-[1px]"
                onClick={() => tapMenu(null)}
                aria-hidden="true"
              />
            )}
            <FeatureSidebar mobileOverlay={screenMode !== 'desktop'} />
            {ready && <ControlBar mobileOverlay={screenMode !== 'desktop'} />}

            {/* Canvas Area — 이미지 드래그 앤 드롭 영역
                NOTE: ControlBar 가 모바일에서 fixed bottom 시트(45vh) 로 떠 있지만,
                이전에 pb-[45vh] 로 main 을 줄이면 selection 마다 ResizeObserver →
                setDimensions → 캔버스 재렌더 → 다시 selection 이벤트의 캐스케이드가
                iOS Safari 메모리 한계와 만나 크래시. 캔버스를 그대로 두고 시트가
                하단을 덮게 하는 편이 안전. 워크스페이스가 가려지면 사용자가 캔버스를
                두 손가락으로 패닝해서 보거나, 미래에 자동 viewport-pan 으로 보정. */}
            <main
              className="flex-1 relative overflow-hidden bg-editor-workspace"
              onDragOver={handleDragOver}
              onDragEnter={handleDragEnter}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              {/* 드래그 활성 시 시각 안내 — 화면 전체 dim + 그린 보더 */}
              {dragActive && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-2 z-[50] rounded-lg border-2 border-dashed border-editor-accent bg-editor-accent/5 flex items-center justify-center"
                >
                  <div className="px-4 py-2 rounded-md bg-editor-panel border border-editor-border shadow-sm text-sm text-editor-text">
                    이미지를 놓으면 캔버스에 추가됩니다
                  </div>
                </div>
              )}

              {/* 빈 캔버스 안내 (사용자 객체 없을 때) */}
              <EmptyCanvasHint />

              {/* 선택 객체 플로팅 액션 바 — 플래그 게이팅은 컴포넌트 내부 */}
              {ready && <ObjectActionBar />}
              {ready && <LowResReviewBar />}

              {/* 휴대폰·태블릿: 핀치 확대 후 페이지 전체로 되돌리기(데스크톱은 기존 UI 유지) */}
              <FitToScreenButton show={ready && screenMode !== 'desktop'} />
              {/* 템플릿 객체가 옮겨진 페이지에서만: 위치·크기·회전을 템플릿 원본으로 */}
              <RestoreLayoutButton />

              {/* Canvas Container */}
              <div
                id="canvas-wrapper"
                className="h-full w-full overflow-hidden relative"
              >
                {/* Workspace background - id="workspace"는 WorkspacePlugin에서 사용 */}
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
              (usePageStrip ? (
                <SpreadPagePanel orientation="vertical" />
              ) : (
                <BookNavigation orientation="vertical" />
              ))}

            {/* SidePanel 마운트 갭 해소 — import/toggle 배선만 있고
                JSX 렌더가 없어 디자이너 화면에서 레이어 패널이 열 수 없었다(embed:1786 과 동일 패턴). */}
            <SidePanel show={showSidePanel} onClose={() => setShowSidePanel(false)} />
          </div>

          {/* 하단 페이지 네비 (스프레드=가로 SpreadPagePanel / 일반=가로 BookNavigation) */}
          {navPosition === 'bottom' &&
            (usePageStrip ? (
              <SpreadPagePanel orientation="horizontal" />
            ) : (
              <BookNavigation orientation="horizontal" />
            ))}
        </div>
      </div>

      {/* Loading Overlay */}
      {isLoading && (
        <div className="absolute inset-0 z-[200] flex items-center justify-center bg-black/50">
          <div className="bg-white rounded-lg p-6 flex flex-col items-center gap-4">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-editor-accent" />
            <p className="text-editor-text">{loadingMessage || '로딩 중...'}</p>
          </div>
        </div>
      )}
    </div>
  )
}
