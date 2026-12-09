import type { PhotoItem, ProductCompleteSummary, ProductBackRotation, ProductDuplexFlip, SheetSpec } from '@storige/types';

/**
 * Partner API v1 — 1-call 런처 산출물 조회·재합성 응답 shape.
 * 정본: docs/PRODUCT_MODE_ARCHITECTURE_DESIGN_2026-10-16.md §8.1
 *
 * 내부 UUID 중 sessionId·jobId·fileId 는 호출 측이 후속 라우트(파일 다운로드·잡 조회)에 쓰므로 노출한다.
 * siteId·memberSeqno 는 비노출.
 */

/**
 * 세션 산출 상태 — 세션 status + 파트너 가시 최신 SYNTHESIZE 잡 status 로 5단계 요약.
 * 'failed' 는 합성 잡 FAILED 외에 완료 시 sheet-map 발행 실패(metadata.production.sheetMap, api-sheetmap-3)도 포함 —
 * 그때는 errorCode/errorDetail 이 함께 실린다.
 */
export type PartnerSessionDeliverableStatus =
  | 'editing'
  | 'complete'
  | 'synthesizing'
  | 'ready'
  | 'failed';

/** 'photo'(additive, v1.36) = 사진인화 인화형 세트의 사진별 JPEG(photo-jpeg 잡) */
export type PartnerSessionFileRole = 'single' | 'thumbnail' | 'sheet' | 'photo';

/** 파일 회수 인증 — 'api-key': 파트너 키(X-API-Key) 필요, 'signed': URL 자체 서명(TTL 안에서 무인증) */
export type PartnerSessionFileAuth = 'api-key' | 'signed';

export interface PartnerSessionFileView {
  role: PartnerSessionFileRole;
  /** 상대 URL — API origin 에 붙여 호출(signed 는 nginx /storage-signed/… 경로) */
  url: string;
  auth: PartnerSessionFileAuth;
  /** files.id — 편집기 산출 단일 PDF·썸네일(api-key 파일만) */
  fileId?: string;
  /** 잡 산출물(signed)만 — 산출 잡 id */
  jobId?: string;
  /** role='sheet' — 세트 순번(0-base, 편집기 페이지 순서). sheet-map 잡은 SheetSpec.index 와 같다 */
  sheetIndex?: number;
  pageCount?: number;
  /** (additive) role='sheet' + sheet-map 잡: SheetSpec.copies(명시된 경우) / role='photo': 그 사진의 인화 매수 */
  copies?: number;
  /** (additive) role='sheet' + sheet-map 잡: SheetSpec.label(명시된 경우) / role='photo': '사진 N' */
  label?: string;
  /** (additive, v1.36) role='photo' — 사진 순번(0-base, items[].index 와 같은 번호) */
  photoIndex?: number;
  /** (additive, v1.36) role='photo' — 산출 파일 이름(`photo_<NNN>_<sizeCode>_x<copies>.jpg`) */
  filename?: string;
  /** ISO 8601 */
  generatedAt?: string;
  /** signed 만 — 서명 만료(ISO 8601) */
  expiresAt?: string;
}

export interface PartnerSessionProductView extends ProductCompleteSummary {
  duplexFlip: ProductDuplexFlip;
  backRotation: ProductBackRotation;
}

export interface PartnerSessionCalendarView {
  /** 'YYYY-MM' */
  startYm: string;
  dataVersion: string | null;
}

/** GET /api/v1/sessions/:id/deliverables 응답 data */
export interface PartnerSessionDeliverablesView {
  sessionId: string;
  status: PartnerSessionDeliverableStatus;
  /** 산출 회차(완료·재합성마다 +1, 런처 세션은 0 에서 시작) */
  revision: number;
  orderSeqno: number;
  /** 템플릿셋 productProfile(없으면 세션 스냅샷) 요약. NULL 세트(프로파일 없음)는 null */
  product: PartnerSessionProductView | null;
  calendar: PartnerSessionCalendarView | null;
  files: PartnerSessionFileView[];
  /**
   * (additive) 최신 파트너 가시 합성 잡이 `options.mode==='sheet-map'` 일 때만 — API 가 잡 발행 시
   * 저장한 시트 앞/뒤 매핑(SheetSpec[], 0-base 페이지·회전·단면 null). duplex-split·잡 없음이면 키 없음.
   */
  sheets?: SheetSpec[];
  /**
   * (additive) kind='photo-print' 세트(검증된 프로파일)만 — 세션 `metadata.items` 를 `readPhotoItems` 로
   * 정제한 사진 항목(copies 는 프로파일 범위로 클램프, sizeCode 는 sizes[0].code). sheet-map 세트의 `files[].copies/label`
   * 원천이기도 하다. NULL 세트·캘린더·낱장 세트는 키 없음(응답 바이트 동일).
   */
  items?: PhotoItem[];
  /** 세션 metadata.production 그대로(없으면 키 없음) */
  production?: unknown;
  /**
   * api-sheetmap-3(2026-10-19, additive) status 'failed' 가 완료 시 sheet-map 발행 실패에서 온 경우만 — SheetMapError.code
   * (예: PAGE_COUNT_MISMATCH) 또는 'SHEET_MAP_JOB_FAILED'. 잡 FAILED·그 밖의 상태에서는 키 없음.
   */
  errorCode?: string;
  /** errorCode 와 함께 — 실패 메시지(서버 기록 그대로) */
  errorDetail?: string;
  /** (additive) 파트너 잠금 여부 — POST /sessions/:id/lock 으로 잠그면 true. 잠긴 세션은 고객 저장·완료가 거부된다 */
  locked: boolean;
  /** (additive) 잠근 시각(ISO 8601). 잠기지 않았으면 null */
  lockedAt: string | null;
}

/** POST /api/v1/sessions/:id/lock · /unlock 응답 data */
export interface PartnerSessionLockView {
  sessionId: string;
  locked: boolean;
  /** 잠근 시각(ISO 8601). 이미 잠긴 세션을 다시 잠그면 최초 잠금 시각 그대로. 해제면 null */
  lockedAt: string | null;
  /** 잠글 때 넘긴 사유(없으면 null) */
  reason: string | null;
}

/** POST /api/v1/sessions/:id/synthesize 응답 data */
export interface PartnerSessionSynthesizeView {
  jobId: string;
  revision: number;
}
