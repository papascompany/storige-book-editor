# RESUME PROMPT — 2026-12-28 (Storige · 본진 CTO 세션 · 파트너 협업)

> **이 문서가 최신 날짜 정본이다.** 새 세션이 바로 일할 수 있도록 현재 상태·대기·후보·함정만 압축했다.
> 이력 위치:
> - 12-21 이전: `RESUME_PROMPT_2026-12-21.md` 이하 옛 RESUME 문서
> - 12-21 ~ 12-28 경위: `docs/CONTRACT_FREEZE.md` v1.43 과 `git log`
> - 비공개 결정·근거·운영 수치(저장소 밖, 경로만): `../_private_notes/wave10/`, `../_private_notes/wave12/`
>
> 옛 문서와 서술이 충돌하면 이 문서가 우선한다. 이 문서도 2026-12-28 시점의 스냅샷이므로 파일·Git·운영 상태로 다시 확인하고 쓴다.

---

## 1. ▶ 새 세션 시작 절차

1. `CLAUDE.local.md` 는 운영 규칙과 참조 위치만 확인한다. 키·비밀번호는 열지도, 출력·복사하지도 않는다.
2. 상세 시작 프롬프트(승인 규칙·작업 위치·현재 상태·턴 규칙)는 비공개 `../_private_notes/wave12/STORIGE_MAIN_SESSION_START_PROMPT_2026-12-28.md` 가 정본이다. 이 문서보다 먼저 읽고 그 순서를 따른다. 다음 이슈 기록은 `../_private_notes/wave12/NEXT_ISSUES_2026-10-15.md` 끝부분.
3. `git log --oneline -15`·`git status -sb` 로 상태를 본다. 공용 체크아웃 `storige/` 의 타 세션 파일(docs/SHOPIFY_*, docs/SITE_CATALOG_*, .tmp-verify-combos/ 등)은 건드리지 않는다. 코드 작업은 별도 워크트리에서 하고, `git add` 는 명시 경로로만 한다.
4. SSH 가 필요하면 `ssh-add -l` 을 먼저 확인한다. 접속 대상은 `CLAUDE.local.md` 에 적힌 하나뿐이고 다른 사용자명은 시도하지 않는다.
5. 런타임: `export PATH="/opt/homebrew/opt/node@24/bin:$PATH"`

## 2. 현재 상태 (2026-12-28)

- **코드 master = 운영 api = `7668041c`**(이 문서 커밋은 그 뒤의 문서 전용). 편집기·admin 은 master push 때 Vercel 자동 배포.
- **계약**: `docs/CONTRACT_FREEZE.md` 최신 v1.43, 「운영 반영됨」.
- **12-21 이후 운영 반영**

| 커밋 | 내용 | 문서 |
|---|---|---|
| `3027d4ca` | 사이트가 기록되지 않은 확정 파일은 사이트 키로 삭제·만료 예약할 수 없음(`403 FILE_SITE_UNASSIGNED`) | 계약 v1.43 |
| `d9c1de7c` | 첫 화면 JS 축소, 편집 화면 청크·기본 폰트 미리 받기 | `docs/EDITOR.md` §22.1 |
| `5f2fa725` | 기본 폰트를 기본 글자·한자 조각으로 분할(`library_fonts.web_sources`), 운영 등록 완료 | `docs/EDITOR.md` §22.2 |
| `5d7214e0` | 관리자 영구 삭제도 세션 미연결 변환 잡과 원본을 함께 삭제 | `docs/FILE_LIFECYCLE_INTEGRITY_DESIGN_2026-06-19.md` §4.1 |
| `50b02e06` | 세션 미연결 검증·미리보기 잡, 미리보기 이미지, 다시 완료하기 전 원본도 삭제 | 같은 문서 §4.1 |
| `7668041c` | 이전 편집기 PDF 와 고객이 바꾼 첨부 PDF 도 삭제 | 같은 문서 §4.1 |

## 3. 대기·추적

- **보완 뒤 첫 실제 세션 영구 삭제**(관리자 또는 파트너)가 생기면 api 로그와 DB SELECT 로 확인한다: 이전 PDF·미연결 잡·미리보기 폴더가 남지 않았는지, 공유 파일은 남았는지. 임시 DB 에서는 확인했고 운영에서는 아직 실행된 적이 없다.
- 실물 휴대폰·카카오톡 인앱에서 한자를 넣은 주문 1건 완료 확인(오너 일정). 문제가 있으면 `web_sources` 를 `NULL` 로 되돌린다.
- 잠긴 시험 세션 1건은 오너가 잠김 안내 문구를 확인할 때까지 보류.

## 4. 다음 후보 (오너 결정 필요)

- 첫 화면 추가 개선: 첫 로드 중복 조회(세션·템플릿셋) 제거, Bold 등 다른 폰트 분할.
- 잡 기록이 없는 미리보기 이미지 폴더 정리(내용 확인 뒤 승인).
- 사이트가 비어 있는 옛 파일의 사이트 기록 채우기(운영 DB 쓰기).
- 변환·검증·미리보기 잡을 만들 때 세션 id 를 칼럼에 채우는 근본 수정.
- 인증 보강: 저장소 토큰보다 「이 탭의 토큰」 우선(우선순위 낮음).

## 5. 상시 함정 (10-04 문서 §6 에 더해)

- DB 시각은 UTC. `docker logs --since` 에는 `Z` 를 붙인다(없으면 서버 현지 시각으로 해석돼 잘못 센다).
- 세션 테이블은 `file_edit_sessions` 다(`edit_sessions` 는 레거시 별개 테이블). `worker_jobs.edit_session_id` 는 utf8mb3 라 `COLLATE utf8mb4_unicode_ci` 를 붙이면 오류가 난다.
- 운영 DB 는 승인 없이 SELECT 만, `SET STATEMENT max_statement_time=N FOR` 를 붙인다.
- `.env` 를 바꾸면 api 재생성 → nginx 재시작 → 기동 로그 `[FLAGS-CHECK] api ok` 확인. 바꾸기 전 `.env` 를 백업한다(`~/backups` 는 7일 뒤 자동 삭제되므로 그 밖에 둔다).
- 커밋 전 세 가지가 모두 0건이어야 한다: `gitleaks protect --staged`, `node scripts/check-source-exposure.mjs`, 추가 줄 금지어 검사. 공개 저장소에는 파트너명·주문/세션/잡 id·운영 주소·운영 실측치를 쓰지 않는다(코드 주석 포함).
- push 는 검증한 전체 해시로 `git push origin "${S}:refs/heads/<branch>"`. 머지는 master 가 조상인지 확인 → master push → 같은 해시를 `p1-calendar-2026-10-17` 에도 push → 공용 체크아웃 `merge --ff-only` → PR·Vercel·사이트 200 확인.
- 문서나 API 만 바뀐 push 의 Vercel 배포는 Canceled 가 정상이다(GitHub 에는 success 로 보인다).
- api 배포 전 현재 이미지를 `storige-api:rollback-<해시>` 로 태그한다. nginx 재시작 직후 몇 초는 502 가 날 수 있다.
- 폰트 원본(`file_url`)은 PDF 외곽선에 쓰이므로 `web_sources` 를 등록해도 지우지 않는다(`docs/EDITOR.md` §22).
- 로컬 임시 DB 를 띄우려고 OrbStack 을 켜면 다른 프로젝트 컨테이너도 함께 뜬다. 원래 꺼져 있었으면 끝나고 다시 끈다.

## 6. 세션 종료 규칙

- 작업 묶음마다 비공개 시작 프롬프트와 다음 이슈 기록을 갱신한다. 이 문서는 상태가 크게 바뀔 때 새 날짜로 만든다(옛 문서 머리말에 정본 이동 한 줄만 추가).
- 비공개 결정·근거·운영 수치는 `../_private_notes/<wave>/` 에만 둔다.
- 세션 히스토리(`~/.claude/projects` 등)는 삭제·이동하지 않는다.
