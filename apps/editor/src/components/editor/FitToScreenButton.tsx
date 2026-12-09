import { Maximize2 } from 'lucide-react'
import type { WorkspacePlugin } from '@storige/canvas-core'
import { useAppStore } from '@/stores/useAppStore'

interface FitToScreenButtonProps {
  /** 미노출 조건(데스크톱 등)은 호출부가 정한다 */
  show: boolean
}

/**
 * 「전체 보기」— 핀치 확대·이동 후 페이지 전체가 화면에 들어오도록 자동맞춤으로 되돌린다.
 * 휴대폰·태블릿에는 줌 UI 가 없어 한 번 확대하면 원래대로 돌아갈 방법이 없었다.
 * 모든 페이지 캔버스에 WorkspacePlugin.setZoomAuto() 를 적용한다.
 */
export function FitToScreenButton({ show }: FitToScreenButtonProps) {
  if (!show) return null

  const handleFit = () => {
    const { allEditors } = useAppStore.getState()
    allEditors.forEach((ed) => {
      try {
        ed?.getPlugin<WorkspacePlugin>('WorkspacePlugin')?.setZoomAuto()
      } catch (e) {
        console.warn('[FitToScreenButton] setZoomAuto 실패:', e)
      }
    })
  }

  return (
    <button
      type="button"
      onClick={handleFit}
      aria-label="전체 보기"
      title="전체 보기"
      className="absolute right-3 bottom-3 z-[60] flex items-center gap-1 rounded-full bg-white/95 px-3 h-10 min-w-[44px] text-xs font-medium text-editor-text shadow-md border border-editor-border active:bg-editor-hover"
    >
      <Maximize2 className="h-4 w-4" />
      <span>전체 보기</span>
    </button>
  )
}
