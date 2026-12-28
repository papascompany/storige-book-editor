# RESUME PROMPT — 2026-12-21 (Storige · 본진 CTO 세션 · 파트너 협업)

> **정본 이동 (2026-12-28):** 최신 정본은 `RESUME_PROMPT_2026-12-28.md` 다. 이 문서는 이력으로 보존한다.

> **이 문서가 최신 날짜 정본이다.** 새 세션이 바로 일할 수 있도록 현재 상태·대기·후보·함정만 압축했다.
> 이력 위치:
> - 10-04 이전: `RESUME_PROMPT_2026-10-04.md` 이하 옛 RESUME 문서
> - 10-04 ~ 12-21 경위: `docs/CONTRACT_FREEZE.md` 개정 머리글(v1.23 ~ v1.42)과 `git log`
> - 비공개 결정·근거·운영 수치(저장소 밖, 경로만): `../_private_notes/wave10/`, `../_private_notes/wave12/`
>
> 옛 문서와 서술이 충돌하면 이 문서가 우선한다. 이 문서도 2026-12-21(master `a36869e5`) 시점의 스냅샷이므로 파일·Git·운영 상태로 다시 확인하고 쓴다.

---

## 1. ▶ 새 세션 시작 절차

1. `CLAUDE.local.md` 는 운영 규칙과 참조 위치만 확인한다. 키·비밀번호는 열지도, 출력·복사하지도 않는다.
2. 상세 시작 프롬프트(승인 규칙·작업 위치·현재 상태·턴 규칙)는 비공개 `../_private_notes/wave12/STORIGE_MAIN_SESSION_START_PROMPT_2026-12-21.md` 가 정본이다. 이 문서보다 먼저 읽고 그 순서를 따른다. 다음 이슈 기록은 `../_private_notes/wave12/NEXT_ISSUES_2026-10-15.md` 끝부분.
3. `git log --oneline -15`·`git status -sb` 로 상태를 본다. 공용 체크아웃 `storige/` 의 untracked 타 세션 파일(docs/SHOPIFY_*, docs/SITE_CATALOG_*, .tmp-verify-combos/ 등)은 건드리지 않는다. 코드 작업은 별도 워크트리에서 하고, `git add` 는 명시 경로로만 한다.
4. SSH 가 필요하면 `ssh-add -l` 을 먼저 확인한다. 접속 대상은 `CLAUDE.local.md` 에 적힌 하나뿐이고 다른 사용자명은 시도하지 않는다.
5. 런타임: `export PATH="/opt/homebrew/opt/node@24/bin:$PATH"`

## 2. 현재 상태 (2026-12-21)

- **master = `a36869e5`** (문서). 운영 api = `355e47af`. 편집기·admin 은 master push 때 Vercel 자동 배포.
- **계약**: `docs/CONTRACT_FREEZE.md` 최신 v1.42. v1.23 ~ v1.42 모두 「운영 반영됨」.
- **12월 주요 반영**
  - 휴대폰 편집 개선(첫 화면 맞춤·흐림·하단 막대·큰 사진 축소·완료 전 미리보기·「원래 배치로」·「사진 맞춤」)
  - 사진인화 사진틀(고정 틀·탭하면 사진 편집·90° 회전·틀 안 사진 재단 경고 제외·빈 틀 여러 장 선택)
  - 파트너 세션 잠금·해제(v1.39, 런처를 거치지 않은 세션 포함)
  - 전역 관리자가 사이트를 지정해 편집 세션 생성(v1.40)
  - 저장 실패 `SAVE_FAILED` 구분(v1.41), 첫 로드 자동저장 401 대비 — 토큰 탭 메모리 사본(`086c3ea3`)
  - HEIC/HEIF 사진을 업로드 전에 JPG 로 변환
  - 공개 업로드 파일에 검증된 토큰의 사이트·회원 기록, 고아 파일 정리가 편집 데이터 안 사진 URL 참조를 봄
  - **파트너 세션 즉시 파기(v1.42)** — `POST/GET /api/v1/sessions/:id/purge`, 사이트 편집기 키, 본문 `{memberSeqno, reason?}`. 세션·버전·변환 잡(세션 id 없는 같은 사이트 변환 잡 포함, `355e47af`)·원고/사진 파일을 즉시 삭제. 사이트별 개통 — 운영 설정 `PARTNER_SESSION_PURGE_ENABLED`·`PARTNER_SESSION_PURGE_SITES`(허용 목록 밖 사이트는 503). 개통 사이트와 시각은 비공개 기록에만 둔다.

## 3. 대기·추적

- 파트너 쪽 파기 자동 실행은 각 파트너가 관리자 스위치로 켜고 끈다. 첫 실제 파기 호출이 통지되면 api 로그와 DB SELECT 로 결과를 확인한다.
- 잠긴 시험 세션 1건은 오너가 잠김 안내 문구를 확인할 때까지 보류.
- 첫 로드 자동저장 401 실기 재현은 오너 일정 대기(수정 뒤 401 0건 유지).

## 4. 다음 후보 (오픈 후, 오너 결정 필요)

- 첫 로드 속도: 화면용 경량 기본 글꼴(인쇄용 원본 글꼴 분리), 글꼴 대기 상한 축소, 첫 로드 중복 조회(세션·템플릿셋) 제거, vendor 청크 분할.
- 인증 보강: 저장소 토큰보다 「이 탭의 토큰」 우선(우선순위 낮음).
- 관리자 기한 파기 경로에도 세션 미연결 변환 잡 정리 적용, 변환 잡의 `editSessionId` 채우기.

## 5. 상시 함정 (10-04 문서 §6 에 더해)

- DB 시각은 UTC. `docker logs --since` 에는 `Z` 를 붙인다(없으면 서버 현지 시각으로 해석돼 잘못 센다).
- 세션 테이블은 `file_edit_sessions` 다(`edit_sessions` 는 레거시 별개 테이블). `worker_jobs.edit_session_id` 는 utf8mb3 라 `COLLATE utf8mb4_unicode_ci` 를 붙이면 오류가 난다.
- 운영 DB 는 승인 없이 SELECT 만, `SET STATEMENT max_statement_time=N FOR` 를 붙인다.
- `.env` 를 바꾸면 api 재생성 → nginx 재시작 → 기동 로그 `[FLAGS-CHECK] api ok` 확인. 바꾸기 전 `.env` 를 백업한다(`~/backups` 는 7일 뒤 자동 삭제되므로 그 밖에 둔다).
- 커밋 전 세 가지가 모두 0건이어야 한다: `gitleaks protect --staged`, `node scripts/check-source-exposure.mjs`, 추가 줄 금지어 검사. 공개 저장소에는 파트너명·주문/세션/잡 id·운영 주소·운영 실측치를 쓰지 않는다(코드 주석 포함).
- push 는 검증한 전체 해시로 `git push origin "${S}:refs/heads/<branch>"`. 머지는 master 가 조상인지 확인 → master push → 같은 해시를 `p1-calendar-2026-10-17` 에도 push → 공용 체크아웃 `merge --ff-only` → PR·Vercel·사이트 200 확인.
- 문서만 바뀐 push 의 Vercel 배포는 Canceled 가 정상이다.

## 6. 세션 종료 규칙

- 작업 묶음마다 비공개 시작 프롬프트와 다음 이슈 기록을 갱신한다. 이 문서는 상태가 크게 바뀔 때 새 날짜로 만든다(옛 문서 머리말에 정본 이동 한 줄만 추가).
- 비공개 결정·근거·운영 수치는 `../_private_notes/<wave>/` 에만 둔다.
- 세션 히스토리(`~/.claude/projects` 등)는 삭제·이동하지 않는다.
