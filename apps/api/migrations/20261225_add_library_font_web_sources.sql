-- =====================================================================
-- 20261225_add_library_font_web_sources.sql
-- library_fonts 화면용 분할 폰트(web_sources) additive 1컬럼.
--
-- - web_sources(JSON NULL): 편집기 화면 표시에만 쓰는 WOFF2 목록 [{ "url": "...", "unicodeRange": "..." }].
--   첫 항목은 편집기를 열 때 받고, 나머지는 해당 글자를 쓸 때만 받는다.
-- - PDF 외곽선은 계속 file_url(원본)을 쓴다 → 원본 파일을 지우지 않는다.
-- - NULL = 종전 그대로 원본을 받는다. 기존 행 전부 NULL(비파괴).
-- - 멱등: ADD COLUMN IF NOT EXISTS (MariaDB) — 재실행 안전.
--
-- 관련 코드:
--   - apps/api/src/library/entities/font.entity.ts (webSources)
--   - packages/canvas-core/src/plugins/FontPlugin.ts (@font-face 분할 등록)
--   - scripts/split-web-font.py (파일 생성)
--   - docker/mysql/init.sql (library_fonts 블록 동기)
--
-- ⚠️ prod 는 synchronize=false → 본 SQL 수동 실행 후 API 재배포 순서 준수.
-- =====================================================================

ALTER TABLE library_fonts
  ADD COLUMN IF NOT EXISTS web_sources JSON NULL DEFAULT NULL
  COMMENT '화면용 분할 폰트 목록(NULL=원본 사용)';

-- 적용 확인:
--   SHOW COLUMNS FROM library_fonts LIKE 'web_sources';
--
-- 롤백: 화면만 되돌리려면 UPDATE library_fonts SET web_sources = NULL. 컬럼 DROP 은 불필요(구 코드가 무시).
