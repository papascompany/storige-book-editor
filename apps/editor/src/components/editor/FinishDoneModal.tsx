import { useEffect } from 'react'
import { CheckCircle2 } from 'lucide-react'

/**
 * 편집완료 뒤 끝 화면 — 저장이 끝났다는 것과 다음에 할 일을 알려 준다.
 *
 * 호스트(쇼핑몰)가 완료 이벤트를 받아 화면을 넘기면 이 창은 편집기와 함께 사라진다.
 * 호스트가 없거나 창을 닫지 않는 경우에도 고객이 편집 화면에 멈춰 다음 행동을 모르는 일이 없게 한다.
 * 「계속 편집하기」로 닫으면 편집을 이어 갈 수 있다(다시 편집완료하면 다시 저장된다).
 */
export default function FinishDoneModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/50 px-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="편집 완료"
        className="w-full max-w-sm rounded-xl bg-white p-6 text-center shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <CheckCircle2 className="mx-auto h-12 w-12 text-editor-accent" aria-hidden="true" />
        <h3 className="mt-3 text-lg font-semibold text-gray-900">편집이 완료되었습니다</h3>
        <p className="mt-2 text-sm text-gray-600">
          작업이 저장되었어요. 주문 화면으로 돌아가 다음 단계를 진행해 주세요. 이 창은 닫아도 됩니다.
        </p>
        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full min-h-[44px] rounded-md border border-gray-300 bg-white font-medium text-gray-700 hover:bg-gray-50"
        >
          계속 편집하기
        </button>
      </div>
    </div>
  )
}
