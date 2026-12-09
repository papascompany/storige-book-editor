import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Trash2 as Trash, AlertTriangle as Warning, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { showToast } from '@/stores/useToastStore'
import { useIsCoarsePointer } from '@/hooks/useIsCoarsePointer'
import { useAppStore } from '@/stores/useAppStore'
import { useEditorStore } from '@/stores/useEditorStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import {
  executePageDelete,
  executeSpreadPageDelete,
  notifyIfBlocked,
  pageDeleteConfirmCopy,
  planPageDelete,
  planSpreadPageDelete,
  type PageDeletePlan,
} from '@/utils/deletePageAction'
import { useIsOrderFixedPageCount } from '@/utils/pageDeletePolicy'

interface PageDeleteConfirmProps {
  open: boolean
  title: string
  message: string
  onConfirm: () => void
  onCancel: () => void
  /** 확인 버튼 비활성(진행 중) */
  busy?: boolean
}

/**
 * 페이지 삭제 확인 모달 — 페이지 바·목록(SidePanel·BookNavigation·PagePanel·SpreadPagePanel) 공용.
 * 시각·키보드 규약은 ObjectDeleteConfirm(객체/「사진 삭제」) 계열과 같고, 제목은 항상 「페이지 삭제」.
 * Esc = 취소, Enter = 삭제. 버튼은 터치 타깃 44px 이상.
 * document.body 로 portal 한다 — 모바일 SidePanel 바텀시트(transform·z-[99]) 안에서 열려도 화면 전체를 덮도록.
 */
export function PageDeleteConfirm({ open, title, message, onConfirm, onCancel, busy = false }: PageDeleteConfirmProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        onCancel()
      } else if (e.key === 'Enter') {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (!busy) onConfirm()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [open, busy, onConfirm, onCancel])

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/50" onClick={onCancel}>
      <div
        className="bg-white rounded-lg shadow-xl max-w-sm w-full mx-4 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center">
              <Trash className="w-5 h-5 text-red-600" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="w-11 h-11 flex items-center justify-center rounded-md hover:bg-gray-100 text-gray-400"
            aria-label="닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-5">
          <div className="flex items-start gap-3">
            <Warning className="w-5 h-5 text-amber-500 mt-0.5 shrink-0" />
            <p className="text-sm text-gray-700 leading-relaxed">{message}</p>
          </div>
        </div>

        <div className="flex gap-2 px-6 py-4 border-t bg-gray-50">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 min-h-[44px] rounded-md border border-gray-300 bg-white text-gray-700 font-medium hover:bg-gray-50"
          >
            취소
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="flex-1 min-h-[44px] rounded-md bg-red-600 text-white font-medium hover:bg-red-700 disabled:opacity-60"
            autoFocus
          >
            {busy ? '삭제 중...' : '삭제'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/**
 * 삭제 경로: 'canvas' = 비-스프레드(대상 id = 캔버스 id — SidePanel·BookNavigation),
 * 'spread' = 스프레드 모드(대상 id = useEditorStore.pages[].id — SpreadPagePanel 썸네일 ✕·하단 막대).
 */
export type PageDeleteMode = 'canvas' | 'spread'

const planFor = (mode: PageDeleteMode, targetId: string): PageDeletePlan =>
  mode === 'spread' ? planSpreadPageDelete(targetId) : planPageDelete(targetId)

/**
 * 페이지 삭제 요청 훅.
 * requestDelete(targetId): 공용 가드로 판정 → 차단이면 사유 토스트, 허용이면 확인 모달.
 * 확인 시 execute* 가 다시 판정한 뒤 삭제한다.
 */
export function usePageDeleteRequest(
  mode: PageDeleteMode = 'canvas',
): { requestDelete: (targetId: string) => void; dialog: ReactNode } {
  const [pending, setPending] = useState<{ targetId: string; title: string; message: string } | null>(null)

  const requestDelete = useCallback(
    (targetId: string) => {
      const plan = planFor(mode, targetId)
      if (!notifyIfBlocked(plan)) return
      setPending({ targetId, ...pageDeleteConfirmCopy(plan) })
    },
    [mode],
  )

  const handleConfirm = useCallback(() => {
    if (pending) {
      if (mode === 'spread') executeSpreadPageDelete(pending.targetId)
      else executePageDelete(pending.targetId)
    }
    setPending(null)
  }, [pending, mode])

  const handleCancel = useCallback(() => setPending(null), [])

  const dialog = (
    <PageDeleteConfirm
      open={pending !== null}
      title={pending?.title ?? ''}
      message={pending?.message ?? ''}
      onConfirm={handleConfirm}
      onCancel={handleCancel}
    />
  )
  return { requestDelete, dialog }
}

/**
 * 렌더용 삭제 계획 — 판정 입력(캔버스·페이지·단위·최소 수·프로파일·주문 고정)을 구독해 바뀌면 다시 계산한다.
 * 값 자체는 planPageDelete 가 스토어 스냅샷으로 읽는다(핸들러와 같은 판정).
 */
export function usePageDeletePlan(targetId: string | undefined, mode: PageDeleteMode = 'canvas'): PageDeletePlan | null {
  useAppStore((s) => s.allCanvas)
  useEditorStore((s) => s.pages)
  useEditorStore((s) => s.pageStep)
  useEditorStore((s) => s.pageStepBasis)
  useEditorStore((s) => s.pageCountRange)
  useSettingsStore((s) => s.currentSettings?.page)
  useSettingsStore((s) => s.productProfile)
  useIsOrderFixedPageCount()
  return targetId ? planFor(mode, targetId) : null
}

interface PageDeleteBarButtonProps {
  /** 현재 페이지 id(mode='canvas' → 캔버스 id, 'spread' → useEditorStore.pages[].id). 없으면 렌더 안 함 */
  targetId: string | undefined
  mode: PageDeleteMode
  orientation: 'horizontal' | 'vertical'
  /** id 접두(테스트·aria-describedby) */
  idPrefix: string
}

/**
 * 페이지 바 「페이지 삭제」(현재 페이지) — BookNavigation(비-스프레드)·SpreadPagePanel(스프레드) 공용.
 * 지울 수 없으면 비활성(aria-disabled) + 짧은 사유(title·sr-only), 탭하면 사유 토스트(터치는 툴팁이 안 보임).
 * coarse pointer 는 44px 이상 터치 타깃. 캔버스 객체의 「사진 삭제」와 구분해 항상 「페이지 삭제」로 표기.
 * 주문 고정·캘린더 숨김은 호출부가 결정한다(렌더 여부).
 */
export function PageDeleteBarButton({ targetId, mode, orientation, idPrefix }: PageDeleteBarButtonProps) {
  const isCoarse = useIsCoarsePointer()
  const plan = usePageDeletePlan(targetId, mode)
  const { requestDelete, dialog } = usePageDeleteRequest(mode)
  const blockedReason = plan?.kind === 'blocked' ? plan.reasonText : null
  const reasonId = `${idPrefix}-reason`

  const handleClick = useCallback(() => {
    if (!targetId) return
    if (blockedReason) {
      showToast(blockedReason, 'info', 2500)
      return
    }
    requestDelete(targetId)
  }, [targetId, blockedReason, requestDelete])

  if (!targetId) return null

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-disabled={blockedReason ? true : undefined}
        aria-describedby={blockedReason ? reasonId : undefined}
        title={blockedReason ?? '현재 페이지 삭제'}
        data-testid={idPrefix}
        className={cn(
          'flex-shrink-0 flex flex-col items-center justify-center gap-0.5 rounded-md px-1.5 text-editor-text',
          'hover:bg-editor-hover transition-colors',
          isCoarse ? 'min-w-[44px] min-h-[44px]' : 'min-w-[36px] min-h-[36px]',
          blockedReason && 'opacity-40 cursor-not-allowed',
          orientation === 'horizontal' && 'border-l border-editor-border pl-2',
        )}
      >
        <Trash className={isCoarse ? 'h-5 w-5' : 'h-4 w-4'} aria-hidden="true" />
        <span className="text-[11px] leading-tight whitespace-nowrap">페이지 삭제</span>
        {blockedReason && (
          <span id={reasonId} className="sr-only">
            {blockedReason}
          </span>
        )}
      </button>
      {dialog}
    </>
  )
}
