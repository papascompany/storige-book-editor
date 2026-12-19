-- =====================================================================
-- 20261219_add_partner_session_purges.sql
-- 파트너 세션 즉시 파기 기록 테이블 신규 (additive — 기존 테이블 변경 없음).
--
-- - POST /api/v1/sessions/:id/purge 가 세션·버전·잡 행을 지운 같은 트랜잭션에서 1행을 남긴다.
--   세션 행이 사라진 뒤에도 남는 파기 증명이며, GET /api/v1/sessions/:id/purge 와 재호출 응답(alreadyPurged)의 근거다.
-- - 편집 내용·이름·연락처는 담지 않는다. member_seqno 는 파트너가 넘긴 회원 식별자(대조용).
-- - pending_file_ids: 행은 지웠지만 저장소 객체 삭제에 실패한 파일 id(JSON 배열) — 재시도 크론이 비운다.
-- - 보존: purged_at + 3년이 지난 행은 크론이 지운다.
-- - 멱등: CREATE TABLE IF NOT EXISTS — 재실행 안전.
--
-- 관련 코드:
--   - apps/api/src/partner-sessions/entities/partner-session-purge.entity.ts
--   - apps/api/src/partner-sessions/partner-session-purge.service.ts
--   - docker/mysql/init.sql (같은 블록 동기)
--
-- ⚠️ prod 는 synchronize=false → 본 SQL 수동 실행 후 API 재배포 순서 준수.
-- =====================================================================

CREATE TABLE IF NOT EXISTS partner_session_purges (
  session_id        VARCHAR(36)  NOT NULL,
  site_id           VARCHAR(36)  NOT NULL,
  member_seqno      BIGINT       NOT NULL,
  requested_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  purged_at         TIMESTAMP    NOT NULL,
  reason            VARCHAR(200) NULL,
  counts            JSON         NOT NULL,
  pending_file_ids  JSON         NULL,
  request_id        VARCHAR(64)  NULL,
  PRIMARY KEY (session_id),
  INDEX idx_partner_session_purges_site (site_id),
  INDEX idx_partner_session_purges_purged_at (purged_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='파트너 세션 파기 기록(세션 삭제 뒤에도 남는 증명, 3년 보존)';

-- 적용 확인:
--   SHOW CREATE TABLE partner_session_purges;
--
-- 롤백: 코드만 되돌린다(구 코드는 이 테이블을 읽지 않는다). 테이블 DROP 은 불필요.
