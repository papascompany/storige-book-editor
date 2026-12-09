import { useEffect, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'

/** 편집기가 어떻게 열렸는지 — 끝 화면 문구·버튼이 달라진다 */
export type FinishHost = 'iframe' | 'popup' | 'standalone'

export function detectFinishHost(win: Window = window): FinishHost {
  try {
    if (win.parent && win.parent !== win) return 'iframe'
  } catch {
    return 'iframe'
  }
  return win.opener ? 'popup' : 'standalone'
}

/** 창 닫기를 시도한 뒤 닫혔는지 확인할 때까지 기다리는 시간 */
const CLOSE_CHECK_MS = 400

/**
 * 편집완료 뒤 끝 화면 — 저장이 끝났다는 것과 다음에 할 일을 알려 준다.
 *
 * - 주 버튼 「확인」: 새 창·탭으로 열렸으면 창 닫기를 시도하고, 브라우저가 막으면 "이 창을 닫아 주세요" 안내로 바뀐다.
 *   쇼핑몰 화면 안(iframe)이면 창을 닫을 수 없으므로 끝 화면만 닫는다(다음 단계는 쇼핑몰 화면이 이끈다).
 * - 보조 「계속 편집하기」: 편집을 이어 간다(다시 편집완료하면 다시 저장된다). iframe 은 「확인」과 같아 따로 두지 않는다.
 */
export default function FinishDoneModal({
  open,
  onClose,
  host = detectFinishHost(),
}: {
  open: boolean
  onClose: () => void
  host?: FinishHost
}) {
  const [closeFailed, setCloseFailed] = useState(false)

  useEffect(() => {
    if (!open) setCloseFailed(false)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const handleConfirm = () => {
    if (host === 'iframe') {
      onClose()
      return
    }
    try {
      window.close()
    } catch {
      /* 막혀도 아래에서 안내로 바꾼다 */
    }
    window.setTimeout(() => {
      if (!window.closed) setCloseFailed(true)
    }, CLOSE_CHECK_MS)
  }

  const message =
    host === 'iframe'
      ? '작업이 저장되었어요. 주문 화면에서 다음 단계를 진행해 주세요.'
      : host === 'popup'
        ? '작업이 저장되었어요. 이 창을 닫고 주문 화면으로 돌아가 다음 단계를 진행해 주세요.'
        : '작업이 저장되었어요. 이 창을 닫아도 됩니다.'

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
        {closeFailed ? (
          <p className="mt-2 text-sm font-medium text-gray-800" role="status">
            이 창을 닫아 주세요. 브라우저 탭의 닫기(×)를 누르면 됩니다.
          </p>
        ) : (
          <p className="mt-2 text-sm text-gray-600">{message}</p>
        )}
        {!closeFailed && (
          <button
            type="button"
            onClick={handleConfirm}
            className="mt-5 w-full min-h-[44px] rounded-md bg-editor-accent font-medium text-white hover:bg-editor-accent-hover"
          >
            확인
          </button>
        )}
        {host !== 'iframe' && (
          <button
            type="button"
            onClick={onClose}
            className="mt-3 min-h-[44px] w-full text-sm text-gray-500 underline-offset-2 hover:text-gray-700 hover:underline"
          >
            계속 편집하기
          </button>
        )}
      </div>
    </div>
  )
}
