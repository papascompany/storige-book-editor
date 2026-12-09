/**
 * 워크스페이스 자동맞춤(setZoomAuto) 보조 — 순수 함수.
 *
 * 1) resolveFitArea: 맞춤 기준 영역 크기.
 *    reset() 시점에 저장한 크기만 쓰면, 편집기 첫 표시 뒤 레이아웃이 바뀐 경우
 *    (모바일 가로 툴바·헤더 배치, 호스트 iframe 높이 조정, 주소창 접힘 등) 옛 크기로 맞춰
 *    페이지가 화면보다 크게 그려져 잘린다. 그래서 실측값이 있으면 실측값을 우선하고,
 *    실측이 0(미표시·jsdom)일 때만 저장값으로 물러선다.
 *
 * 2) resolveFitRatio: 맞춤 여백 비율.
 *    데스크톱 기본 0.8 은 폭 360~430px 휴대폰에서 페이지를 지나치게 작게 만든다.
 *    좁은 영역(폭 < MOBILE_FIT_MAX_WIDTH)에서만 MOBILE_FIT_RATIO 로 올린다.
 *    데스크톱·태블릿 동작은 그대로다.
 */

export const MOBILE_FIT_MAX_WIDTH = 600
export const MOBILE_FIT_RATIO = 0.92

export interface FitArea {
  width: number
  height: number
}

export function resolveFitArea(
  liveWidth: number,
  liveHeight: number,
  cachedWidth: number | undefined,
  cachedHeight: number | undefined
): FitArea {
  if (liveWidth > 0 && liveHeight > 0) {
    return { width: liveWidth, height: liveHeight }
  }
  return { width: cachedWidth || liveWidth, height: cachedHeight || liveHeight }
}

export function resolveFitRatio(areaWidth: number, defaultRatio: number): number {
  if (areaWidth > 0 && areaWidth < MOBILE_FIT_MAX_WIDTH) {
    return Math.max(defaultRatio, MOBILE_FIT_RATIO)
  }
  return defaultRatio
}
