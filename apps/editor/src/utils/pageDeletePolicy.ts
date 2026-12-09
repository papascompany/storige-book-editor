/**
 * 페이지 삭제 정책 — 「주문 고정」 세션 판정(2026-12-09, 오너 승인 UX).
 *
 * 주문에서 쪽수(사진 수)가 이미 정해진 세션은 페이지 삭제 UI 를 숨기고 스토어에서도 막는다.
 *  - 사진인화(productProfile.kind 'photo-print'): 런처가 주문 총 매수(metadata.orderOptions.totalCopies)를
 *    보낸 세션 = usePhotoPrintStore.orderTotalCopies !== null (setOrderTotalCopies 가 파싱).
 *  - 그 밖의 세트: 호스트가 쪽수를 단일 값으로 고정(pageCountMin === pageCountMax).
 *    신호는 useEditorStore.hostPageCountFixed — 단일·스프레드 로더가 검증된 호스트 한도
 *    (isHostPageCountFixed(config))로 설정한다. hostPageLimitSides·pageCountRange 는 스프레드 로더만
 *    채우고(단일 모드는 pageCountRange 를 스토어에 넣지 않음), pageCountRange 가 [n,n] 이어도 템플릿셋
 *    범위인지 호스트 고정인지 구분할 수 없어 쓰지 않는다.
 * 캘린더(productProfile pages.kind 'fixed')는 종전대로 fixedPageCount 경로가 별도로 막는다.
 */
import { useEditorStore } from '@/stores/useEditorStore'
import { usePhotoPrintStore } from '@/stores/usePhotoPrintStore'
import { useSettingsStore } from '@/stores/useSettingsStore'

export interface OrderFixedInput {
  /** useSettingsStore.productProfile?.kind */
  productKind: string | null | undefined
  /** usePhotoPrintStore.orderTotalCopies */
  orderTotalCopies: number | null | undefined
  /** useEditorStore.hostPageCountFixed */
  hostPageCountFixed: boolean | null | undefined
}

/** 순수 판정 — 사진인화는 주문 총 매수, 그 밖은 호스트 쪽수 고정만 본다. */
export function resolveOrderFixedPageCount(input: OrderFixedInput): boolean {
  if (input.productKind === 'photo-print') {
    return typeof input.orderTotalCopies === 'number'
  }
  return input.hostPageCountFixed === true
}

/** 현재 세션이 주문 고정(페이지 삭제 없음)인가 — 스토어 스냅샷으로 판정(이벤트 핸들러·스토어 가드용). */
export function isOrderFixedPageCount(): boolean {
  return resolveOrderFixedPageCount({
    productKind: useSettingsStore.getState().productProfile?.kind,
    orderTotalCopies: usePhotoPrintStore.getState().orderTotalCopies,
    hostPageCountFixed: useEditorStore.getState().hostPageCountFixed,
  })
}

/** 렌더용 구독 훅 — 판정 입력이 바뀌면 다시 렌더한다. */
export function useIsOrderFixedPageCount(): boolean {
  const productKind = useSettingsStore((s) => s.productProfile?.kind)
  const orderTotalCopies = usePhotoPrintStore((s) => s.orderTotalCopies)
  const hostPageCountFixed = useEditorStore((s) => s.hostPageCountFixed)
  return resolveOrderFixedPageCount({ productKind, orderTotalCopies, hostPageCountFixed })
}
