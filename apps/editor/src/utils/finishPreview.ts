/**
 * 「완료 전 미리보기」— 고객이 편집완료를 누르면 완료 처리(저장·editor.complete) 전에 편집한 모든 페이지를
 * 한 화면에 보여 주고 「이대로 완료」/「수정하러 돌아가기」를 고르게 한다.
 *
 * - 호스트 계약은 바뀌지 않는다: 「돌아가기」는 아무 이벤트도 보내지 않고, 「이대로 완료」 뒤의 흐름
 *   (저장 → editor.complete)은 종전 그대로다. 미리보기는 그 앞 단계다.
 * - 관리자(editMode)·비활성 플래그(VITE_ENABLE_FINISH_PREVIEW=false)는 바로 통과.
 * - 페이지 이미지는 하단 페이지 썸네일과 같은 방식(판형 영역만 PNG toDataURL)으로, 휴대폰 메모리를 고려해
 *   작은 이미지를 한 장씩 만든다. JPEG 는 판형 밖 투명 영역이 검게 칠해져 쓰지 않는다.
 * - 쪽 이름은 하단 페이지 이동 막대와 같은 규칙(buildPageMeta + 캘린더·사진인화 라벨).
 */
import type { fabric } from 'fabric'
import { useAppStore } from '@/stores/useAppStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useFinishPreviewStore, type FinishPreviewPage, type FinishPreviewLowRes } from '@/stores/useFinishPreviewStore'
import { useEditorStore } from '@/stores/useEditorStore'
import { useCalendarStore } from '@/stores/useCalendarStore'
import { buildPageMeta } from '@/components/PageNavigation/BookNavigation'
import { makeCalendarLabelResolver, makePhotoLabelResolver } from '@/utils/productProfile'
import { collectLowResPhotos } from '@/utils/lowResPhotos'

const ENABLED = import.meta.env.VITE_ENABLE_FINISH_PREVIEW !== 'false'

/** 미리보기 카드 이미지 목표 폭(px) — 휴대폰 2열·데스크톱 4열에서 선명한 정도 */
export const PREVIEW_TARGET_WIDTH = 360

type CanvasLike = Pick<fabric.Canvas, 'getObjects' | 'toDataURL'>

/** 페이지 한 장을 판형 영역만 작은 PNG 로. 실패하면 url null */
export function capturePreviewPage(canvas: CanvasLike, label: string): FinishPreviewPage {
  try {
    const ws = canvas.getObjects().find((o) => (o as { id?: string }).id === 'workspace')
    const rect = ws?.getBoundingRect()
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return { url: canvas.toDataURL({ format: 'png', multiplier: 0.3 }), label, aspect: null }
    }
    const url = canvas.toDataURL({
      format: 'png',
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      multiplier: Math.min(1, PREVIEW_TARGET_WIDTH / rect.width),
    })
    return { url, label, aspect: rect.width / rect.height }
  } catch (e) {
    console.warn('[finishPreview] 페이지 캡처 실패:', label, e)
    return { url: null, label, aspect: null }
  }
}

/** 하단 페이지 이동 막대와 같은 쪽 이름(표지·2027년 1월 상단·3쪽 …). 모르면 'n쪽' */
function pageLabels(count: number): string[] {
  try {
    const pages = useEditorStore.getState().pages
    const profile = useSettingsStore.getState().productProfile
    const labelResolver =
      profile?.kind === 'calendar'
        ? makeCalendarLabelResolver(profile, useCalendarStore.getState().meta)
        : profile?.kind === 'photo-print'
          ? makePhotoLabelResolver(profile)
          : undefined
    const meta = pages.length > 0 ? buildPageMeta(pages.map((p) => ({ id: p.id, type: p.templateType })), { labelResolver }) : []
    return Array.from({ length: count }, (_, i) => meta[i]?.label || `${i + 1}쪽`)
  } catch {
    return Array.from({ length: count }, (_, i) => `${i + 1}쪽`)
  }
}

/** 모든 페이지의 저해상 사진(쪽 이름 포함). 확인 실패는 빈 목록 — 완료 흐름을 막지 않는다 */
export function collectLowResWithLabels(knownLabels?: string[]): FinishPreviewLowRes[] {
  try {
    const { allCanvas, canvas } = useAppStore.getState()
    const canvases = (allCanvas.length > 0 ? allCanvas : canvas ? [canvas] : []) as unknown as CanvasLike[]
    if (canvases.length === 0) return []
    const labels = knownLabels ?? pageLabels(canvases.length)
    return collectLowResPhotos(canvases).map((p) => ({ ...p, label: labels[p.canvasIndex] ?? `${p.canvasIndex + 1}쪽` }))
  } catch (e) {
    console.warn('[finishPreview] 저해상 사진 확인 실패:', e)
    return []
  }
}

/**
 * 편집완료 직전 게이트. true = 완료 속행, false = 돌아가기(완료 중단).
 */
export async function confirmFinishPreview(): Promise<boolean> {
  if (!ENABLED) return true
  if (useSettingsStore.getState().currentSettings.editMode) return true
  const { allCanvas, canvas } = useAppStore.getState()
  const canvases = (allCanvas.length > 0 ? allCanvas : canvas ? [canvas] : []) as unknown as CanvasLike[]
  if (canvases.length === 0) return true

  const store = useFinishPreviewStore.getState()
  const labels = pageLabels(canvases.length)
  // 화질이 낮은 사진 — 미리보기 위쪽에 목록과 「사진 바꾸러 가기」를 보인다(완료를 막지는 않는다)
  const decision = store.request(collectLowResWithLabels(labels))
  const pages: FinishPreviewPage[] = []
  for (let i = 0; i < canvases.length; i++) {
    // 고객이 캡처 중에 돌아가기를 누르면 멈춘다
    if (!useFinishPreviewStore.getState().open) break
    pages.push(capturePreviewPage(canvases[i], labels[i]))
    // 한 장마다 메인 스레드를 양보 — 휴대폰에서 화면이 멈춘 것처럼 보이지 않게
    await new Promise((r) => setTimeout(r, 0))
  }
  if (useFinishPreviewStore.getState().open) useFinishPreviewStore.getState().setPages(pages)
  return decision
}
