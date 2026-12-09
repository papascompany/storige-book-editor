/**
 * 사진 패널에서 넣는 사진을 받을 사진틀 고르기.
 *
 * 모든 템플릿 공통(2026-12-09 오너 결정):
 * - 사진틀 하나가 선택돼 있으면 그 틀(채워져 있으면 교체).
 * - 선택이 없으면 현재 페이지에서 첫 번째 빈 틀(캔버스 객체 순서).
 * - 빈 틀이 없으면 null — 종전처럼 자유 사진으로 넣는다.
 *
 * 대상은 makeFrameInteractive 가 채우기 경로(_fillFrameWithFiles)를 붙인 틀만이다.
 * 내용편집 잠금(contentEditable=false) 틀은 고객에게 대상이 아니다(관리자 editMode 는 예외).
 */
import { useSettingsStore } from '@/stores/useSettingsStore'

export interface PhotoTargetFrame {
  id?: string
  extensionType?: string
  contentEditable?: boolean
  visible?: boolean
  _fillFrameWithFiles?: (files: ReadonlyArray<File> | FileList) => Promise<boolean>
  _fillFrameWithImage?: (image: unknown) => Promise<boolean>
}

interface CanvasLike {
  getObjects: () => unknown[]
  getActiveObjects?: () => unknown[]
}

const RASTER_EXT = /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif|tiff?)$/i

/** 틀에 넣을 수 있는 래스터 사진인가(벡터·SVG·PDF 는 아님) */
export function isRasterPhotoFile(file: File): boolean {
  if (file.type === 'image/svg+xml') return false
  if (file.type.startsWith('image/')) return true
  return RASTER_EXT.test(file.name)
}

function isFillableFrame(obj: unknown, editMode: boolean): obj is PhotoTargetFrame {
  const f = obj as PhotoTargetFrame | null
  if (!f || f.extensionType !== 'frame') return false
  if (typeof f._fillFrameWithFiles !== 'function') return false
  if (f.visible === false) return false
  if (f.contentEditable === false && !editMode) return false
  return true
}

function isFilled(objects: unknown[], frameId: string | undefined): boolean {
  if (!frameId) return false
  return objects.some((o) => {
    const x = o as { extensionType?: string; parentLayerId?: string; frameRef?: string }
    return (x.extensionType === 'fillImage' && x.parentLayerId === frameId) || (x.frameRef === frameId && x.extensionType !== 'overlay')
  })
}

export function findPhotoTargetFrame(canvas: CanvasLike | null | undefined): PhotoTargetFrame | null {
  if (!canvas || typeof canvas.getObjects !== 'function') return null
  const editMode = useSettingsStore.getState().currentSettings?.editMode === true
  const active = typeof canvas.getActiveObjects === 'function' ? canvas.getActiveObjects() : []
  if (active.length === 1 && isFillableFrame(active[0], editMode)) return active[0]
  const objects = canvas.getObjects()
  for (const obj of objects) {
    if (isFillableFrame(obj, editMode) && !isFilled(objects, obj.id)) return obj
  }
  return null
}
