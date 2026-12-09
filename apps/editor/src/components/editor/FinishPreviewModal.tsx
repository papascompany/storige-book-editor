import { useEffect } from 'react'
import { AlertTriangle, ArrowLeft, Check, ImagePlus } from 'lucide-react'
import { useFinishPreviewStore } from '@/stores/useFinishPreviewStore'
import { useLowResReviewStore } from '@/stores/useLowResReviewStore'
import { focusCanvasObject } from '@/utils/requiredEditGate'

/** 목록에 바로 보이는 저해상 사진 수 — 나머지는 「외 N장」 */
const LOW_RES_LIST_MAX = 4

/**
 * 「완료 전 미리보기」 모달 — 편집한 모든 페이지를 한 화면에 보여 주고 완료 여부를 묻는다.
 * 휴대폰은 화면 전체, 데스크톱은 가운데 큰 창. Esc·바깥 누름 = 수정하러 돌아가기(안전한 쪽).
 * EditorHeader 에 마운트(embed·EditorView 공통).
 */
export function FinishPreviewModal() {
  const open = useFinishPreviewStore((s) => s.open)
  const preparing = useFinishPreviewStore((s) => s.preparing)
  const pages = useFinishPreviewStore((s) => s.pages)
  const resolve = useFinishPreviewStore((s) => s.resolve)
  const lowRes = useFinishPreviewStore((s) => s.lowRes)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        resolve(false)
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [open, resolve])

  if (!open) return null

  const hasLowRes = lowRes.length > 0
  const lowResPages = new Set(lowRes.map((p) => p.canvasIndex))
  // 「사진 바꾸러 가기」 — 완료를 멈추고(호스트 이벤트 없음) 첫 사진으로 이동, 안내 막대로 하나씩 짚어 준다
  const goReplace = () => {
    const items = lowRes
    resolve(false)
    useLowResReviewStore.getState().start(items)
    if (items[0]) focusCanvasObject(items[0].canvasIndex, items[0].focusId)
  }

  return (
    <div className="fixed inset-0 z-[150] flex items-stretch sm:items-center justify-center bg-black/50" onClick={() => resolve(false)}>
      <div
        className="app-viewport-height sm:h-auto sm:max-h-[90vh] w-full sm:max-w-4xl sm:mx-4 sm:rounded-lg bg-white shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="완료 전 미리보기"
      >
        <div className="shrink-0 px-5 py-4 border-b">
          <h3 className="text-base sm:text-lg font-semibold text-gray-900">편집한 페이지를 확인해 주세요</h3>
          <p className="mt-1 text-xs sm:text-sm text-gray-600">
            {preparing ? '페이지를 준비하는 중…' : `모두 ${pages.length}쪽입니다. 이대로 인쇄됩니다.`}
          </p>
        </div>

        <div className="flex-1 overflow-y-auto bg-gray-100 px-4 py-4" data-testid="finish-preview-pages">
          {hasLowRes && (
            <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3" role="alert" data-testid="finish-preview-lowres">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-gray-900">화질이 낮은 사진이 {lowRes.length}장 있어요</p>
                  <p className="mt-0.5 text-xs text-gray-700">
                    인쇄하면 흐릿하게 나올 수 있어요. 더 큰 사진으로 바꾸는 것을 권해요.
                  </p>
                  <ul className="mt-2 space-y-0.5 text-xs text-gray-800">
                    {lowRes.slice(0, LOW_RES_LIST_MAX).map((p, i) => (
                      <li key={`${p.canvasIndex}-${p.focusId}-${i}`} className="truncate">
                        · {p.label} — 약 {p.dpi}dpi
                        {p.level === 'strong' && <span className="ml-1 font-medium text-red-600">(많이 낮음)</span>}
                      </li>
                    ))}
                    {lowRes.length > LOW_RES_LIST_MAX && (
                      <li className="text-gray-600">외 {lowRes.length - LOW_RES_LIST_MAX}장</li>
                    )}
                  </ul>
                </div>
              </div>
            </div>
          )}
          {preparing ? (
            <div className="flex h-40 items-center justify-center">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-editor-accent" aria-label="준비 중" />
            </div>
          ) : (
            // 첫 쪽(표지)은 첫 줄에 단독으로, 다음 줄부터 두 쪽씩 나란히(캘린더 월별 상단·하단, 책 펼침면).
            // 데스크톱은 한 줄에 두 쌍(4칸) — 쌍이 줄을 넘어 갈라지지 않게 열 수를 짝수로 둔다.
            <ul className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-4">
              {pages.map((p, i) => (
                <li
                  key={i}
                  className={`flex flex-col items-center gap-1 ${i === 0 && pages.length > 1 ? 'col-span-2 sm:col-span-4' : ''}`}
                  data-testid={i === 0 && pages.length > 1 ? 'finish-preview-cover' : undefined}
                >
                  <div
                    className={`${i === 0 && pages.length > 1 ? 'w-1/2 sm:w-1/4' : 'w-full'} relative bg-white shadow-sm border border-gray-200 flex items-center justify-center overflow-hidden`}
                    style={p.aspect ? { aspectRatio: String(p.aspect) } : { aspectRatio: '1' }}
                  >
                    {lowResPages.has(i) && (
                      <span className="absolute left-1 top-1 z-[1] rounded bg-amber-500/95 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        화질 낮음
                      </span>
                    )}
                    {p.url ? (
                      <img src={p.url} alt={`${p.label} 미리보기`} className="w-full h-full object-contain" />
                    ) : (
                      <span className="text-xs text-gray-400">미리보기를 만들지 못했어요</span>
                    )}
                  </div>
                  <span className="text-xs text-gray-700 truncate max-w-full">{p.label}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div
          className="shrink-0 flex gap-2 px-4 py-3 border-t bg-white"
          style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
        >
          {hasLowRes ? (
            <>
              <button
                type="button"
                onClick={() => resolve(true)}
                disabled={preparing}
                className="flex-1 min-h-[44px] rounded-md border border-gray-300 bg-white text-gray-700 font-medium hover:bg-gray-50 disabled:opacity-50 flex items-center justify-center gap-1"
              >
                이대로 완료
              </button>
              <button
                type="button"
                onClick={goReplace}
                className="flex-1 min-h-[44px] rounded-md bg-editor-accent text-white font-medium hover:bg-editor-accent-hover flex items-center justify-center gap-1"
              >
                <ImagePlus className="h-4 w-4" />
                사진 바꾸러 가기
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => resolve(false)}
                className="flex-1 min-h-[44px] rounded-md border border-gray-300 bg-white text-gray-700 font-medium hover:bg-gray-50 flex items-center justify-center gap-1"
              >
                <ArrowLeft className="h-4 w-4" />
                수정하러 돌아가기
              </button>
              <button
                type="button"
                onClick={() => resolve(true)}
                disabled={preparing}
                className="flex-1 min-h-[44px] rounded-md bg-editor-accent text-white font-medium hover:bg-editor-accent-hover disabled:opacity-50 flex items-center justify-center gap-1"
              >
                <Check className="h-4 w-4" />
                이대로 완료
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
