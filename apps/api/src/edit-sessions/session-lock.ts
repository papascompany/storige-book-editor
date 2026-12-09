import { ConflictException } from '@nestjs/common';

/**
 * 파트너 세션 잠금 (2026-12-09).
 *
 * 파트너(쇼핑몰)가 인쇄 파일을 내려받는 등 주문 처리를 시작하면 세션을 잠근다. 잠긴 세션은 고객(소유자·게스트)
 * 의 저장·편집완료·삭제·버전 복원이 409 SESSION_LOCKED 로 거부된다. 운영자 대리 편집·관리자(staff) 경로는
 * 잠금과 무관하다. 편집완료 자체는 잠그지 않는다 — 완료 후에도 파트너가 잠그기 전까지는 고객이 다시 고치고
 * 다시 완료할 수 있다.
 *
 * 저장 위치: metadata.lock (서버 소유 키 — 클라이언트 PATCH 로 쓰거나 지울 수 없다). 스키마 변경 없음.
 */
export const SESSION_LOCK_METADATA_KEY = 'lock';

export interface SessionLockRecord {
  /** ISO 8601 — 잠근 시각 */
  at: string;
  /** 잠근 주체 — 현재는 파트너 v1 API 뿐 */
  by: 'partner';
  /** 파트너가 남긴 사유(선택, 200자 이하) */
  reason: string | null;
}

export function sessionLockOf(metadata: Record<string, unknown> | null | undefined): SessionLockRecord | null {
  const raw: unknown = metadata?.[SESSION_LOCK_METADATA_KEY];
  if (!raw || typeof raw !== 'object') return null;
  const { at, reason } = raw as { at?: unknown; reason?: unknown };
  if (typeof at !== 'string' || !at) return null;
  return {
    at,
    by: 'partner',
    reason: typeof reason === 'string' && reason ? reason : null,
  };
}

export function sessionLockedError(lock: SessionLockRecord): ConflictException {
  return new ConflictException({
    code: 'SESSION_LOCKED',
    message: '주문 처리가 시작되어 더 이상 수정할 수 없습니다.',
    details: { lockedAt: lock.at },
  });
}

/**
 * 저장 직전 잠금 키 재동기화 — 읽어 둔 metadata 를 통째로 저장하는 경로(complete 등)가, 처리 도중 다른 요청이
 * 건 잠금을 옛 값으로 지우지 않게 최신 DB 값의 lock 키로 덮는다.
 */
export function withLockFrom(
  metadata: Record<string, any> | null | undefined,
  fresh: SessionLockRecord | null,
): Record<string, any> {
  const next: Record<string, any> = { ...(metadata ?? {}) };
  if (fresh) next[SESSION_LOCK_METADATA_KEY] = fresh;
  else delete next[SESSION_LOCK_METADATA_KEY];
  return next;
}
