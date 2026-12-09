import { useCallback, useMemo } from 'react'
import { useAppStore } from '@/stores/useAppStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useImageStore, prepareMobileUploadFile, currentPhotoPrintPhotoCount } from '@/stores/useImageStore'
import { SelectionType, ImageProcessingPlugin, core, selectFiles } from '@storige/canvas-core'
import { autofillPhotosIntoFrames } from '@/utils/photoPlacement'
import { checkPhotoPrintUploadLimit } from '@/utils/photoPrintUpload'
import { applyAllPhotoPrint } from '@/utils/photoPrintRehydrateAll'
import { photoPrintBatchMessage, runPhotoPrintBatchUpload } from '@/utils/photoPrintBatchUpload'
import { showToast } from '@/stores/useToastStore'
import type { EditorMenuKey } from '@storige/types'
import {
  Upload,
  LayoutTemplate,
  Image,
  Type,
  Shapes,
  PaintBucket,
  Frame,
  QrCode,
  Pencil,
  Scissors,
  Sparkles,
  CalendarDays,
  Printer,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { AppMenu } from '@/types/menu'

// Feature flag for image processing (OpenCV) features
const ENABLE_IMAGE_PROCESSING = import.meta.env.VITE_ENABLE_IMAGE_PROCESSING !== 'false'
// Feature flag for upload menu
const ENABLE_UPLOAD_MENU = import.meta.env.VITE_ENABLE_UPLOAD_MENU !== 'false'
// Feature flag for template menu
const ENABLE_TEMPLATE_MENU = import.meta.env.VITE_ENABLE_TEMPLATE_MENU !== 'false'
// Feature flag for frame menu
const ENABLE_FRAME_MENU = import.meta.env.VITE_ENABLE_FRAME_MENU !== 'false'
// Feature flag for smart code (QR/barcode) menu
const ENABLE_SMART_CODE_MENU = import.meta.env.VITE_ENABLE_SMART_CODE_MENU !== 'false'
// Feature flag for AI panel (recommend + generate)
const ENABLE_AI_PANEL = import.meta.env.VITE_ENABLE_AI_PANEL !== 'false'
// Feature flag for calendar panel (캘린더) — 기본 on. 런타임 게이트는 productProfile kind=calendar.
const ENABLE_CALENDAR = import.meta.env.VITE_ENABLE_CALENDAR !== 'false'
// Feature flag for photo print panel (사진인화) — 기본 on. 런타임 게이트는 productProfile kind=photo-print.
const ENABLE_PHOTO_PRINT = import.meta.env.VITE_ENABLE_PHOTO_PRINT !== 'false'

// Tool definitions - CLIPPING requires ImageProcessingPlugin (OpenCV)
const ALL_MENUS: AppMenu[] = [
  // CLIPPING menu is only shown when image processing is enabled
  ...(ENABLE_IMAGE_PROCESSING ? [{ type: 'CLIPPING' as const, label: '모양컷', icon: Scissors }] : []),
  ...(ENABLE_TEMPLATE_MENU ? [{ type: 'TEMPLATE' as const, label: '템플릿', icon: LayoutTemplate }] : []),
  { type: 'IMAGE', label: '이미지', icon: Image },
  { type: 'TEXT', label: '텍스트', icon: Type },
  { type: 'SHAPE', label: '요소', icon: Shapes },
  { type: 'BACKGROUND', label: '배경', icon: PaintBucket },
  ...(ENABLE_FRAME_MENU ? [{ type: 'FRAME' as const, label: '프레임', icon: Frame }] : []),
  ...(ENABLE_SMART_CODE_MENU ? [{ type: 'SMART_CODE' as const, label: 'QR/바코드', icon: QrCode }] : []),
  // EDIT menu uses ImageProcessingPlugin for some features
  ...(ENABLE_IMAGE_PROCESSING ? [{ type: 'EDIT' as const, label: '편집도구', icon: Pencil }] : []),
  // AI 패널 (추천 + 생성) — 다른 메뉴 끝에 배치
  ...(ENABLE_AI_PANEL ? [{ type: 'AI' as const, label: 'AI', icon: Sparkles }] : []),
  // 캘린더: 캘린더 세트(productProfile kind=calendar)에서만 노출 — 아래 필터의 런타임 게이트
  ...(ENABLE_CALENDAR ? [{ type: 'CALENDAR' as const, label: '달력', icon: CalendarDays }] : []),
  // 사진인화: 사진인화 세트(productProfile kind=photo-print)에서만 노출 — 아래 필터의 런타임 게이트
  ...(ENABLE_PHOTO_PRINT ? [{ type: 'PHOTO_PRINT' as const, label: '사진인화', icon: Printer }] : []),
]

interface ToolBarProps {
  horizontal?: boolean
}

export default function ToolBar({ horizontal = false }: ToolBarProps) {
  const canvas = useAppStore((state) => state.canvas)
  const ready = useAppStore((state) => state.ready)
  const currentMenu = useAppStore((state) => state.currentMenu)
  const tapMenu = useAppStore((state) => state.tapMenu)
  const getPlugin = useAppStore((state) => state.getPlugin)

  const editMode = useSettingsStore((state) => state.currentSettings.editMode)
  // 템플릿셋이 지정한 도구 메뉴 화이트리스트.
  // - null/undefined: 모두 노출 (legacy/기본)
  // - 배열: 그 키만 노출 (빈 배열 → 모든 도구 메뉴 숨김)
  // useEditorContents.loadTemplateSetEditor 가 templateSet.enabledMenus 를 store 에 저장.
  const enabledMenus = useSettingsStore((state) => state.enabledMenus)
  // 캘린더: CALENDAR 메뉴는 productProfile kind=calendar 세트에서만(legacy null 세트는 enabledMenus 와 무관하게 숨김)
  const isCalendarProduct = useSettingsStore((state) => state.productProfile?.kind === 'calendar')
  // 사진인화: PHOTO_PRINT 메뉴는 productProfile kind=photo-print 세트에서만(legacy null 세트는 enabledMenus 와 무관하게 숨김)
  const isPhotoPrintProduct = useSettingsStore((state) => state.productProfile?.kind === 'photo-print')
  const coverMaterialLocked = useSettingsStore((state) => state.coverMaterialLocked)
  const hasCoverSlot = useSettingsStore((state) => state.hasCoverSlot)
  const allCanvas = useAppStore((state) => state.allCanvas)
  const isCoverPage = hasCoverSlot && !!canvas && allCanvas[0] === canvas

  // book/스프레드 상품 판별 — 모양컷(CLIPPING) render() 는 canvas.clear() 로 시작해
  // 이런 상품의 workspace/재단선/안전선을 실제 삭제한다(clearHistory 로 undo 도 불가).
  // enabledMenus 를 지정하지 않은 세트(null=전체 노출)에 대한 코드측 기본 안전선.
  // ⚠️ hasCoverSlot 은 기본값 true 라 판별 신호로 쓰지 않는다(모양컷 단품 오차단).
  const spreadConfig = useSettingsStore((state) => state.spreadConfig)
  const linkedPrintTemplates = useSettingsStore((state) => state.linkedPrintTemplates)
  // ⚠️ linkedPrintTemplates 는 book 여부가 아니라 'templateSet 로드 여부' 신호다
  //    (loadTemplateSetEditor 가 단일모드 포함 모든 세트에서 채움) — spread 템플릿 존재로 좁힌다.
  const isSpreadProduct =
    allCanvas.length > 1 ||
    spreadConfig != null ||
    linkedPrintTemplates.some((t) => t.type === 'spread' || t.spreadConfig != null)

  const upload = useImageStore((state) => state.upload)
  const uploadSimple = useImageStore((state) => state.uploadSimple)

  // 사진인화 툴바 업로드 — 진행 중 재진입은 store 의 uploading 플래그로 막는다
  const uploadPhotoPrintBatch = useCallback(async () => {
    const imagePlugin = getPlugin<ImageProcessingPlugin>('ImageProcessingPlugin')
    if (!imagePlugin) {
      showToast('이미지 처리 플러그인을 찾을 수 없습니다.', 'error')
      return
    }
    const store = useImageStore.getState()
    if (store.uploading) return
    useImageStore.setState({ uploading: true })
    try {
      const result = await runPhotoPrintBatchUpload({
        selectFiles: async () => Array.from((await selectFiles({ accept: 'image/*', multiple: true })) ?? []),
        checkLimit: (files) => checkPhotoPrintUploadLimit(files, currentPhotoPrintPhotoCount()),
        prepareFile: (file) => prepareMobileUploadFile(file),
        register: (file) => useImageStore.getState().registerUploadedPhoto(file),
        autofill: async (photos) => {
          const allCanvas = useAppStore.getState().allCanvas
          const canvases = allCanvas.length > 0 ? allCanvas : canvas ? [canvas] : []
          const fillImageIntoFrame = useImageStore.getState().fillImageIntoFrame
          const r = await autofillPhotosIntoFrames(canvases, photos, {
            mode: 'date',
            // 사진인화 틀은 모두 같은 판형 — 페이지 순서 그대로 채운다
            aspectMatch: false,
            fillFrame: (cv, fore, frame, plugin) => fillImageIntoFrame(cv, fore, frame, plugin as ImageProcessingPlugin),
            loadImage: (url) => core.imageFromURL(url, { crossOrigin: 'anonymous' }),
            imagePlugin,
          })
          if (r.filledCount > 0) await applyAllPhotoPrint()
          return r
        },
      })
      if (!result) return
      canvas?.requestRenderAll()
      const { text, level } = photoPrintBatchMessage(result)
      showToast(text, level, 5000)
    } catch (error) {
      console.error('[ToolBar] 사진인화 업로드 실패:', error)
      showToast('사진을 올리지 못했습니다. 잠시 후 다시 시도해 주세요.', 'error')
    } finally {
      useImageStore.setState({ uploading: false })
    }
  }, [canvas, getPlugin])

  // Build menu list based on editMode and appMenu settings
  const menus = useMemo(() => {
    const uploadMenu: AppMenu = {
      type: 'upload',
      label: '업로드',
      icon: Upload,
      onTap: async () => {
        if (!ready || !canvas) return

        try {
          // 사진인화 세트: 여러 장 선택 → storage 등록 → 빈 사진틀을 페이지 순서대로 채움
          // (낱개 이미지로 올리면 틀과 이어지지 않아 sourcePhotoId 가 비고 cover 맞춤도 안 된다)
          if (isPhotoPrintProduct) {
            await uploadPhotoPrintBatch()
            return
          }
          if (ENABLE_IMAGE_PROCESSING) {
            // 이미지 처리 기능이 활성화된 경우 ImageProcessingPlugin 사용
            const imagePlugin = getPlugin<ImageProcessingPlugin>('ImageProcessingPlugin')
            if (!imagePlugin) {
              console.warn('ImageProcessingPlugin not available, falling back to simple upload')
              await uploadSimple(canvas, 'image/*')
              return
            }
            await upload(
              canvas,
              imagePlugin,
              SelectionType.image,
              'image/*,.ai,.eps,.pdf,application/pdf,application/postscript,application/illustrator'
            )
          } else {
            // 이미지 처리 기능 비활성화 - 간단한 업로드 사용
            await uploadSimple(canvas, 'image/*')
          }
        } catch (error) {
          console.error('UploadSimple error:', error)
        }
      },
    }

    // 화이트리스트 helper: enabledMenus null = 모두 노출
    const isAllowed = (key: EditorMenuKey | string): boolean => {
      if (enabledMenus == null) return true
      return (enabledMenus as string[]).includes(key)
    }

    // edit mode (admin 편집 미리보기) 에서는 화이트리스트 무시하고 전체 노출.
    // 일반 사용자에게는 enabledMenus 적용.
    // 페브릭 표지(소재 잠금)는 표지 페이지에서만 배경 메뉴를 숨긴다.
    // CALENDAR 는 editMode(관리자 템플릿 제작 — 그리드 배치 도구) 또는 캘린더 세트에서만 노출.
    // legacy 고객 세트(프로파일 null·비 editMode)에는 여전히 숨긴다.
    // 캘린더 세트에서는 enabledMenus 화이트리스트를 존중한다(배열에 'CALENDAR' 없으면 숨김, null 이면 노출).
    const availableMenus = editMode
      ? ALL_MENUS // 관리자 editMode 는 전부 노출 — CALENDAR 도 포함(템플릿에 날짜 그리드를 배치하는 저작 도구 — 의도된 예외)
      : ALL_MENUS.filter((m) => {
          if (m.type === 'CALENDAR' && !isCalendarProduct) return false
          // 사진인화: 사진인화 세트에서만, enabledMenus 화이트리스트는 아래 isAllowed 가 그대로 존중
          if (m.type === 'PHOTO_PRINT' && !isPhotoPrintProduct) return false
          if (!isAllowed(m.type)) return false
          if (coverMaterialLocked && isCoverPage && m.type === 'BACKGROUND') return false
          // book/스프레드 상품에서는 모양컷 숨김 — 파괴적 캔버스 재구성 도구라 비호환.
          // enabledMenus 미지정(null=전체 노출) 세트에 대한 기본 안전선이며, admin 이
          // 화이트리스트로 CLIPPING 을 명시적으로 켠 세트는 게이트를 우회한다(운영 복구 수단).
          // (editMode 는 admin 미리보기라 전체 노출 유지 — AppClipping 내부 가드가 2차 방어.)
          if (enabledMenus == null && isSpreadProduct && m.type === 'CLIPPING') return false
          return true
        })

    // 업로드 메뉴는 빌드 플래그 + 화이트리스트 모두 통과해야 노출.
    const showUpload = ENABLE_UPLOAD_MENU && (editMode || isAllowed('UPLOAD'))

    // 사진인화 세트: 주 작업 패널(PHOTO_PRINT)을 맨 앞으로 — 메뉴 맨 끝이라 좁은 창에서 화면 밖으로 밀렸다
    const orderedMenus = isPhotoPrintProduct && !editMode
      ? [...availableMenus.filter((m) => m.type === 'PHOTO_PRINT'), ...availableMenus.filter((m) => m.type !== 'PHOTO_PRINT')]
      : availableMenus

    return [...(showUpload ? [uploadMenu] : []), ...orderedMenus]
  }, [editMode, enabledMenus, isCalendarProduct, isPhotoPrintProduct, ready, canvas, getPlugin, upload, uploadSimple, uploadPhotoPrintBatch, coverMaterialLocked, isCoverPage, isSpreadProduct])

  const handleMenuClick = (menu: AppMenu) => {
    if (menu.onTap) {
      menu.onTap()
    } else {
      tapMenu(currentMenu?.type === menu.type ? null : menu)
    }
  }

  return (
    <div
      className={cn(
        'toolbar bg-editor-panel border-editor-border flex gap-1 z-[101]',
        horizontal
          ? 'flex-row h-auto max-w-full overflow-x-auto border-t px-2 scrollbar-hide'
          : 'flex-col overflow-y-auto max-h-full border-r py-2 min-w-[72px] items-center gap-3'
      )}
    >
      {menus.map((menu) => {
        const Icon = menu.icon
        const isSelected = currentMenu?.type === menu.type

        return (
          <button
            key={menu.type}
            className={cn(
              'menu-item relative flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors shrink-0',
              // 터치 디바이스(pointer:coarse) 에서는 Apple HIG 44pt / Material 48dp 충족
              horizontal
                ? 'h-11 w-11 min-w-[44px] [@media(pointer:coarse)]:h-12 [@media(pointer:coarse)]:w-12 [@media(pointer:coarse)]:min-w-[48px]'
                : 'h-14 w-14',
              isSelected
                ? 'bg-editor-accent/10 text-editor-accent'
                : 'text-editor-text-muted hover:bg-editor-hover hover:text-editor-text'
            )}
            onClick={() => handleMenuClick(menu)}
            title={menu.label}
          >
            {/* 선택 시 좌측 그린 바 인디케이터 */}
            {!horizontal && isSelected && (
              <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-8 bg-editor-accent rounded-r" />
            )}
            {Icon && <Icon className={cn(horizontal ? 'h-5 w-5' : 'h-6 w-6')} />}
            {!horizontal && (
              <span className="menu-text text-[11px] font-medium">{menu.label}</span>
            )}
          </button>
        )
      })}

      {/* Edit mode indicator */}
      {editMode && (
        <div className="fixed bottom-3 m-auto bg-white pt-3">
          <span className="px-2 py-1 text-xs font-bold text-editor-accent bg-editor-accent/10 rounded">
            편집모드
          </span>
        </div>
      )}
    </div>
  )
}
