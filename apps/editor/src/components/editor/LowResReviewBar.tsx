import { useCallback, useEffect } from 'react'
import { AlertTriangle, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useAppStore } from '@/stores/useAppStore'
import { useLowResReviewStore } from '@/stores/useLowResReviewStore'
import { showToast } from '@/stores/useToastStore'
import { collectLowResWithLabels } from '@/utils/finishPreview'
import { focusCanvasObject } from '@/utils/requiredEditGate'

/**
 * 「사진 바꾸러 가기」 안내 막대 — 화질이 낮은 사진을 하나씩 짚어 준다(1/3 · 이전 · 다음).
 * 사진을 바꾸면 목록을 다시 세어, 모두 바뀌면 안내를 닫는다. 편집완료는 고객이 다시 누른다(호스트 이벤트 없음).
 * 캔버스 영역 안(ObjectActionBar 옆)에 마운트한다.
 */
export function LowResReviewBar() {
  const open = useLowResReviewStore((s) => s.open)
  const items = useLowResReviewStore((s) => s.items)
  const index = useLowResReviewStore((s) => s.index)
  const canvas = useAppStore((s) => s.canvas)

  /** 목록을 다시 세고, move 면 그 순서의 사진으로 이동한다 */
  const refresh = useCallback((nextIndex: number, move: boolean) => {
    const fresh = collectLowResWithLabels()
    const store = useLowResReviewStore.getState()
    if (fresh.length === 0) {
      store.close()
      showToast('화질이 낮은 사진을 모두 바꿨어요. 편집완료를 다시 눌러 주세요.', 'success', 4000)
      return
    }
    store.replace(fresh, nextIndex)
    if (move) {
      const target = fresh[useLowResReviewStore.getState().index]
      if (target) focusCanvasObject(target.canvasIndex, target.focusId)
    }
  }, [])

  // 사진을 바꾸거나 크기를 바꾸면 목록을 다시 센다(이동은 하지 않는다)
  useEffect(() => {
    if (!open || !canvas) return
    // 교체는 지우기→넣기 두 단계라 잠깐 0장이 될 수 있다 — 조금 기다렸다 센다
    let timer: ReturnType<typeof setTimeout> | null = null
    const onChange = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => refresh(useLowResReviewStore.getState().index, false), 400)
    }
    const c = canvas as unknown as {
      on: (e: string, h: () => void) => void
      off: (e: string, h: () => void) => void
    }
    c.on('object:added', onChange)
    c.on('object:removed', onChange)
    c.on('object:modified', onChange)
    return () => {
      if (timer) clearTimeout(timer)
      c.off('object:added', onChange)
      c.off('object:removed', onChange)
      c.off('object:modified', onChange)
    }
  }, [open, canvas, refresh])

  if (!open || items.length === 0) return null
  const item = items[Math.min(index, items.length - 1)]
  const strong = item.level === 'strong'

  return (
    <div
      className="absolute left-1/2 top-2 z-[45] -translate-x-1/2 pointer-events-auto w-[calc(100%-1rem)] max-w-md"
      role="region"
      aria-label="화질이 낮은 사진 바꾸기 안내"
    >
      <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 shadow-md">
        <AlertTriangle className={`h-5 w-5 shrink-0 ${strong ? 'text-red-600' : 'text-amber-600'}`} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-gray-900 whitespace-nowrap">
            화질저하 예상 사진 <span data-testid="lowres-review-position">{index + 1}/{items.length}</span>
          </p>
          <p className="truncate text-xs text-gray-600">
            {item.label} · 약 {item.dpi}dpi — 사진을 눌러 「사진 교체」로 바꿔 주세요
          </p>
        </div>
        {items.length > 1 && (
          <>
            <button
              type="button"
              aria-label="이전 사진"
              onClick={() => refresh((index - 1 + items.length) % items.length, true)}
              className="flex h-11 w-9 items-center justify-center rounded-md text-gray-700 hover:bg-amber-100"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              aria-label="다음 사진"
              onClick={() => refresh((index + 1) % items.length, true)}
              className="flex h-11 w-9 items-center justify-center rounded-md text-gray-700 hover:bg-amber-100"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}
        <button
          type="button"
          aria-label="안내 닫기"
          onClick={() => useLowResReviewStore.getState().close()}
          className="flex h-11 w-9 items-center justify-center rounded-md text-gray-500 hover:bg-amber-100"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
    </div>
  )
}

export default LowResReviewBar
