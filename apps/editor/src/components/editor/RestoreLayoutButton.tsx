import { useCallback, useEffect, useState } from 'react'
import { LayoutTemplate } from 'lucide-react'
import type { fabric } from 'fabric'
import type { FrameInteractionPlugin } from '@storige/canvas-core'
import { useAppStore } from '@/stores/useAppStore'
import { useCurrentPage, useEditorStore } from '@/stores/useEditorStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { isEditorCanvasId } from '@/utils/editorCanvasId'
import { showToast } from '@/stores/useToastStore'
import { loadTemplateOriginals } from '@/utils/templateOriginals'
import { applyTemplateLayoutChanges, findTemplateLayoutChanges } from '@/utils/templateLayoutRestore'

/**
 * 「원래 배치로」— 현재 페이지에서 템플릿 객체(사진 틀·제목 등)가 템플릿 원본과 다른 자리에 있을 때만 나타난다.
 * 누르면 그 객체들의 위치·크기·회전만 원본으로 되돌린다(넣은 사진·고친 글은 유지, 되돌리기 가능).
 * 관리자 템플릿 제작(editMode)에서는 보이지 않는다.
 */
export function RestoreLayoutButton() {
  const ready = useAppStore((s) => s.ready)
  const canvas = useAppStore((s) => s.canvas) as fabric.Canvas | null
  const getPlugin = useAppStore((s) => s.getPlugin)
  const editMode = useSettingsStore((s) => s.currentSettings.editMode)
  const page = useCurrentPage()
  const templateId = page?.templateId
  const templateSetId = useEditorStore((s) => s.templateSetId)
  const [templateObjects, setTemplateObjects] = useState<unknown[] | null>(null)
  const [changedCount, setChangedCount] = useState(0)

  const usable = ready && !!canvas && !editMode && !!templateId && !isEditorCanvasId(templateId)

  useEffect(() => {
    setTemplateObjects(null)
    if (!usable || !templateId) return
    let alive = true
    void loadTemplateOriginals(templateId, templateSetId).then((objs) => {
      if (alive) setTemplateObjects(objs)
    })
    return () => {
      alive = false
    }
  }, [usable, templateId, templateSetId])

  useEffect(() => {
    if (!usable || !canvas || !templateObjects) {
      setChangedCount(0)
      return
    }
    const recount = () => {
      setChangedCount(findTemplateLayoutChanges(canvas.getObjects(), templateObjects).length)
    }
    recount()
    const events = ['object:modified', 'object:added', 'object:removed']
    events.forEach((ev) => canvas.on(ev, recount))
    return () => {
      events.forEach((ev) => canvas.off(ev, recount))
    }
  }, [usable, canvas, templateObjects])

  const handleRestore = useCallback(() => {
    if (!canvas || !templateObjects) return
    const changes = findTemplateLayoutChanges(canvas.getObjects(), templateObjects)
    const frames = getPlugin<FrameInteractionPlugin>('FrameInteractionPlugin') ?? null
    const n = applyTemplateLayoutChanges(canvas, changes, frames)
    if (n > 0) showToast('디자인을 원래 배치로 되돌렸어요. 되돌리기(↶)로 취소할 수 있어요.', 'success')
  }, [canvas, templateObjects, getPlugin])

  if (!usable || changedCount === 0) return null

  return (
    <button
      type="button"
      onClick={handleRestore}
      aria-label="원래 배치로"
      title="옮겨진 디자인 요소를 원래 자리로 되돌립니다"
      className="absolute left-3 bottom-3 z-[60] flex items-center gap-1 rounded-full bg-white/95 px-3 h-10 min-w-[44px] text-xs font-medium text-editor-text shadow-md border border-editor-border active:bg-editor-hover"
    >
      <LayoutTemplate className="h-4 w-4" />
      <span>원래 배치로</span>
    </button>
  )
}
