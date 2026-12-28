# Storige 플랫폼 연동 가이드 (외부 파트너용)

> **Shopify 구현 계획 (2026-10-15)**: Shopify 신규 앱 개발은 [Editor·PDF Worker 개발 정본](https://github.com/papascompany/storige-book-editor/blob/master/docs/SHOPIFY_ORCHESTRATION_DEVELOPMENT_GUIDE_2026-10-15.md)과 [시각화](https://github.com/papascompany/storige-book-editor/blob/master/docs/SHOPIFY_ORCHESTRATION_DEVELOPMENT_GUIDE_2026-10-15.html)를 따릅니다. 이 문서의 현행 파트너 API·임베드 계약은 그대로 적용되며, 아래 Shopify 유형 3은 아직 운영 계약이 아닙니다. 새 정본은 Shopify 설치·몰별 release/binding·편집/PDF 검증·checkout·order handoff의 추가 개발 범위를 정의합니다.

> **작성일:** 2026-06-20
> **최종 갱신:** 2026-11-22 — 색 처리 CMYK 세트의 편집 완료 파일 CMYK 변환(CONTRACT_FREEZE v1.33 — **2026-11-22 12:21 KST 운영 적용**): `editor.complete` `files` id 가 CMYK 변환본(쪽 크기·쪽수·썸네일 같음), 변환 실패 시 미완료 + `editor.error SAVE_FAILED`(3.2), 완료 검증 잡 서버 스탬프 `orderOptions.expectedColorMode` 와 `CMYK_STRUCTURE_DETECTED` 생략(5.3.1) — 호스트 변경 없음 · [이전 2026-10-26] 캘린더·사진인화 후속(CONTRACT_FREEZE v1.26~v1.30, **전부 ADDITIVE — 동작 변경 없음, 2026-10-26 13:58~14:17 KST 운영 반영**(편집기·관리자 13:58, api 14:17; master `93d11eab`)): 템플릿셋 `productProfile.calendar` 선택 키 `yearPolicy?`·`show.yearTitle?`·`show.minorTerms?`·`skins?`(v1.26·v1.27·v1.29), 편집 세션 `metadata.calendar` 편집기 기록 키 `yearDeltas?`·`skinKey?`·`skinUploads?`(v1.26·v1.29·v1.30), 완료 검증 잡 `orderOptions.bleed` 기본값이 재단선 세트에서 세트 도련값(v1.28 — 영향 세트 1, 파트너 매핑 없음) · 벽걸이 1단 프로파일 14쪽 단면(3.1) · [이전 2026-10-24] `/api/docs` 응답 스키마 추가(동작 변경 없음): 작업 조회·생성 응답의 OpenAPI 스키마 `PartnerJobViewDto`(2.2 단계 5a 「작업 응답 키」의 14개 키) — 2026-10-17 04:31Z 운영 반영 · [이전 2026-10-20] 사진인화 상품 프로파일(CONTRACT_FREEZE v1.25 ADDITIVE 4건 — 템플릿셋 `productProfile.kind 'photo-print'`+`photoPrint` 블록 · `editor.complete`/레거시 `storige:completed` 선택 키 `items?`+`product.kind 'photo-print'`(3.2) · 세션 `metadata.items`(3.3) · 런처 `launch` `items` 입력 규칙과 deliverables `items?`·`files[].copies`/`label` 원천·`errorCode?`/`errorDetail?`·`status 'failed'` 새 원인(3.7) · 완료 검증 잡 `orderOptions.bleed` 0(5.3.1)) + 보정 2건(세션 `metadata.productProfile` 서버 소유 키 전환 — 3.3·3.7.3, 웹훅 `synthesis.*` `revision?` 는 편집 완료 자동 sheet-map 잡에도 실림 — 5.2·3.7.8) — **2026-10-21 15:55~16:00 KST 운영 반영**(master `11383962`) · [이전 2026-10-19] 상품 프로파일·캘린더 편집 모드(CONTRACT_FREEZE v1.22 ADDITIVE 3건 — 템플릿셋 조회 응답 `productProfile`(기본 `null`)·`editor.complete`/레거시 `storige:completed` 선택 키 `product`·세션 `metadata.productProfile`/`calendar`, 캘린더 세트 완료 PDF = 26쪽 단일 PDF — 3.1·3.2·3.3·3.4·5.3.1) — **2026-10-18 00:48 KST 운영 반영**(master `af900212`) · 낱장 정확 쪽수 판정·검증 잡 `orderOptions` 선택 필드 `productKind`·`pageStep`·`postProcessColorRule`·`duplex-split` 세트 편집 완료 자동 분리 잡 기대 쪽수 입력(v1.21 — 2.2 단계 4·2.4·3.4·5.1·5.3.1) — **2026-10-17 운영 반영** · 편집 세션 런처 `POST /api/v1/sessions/launch`·`GET /api/v1/sessions/:id/deliverables`·`POST /api/v1/sessions/:id/synthesize`·웹훅 `synthesis.*` `revision?`(v1.23)·시트 맵 출력 `sheet-map`(v1.24) — 새 절 3.7·1.7·3.3·5.1·5.2, **2026-10-21 15:55~16:00 KST 운영 반영**(master `11383962`; P2-a~d 일괄, 기록은 DEPLOYMENT 「P2-d」 절) · 기존 동결 표면(`/embed` 파라미터 12종·postMessage 엔벨로프·`editor.complete` `files`/`pages` 중첩 구조·v1 22 오퍼레이션·웹훅 서명식) 불변 · [이전 2026-10-14] 작업 조회·생성 응답은 정해진 14개 키만 싣고 검증 작업 판정 결과는 `result.result` 에 담김(2.2 단계 5a 「작업 응답 키」) — 전환 완료 통지 시각부터 · 5.1 `GET /api/worker-jobs/:id/output` 행의 산출물 회수 안내를 `output-url` 재발급으로 정정 · 2.2 단계 6·4.1 흐름도·5.1 `compose-mixed` 행의 compose-mixed 산출물 회수 안내를 `output-url` 서명 URL 재발급으로 정정, 4.1 흐름도의 compose-mixed 인증 표기를 4.2 와 맞춤(동작 변경 없음) · [이전 2026-10-13] v1 최종화 실패 응답 `errorDetail` 의 검증·합성 작업 실패 진단에 작업 오류 코드 `jobErrorCode` 추가(1.7) · 작업 상태 보고 라우트(`PATCH /api/worker-jobs/external/:id/status`·`/:id/status`)는 내부 워커 전용, 사이트 키 호출은 `404`(5.1) — 둘 다 api 배포 완료 통지 시각부터 · [이전 2026-10-12] v1 최종화 실패 응답 `errorDetail` 형식: 검증·합성 작업 실패 `{stage, jobStatus, result}`(항목은 `code`·`message`·`autoFixable`·`fixMethod`), 내부 처리 실패 `{code, reason}`(고정 사유 코드 3종)(1.7, api 배포 완료 통지 시각부터) · `editor.ready` `orientationMismatch` 표기(보낸 `width`·`height` 와 템플릿셋 판형의 방향 불일치 안내, 2026-07-09 부터 발신 — 3.2·3.1, 동작 변경 없음) · [이전 2026-10-06] 재편집(`sessionId`)은 세션에 기록된 템플릿셋으로 열림(URL `templateSetId` 는 생략 권장, 세션 세트 조회가 404 일 때만 보낸 세트로 1회 시도)·`editor.ready`/`storige:ready` `templateSetId` = 실제로 연 세트 + `templateSetMismatch` 추가·`editor.complete`/`storige:completed` `templateSetId`·`templateSetMismatch` 추가·편집 중인 디자인의 AI 패널 템플릿셋 전환 차단(3.1 재편집과 템플릿셋·3.2, 편집기 배포 완료 통지 시각부터) · [이전 2026-10-06] 편집 완료 내지 검증의 쪽수 판정이 편집기 쪽 단위(호스트 `pageStep` → 템플릿셋 쪽 단위)를 따름: 내지 펼침면 세트·2쪽 단위 상품의 쪽수 오탐 해소, 펼침면 세트의 `details.pageMultiple` 은 펼침 단위(5.3.1·2.6) · [이전 2026-10-06] 양장 싸바리 템플릿셋 표지: 표지 PDF 싸바리 전개 크기·`metadata.coverOutput` 키 추가·편집 완료 표지 검증 싸바리 전개 검사, 첫 세트 동화책 210×210 `9e768d01-f2f7-4a1e-a1f6-f1ff45cb2fcb`(3.1·5.3.1, 호스트가 상품 매핑을 그 세트로 바꾼 시각부터) · [이전 2026-10-05] 호스트 책등 규칙의 표지 모드 판정 기준을 표지 템플릿(내지펼침면 `regionScope:'inner'` 제외)으로 표기 정정(3.1, 동작 변경 없음) · 템플릿 작성 규약: 상품별 표지 책등 방식(표지펼침면/표지3분할)은 호스트가 정하고 Storige 는 그 방식대로 등록, 양장 표지 템플릿 크기 기준 = 업로드 검증 규격(싸바리 전개), 쪽 추가 단위는 호스트 상품등록 값과 템플릿셋 `pageStep` 일치(3.1·5.3.1) · 보낸 쪽수 범위(`pageCountMin`·`pageCountMax`)가 제본별 최소·최대 쪽수를 대신(3.1 상품별 쪽수 범위, 편집기 배포 완료 통지 시각부터) · 합성 입력 오류(`PDF_LOAD_FAILED`·`FILE_NOT_FOUND`·`INPUT_URL_REJECTED`) 즉시 `FAILED`·합성 실패 응답 `errorCode`·안내 문구 `errorMessage`·`errorDetail`(2.2 단계 5a) · 회원 세션 생성 서버 오류 시 같은 주문 세션으로 열기(3.3) · [이전 2026-10-03] 합성 작업 자동 재시도·작업 상태 고정·종결 웹훅 중복 생략·작업 응답 `editSessionId`(2.2 단계 5a·5b·1.7·5.2) · `session.*` 현재 미발신(5.2·3.3.3) · `editor.state` `pageCount`·`currentPage`·IIFE `getState()` 쪽수(3.2) · `sessionId` 단독 재오픈 실패 화면·편집기 '불러오기' 실패 `message` 고정 문구(3.1·3.2) · presigned `complete` 의 사이트 키(`X-API-Key`) 귀속(2.2·1.7) · 합성 산출 크기(2.3) · 작업 실패 코드 `JOB_STALLED`·`JOB_TIMEOUT_SWEPT`(2.2 단계 5a)·반복 중단 시 v1 최종화 실패(1.7) · 편집기 초기화 실패 code·고정 한국어 `message`(3.1·3.2) · `orderSeqno` 진입 실패 처리(3.3) · 첨부 채움본 크기(3.2) · 운영자 요청 감사 기록 범위(3.3.2) · 그 사이 변경은 각 절의 날짜 표기 참조 · [이전 2026-08-24] `editor.saved` 가 `ok:false, error:'EDITOR_BUSY'` 를 응답할 수 있음(3.2 표 하단) · 세션 API 테넌트 격리 확장: 회원 세션 상세/수정/완료/삭제/버전/목록/보관함 전부 JWT `siteId` ↔ 세션 `siteId` 대조(1.5) · [이전 2026-08-13] `compose-mixed` 빈 입력 `400 EMPTY_COMPOSE_INPUT` 승격(3.4) · 세션 자동조립 `assembleFromSession` 신설(3.4.1) · `compose-mixed` body `siteId` 하드닝(3.4)
> **대상:** 외부 파트너 개발자
> **상태:** 배포용 정본

> 본 문서는 외부 파트너 개발팀이 Storige 인쇄 백엔드와 연동하기 위한 기술 레퍼런스입니다.
> 코드/계약(엔드포인트·JSON·curl)은 언어중립적으로 작성되었으며, 복붙으로 바로 시작할 수 있도록 구성했습니다.
> 모든 API 키/시크릿/토큰 값은 `<PLACEHOLDER>` 로 표기되어 있습니다. 실제 값은 Storige 운영팀이 보안 채널로 별도 전달합니다.

---

## 0. 한눈에 보기 — 3가지 연동 유형 결정 매트릭스

Storige는 단일 인쇄 백엔드로서 여러 외부 파트너를 호스팅합니다. 각 파트너는 `sites` 테이블의 1 row = 1 테넌트로 격리됩니다. 어떤 연동 유형을 선택할지는 아래 매트릭스로 결정합니다.

| 유형 | 누가 편집기 운영 | Storige 담당 범위 | 대표 파트너 | 임베드 필요? | 결과 전달 방식 | 상태 |
|---|---|---|---|---|---|---|
| **유형 1** | 파트너 (자체 편집기) | PDF 생성/검증·합성·이행만 오프로드 | 100p Books | 아니오 (서버간 API) | `GET /files/:id/download/external` 다운로드 (폴링/웹훅) | 운영 중 |
| **유형 2** | Storige (`/embed` 임베드) | 편집·저장·합성·다운로드 전부 | bookmoa-mobile, ShareSnap | 예 (iframe 또는 IIFE) | Storige 내부 합성 → 다운로드 | 운영 중 |
| **유형 3** | Storige (`/embed` 임베드) | 임베드 편집 + 외부가 합성 결과파일만 수신 | Shopify (제안) | 예 | 웹훅/폴링 + 잡 output 회수 (compose-mixed 는 `files` 미등록 → `download/external` 불가, 3.4) | **미구현 (제안)** |

> **파트너 분류 근거(코드 검증):**
> - **유형 1 = 100p Books 단독.** 100p Books 어댑터는 서버사이드에서 `X-API-Key` 로 `upload/external`·`validate/external`·`download/external` + 보존 cron 만 사용하며 iframe/embed/postMessage 호출이 전혀 없습니다(진짜 자체편집기 오프로드 = 전략적 통합: PDF 저장/검증만 위탁).
> - **ShareSnap 은 유형 2(임베드)입니다.** 자체 편집기가 없고 Storige 편집기를 `/embed` iframe 으로 띄워 `shop-session` JWT + `parentOrigin` + `compose-mixed` 를 사용합니다. ShareSnap 고유 변형으로, 세션 `metadata.externalPhotos` 를 편집기 '공유방 사진' 탭(`useExternalPhotosStore`)에 주입하는 사진주입 흐름을 추가로 씁니다.
> - **PrintCard Studio(=JumboCard, 동일 서비스)** 도 유형 2(임베드)이나 현재 **보류** 상태입니다. `StorigeEditorHost` 가 `<iframe>` + `source === "storige-editor"` postMessage 수신으로 구현되어 있습니다.

**유형 선택 가이드:**
- 이미 자체 Fabric/렌더러로 PDF를 만들 수 있고 Storige의 인쇄 검증·합성·보존 인프라만 필요하다 → **유형 1**
- 편집 UI 자체를 Storige에 위임하고 싶다 (편집기 개발 부담 회피) → **유형 2**
- 유형 2로 편집은 위임하되 최종 합성 결과를 자체 시스템(예: Shopify 주문)으로 끌어와야 한다 → **유형 3 (현재 빌딩블록 조합, 일부 갭 있음 — 4장 참조)**

---

## 1. 공통 기반

### 1.1 온보딩 절차

> **중요:** 파트너 셀프서비스 등록은 존재하지 않습니다. 모든 Site(테넌트)는 Storige 운영자가 Admin에서 생성합니다. 파트너는 아래 양식을 보안 채널로 요청하고, 발급된 키를 보안 채널로 수령합니다.

**절차:**
1. 파트너 → Storige 팀에 아래 양식 전달
2. Storige 운영자가 Admin(JWT + ADMIN/MANAGER 권한)에서 `POST /api/sites` 로 Site 생성
   - `editor_auth_code` 자동 생성 (`sk-storige-{48hex}` 형식 = `sk-storige-` 접두 + 24바이트 hex)
   - `worker_auth_code` 는 생성 시 명시하지 않으면 코드상 `editor_auth_code` 와 **동일 값**으로 시드됩니다 (`workerAuthCode = dto.workerAuthCode || editorAuthCode`). 단 `regenerate` 로 분리될 수 있으므로 파트너는 두 값이 다를 수 있다고 가정하고 단일 키로 취급하세요 (1.2 참조).
3. Storige 운영자가 API Key를 보안 채널로 파트너에게 전달
4. (프로덕션 전) `allowedOrigins` 수정(`PUT /api/sites/:id`) + (임베드 시) `frameAncestors` 등록(`PUT /api/sites/:id`) + `uploadCallbackUrl` 수정(`PUT /api/sites/:id`)
   > 임베드 도메인 허용은 **운영자의 `frameAncestors` 등록만으로 반영**됩니다 — 편집기 재배포는 필요 없습니다(캐시 2단으로 반영까지 최대 약 2분, 1.5 참조).

**온보딩 요청 양식 (파트너 → Storige 팀):**

```
파트너 서비스명:          <예: ShareSnap>
서비스 도메인:            <예: app.example.com>
연동 유형:                <유형 1 | 유형 2 | 유형 3>
[브라우저 임베드 시] 허용 Origin 목록(allowedOrigins):
                          <예: https://app.example.com, https://staging.example.com>
[웹훅 수신 시] uploadCallbackUrl:
                          <예: https://api.example.com/storige/webhook>
회원번호 체계(정수):      <파트너 자체 정수 회원번호 발급 방식>
보존정책(retentionDays):  <예: 14 / 0=영구>
대용량 검증 필요?:        <현재 2GB까지 검증 가능. 2GB 초과가 필요하면 운영팀 사전 협의 — 1.4 참조>
환경:                     <dev | staging | prod>
```

### 1.2 인증 (X-API-Key · v1 Bearer)

Storige는 외부 파트너를 두 방식으로 인증합니다.

**(A) 서버간 / 브라우저 직결 — `X-API-Key` 헤더**

- DB `sites` 테이블에 대조됩니다.
- 각 Site는 **두 개의 코드**를 보유: `editor_auth_code`, `worker_auth_code`. 가드는 이 순서로 매칭하여 `role='editor'` 또는 `role='worker'` 를 설정합니다.
- **현재 프로덕션에서는 두 코드가 사이트별로 동일 값으로 시드됩니다** (생성 시 worker 코드 미지정이면 editor 코드 복사). 즉 editor/worker 구분은 구조적 배선일 뿐, 오늘 기준 별개의 키로 강제되지 않습니다.
- **파트너는 단일 키를 전권(editor + worker 모두) 키로 취급해야 합니다.** 키가 유출되면 양쪽 권한이 모두 노출됩니다.

```
X-API-Key: <YOUR_SITE_API_KEY>
```

> **내부 워커 키(`WORKER_API_KEY`)의 의미:** 가드는 매칭된 키가 env `WORKER_API_KEY` 와 같으면 `role='worker'` 로 강제하고 **테넌트 스코프를 바이패스**합니다(모든 잡 접근). 이는 Storige 내부 워커 전용이며 외부 파트너에게 공유되지 않습니다. 파트너 사이트 키는 항상 자기 테넌트 잡으로만 스코핑됩니다.

**(B) 편집기 임베드 — shop-session JWT (유형 2/3)**

- 파트너 **서버**가 먼저 `X-API-Key` 로 보호된 `POST /api/auth/shop-session` 을 호출하여 회원 정보를 넘기고, 단기 JWT `accessToken`(1시간) + `refreshToken`(30일)을 받습니다.
- 편집기 번들은 그 Bearer JWT를 사용합니다. JWT에는 API 키의 Site에서 복사된 `siteId`/`siteName` 이 박혀 있어, 테넌트가 키 → 편집기 세션으로 전파됩니다.

**키 종류·분리·보관 원칙:**
- API Key는 **반드시 서버에서만** 사용 (브라우저에 노출 금지).
- 키는 `sites` 테이블에 평문 저장되며 동등 비교로 조회됩니다 (해싱 없음). → **키 비밀유지가 서버간 보안의 전부입니다.**
- 키 회전은 **운영자만 수행**합니다 (파트너 직접 불가 — 운영팀에 요청). 회전 대상은 editor/worker 를 따로 또는 함께 지정할 수 있고, 각각 **독립 난수**로 재생성되므로 회전 후 두 값이 달라질 수 있습니다.
- `WORKER_API_KEY`(내부 전용 환경키)는 절대 외부 파트너에게 공유되지 않습니다.

**(C) Partner API v1 (`/api/v1/*`) — `Authorization: Bearer` 또는 `X-API-Key`**

- v1 전용 가드는 두 헤더를 **병행 수용**합니다. 둘 다 보내면 `Authorization` 이 우선이고, **두 값이 다르면 `401 ERR_UNAUTHORIZED`** 입니다 (어느 키로 인증할지 단정할 수 없어 모호성을 거부).
- **v1 에는 무인증 라우트가 0건입니다.** `GET /api/v1/ping` 도 키를 요구하므로 온보딩 시 키 확인 스모크로 그대로 쓸 수 있습니다.
- v1 발급 키에는 환경(`test` | `live`)이 내재하며 데이터가 완전히 격리됩니다. 위 (A) 의 `sites` 키로 v1 을 호출하면 `live` 로 취급됩니다. `test` 키가 live 전용 라우트를 호출하면 `403 ERR_ENV_MISMATCH` 이나, **오늘 기준 live 전용으로 마킹된 v1 라우트는 없습니다**.
- v1 은 §5.1 의 레거시 외부 표면과 **별개 계약**입니다 (경로·에러 봉투·리밋·멱등이 다릅니다). 공통 계약은 1.7 참조.

### 1.3 Base URL · 환경

| 환경 | 종류 | URL |
|---|---|---|
| 프로덕션 | API | `https://api.papascompany.co.kr/api` |
| 프로덕션 | Editor | `https://editor.papascompany.co.kr` |
| dev / staging | — | TBD (온보딩 시 별도 전달) |

### 1.4 파일 한도 (크기 · 콘텐츠타입 화이트리스트)

| 경로 | 최대 크기 | 비고 |
|---|---|---|
| 서버 경유 multipart 업로드 (`/files/upload`, `/files/upload/external`) | **100 MB** | `multer` 한계 + PDF만 |
| presigned 단일/멀티파트 직결 (R2) | **2 GB** | `MAX_EXPECTED_SIZE` |

**콘텐츠타입 화이트리스트 (presigned `contentType`):**

```
application/pdf
image/jpeg
image/png
image/webp
image/gif
```

- 화이트리스트 외는 `400 UNSUPPORTED_CONTENT_TYPE`.
- **`image/svg+xml` 은 명시적으로 제외됩니다.** 이유: `/files/:id/raw` 가 `@Public` 인라인 서빙이므로, SVG가 인라인 서빙되면 Stored XSS 위험이 있습니다.
- 서버 경유 PDF 업로드는 `mimetype !== 'application/pdf'` 면 `400 UNSUPPORTED_FORMAT`.

> ⚠️ **크기 상한 — 파트너가 기준으로 삼을 값은 셋뿐입니다.**
>
> | 경로 | 현재 상한 |
> |---|---|
> | v1 직접 업로드(멀티파트) | **100 MB** |
> | presigned 업로드 | **2 GB** |
> | 워커 PDF 검증 | **2 GB** |
>
> 업로드 상한과 검증 상한이 같으므로, 업로드에 성공한 PDF 는 크기 때문에 최종화에서 막히지 않습니다. 검증 상한을 넘는 파일을 `validate/external` 에 넣으면 즉시 `FAILED`('N MB를 초과합니다')로 거부됩니다. 2 GB 를 넘는 파일이 필요하면 온보딩 양식에 명시하세요 — 상한 상향은 운영팀 작업이며 사전 협의가 필요합니다.

### 1.5 보안 모델

**`/files/:id/raw` — 이미지 전용**
- `RAW_SERVE_TYPES = {image/jpeg, png, webp, gif}` 만 서빙합니다.
- content PDF·합성 PDF·svg·html은 코드로 `404` 처리됩니다 (스트림 파기 후 404).
- 이유: content PDF가 동일 `files` 테이블에 `status=ready` 로 공존하고, 편집기가 게스트 presigned(`type:content`)로 올리므로 content-type만이 안전 판별자입니다. PDF의 무인증 노출을 차단합니다.

**content PDF 다운로드 권한 경계 (JWT vs X-API-Key + site)**
- 내부 사용자: `GET /files/:id/download` — **JWT** + 소유자/staff 검증 (2026-05-03 패치로 `@Public` 제거. UUID 유출 시 무인증 다운로드 회귀 차단).
- 외부 파트너: `GET /files/:id/download/external` — **X-API-Key** + `assertSiteAccess`(file.siteId가 caller.siteId와 일치하거나 NULL일 때만 허용, 불일치 시 `404`로 존재 은닉).

**테넌트 식별 = API 키만**
- 테넌트는 **어떤 API 키가 매칭되었는지로만** 결정됩니다. Origin이나 별도 site 헤더는 테넌트 결정에 쓰이지 않습니다.
- Origin↔키 결합(confused-deputy 방어)은 현재 없습니다. 파트너 키는 비-브라우저 컨텍스트에서 어디서든 동작합니다 → **키 비밀유지가 유일한 보안 경계입니다.**

**세션 API 테넌트 격리 (2026-08-23 확장)**
- `memberSeqno` 는 **사이트별 독립 번호공간**입니다(파트너 A 의 회원 123 ≠ 파트너 B 의 회원 123). 이제 회원 세션 라우트 전부가 shop-session JWT 의 `siteId` 와 세션의 `siteId` 를 대조합니다:
  - `GET /api/edit-sessions/:id` · `PATCH /api/edit-sessions/:id` · `PATCH :id/complete` · `DELETE :id` · `GET|POST :id/versions[...]` — 타 사이트 세션이면 소유 여부와 무관하게 **`404 SESSION_NOT_FOUND`** (존재 은닉 — "없음"과 "남의 것"이 같은 응답).
  - `GET /api/edit-sessions`(orderSeqno/memberSeqno 조회) · `GET /api/edit-sessions/my`(편집보관함) — 타 사이트 세션은 **조용히 목록에서 제외**됩니다(에러 없음, `total` 도 제외 후 값).
- 통과 조건: JWT 에 `siteId` 가 없거나(레거시 토큰) 세션에 `siteId` 가 없으면(구 데이터) 기존 동작 그대로 통과합니다. Storige 운영자(admin/manager)와 내부 워커는 전 테넌트 예외입니다.
- **실무 영향**: 한 회원의 세션은 **그 세션을 만든 사이트의 shop-session JWT 로만** 보이고 수정됩니다. 한 파트너가 여러 Site 를 발급받아 운영하는 경우, 서로 다른 Site 의 JWT 로는 상대 Site 에서 만든 세션의 재편집·보관함 노출·합성 준비가 되지 않습니다 — 같은 회원 풀을 공유하려면 Site 를 하나로 쓰세요. 재편집이 갑자기 `404` 가 나거나 보관함이 비면, 진입 JWT 를 발급한 API 키의 Site 와 세션 생성 시점의 Site 가 같은지부터 확인하세요(서버 로그에 `[tenant-scope]` 경고가 남습니다).
- 참고: 게스트 세션 저장(`guest/:id` + `X-Guest-Token` 헤더)·`compose-mixed`(3.4)·`/external`(X-API-Key) 경로는 각자의 기존 격리 규칙 그대로이며 이번 확장의 영향이 없습니다.

**회원 경로의 회원 식별 (2026-10-01)**
- `GET`·`PATCH`·`DELETE /api/edit-sessions/:id`, `PATCH :id/complete`, `POST guest/migrate`, `GET /api/edit-sessions/my`, 목록 `GET /api/edit-sessions`(`memberSeqno`·`orderSeqno` 조회 포함), 세션 버전 조회·복원(`GET :id/versions`·`GET :id/versions/:vid`·`POST :id/versions/:vid/restore`)은 shop-session 토큰의 회원 번호가 **1 이상 정수**일 때만 회원으로 취급합니다. shop-session 발급의 `memberSeqno` 는 0 이상 정수이고, 0 은 비회원 방문자입니다(3.1).
- 회원 번호 0 토큰의 결과:
  - 비회원(게스트) 세션 조회 `GET :id` → `403 GUEST_TOKEN_REQUIRED`. 비회원 세션은 `GET /api/edit-sessions/guest/:id` + `X-Guest-Token` 헤더로 조회합니다(편집기는 이 경로를 씁니다 — 3.3 비회원 세션 재오픈).
  - 삭제 `DELETE :id` → `403 PERMISSION_DENIED`. `PATCH :id`·`:id/complete` 에서도 회원 세션 소유자로 인정되지 않습니다(`403 PERMISSION_DENIED`).
  - `guest/migrate` → `403 AUTH_REQUIRED`.
  - `GET /api/edit-sessions/my` 는 회원 번호가 1 이상 정수가 아니면 빈 목록 `{sessions:[], total:0}` 입니다. 목록 `GET /api/edit-sessions` 의 본인 세션 조회(기본·`?orderSeqno=` 본인 필터)도 빈 목록이고, `?memberSeqno=` 조회는 `403 FORBIDDEN_MEMBER_QUERY` 입니다.
  - 세션 버전 조회·복원(`:id/versions` 계열)에서 회원 세션 소유자로 인정되지 않습니다(`403 PERMISSION_DENIED`).
- 편집 세션 생성 `POST /api/edit-sessions` 는 shop-session 토큰의 회원 번호로 세션을 만듭니다(본문 `memberSeqno` 는 쓰지 않습니다). 회원 번호가 1 이상 정수가 아니면 `400 MEMBER_REQUIRED` 입니다(3.1).
- 회원 경로의 세션 응답(`GET`·`PATCH :id`, `:id/complete`, `:id/versions/:vid/restore`)에는 비회원 세션의 `guestToken` 이 들어가지 않습니다. 목록 `GET /api/edit-sessions`(`?orderSeqno=` 포함)의 비회원 세션 항목에도 `guestToken` 이 없고 `guestExpiresAt` 은 들어 있습니다. 비회원 작업 승계용 `guestToken` 은 지금처럼 `editor.complete`(`needsAuth:true`)로 전달됩니다(3.2·3.3).

**CORS / allowedOrigins (브라우저 한정, 테넌트 경계와 별개)**
- 결정 순서: (a) Origin 없음(curl/서버간) → **무조건 허용**; (b) 정적 env `CORS_ORIGIN`/localhost → 허용; (c) `*.vercel.app` / `*.papascompany.co.kr` 정규식 → 허용; (d) DB의 활성 사이트 `allowed_origins` 합집합(60초 캐시) → 허용; 그 외 차단+로깅.
- `credentials: true`, 허용 헤더에 `X-API-Key` 포함.
- ⚠️ **Origin 없는 요청은 무조건 통과합니다.** 따라서 서버간 API 키 호출은 Origin 제한을 받지 않으며, allowedOrigins는 브라우저 내 방어이지 테넌트 경계가 아닙니다.

**iframe 임베드 (CSP frame-ancestors)**
- `/embed` 응답의 `Content-Security-Policy: frame-ancestors` 는 **정적 baseline + 등록된 파트너 도메인**으로 합성됩니다. 정적 baseline(자체 도메인 계열 · `*.vercel.app` · localhost)은 편집기 배포에 고정돼 있고, 그 밖의 파트너 도메인은 운영자가 `PUT /api/sites/:id` 의 `frameAncestors` 에 등록하면 편집기가 `GET /api/frame-ancestors` 로 읽어 **재배포 없이** 반영합니다.
- 반영 지연은 **최대 약 2분**입니다 — 서버 HTTP 캐시(`Cache-Control: max-age=60`)와 편집기 미들웨어 캐시(60초)가 **직렬로 겹치기** 때문입니다(60 + 60). 등록 직후 1분 남짓에 확인하고 "반영 실패"로 단정하지 마세요. 조회 실패·타임아웃 시에는 정적 baseline 이 그대로 적용되어 **기존 임베드가 끊기지 않습니다**.
- 합성은 **추가만 가능**합니다(정적 baseline 의 상위집합만 만들어짐) — 등록으로 이미 허용된 도메인을 줄일 수는 없습니다.
- 등록 가능한 값은 `https://app.example.com` / `https://*.example.com` 처럼 **스킴 + 호스트(+포트)** 형태뿐입니다. 경로가 붙은 값·스킴 없는 값·전면 와일드카드(`*`)·TLD 단독 와일드카드(`*.com` 류)는 CSP 합성 단계에서 **조용히 제외**되므로, 등록 후 실제 임베드로 반영을 확인하세요.
- `frameAncestors` 등록은 **운영자 표면(`PUT /api/sites/:id`)** 전용입니다 — 파트너 셀프서비스 등록 경로는 없습니다(1.1 참조). 사이트당 최대 50개.

**시크릿 취급**
- API 키·refreshToken은 로그/리퍼러에 노출되지 않도록 주의 (임베드 URL에 토큰이 쿼리로 실립니다 — 1.2(B), 3장 참조).
- 파트너 API 키는 운영자가 회전할 수 있습니다. **회전 즉시 이전 키는 무효**가 되므로, 회전 통보를 받으면 파트너 서버의 키를 교체하세요. 회전이 필요하면 운영팀에 요청하세요 (1.2 참조).

### 1.6 에러 · 레이트리밋

| 항목 | 값 |
|---|---|
| `shop-session` / refresh 라우트 | `@Throttle 20/min` (단일 파트너 서버 IP 기준 설정) |
| `presigned-upload-public` / `multipart/init` | `20 / 60s` |
| `multipart/sign` | `600 / 60s` (파트당 1콜) |
| `multipart/complete` / `abort` / `:id/complete` | `30 / 60s` |
| `/files/:id/raw` | `120 / 60s` |
| `/files/:id/thumbnail` | `60 / 60s` (캐시 1h `private`) |

> 다중 IP 또는 고볼륨 파트너는 `shop-session` 20/min 한계에 걸릴 수 있습니다 (코드상 상향 필요로 명시됨). 온보딩 시 협의하세요.

**공통 에러 코드:** `401`(invalid/suspended key), `400`(UNSUPPORTED_FORMAT / UNSUPPORTED_CONTENT_TYPE / class-validator 검증 오류 등), `404`(존재 은닉 포함), `503 STORAGE_NOT_S3`(presigned인데 driver≠s3).

**Partner API v1 (`/api/v1/*`) 레이트리밋 — 위 표와 별개 체계입니다.**

| 버킷 | 기본값 | 적용 라우트 |
|---|---|---|
| general | **300 req/min** (API 키 단위) | 아래 heavy 외 전부 |
| heavy | **100 req/min** (API 키 단위) | 자산 투입 5종(`POST`/`PUT books/{uid}/pdf-cover` · `POST`/`PUT books/{uid}/pdf-contents` · `POST books/{uid}/photos`) + `POST books/{uid}/finalization` + `GET books/{uid}/pdf` |

- 초과 시 `429 ERR_RATE_LIMITED` + **`Retry-After`**(초) 헤더. 이 값을 준수해 재시도하세요.
- ⚠️ **`X-RateLimit-*` 잔량 헤더는 보내지 않습니다.** 선제 회피가 불가능하고 429 를 받은 뒤 대응하는 반응형 처리만 가능합니다. 다수 도서를 동시에 폴링하면 general 버킷에 닿을 수 있으니, 완료 통지는 **웹훅을 정본 경로**로 두고 폴링은 백스톱으로만 쓰세요.

### 1.7 Partner API v1 (`/api/v1/*`) — 공통 계약

> **신규 연동은 이 표면으로 시작하세요.** §5.1 의 레거시 외부 표면(`/api/files/*` · `/api/worker-jobs/*`)은 기존 파트너 호환을 위해 유지되지만, 경로·에러 봉투·멱등·리밋이 서로 다른 **별개 계약**입니다. 두 표면을 한 요청 흐름에 섞지 마세요.

**표면 규모:** 16 경로 / 22 오퍼레이션 — `ping` 1 · `book-specs` 3 · `books` 11 · `webhooks` 7 (전량 목록은 5.1). 전부 파트너 키가 필요합니다.

> **편집 세션 런처 3라우트 — 2026-10-21 15:55~16:00 KST 운영 반영(master `11383962`):** `POST /api/v1/sessions/launch`·`GET /api/v1/sessions/:id/deliverables`·`POST /api/v1/sessions/:id/synthesize` 가 같은 v1 스택(파트너 키 가드·레이트리밋·멱등·봉투)에 추가돼 운영 중입니다(상세 3.7). 추가 뒤에도 기존 16 경로/22 오퍼레이션·성공/에러 봉투·페이지네이션·멱등 규칙은 바뀌지 않았습니다. 에러 코드 카탈로그에는 `ERR_SESSION_NOT_COMPLETE`(409)·`ERR_OUTPUT_MODE_UNSUPPORTED`(422) 2종이 additive 로 더해졌습니다(모르는 코드는 기본 분기로 — 아래 규칙 그대로).

**Base URL:** `https://api.papascompany.co.kr` + `/api/v1` (예: `https://api.papascompany.co.kr/api/v1/ping`).

**성공 봉투 — 필드 4종 고정**

```json
{ "success": true, "message": "Success", "data": { }, "pagination": null }
```

- 목록 라우트만 `pagination` 이 채워집니다: `{total, limit, offset, hasNext}`. 그 외에는 `null`.
- 목록 쿼리 `limit` 기본값 20 · 최대 100이며, **초과값은 100으로 캡됩니다**(에러가 아닙니다). `offset` 은 0 기준.
- ⚠️ **예외 1건 — `GET /api/v1/books/{uid}/pdf` 는 봉투가 없습니다.** 성공 시 `application/pdf` 바이너리가 그대로 스트리밍되고, 오류일 때만 JSON 에러 봉투가 옵니다. 수신측은 **`Content-Type` 으로 분기**해야 하며, 산출물이 GB 단위까지 커질 수 있으므로 전량 버퍼링(`arrayBuffer()` 등) 없이 스트림으로 소비하세요.

**에러 봉투**

```json
{
  "success": false,
  "errorCode": "ERR_PAGE_COUNT_OUT_OF_RANGE",
  "message": "사람용 설명",
  "errors": [{ "code": "…", "message": "…" }],
  "fieldErrors": { "pageCount": ["…"] },
  "requestId": "…"
}
```

- **분기는 반드시 `errorCode` 로 하세요.** `message` 는 사람용이며 예고 없이 개선됩니다.
- 코드 카탈로그는 **additive 로만** 성장합니다(기존 코드의 의미·HTTP status 변경/삭제 없음). 따라서 **모르는 코드에서 크래시하지 말고** 기본 분기로 흘리세요.
- `fieldErrors` 는 검증 실패(`ERR_VALIDATION_FAILED`)에서만 채워지고 그 외에는 `null`.
- `requestId` 는 문의 시 그대로 전달하세요.

**멱등 (`Idempotency-Key`)**

| 항목 | 값 |
|---|---|
| 적용 조건 | **`POST` + `Idempotency-Key` 헤더가 있을 때만.** 헤더가 없으면 멱등 보호 없이 통과 |
| 미적용 | `GET` · `PUT` · `DELETE` (자연 멱등) |
| 키 형식 | 1~128자. 벗어나면 `400 ERR_VALIDATION_FAILED` |
| 스코프 | 사이트 + env + method + 실제 경로 + 키 |
| 보관 | **24시간**. 같은 키·같은 body 재호출은 최초 응답 스냅샷을 재전달하며 응답에 `Idempotency-Replayed: true` 가 붙습니다 |
| 같은 키 + 다른 body | `422 ERR_IDEMPOTENCY_KEY_MISMATCH` |
| 처리 중 같은 키 | `409 ERR_IDEMPOTENCY_IN_PROGRESS` — 짧은 백오프 후 재시도 |
| 5xx | 선점이 해제되어 스냅샷이 남지 않습니다 → 같은 키로 재시도해도 안전 |

> 🚨 **멀티파트 업로드에는 `Idempotency-Key` 를 그대로 쓰지 마세요.** 멱등 판정이 **요청 본문 해시**로 이루어지는데, `multipart/form-data` 요청에서는 본문 파싱이 멱등 판정보다 뒤에 일어나 **해시가 파일 내용과 무관한 상수**가 됩니다. 그 결과 같은 키로 **다른 파일**을 올리면 서버가 "같은 요청"으로 보고 첫 응답을 재전달하고, **두 번째 파일은 오류 없이 조용히 사라집니다.** 대응은 둘 중 하나입니다 — ① 멀티파트에는 키를 붙이지 않는다, ② 붙이려면 **업로드마다 유일한 키**(예: 파일 바이트 해시를 키에 합성)를 쓴다. 근본 회피는 **`fileId` 참조 경로**(본문이 JSON) 사용입니다 — 2.0 참조.

**업로드 한도**

| 경로 | 상한 | MIME |
|---|---|---|
| v1 직접(멀티파트) 자산 투입 | **100 MB** (초과 `413 ERR_FILE_TOO_LARGE`) | **PDF 전용** — 이미지는 `415 ERR_UNSUPPORTED_CONTENT_TYPE` |
| presigned 업로드 표면 → `fileId` 참조 | **2 GB** | 1.4 의 화이트리스트 |

- **presigned 업로드 표면은 v1 표면이 아닙니다**(§2.2 의 `/api/files/*` 경로 — 인증·에러 shape·리밋이 v1 과 다릅니다). 큰 파일이나 이미지는 그 표면으로 올려 `files.id` 를 받은 뒤, v1 자산 라우트에 `{"fileId": "..."}` 로 **참조**하세요.
- v1 자산 라우트는 **호출 사이트로 귀속된 파일**만 참조합니다. presigned `complete` 를 같은 사이트의 사이트 키(1.2(A), `X-API-Key`) 또는 같은 사이트 shop-session Bearer 로 확정한 파일은 그 사이트로 귀속되어 `fileId` 로 참조할 수 있습니다(2026-10-03 — §2.2 단계 3). presigned 파일의 사이트는 `complete` 로 확정할 때 정해지므로, 확정 전 `fileId` 나 귀속되지 않은 파일·다른 사이트 파일을 참조하면 `404 ERR_NOT_FOUND` 입니다. v1 전용 발급 키(1.2(C))는 presigned `complete` 의 귀속 근거로 쓰이지 않으니, 이 단계에는 사이트 키를 실으세요.
- 호출 사이트로 귀속된 파일이 확정(`ready`) 상태가 아니면 `409 ERR_FILE_NOT_READY` 입니다.
- ⚠️ **업로드 상한과 검증 상한은 다릅니다.** 워커 PDF 검증 상한은 현재 **2 GB** 이므로(1.4), 그보다 큰 PDF 는 업로드가 되더라도 최종화 단계에서 거부됩니다.

**생성 유형 (`creationType`) — 4종 중 2종만 최종화까지 동작**

| 값 | 상태 | 용도 |
|---|---|---|
| `PDF_UPLOAD` | 운영 중 | 파트너가 만든 표지/내지 PDF 를 투입 (유형 1 — 2.0) |
| `EDITOR_SESSION` | 운영 중 | 임베드 편집기의 완료 세션을 도서로 승격 (유형 2) |
| `TEMPLATE` | **부분 — 최종화 불가** | 생성(`201` DRAFT)은 되지만 **최종화가 `422 ERR_ASSETS_INCOMPLETE`(`errors[0].code = TEMPLATE_COVER_NOT_RENDERED`)로 거부됩니다.** `templateSetId` 도 저장·바인딩되지 않습니다 |
| `MIX_COVER_TEMPLATE` | **부분 — 최종화 불가** | 위와 동일 — 생성은 되고 최종화만 `422 ERR_ASSETS_INCOMPLETE`(`TEMPLATE_COVER_NOT_RENDERED`) |

> ⚠️ **"거부"가 생성 단계라고 오해하지 마세요.** 두 유형은 `POST /api/v1/books` 가 `201` 로 성공하므로, 파트너 코드가 생성 성공을 "지원됨"으로 해석하면 **최종화 시점에야** 실패합니다. 표지 템플릿 렌더가 미도입이라 최종화에 필요한 표지 자산이 만들어지지 않는 것이 원인입니다. 현재 최종화 가능한 유형은 `PDF_UPLOAD` · `EDITOR_SESSION` 뿐입니다.

**`EDITOR_SESSION` 승격 (유형 2 → v1)**

- `POST /api/v1/books` 에 `{creationType:'EDITOR_SESSION', sessionId}` 를 보내면, 세션 산출 PDF 가 `pdf_contents` 자산으로 **자동 연결된** DRAFT 도서가 생성됩니다. `PDF_UPLOAD` 와 달리 **수동 자산 투입 라우트를 호출하지 않습니다.**
- 승격은 **파트너 서버에서** 하세요. 파트너 API 키를 브라우저에 내리면 그 키를 얻은 누구나 테넌트 전체의 도서를 만들고 읽을 수 있습니다.
- 거부 3종:

| 코드 | status | 원인 |
|---|---|---|
| `ERR_NOT_FOUND` | 404 | 세션 없음 **/ 다른 테넌트 세션 / 소유 사이트가 없는(게스트) 세션** — 세 경우를 한 코드로 뭉뚱그리는 것은 존재 은닉(IDOR 방지)이라 의도적입니다 |
| `ERR_SESSION_NOT_PROMOTABLE` | 409 | `errors[]` 에 세부 코드 — `SESSION_NOT_COMPLETE`(편집 미완료) · `SESSION_OUTPUT_MISSING`(합성 산출 없음) · `SESSION_OUTPUT_UNAVAILABLE` |
| `ERR_VALIDATION_FAILED` | 400 | `sessionId` 누락 |

> **가장 흔한 실패는 게스트 세션입니다.** 회원 토큰 없이 편집기를 띄우면 세션에 소유 사이트가 남지 않아 **어떤 테넌트도 승격할 수 없습니다**. 게스트 완료 분기는 3.2 의 `editor.complete` payload 로 판정하세요.

**최종화 (finalization)**

- `POST /api/v1/books/{uid}/finalization` 으로 착수하고, 상태는 `PENDING → VALIDATING → COMPOSING → COMPLETED | FAILED` 로 전이합니다.
- **`409 ERR_FINALIZATION_IN_PROGRESS` 는 실패가 아닙니다.** 이미 진행 중이라는 뜻이므로 `GET .../finalization` 으로 기존 attempt 에 합류하세요. 이걸 에러로 처리하면 실제로는 성공한 주문을 "실패"로 보여 주게 됩니다.
- 최종화 **실패는 예외가 아니라 값**으로 옵니다 — 폴링 응답의 `status: 'FAILED'` + `errorCode` 로 분기하세요.
- 실패 응답의 `errorDetail` 은 진단용입니다(분기는 `errorCode`). 형식은 다음 둘 중 하나입니다(2026-10-12 — api 배포 완료 통지 시각부터. 그 전에 기록된 실패도 조회할 때 이 형식으로 옵니다).
  - 검증·합성 작업 실패(`ERR_PDF_VALIDATION_FAILED`): `{stage:'validate'|'compose', jobStatus, result}`. 검증 작업이면 `result` 는 `{errors, warnings}` 이고, 각 항목에는 `code`·`message`·`autoFixable`·`fixMethod`(있을 때)만 실립니다. `FILE_CORRUPTED` 항목의 `message` 는 고정 안내 문구입니다. 합성 작업이면 `result: null` 입니다. 검증 항목 코드는 2.3 을 참고하세요.
  - 검증·합성 작업 실패 진단에는 `jobErrorCode` 도 실립니다(2026-10-13 — api 배포 완료 통지 시각부터). 그 작업의 `errorCode` 이며(예: 입력 PDF 를 열 수 없는 합성 `PDF_LOAD_FAILED`, 처리 중 반복 중단 `JOB_STALLED`), 없으면 `null` 입니다. 입력을 고쳐 다시 최종화할지, 같은 입력으로 다시 최종화할지 판단하는 데 쓸 수 있습니다. 이 키가 생기기 전에 기록된 실패는 `null` 로 오고, 모르는 값은 일반 실패로 처리하세요.
  - 최종화 내부 처리 실패(`ERR_INTERNAL`): `{code, reason}` — `code` 는 `TRANSITION_FAILED`·`OUTPUT_URL_MISSING`·`OUTPUT_REGISTER_FAILED` 중 하나이고, `reason` 은 코드별 고정 안내 문구입니다. `POST .../finalization` 을 다시 호출해 새 attempt 로 최종화하세요(`Idempotency-Key` 를 쓴다면 새 키로).
  - 처리 오류 원문은 싣지 않습니다. `message`·`reason` 문구는 바뀔 수 있으니 문구로 분기하지 마세요.
- 최종화의 검증·합성 작업이 워커 처리 중 반복 중단으로 실패하면 최종화도 `status: 'FAILED'` + `errorCode: 'ERR_PDF_VALIDATION_FAILED'` 로 끝납니다. `POST .../finalization` 을 다시 호출하면(`Idempotency-Key` 를 쓴다면 새 키로) 새 attempt 로 다시 최종화합니다(2026-10-03).
- 최종화의 합성 작업은 처리 중 일시 오류로 실패하면 다시 시도하므로(2.2 단계 5a 합성 작업 재시도) `COMPOSING` 이 몇 분 더 이어질 수 있고, 다시 시도해 성공하면 `COMPLETED` 로 끝납니다. 최종화 상태는 `COMPLETED`·`FAILED` 가 될 때까지 확인하세요(2026-10-03).
- 🖨️ **`bookSpecUid`(판형)를 연결하지 않으면 워커 구조 검증이 통째로 생략됩니다.** 대조할 판형이 없으면 서버는 검증을 건너뛰고 최종화하며, 결과에 `validationSkipped: true` 가 실립니다. 그 도서는 재단·페이지수·여백이 한 번도 대조되지 않은 **미검증 상태**이므로 자동 발주로 흘리지 말고 자체 검수 게이트를 태우세요. 페이지수까지 대조하려면 `pageCount` 도 함께 넘겨야 합니다.

**클라이언트 라이브러리**

- TypeScript SDK `@storige/sdk` 는 **사내 배포 검토 중이며 현재 npm 에 배포돼 있지 않습니다.** 배포 전까지는 위 계약(헤더·봉투·상태코드)을 직접 구현하거나, 레포의 `examples/` 실행 예제 3종을 참고하세요.
- 예제는 라이브 키 없이 도는 오프라인 검증(`verify`)을 포함합니다 — **실 서버 대상 스모크는 파트너 환경에서 별도로** 해야 합니다.

---

## 2. 유형 1 상세 — 자체 편집기 + 검증/합성 오프로드

> 대표: 100p Books (자체 편집기로 PDF 생성 → Storige에 검증/합성/보존만 오프로드)

### 2.0 v1 경로 (`/api/v1/books`) — 신규 연동 권장

> 유형 1 에는 **두 경로**가 있습니다. 아래 2.1~2.7 은 기존 파트너가 쓰는 **레거시 워커 잡 경로**(`/api/worker-jobs/*`)이고, 이 절은 **Partner API v1 의 도서(book) 경로**입니다. 신규 연동은 v1 로 시작하세요. 공통 계약(인증·봉투·멱등·리밋)은 1.7 에 있습니다.

**여정 (`creationType: 'PDF_UPLOAD'`)**

```
① GET  /api/v1/ping                             키 인증 확인 (v1 무인증 라우트 0)
② GET  /api/v1/book-specs                       판형 목록·상세
   GET  /api/v1/book-specs/{uid}/calculated-size?pageCount=N
                                                 → 내지/표지/책등 실측 mm — "PDF 를 몇 mm 로 만들지" 확정
③ POST /api/v1/books                            DRAFT 도서 생성
④ POST /api/v1/books/{uid}/pdf-cover            표지 자산 투입   (교체는 PUT)
   POST /api/v1/books/{uid}/pdf-contents         내지 자산 투입   (교체는 PUT)
⑤ POST /api/v1/books/{uid}/finalization          최종화 착수(검증 → 합성)
⑥ 웹훅 book.finalization.completed | .failed     정본 통지
   GET  /api/v1/books/{uid}/finalization          폴링(백스톱)
⑦ GET  /api/v1/books/{uid}/pdf                   최종 PDF 스트림
```

- ②의 `calculated-size` 는 재단·도련·표지 펼침면(앞+책등+뒤) 폭을 mm 로 돌려줍니다. 이 값대로 PDF 를 만들면 워커 사이즈 검증을 판형 허용오차 안에서 통과합니다. 책등 계수가 구성되지 않은 판형은 표지/책등 산출이 비고 `warnings` 로 사유가 옵니다.
- 판형의 `pageMin`/`pageMax`/`pageIncrement` 위반은 `422 ERR_PAGE_COUNT_OUT_OF_RANGE` 입니다. **도서를 만들기 전에** 판형 규칙으로 먼저 거르면 고아 DRAFT 가 남지 않습니다.
- ④의 순서 계약: 신규 투입은 `POST`(이미 있으면 `409 ERR_ASSET_ALREADY_EXISTS`), 교체는 `PUT`(대상이 없으면 `404 ERR_ASSET_NOT_FOUND`). FINALIZED 도서의 자산을 바꾸려 하면 `409 ERR_BOOK_NOT_DRAFT` — 새 도서를 만드세요.

**자산 투입 — 두 입력 형태 (`fileId` 참조 권장)**

각 자산 라우트는 JSON 과 멀티파트를 **함께** 받습니다. `fileId` 가 오면 그쪽이 우선입니다.

| | `fileId` 참조 (JSON) | 직접 업로드 (멀티파트) |
|---|---|---|
| 상한 | **2 GB** (presigned 표면에 먼저 올린 파일) | **100 MB** |
| MIME | 업로드 표면 규칙(1.4) | **PDF 전용** — 이미지는 `415` |
| `Idempotency-Key` | 정상 동작 (본문이 JSON) | ⚠️ **함정 있음** (아래) |

**(a) `fileId` 참조 — 권장**

```bash
curl -X POST "https://api.papascompany.co.kr/api/v1/books/<bookUid>/pdf-contents" \
  -H "Authorization: Bearer <YOUR_PARTNER_API_KEY>" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: <요청마다 고유한 값>" \
  -d '{"fileId":"8b1f...uuid"}'
```

**(b) 직접 업로드 — 폼 필드명은 반드시 `file`**

```bash
curl -X POST "https://api.papascompany.co.kr/api/v1/books/<bookUid>/pdf-contents" \
  -H "Authorization: Bearer <YOUR_PARTNER_API_KEY>" \
  -F "file=@inner.pdf;type=application/pdf"
```

> ⚠️ **멀티파트 폼 필드명은 `file` 입니다.** 자동 생성된 OpenAPI 스펙에는 이 라우트의 `multipart/form-data` 스키마가 `{fileId}` 로 표기되어 있으나 **실제 서버 계약과 다릅니다**. 스펙의 멀티파트 스키마가 아니라 이 절을 따르세요.

> 🚨 **멀티파트에 `Idempotency-Key` 를 붙이지 마세요(또는 업로드마다 유일한 키를 쓰세요).** 멱등 판정이 요청 본문 해시로 이루어지는데 멀티파트에서는 그 해시가 파일 내용과 무관한 **상수**가 됩니다 → 같은 키로 다른 파일을 올리면 첫 응답이 재전달되고 **두 번째 파일은 오류 없이 유실**됩니다. 상세와 회피책은 1.7 의 멱등 항목 참조. `fileId` 참조 경로에는 이 함정이 없습니다.

- 사진 자산(`POST books/{uid}/photos`)도 직접 업로드는 PDF 필터를 통과해야 하므로, **이미지는 사실상 `fileId` 참조 전용**입니다.

**완료 대기 · 결과 수령**

- 정본 통지는 웹훅 `book.finalization.completed` / `.failed` 입니다. 폴링(`GET .../finalization`)은 웹훅 유실·지연에 대비한 백스톱으로 쓰세요 — 잔량 헤더가 없어 선제적 리밋 회피가 불가능합니다(1.6).
- 최종 PDF 는 `GET /api/v1/books/{uid}/pdf` (FINALIZED 전용). **이 라우트만 봉투가 없습니다** — 성공은 `application/pdf` 스트림, 오류일 때만 JSON 봉투이므로 `Content-Type` 으로 분기하고 전량 버퍼링 없이 흘려 받으세요.

**실패 코드 대응 (요약)**

| 코드 | status | 대응 |
|---|---|---|
| `ERR_PAGE_COUNT_OUT_OF_RANGE` | 422 | 도서 생성 전에 판형 규칙으로 거를 것 |
| `ERR_ASSETS_INCOMPLETE` | 422 | 표지/내지 보강 후 재착수 |
| `ERR_ASSET_ALREADY_EXISTS` | 409 | 교체는 `PUT` |
| `ERR_ASSET_NOT_FOUND` | 404 | 신규는 `POST` |
| `ERR_BOOK_NOT_DRAFT` | 409 | FINALIZED 도서는 수정 불가 — 새 도서 |
| `ERR_FILE_NOT_READY` | 409 | presigned `complete` 확정 후 참조 |
| `ERR_FINALIZATION_IN_PROGRESS` | 409 | **실패 아님** — `GET .../finalization` 으로 합류 |
| `ERR_UNSUPPORTED_CONTENT_TYPE` | 415 | 멀티파트는 PDF 만 — 이미지는 `fileId` 참조 |
| `ERR_FILE_TOO_LARGE` | 413 | 100 MB 초과 — presigned 표면 + `fileId` 참조 |
| `ERR_RATE_LIMITED` | 429 | `Retry-After` 준수 |

> `TEMPLATE` · `MIX_COVER_TEMPLATE` 생성 유형은 **생성(`201` DRAFT)까지만 되고 최종화가 `422 ERR_ASSETS_INCOMPLETE`(`errors[0].code = TEMPLATE_COVER_NOT_RENDERED`)로 거부됩니다**(1.7) — 생성 성공을 지원 여부 판정에 쓰지 마세요. 임베드 편집 세션의 승격(`EDITOR_SESSION`)은 1.7 참조.

### 2.1 시퀀스

```
파트너 백엔드                        Storige API                R2(스토리지)        Worker
     │                                    │                          │              │
     │ 1) presigned-upload-public ───────►│                          │              │
     │◄──── {fileId, uploadUrl, uploadToken}                         │              │
     │                                    │                          │              │
     │ 2) PUT uploadUrl (파일 바이트) ─────────────────────────────►│              │
     │                                    │                          │              │
     │ 3) POST /files/:id/complete ──────►│ HeadObject 검증 → ready  │              │
     │    (X-API-Key 권장 → 사이트 귀속)  │                          │              │
     │◄──── FileResponseDto                                          │              │
     │   (cover/content 각각 반복)        │                          │              │
     │                                    │                          │              │
     │ 4) POST /worker-jobs/validate/external ─►│ Bull 큐 등록 ──────────────────►│
     │◄──── WorkerJob (status:'PENDING')                             │   15단계 검증
     │                                    │                          │              │
     │ 5a) 폴링 GET /worker-jobs/external/:id ─►│                     │   상태 보고
     │     또는 5b) 웹훅 수신 ◄── API(WebhookService) ── POST callbackUrl ◄── Worker→API
     │                                    │                          │              │
     │ 6) GET /files/:id/download/external ────►│ assertSiteAccess → 스트림         │
     │◄──── PDF 바이너리                  │                          │              │
```

> **콜백 전송 주체 주의:** 웹훅 POST 를 보내는 것은 **워커가 아니라 API 의 `WebhookService`** 입니다. 워커가 API 에 상태를 보고(`PATCH external/:id/status`)하면, API 가 `callbackUrl` 로 POST 합니다.

### 2.2 단계별 (curl 예시 & 응답 JSON)

**단계 1 — presigned 업로드 발급 (≤ 2 GB 직결, 권장)**

```bash
curl -X POST "https://api.papascompany.co.kr/api/files/presigned-upload-public" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "content",
    "expectedSize": 5242880,
    "originalName": "inner.pdf",
    "contentType": "application/pdf"
  }'
```
응답:
```json
{
  "fileId": "8b1f...uuid",
  "uploadUrl": "https://<r2-presigned-put-url>",
  "storageKey": "uploads/1718...uuid.pdf",
  "uploadToken": "<UPLOAD_TOKEN_64HEX>",
  "expiresIn": 900
}
```
> `driver !== 's3'`(local)이면 `503 {code:'STORAGE_NOT_S3'}`. 게스트 발급은 클라가 보낸 `memberSeqno`를 무시(null 강제)합니다.

**단계 2 — R2에 직접 PUT**

```bash
curl -X PUT "<uploadUrl>" \
  -H "Content-Type: application/pdf" \
  --data-binary @inner.pdf
```
> `Content-Type` 헤더는 서명한 mime과 **반드시 일치**해야 합니다. API를 경유하지 않으므로 호스트 프록시 413을 회피합니다.

**단계 2-멀티파트 (대용량) — init → sign → PUT → complete**

```bash
# init
curl -X POST ".../api/files/multipart/init" -H "Content-Type: application/json" \
  -d '{"type":"content","expectedSize":314572800,"originalName":"big.pdf"}'
# → {fileId, uploadId, storageKey, uploadToken}

# 각 파트 서명
curl -X POST ".../api/files/multipart/sign" -H "Content-Type: application/json" \
  -d '{"fileId":"<id>","partNumber":1,"uploadToken":"<token>"}'
# → {url, partNumber, expiresIn:900}  → 이 url로 PUT, 응답 헤더 ETag 보관

# 완료 (각 파트 etag 결합)
#   ✅ 권장: complete 호출에 귀사 사이트 자격증명을 실으세요. 업로드 파일이 귀사 사이트로
#   귀속되고, 다른 사이트 키로는 조회·삭제되지 않습니다(404 FILE_NOT_FOUND).
#     · 서버 간 호출: -H "X-API-Key: <YOUR_SITE_API_KEY>"  (2026-10-03, 편집기 키·워커 키 모두 같은 사이트로 처리)
#     · 브라우저(임베드) 호출: -H "Authorization: Bearer <SHOP_SESSION_JWT>"  (2026-08-28, 발급은 §1.2 shop-session)
#   둘을 함께 보냈는데 서로 다른 사이트면 귀속하지 않습니다. 둘 다 없으면 종전처럼 동작하고 파일은 무귀속(NULL)입니다.
#   키가 무효여도 업로드는 실패하지 않습니다. 사이트 키는 X-API-Key 헤더로만 읽습니다.
#   귀속은 처음 확정할 때 1회 정해지며, 이미 확정된 파일의 귀속은 바뀌지 않습니다.
#   귀속된 파일은 download/external·DELETE·validate/external 에도 같은 사이트 키를 쓰세요.
#   (single-part :id/complete 도 동일 — 단계 3)
curl -X POST ".../api/files/multipart/complete" -H "Content-Type: application/json" \
  -d '{"fileId":"<id>","parts":[{"partNumber":1,"etag":"\"abc\""}],"uploadToken":"<token>"}'
```
> ⚠️ R2 CORS에 `ExposeHeaders: [ETag]` 가 없으면 멀티파트 complete가 실패합니다 (파트 ETag를 못 읽음). 실패 시 `/multipart/abort` 호출. parts 비면 `400 NO_PARTS`.

**단계 3 — 업로드 완료 확정 (single-part)**

```bash
curl -X POST "https://api.papascompany.co.kr/api/files/8b1f...uuid/complete" \
  -H "X-API-Key: <YOUR_SITE_API_KEY>" \
  -H "Content-Type: application/json" \
  -d '{"uploadToken":"<UPLOAD_TOKEN_64HEX>"}'
```
응답: `201 FileResponseDto` (status=ready). 실패: `400 UPLOAD_NOT_FOUND_ON_R2 | EMPTY_UPLOAD`.
> **사이트 귀속 (2026-10-03):** `X-API-Key` 는 선택이며, 활성 사이트 키(편집기 키·워커 키)면 이 파일이 그 사이트로 귀속됩니다. 귀속 규칙은 위 멀티파트 완료와 같습니다 — shop-session Bearer 와 함께 보냈는데 서로 다른 사이트면 귀속하지 않고, 검증된 토큰도 활성 사이트 키도 없으면 종전처럼 무귀속(NULL)으로 확정됩니다. 키가 무효여도 업로드는 실패하지 않습니다.
> `finalize()` 가 `HeadObject` 로 객체 존재·크기를 검증. `expectedSize ≠ actual` 이면 `SIZE_MISMATCH`(R2 객체 삭제 + failed). 멱등(이미 ready면 그대로 반환).

**단계 3-대안 — 서버간 직접 업로드 (≤ 100 MB)**

```bash
curl -X POST "https://api.papascompany.co.kr/api/files/upload/external" \
  -H "X-API-Key: <YOUR_SITE_API_KEY>" \
  -F "file=@cover.pdf;type=application/pdf" \
  -F "type=cover" \
  -F "orderSeqno=12345"
```
응답: `201 FileResponseDto`. 호출자 `site.siteId` 스탬프 + 보존정책 적용. `type` 누락 시 `400`, PDF 아니면 `400 UNSUPPORTED_FORMAT`.

**단계 4 — 워커 검증 잡 생성**

요청 필드 (`CreateValidationJobDto`):

| 필드 | 필수/선택 | 제약 |
|---|---|---|
| `fileId` | `fileId`/`fileUrl` 중 택1 (fileId 권장) | UUID |
| `fileUrl` | `fileId` 없을 때 필수(`@ValidateIf(!fileId)` + `@IsNotEmpty`) | URL |
| `fileType` | **필수** (`@IsNotEmpty`) | enum: `cover` \| `content` \| `post_process` (그 외 값 → `400`) |
| `orderOptions` | **필수** (`@IsObject` + `@IsNotEmpty`) | `size`·`pages`·`binding`(canonical 4종 — 2.5)·`bleed` 등. **선택 필드** `pageMultiple`·`pageCountMax`·`pageCountMin`(데이터 주도 페이지수 검증 — 2.4) · **선택 필드(2026-10-17 운영 반영)** `productKind`·`pageStep`·`postProcessColorRule`(낱장 정확 쪽수 판정·후가공 색 규칙 — 2.4) |
| `callbackUrl` | 선택 | 웹훅 수신 시 |
| `spineWidthMm`, `wingEnabled`, `wingWidthMm` | 선택 | 미전달 시 fallback |

```bash
curl -X POST "https://api.papascompany.co.kr/api/worker-jobs/validate/external" \
  -H "X-API-Key: <YOUR_SITE_API_KEY>" \
  -H "Content-Type: application/json" \
  -d '{
    "fileId": "8b1f...uuid",
    "fileType": "content",
    "orderOptions": {
      "size": { "width": 148, "height": 210 },
      "pages": 24,
      "binding": "perfect",
      "bleed": 3,
      "spineWidthMm": 4.8
    },
    "callbackUrl": "https://api.example.com/storige/webhook"
  }'
```
응답 (작업 응답 키 14개 — 아래 단계 5a 「작업 응답 키」. 생성 직후 예시):
```json
{ "id": "<jobId>", "jobType": "VALIDATE", "status": "PENDING", "editSessionId": null, "sessionId": null,
  "outputFileId": null, "outputFileUrl": null, "options": null, "result": null,
  "errorCode": null, "errorMessage": null, "errorDetail": null,
  "createdAt": "2026-10-14T01:23:45.000Z", "completedAt": null }
```
> `orderOptions` 는 프런트가 직접 실어 보냅니다 (서버가 주문에서 자동 도출하지 않음). `spineWidthMm`/`wingWidthMm` 미전달 시 fallback이 적용되며 날개상품 오검출이 잔존할 수 있습니다. **응답은 버전에 따라 필드가 추가될 수 있으니 `status`·`result` 만 의존하세요.**

형제 외부 잡 라우트 (동일 `X-API-Key + @CurrentSite` 패턴):
`POST /api/worker-jobs/synthesize/external`, `/split-synthesize/external`, `/check-mergeable/external`.

> 🔴 **`synthesize/external` 의 `bindingType` 은 영문 코드 3종만 허용합니다 (2026-09-26 명시).** 허용값은 **`perfect`(무선) · `saddle`(중철) · `hardcover`(양장)** 뿐이고, 그 밖의 값(한글 표기 `'무선제본'`, 미정 표기 `'-'` 등)은 전역 검증(`whitelist`·`forbidNonWhitelisted`)에서 **`400` 으로 잡 생성 전에 거절**됩니다 — 잡이 만들어지지 않으므로 폴링할 `jobId` 도 없습니다.
> - 이 필드는 **선택**입니다. **제본 방식을 모르면 값을 넣지 말고 필드를 생략하세요** — 생략 시 합성기는 `perfect` 로 처리합니다. `'-'` 같은 자리표시 값을 보내면 400 입니다.
> - 상품 옵션이 한글이면 호출 전에 매핑하세요: `무선`/`무선제본` → `perfect`, `중철`/`중철제본` → `saddle`, `양장`/`하드커버` → `hardcover`. 매핑되지 않는 값은 **생략**(= `perfect`)하거나 주문 확정 전에 멈춰 확인하세요 — 제본 방식이 틀리면 책등 계산과 판면이 달라집니다.
> - `A || B || 'perfect'` 식 폴백은 앞 값이 `'-'`·`'무선제본'` 처럼 **참(truthy)인 무효값**이면 폴백이 작동하지 않습니다. 허용값 여부로 판정하세요.
**단계 5a — 폴링**

```bash
curl "https://api.papascompany.co.kr/api/worker-jobs/external/<jobId>" \
  -H "X-API-Key: <YOUR_SITE_API_KEY>"
```
응답 (검증 작업 예시 — `errors`·`warnings` 항목과 `metadata` 내용은 생략):
```json
{ "id": "<jobId>", "jobType": "VALIDATE", "status": "COMPLETED", "editSessionId": null, "sessionId": null,
  "outputFileId": null, "outputFileUrl": null, "options": null,
  "result": { "result": { "isValid": true, "errors": [], "warnings": [], "metadata": {} } },
  "errorCode": null, "errorMessage": null, "errorDetail": null,
  "createdAt": "2026-10-14T01:23:45.000Z", "completedAt": "2026-10-14T01:23:50.000Z" }
```
status: `PENDING | PROCESSING | COMPLETED | FIXABLE | FAILED`. 검증 작업의 판정 결과(`isValid`/`errors`/`warnings`/`metadata`)는 `result.result` 객체 안에 담깁니다(`result` 가 한 번 더 감쌉니다).

> **작업 응답 키 (2026-10-14):** 작업 조회(`GET /api/worker-jobs/external/:id`)와 작업 생성(`POST /api/worker-jobs/validate/external`·`fix-pagecount/external`·`fix-pagecount/attach`·`synthesize/external`·`split-synthesize/external`·`compose-mixed`·`render-pages`·`fix-bleed`) 응답은 다음 14개 키만 싣습니다. Storige 가 전환 완료를 통지한 시각부터 적용됩니다.
> - `id`·`jobType`·`status`·`editSessionId`·`sessionId`·`outputFileId`·`outputFileUrl`·`errorCode`·`createdAt`·`completedAt` — 기록된 값(없으면 `null`).
> - `options` — `contentTrim`·`siteWebhook`·`editSessionId` 키만 싣고, 셋 다 없으면 `null` 입니다.
> - `result` — 검증 작업은 위 `result.result` 형식이고(감싸지 않은 형식으로 기록된 작업은 그 형식), 본문은 `isValid`·`errors`·`warnings`·`metadata` 입니다. `errors`·`warnings` 항목은 `code`·`message`·`details`·`autoFixable`·`fixMethod` 만 싣습니다. `code` 가 `FILE_CORRUPTED` 인 항목의 `message` 는 `파일이 손상되었습니다. 다시 업로드해주세요.` 이고 `details` 는 없습니다. 그 밖의 작업(합성·페이지수 보정 등)의 `result` 는 기록된 값 그대로입니다.
> - `errorMessage` — 사람용 안내 문구입니다. 검증 작업은 `errors` 항목의 `message` 를 `; ` 로 이은 값이고, 그 밖에는 `errorCode` 에 대응하는 안내 문구 또는 작업 유형별 고정 문구입니다. 분기는 `status`·`errorCode` 로 하세요.
> - `errorDetail` — 문자열·수·불리언·`null` 값의 키만 싣고, 남는 키가 없으면 `null` 입니다.
> - 이 밖의 키(`editSession` 등)는 없습니다. 키 이름·타입, `status`·`errorCode` 값, 웹훅 본문은 바뀌지 않습니다.

> **작업 실패 코드 (2026-10-03):** 처리 중 워커가 반복해서 중단되어 작업이 실패로 기록되면 `status:'FAILED'`, `errorCode:'JOB_STALLED'` 입니다(검증·합성·변환·페이지수 보정 작업 공통). 생성 후 2시간이 지나도 끝나지 않은 작업은 10분 주기 정리 때 `status:'FAILED'`, `errorCode:'JOB_TIMEOUT_SWEPT'` 로 기록됩니다. 두 경우 모두 같은 요청으로 새 작업을 만들면 됩니다. `synthesis.failed`·`validation.failed` 웹훅 본문에는 `errorCode` 가 없고 `errorMessage` 만 있으므로, 코드가 필요하면 이 폴링 라우트로 잡을 조회하세요.

> **합성 작업 재시도 (2026-10-03, 2026-10-05 개정):** 합성 작업(`synthesize/external`·`split-synthesize/external`·`compose-mixed` 등 합성 큐에서 처리하는 작업)은 처리 중 일시 오류로 실패하면 최대 3회까지 처리합니다(재시도 최대 2회). 다시 시도하기 전 대기는 30초, 그다음 90초이며, 합성 작업은 차례로 처리되므로 앞선 작업이 있으면 그 처리 시간만큼 더 기다립니다. 재시도를 기다리는 동안 `status` 는 `PROCESSING` 이고 웹훅은 발신되지 않습니다. 마지막 시도까지 실패하면 `status:'FAILED'` 로 기록되고 `synthesis.failed` 가 1회 발신됩니다.
> - 입력이 맞지 않아 실패한 작업은 다시 시도하지 않고 바로 `FAILED` 입니다. 분리 합성(`split-synthesize/external`)의 쪽수 불일치·쪽 구분 값 오류·출력 옵션 오류가 여기에 해당합니다. `synthesize/external`·`compose-mixed`·펼침면(스프레드) 책 합성에서는 입력 PDF 를 열 수 없으면(손상·열기 암호 등) `errorCode:'PDF_LOAD_FAILED'`, 입력 파일이 없으면 `FILE_NOT_FOUND`(파일 저장 방식에 따라 다음 `4xx` 응답 규칙으로 기록될 수 있음), 입력 주소를 쓸 수 없으면 `INPUT_URL_REJECTED` 로 바로 `FAILED` 입니다(2026-10-05). 같은 합성에서 입력 주소(URL)나 입력 파일 조회가 `408`·`425`·`429` 를 뺀 `4xx` 로 응답하면 `errorCode:'SYNTHESIS_FAILED'`, `errorDetail.httpStatus`(응답 상태 코드)로 바로 `FAILED` 입니다. 입력을 받는 중 연결이 끊긴 경우, 받은 입력이 비어 있는 경우, 응답이 없거나 `408`·`425`·`429`·`5xx` 로 응답한 경우, 처리 도구의 일시 오류처럼 다시 시도하면 결과가 달라질 수 있는 일시 오류만 위와 같이 다시 시도하고, 마지막 시도까지 실패하면 `FAILED` 입니다. 처리 중 워커가 반복해서 중단된 작업은 남은 시도와 관계없이 그 시점에 `errorCode:'JOB_STALLED'` 로 `FAILED` 입니다. 검증·변환·페이지수 보정 작업에는 이 재시도가 적용되지 않습니다.
> - **합성 실패 응답 값 (2026-10-05):** `synthesize/external`·`compose-mixed`·펼침면 책 합성과 `test` 환경 키(1.2(C))로 만든 합성 작업(합성 방식 무관)의 `FAILED` 에는 `errorCode` 가 실립니다. 값은 위 입력 오류 코드 같은 워커 오류 코드이고, 그 밖의 실패는 `SYNTHESIS_FAILED` 입니다. `errorMessage` 는 `errorCode` 에 대응하는 안내 문구이며(`SYNTHESIS_FAILED` 는 `합성 처리 중 오류가 발생했습니다`), 일부 문구는 쪽수·치수 등 입력 값을 포함합니다. `errorDetail` 은 실패한 입력(`input`: `cover`·`content`·`endpaper`·`spread`)이나 위 `httpStatus` 같은 상세 값만 담고, 담을 값이 없으면 `null` 입니다.
>   - 분기는 `errorCode` 로 하세요. `errorMessage` 는 사람용 문구라 바뀔 수 있으므로 문자열 비교로 분기하지 마세요. `errorCode` 는 값이 추가될 수 있는 문자열이므로 모르는 값은 일반 실패로 처리하세요.
>   - `synthesis.failed` 웹훅 본문에는 종전대로 `errorCode` 가 없고 `errorMessage`(위 안내 문구)만 있습니다. 응답 필드, 웹훅 본문 형태와 이벤트 종류는 같습니다.
>   - 2026-10-05 개정 내용은 Storige 가 워커 배포 완료를 통지한 시각부터 적용됩니다. 그 전에 `FAILED` 가 된 작업의 값은 바뀌지 않습니다. 다만 배포가 진행되는 동안(완료 통지 전)에 `FAILED` 가 된 작업은 새 값일 수 있습니다.
> - 일시 오류가 이어진 작업은 `FAILED` 가 보이기까지 재시도 대기 약 2분(30초 + 90초)에 재처리 시간과 위 차례 대기가 더해집니다. 폴링은 `PENDING`·`PROCESSING` 이 아닌 상태가 될 때까지가 기준입니다. 합성 폴링에 시간 상한(예: 120초)을 둔다면, 상한을 넘긴 작업은 실패로 확정하지 말고 이후 조회(예: 고객·운영자의 상태 확인 동작)로 최종 상태를 받으세요.
>
> **작업 상태 고정 (2026-10-03):** 작업의 `status` 가 `COMPLETED`·`FIXABLE`·`FAILED` 가 되면 그 뒤로 바뀌지 않습니다. 같은 종결 상태가 다시 보고돼도 처음 기록된 `errorCode`·`errorMessage` 가 유지됩니다.
> - 예외는 `errorCode` 가 `JOB_STALLED`·`JOB_TIMEOUT_SWEPT` 인 `FAILED` 작업뿐입니다. 이 작업의 처리가 나중에 완료되면 `status` 가 `COMPLETED` 가 되고 `errorCode`·`errorMessage`·`errorDetail` 은 `null` 이 됩니다. 웹훅 대상 작업이면 같은 `jobId` 로 `synthesis.completed`·`validation.completed` 가 발신됩니다(앞서 `*.failed` 가 발신된 작업).
> - `FAILED` 에서 폴링을 멈추는 연동은 바꿀 필요가 없습니다. 두 코드의 `FAILED` 작업만 계속 조회해 이후 완료를 반영할지는 선택입니다. 같은 요청으로 새 작업을 만드는 처리도 그대로 쓸 수 있습니다.
>
> **작업 응답 `editSessionId` (2026-10-03):** 작업 조회 응답(`GET /api/worker-jobs/external/:id`)의 `editSessionId` 는 작업을 만들 때 연결이 확인된 편집 세션 id 입니다(파트너 요청은 `editSessionId`, `split-synthesize/external` 은 `sessionId`). 넣지 않았거나 그 세션이 없으면 `null` 이고, 이 변경이 배포되기 전에 만든 작업도 `null` 입니다. 값은 생성 뒤 바뀌지 않습니다. 같은 값이 `synthesis.*`·`validation.*` 웹훅 본문의 `sessionId` 에 실립니다(세션이 연결된 작업만).

**단계 5b — 웹훅 (callbackUrl 수신)**
- 워커 종료 시 API(`WebhookService`)가 `callbackUrl` 로 `POST`. 헤더 `X-Storige-Event`, `X-Storige-Signature`. 타임아웃 10초, 1회 재시도.
- 같은 작업의 같은 종결 이벤트(`synthesis.*`·`validation.*`)는 앞선 발신이 성공했거나(사이트 웹훅 설정(v2)은 재시도 접수 포함) 진행 중이면 다시 보내지 않습니다. 앞선 발신이 실패했으면 같은 종결 상태가 다시 보고될 때 다시 보냅니다(2026-10-03). 수신 측 멱등 처리(5.2 중복 배달)는 그대로 유지하세요.
- SSRF 방어: `callbackUrl` 호스트가 `sites` DB(`uploadCallbackUrl`/`domain`) 또는 env `WEBHOOK_ALLOWED_HOSTS` 에 등록돼야 통과. **미등록 시 콜백은 무음으로 전송되지 않습니다**(서버 로그에 `Blocked callback URL not in allowlist` 기록, 파트너는 아무 요청도 받지 못함 — 403 같은 HTTP 응답이 가는 게 아님).
- ⚠️ 서명 검증은 5장 참조 (현재 HMAC 아님 — 보안 주의).

**단계 6 — 결과 PDF 다운로드**

```bash
curl "https://api.papascompany.co.kr/api/files/<fileId>/download/external" \
  -H "X-API-Key: <YOUR_SITE_API_KEY>" \
  -o result.pdf
```
> `assertSiteAccess`: file.siteId가 NULL이거나 caller.siteId와 일치할 때만 허용, 불일치 시 `404`. 스트리밍(2 GB도 heap 상수). **`files` 레코드가 있는 잡(유형 1: 검증·페이지수 보정·임포지션 등 `outputFileId` 를 남기는 잡)의 결과 PDF 는 이 엔드포인트로 회수합니다.** compose-mixed 산출물은 `files` 미등록이라 `fileId` 자체가 없으므로 이 경로가 성립하지 않습니다 — 그 경우 `GET /api/worker-jobs/external/:id/output-url`(`X-API-Key`)로 단명 서명 URL 을 재발급받아 `files[].url` 을 GET 합니다(만료 `410` → 재호출, 3.4 · 5.1). 잡의 `outputFileUrl`/`result.outputFiles[].url`(스토리지 경로)을 직접 GET 하던 무인증 경로는 2026-09-11 에 폐쇄되어 `410` 입니다.

### 2.3 검증결과 해석

| status | 의미 | 파트너 액션 |
|---|---|---|
| `COMPLETED` | 검증 통과 (`isValid=true`, errors=0) | 이행 진행 |
| `FIXABLE` | 자동수정 가능한 문제 (`autoFixable`) | 사용자 안내 또는 자동수정 흐름 |
| `FAILED` | 차단성 오류 (errors ≥ 1) | 재업로드 유도 (`isValid=false`) |

PDF 검증 규칙 요약은 5장 표 참조 (15단계).

> **경고 `TRIMBOX_SIZE_BASIS` 추가 (2026-09-30, 비차단·additive)**: 재단선·여백 영역까지 페이지로 내보낸 **내지** PDF 가 MediaBox 크기로는 `SIZE_MISMATCH` 이지만, 전 페이지에 명시된 TrimBox(재단 크기)가 주문 재단과 맞으면 통과시키고 이 경고를 붙입니다(`details={ sizeBasis:'trimBox', trimBox:{width,height}, mediaBox:{width,height} }` mm, `result.metadata.trimBox` 도 기록). 불통과면 종전 `SIZE_MISMATCH` 그대로이며 `details.trimBox` 가 추가될 수 있습니다. **이미 통과하던 파일의 결과는 바뀌지 않고, MediaBox 만 있는 PDF 는 판정이 그대로**입니다 — 파트너는 새 경고 코드·추가 필드를 무시해도 됩니다. 상세 규칙: `docs/PDF_VALIDATION_GUIDE.md` §재단선 포함 PDF.

> **합성 산출 크기 (2026-10-03):** 서버가 주문 재단·도련을 아는 합성은 내지 페이지를 **주문 재단 + 사방 도련** 크기로 맞춰 산출합니다(예: 재단 210×297·도련 3mm → 216×303).
> - 대상: `editSessionId` 를 실은 `synthesize/external`(그 세션 템플릿셋의 재단 `width×height`·도련 `bleedMm`), `compose-mixed` 세션 자동조립(`assembleFromSession:true`, 3.4.1), v1 도서 최종화 합성(판형이 연결된 도서 — 판형의 내지 재단·도련·허용오차).
> - 맞추는 페이지: 명시 TrimBox 가 주문 재단과 맞는 내지 페이지(`TRIMBOX_SIZE_BASIS` 경고로 통과한 재단선 포함 내지 등). 주문 도련 바깥의 재단선·여백 영역이 산출에서 빠집니다.
> - 원래 크기 그대로인 경우: MediaBox 가 이미 그 크기(허용오차 이내)인 페이지, TrimBox 가 없거나 주문 재단과 다른 페이지, 주문 도련만큼의 여백이 없는 페이지. Storige 편집기가 만든 내지는 이미 작업사이즈이거나 재단 크기라 산출 크기가 바뀌지 않습니다.
> - `editSessionId` 가 없는 `synthesize/external`, `compose-mixed` 기본(수동) 경로, 내지 펼침면 템플릿셋 세션은 종전과 같습니다.
> - 요청·응답·웹훅 형식은 바뀌지 않습니다. 잡 조회 응답의 `options` 에 `contentTrim` 키가 보일 수 있으며(추가 필드), 무시해도 됩니다.

### 2.4 페이지수 검증 (데이터 주도)

> **LIVE** — worker 커밋 `6d0cb76` 배포완료. 페이지수·제본 규격 검증을 binding 문자열 하드코딩이 아니라 **파트너가 전송한 데이터로 구동**합니다.

`orderOptions` 에 아래 **3개 신규 필드(전부 선택)** 를 추가할 수 있습니다.

| 필드 | 타입 | 의미 |
|---|---|---|
| `pageMultiple` | number | 페이지수가 이 값의 배수여야 함 (예: 중철=4, 무선=2) |
| `pageCountMax` | number | 허용 최대 페이지수 (상한) |
| `pageCountMin` | number | 권장 최소 페이지수 (하한, 비차단 경고) |

**동작:**
- **셋 중 하나라도 전송되면** 워커는 binding 문자열 기준 하드코딩 대신 **전송된 값으로 페이지수를 검증**합니다.
- **셋 다 미전송이면 기존 binding 폴백** 으로 동작합니다 (byte-identical, 비파괴 — 기존 통합은 변경 없이 그대로 동작).

**판정 결과 코드:**

| 조건 | 결과 | 코드 / 상세 |
|---|---|---|
| `pageMultiple` 배수 위반 | 차단 (`FIXABLE`) | `ErrorCode.PAGE_COUNT_INVALID` — `autoFixable=true`, `fixMethod='addBlankPages'`, `details={ expected: 올림배수, actual, pageMultiple }` |
| `pageCountMax` 초과 | 차단 (`FAILED`) | `ErrorCode.PAGE_COUNT_EXCEEDED` |
| `pageCountMin` 미만 | 비차단 경고 | `WarningCode.PAGE_COUNT_BELOW_MIN` (신규) — `details={ min, actual }` |

> 배수 위반은 `autoFixable=true` 이므로 잡 status 가 `FIXABLE` 로 떨어집니다. `details.expected`(올림된 목표 페이지수)와 `fixMethod='addBlankPages'` 를 받아 파트너는 자동수정 흐름(2.6 fix-pagecount)으로 이어갈 수 있습니다.

> **글로벌 안전상한은 별개로 유지:** `options.maxPages = 1000p` 는 위 데이터 주도 검증과 **무관하게 항상 적용**되는 절대 상한입니다. 파일크기 상한 역시 별개로 적용됩니다(현재 2 GB — §1.4).

> **낱장 정확 쪽수 판정·후가공 색 규칙 (2026-10-17 — 운영 반영 2026-10-17, CONTRACT v1.21):** 검증 잡 `orderOptions` 에 선택 필드 3개가 추가되었습니다(`POST /api/worker-jobs/validate/external`. 편집 완료 세션의 자동 검증 잡도 같은 규칙을 씁니다).
>
> | 필드 | 값 | 동작 |
> |---|---|---|
> | `productKind` | `'sheet'` \| `'book'` | `'sheet'` 를 보내면 워커가 파일 슬롯(`fileType` cover/content)과 무관하게 PDF 쪽수가 `orderOptions.pages` 와 **정확히 같은지** 검사합니다. 불일치 = `PAGE_COUNT_INVALID`(`autoFixable:false` — 빈 쪽 추가로 고칠 수 없는 `FAILED`). 이 분기에서는 표지 1·2·4쪽 규칙·제본 규칙·`PAGE_COUNT_MISMATCH` 검사를 실행하지 않습니다(절대 상한 `maxPages` 검사는 그 앞에서 그대로 적용). `'book'`·미전송 = 종전 규칙 |
> | `pageStep` | 정수 | `productKind='sheet'` 이고 1 보다 크면 쪽수가 그 배수인지도 검사합니다(위반 = 같은 `PAGE_COUNT_INVALID`, autoFixable false). 1 이하·미전송 = 배수 검사 없음 |
> | `postProcessColorRule` | `'any'` \| `'spot-only'` | `fileType 'post_process'` 파일은 **기본적으로 색 사용(CMYK) 오류를 내지 않습니다**(2026-10-17 변경 — 종전에는 오류였고, 운영 실측 후가공 검증 잡 0건). 별색만 허용하려면 `'spot-only'` 를 보내세요 |
>
> - 모든 필드는 생략 가능하며, 생략하면 종전 동작(위 `pageMultiple` 등 데이터 주도 규칙·binding 폴백)과 같습니다. 요청·응답 shape·웹훅 본문은 바뀌지 않았습니다(FROZEN 표면 불변).
> - **편집기 임베드(유형 2) 완료 세션은 서버가 자동으로 넣습니다** — 낱장 세트(단일 편집 모드 세트이고 책등·날개·펼침면 템플릿이 없는 세트, 표지 전용 세트 제외)로 판정되면 표지·내지 검증 잡에 `productKind='sheet'`(+`pageStep` = 호스트가 보낸 `pageStep` → 템플릿셋 `pageStep`)을 넣으므로 파트너 설정이 필요 없습니다. 기대 쪽수는 세션 기록 쪽수(편집기 저장 캔버스 수 → 세션 생성 때 보낸 `pages`)이고, 상품 프로파일 세트(3.1)는 프로파일의 고정 캔버스 수(캘린더 26)입니다. 종전 통과하던 잘못된 쪽수(단면 상품에 2쪽 등)는 이제 `PAGE_COUNT_INVALID` 로 세션 검증이 `FAILED` 가 됩니다(2026-10-17 운영 실측 — 영향 세션 0건). 책 세트(펼침면·책등)는 종전과 같습니다.

**파트너 액션:** 제본 종류별로 위 값을 채워 전송하세요. 값 매핑은 2.5(canonical binding) 참조.

```bash
curl -X POST "https://api.papascompany.co.kr/api/worker-jobs/validate/external" \
  -H "X-API-Key: <YOUR_SITE_API_KEY>" \
  -H "Content-Type: application/json" \
  -d '{
    "fileId": "8b1f...uuid",
    "fileType": "content",
    "orderOptions": {
      "size": { "width": 148, "height": 210 },
      "pages": 26,
      "binding": "saddle",
      "bleed": 3,
      "pageMultiple": 4,
      "pageCountMax": 64,
      "pageCountMin": 8
    }
  }'
```

### 2.5 binding 어휘 (canonical 4종)

> 책등(spine) 계산과 합성기는 binding 문자열을 **canonical 코드**로만 인지합니다. 파트너는 자체 제본 라벨을 canonical 4종으로 **매핑하여 전송**합니다.

- 책등(spine) 계산은 `binding_types` DB를 **code로 조회**합니다. **code 4종: `perfect` / `saddle` / `spiral` / `hardcover`** — 없으면 `404`.
- 합성기는 `perfect` / `saddle` / `hardcover` 만 인지하며, 그 외 값은 일반 병합으로 처리합니다.
- 따라서 파트너가 워커로 보내는 `binding` 은 **canonical 4종으로 매핑**해야 합니다. **페이지 규칙(배수/상한/하한)은 binding 문자열에 의존하지 않고 `pageMultiple` 등의 값으로 구분**합니다 (2.4).

**bookmoa 확정 매핑 (예시 — 파트너 라벨 → canonical):**

| bookmoa 라벨 | canonical code | pageMultiple | pageCountMax | pageCountMin |
|---|---|---|---|---|
| 무선 / 무선날개 / PUR | `perfect` | 2 | 1000 | 8 |
| 중철 / 계단식중철 | `saddle` | 4 | 64 | 8 |
| 양장 / 반양장 | `hardcover` | 4 | 1000 | 8 |
| 스프링(PP제외/포함) / 벽걸이 / 양장스프링 | `spiral` | 2 | 500 | 8 |

> bookmoa 라벨(무선날개·계단식중철 등) 구분은 **bookmoa 주문기록에 유지**합니다. Storige 로는 canonical code + 페이지 규칙 값만 전달하면 됩니다. 위 표는 bookmoa 매핑 예시이며, 다른 파트너는 자체 라벨을 동일 4종 code로 매핑하고 해당 페이지 규칙 값을 전송하세요.

### 2.6 페이지수 보정 (fix-pagecount)

> **계약 확정·배포 완료(2026-06-25 LIVE).** 배수 위반(`PAGE_COUNT_INVALID`)으로 `FIXABLE` 판정된 PDF에 빈 페이지를 자동 추가해 배수를 맞추는 비동기 엔드포인트입니다.

**엔드포인트:**

| Method | Path | 인증 |
|---|---|---|
| POST | `/api/worker-jobs/fix-pagecount` | 내부 `RolesGuard` (내부 전용) |
| POST | `/api/worker-jobs/fix-pagecount/external` | `@Public` + `ApiKeyGuard` + `@CurrentSite` (외부 파트너) |

**요청 Body:**
```json
{ "fileId": "<원본 fileId>", "targetMultiple": 4 }
```

**비동기 흐름 (jobId → outputFileId):**
1. 호출 → `WorkerJob`(`jobId`) 반환 (비동기).
2. 호출측이 `GET /api/worker-jobs/external/:id` 폴링 → `status: COMPLETED` + **`outputFileId`**(빈 페이지가 추가된 **새 fileId**).
3. **원본 `fileId` 는 보존**됩니다 (새 파일로 등록, 비파괴).

**보정 동작:**
- 원본 PDF 로드 → `targetPages = ceil(현재페이지수 / targetMultiple) * targetMultiple`.
- **첫 페이지 크기의 백지** 를 `(targetPages - 현재페이지수)` 장 **맨 뒤에 추가**.
- 새 파일 저장 → 새 `fileId` 등록 (원본 `site`/`order` 승계).
- 편집 완료 내지 검증 잡(5.3.1)의 `PAGE_COUNT_INVALID` 를 보정할 때는 `targetMultiple` 에 그 잡의 `details.pageMultiple` 을 넣으세요. 내지 펼침면 세트는 PDF 1쪽이 펼침면이라 이 값이 펼침 단위이며, 백지 1장이 빈 펼침면 1개로 맨 뒤에 붙습니다.

> 내부적으로 기존 변환(`pdf-conversion`) 파이프라인(`addPages` + `registerExternalFile`)을 재사용합니다. 외부 노출 계약은 위 (Body/응답)와 같습니다.

**d1 흐름 (검증 FIXABLE → 보정 → 주문):**

```
validate/external → FIXABLE (PAGE_COUNT_INVALID, 배수 위반)
        │
        ▼
파트너 모달: "N페이지로 빈 페이지를 추가할까요? (Y/N)"
        │
  ┌─────┴─────┐
  ▼ Y          ▼ N
fix-pagecount  호출 안 함
호출            (재업로드 유도,
  │             자동수정 없음)
  ▼
폴링 → COMPLETED + outputFileId
  │
  ▼
반환된 outputFileId 로 주문 진행
```

- **Y(예)** → `fix-pagecount/external` 호출 → 반환된 `outputFileId` 로 주문 진행. 모달의 `N`(목표 페이지수)은 검증 결과의 `details.expected` 를 사용.
- **N(아니오)** → 호출하지 않음. 재업로드를 유도하며 **자동 수정은 일어나지 않습니다**.

### 2.7 유형 1 체크리스트

- [ ] `X-API-Key` 를 서버에서만 사용 (브라우저 노출 없음)
- [ ] presigned 직결 사용 시 R2 CORS에 origin + `ExposeHeaders: ETag` 등록 (Storige 오너 작업)
- [ ] `PUT` 시 `Content-Type` = 서명 mime 일치
- [ ] `complete` 의 `expectedSize` = 실제 파일 크기 (SIZE_MISMATCH 방지)
- [ ] `validate/external` 에 `fileType`(enum) + `orderOptions`(size·pages·binding·bleed·spineWidthMm) 명시 전달
- [ ] `binding` 은 canonical 4종(`perfect`/`saddle`/`spiral`/`hardcover`)으로 매핑 전송 (2.5)
- [ ] 데이터 주도 페이지수 검증 사용 시 `orderOptions.pageMultiple`/`pageCountMax`/`pageCountMin` 전송 (미전송 시 binding 폴백 — 2.4)
- [ ] `FIXABLE`(배수 위반, `PAGE_COUNT_INVALID`) 수신 시 모달 → `fix-pagecount/external` → `outputFileId` 로 주문 (2.6)
- [ ] 검증 PDF가 2 GB 초과(현재 상한 — §1.4)면 운영팀에 상한 상향 사전 요청
- [ ] 폴링 또는 웹훅 중 택1, 웹훅이면 `uploadCallbackUrl` 사전 등록 (SSRF allowlist)
- [ ] 결과는 `download/external`(X-API-Key)로만 회수, fileId 고객 브라우저 노출 자제
- [ ] 보존정책: 이행 후 `POST /files/:id/expiry/external {expiresAt}` 또는 `DELETE /files/:id/external`

---

## 3. 유형 2 상세 — Storige 편집기 임베드

> 대표: bookmoa-mobile, ShareSnap

### 3.1 임베드 방법

**진입점 (택1):**
1. **iframe 라우트 — 신규 연동 권장 기본** — `https://editor.papascompany.co.kr/embed?...` 를 호스트가 띄움 (`EmbedView` → 완전배선 `EmbeddedEditor` 마운트). 편집 기능이 **전부 살아 있는 풀피처 빌드**입니다.
2. **IIFE 라이브러리 번들 — 레거시, 신규 연동 비권장** — `window.StorigeEditor.create(config).mount(elId)` (PHP inline 등).
   > IIFE 번들은 `vite.embed.config`(전역객체 `StorigeEditor` / `iife` 포맷 / `dist-embed` / entry `src/embed.tsx`)로 빌드되며, VPS nginx 에 `/embed/ → /app/editor-embed/` 서빙 location 이 존재합니다. 단 **최종 번들 파일명과 공개 도메인**(`editor.papascompany.co.kr` vs API VPS)은 배포 형상에 따라 다르므로, 정확한 `<script src>` URL 은 온보딩 시 운영팀에 확인하세요.

> ⚠️ **IIFE 번들은 편집 기능이 축소된 빌드입니다 — 신규 파트너는 iframe `/embed` 를 쓰세요.**
> IIFE 빌드는 빌드 타임 플래그와 스텁으로 아래 기능이 **제거/무력화**되어 있습니다. 같은 편집기처럼 보이지만 사용자가 쓸 수 있는 기능이 다릅니다.
>
> | 기능 | IIFE 번들 | iframe `/embed` |
> |---|---|---|
> | 사진/이미지 업로드 메뉴 | ❌ 제거 | ✅ |
> | 템플릿 메뉴 | ❌ 제거 | ✅ |
> | 프레임(사진틀) 메뉴 | ❌ 제거 | ✅ |
> | QR / 바코드(smart-code) 메뉴 | ❌ 제거 | ✅ |
> | 모양컷 · 이미지편집(image-processing) | ❌ 제거 | ✅ |
> | 배경제거 | ❌ 스텁(호출 시 실패) | ✅ |
> | OpenCV 기반 처리 | ❌ no-op 스텁 | ✅ |
> | 눈금자(ruler) | ❌ 제거 | ✅ |
>
> 특히 **사진 업로드가 없다**는 점 때문에 IIFE 로 시작한 파트너는 "편집기에 사진을 못 올린다"는 문의를 반드시 겪습니다. IIFE 는 iframe 을 쓸 수 없는 레거시 PHP 인라인 페이지 전용으로만 유지되며, 신규 연동에는 제공하지 않습니다.
> (AI 기능은 두 빌드 모두 프로덕션에서 비활성입니다.)

**선행: shop-session JWT 발급 (파트너 서버)**

```bash
curl -X POST "https://api.papascompany.co.kr/api/auth/shop-session" \
  -H "X-API-Key: <YOUR_SITE_API_KEY>" \
  -H "Content-Type: application/json" \
  -d '{
    "memberSeqno": 90210,
    "memberId": "user@example.com",
    "memberName": "홍길동",
    "orderSeqno": 12345,
    "permissions": ["edit","upload","validate"]
  }'
```
응답:
```json
{
  "success": true,
  "accessToken": "<JWT_1H>",
  "refreshToken": "<REFRESH_30D>",
  "expiresIn": 3600,
  "member": { "seqno": 90210, "id": "user@example.com", "name": "홍길동" }
}
```
> 반드시 서버에서 호출 (API 키 브라우저 노출 금지). **`memberSeqno` 는 0 이상 정수 필수 필드입니다(`@IsInt() @Min(0)`, 0 = 비회원 방문자)** — 누락·음수·소수·비숫자는 일반 class-validator `400`(코드명은 `MEMBER_REQUIRED` 가 **아님**). `memberSeqno=0` 은 검증을 통과해 `sub='0'` 게스트성 세션을 정상 발급합니다(거부 안 함). **0/음수 같은 비회원 값을 넘기지 마세요** — 실제 차단은 그 토큰으로 편집세션을 만들 때(아래 참고) 비로소 발생합니다. 회원 번호 0 토큰은 회원 경로(`:id` 조회·수정·완료·삭제, `guest/migrate`, `/my`)에서 회원으로 취급되지 않습니다(1.5 회원 경로의 회원 식별).
>
> 참고: `MEMBER_REQUIRED` 코드는 `POST /api/edit-sessions`(세션 생성) 단계에서만 발생합니다 — shop-session 토큰이면 토큰의 회원 번호로 세션을 만들고(본문 `memberSeqno` 는 쓰지 않음), 그 회원 번호가 1 이상 정수가 아니면(0 포함) `400 MEMBER_REQUIRED` 입니다(소스: `edit-sessions.controller.ts`). shop-session 응답만 보고 '0도 막히겠지'라고 가정하면, 게스트 폴백 경로(PDF 미생성)로 빠질 수 있으니 주의하세요.
>
> cross-origin iframe에서는 HttpOnly 쿠키가 무용하므로 body의 `refreshToken` 을 사용합니다.

**iframe URL 파라미터 표** (camelCase / snake_case 양쪽 허용 — `getParamCompat`)

| 파라미터 | 신규편집 | 재편집 | 설명 |
|---|---|---|---|
| `token` | 필수 | 필수 | shop-session `accessToken` (localStorage `auth_token` 선주입) |
| `refreshToken` | 권장 | 권장 | 401 자동갱신용 (`auth_refresh_token`) |
| `parentOrigin` | **발신 필수** | **발신 필수** | 없으면 정식 postMessage 전면 비활성 (레거시만 와일드카드 폴백) |
| `templateSetId` | 필수 | **생략 권장** | 재편집은 세션에 기록된 템플릿셋으로 엽니다. 보내도 세션 세트가 우선합니다(아래 **재편집과 템플릿셋**, 2026-10-06) |
| `sessionId` | — | 필수 | 재편집 키 (bookmoa 표준 경로) |
| `orderSeqno` | 선택 | 도출 | 주문 식별 |
| `mode` | 선택 | 도출 | `cover` \| `content` \| `both` \| `template` |
| `pageCount`, `paperType`, `bindingType`, `quantity` | 선택 | 도출 | 세션 metadata orderOptions 우선, spine 폴백 |
| `wingEnabled`, `wingWidthMm` | 선택 | 도출 | **표지 날개**(2026-08-03 신설). `wingEnabled=1|true`, 폭은 한 쪽 mm. 미전달 시 **템플릿 spec 값** 사용 |
| `spineWidthMm` | 선택 | 도출 | **주문 책등 폭 mm**(2026-09-28 신설, `spine_width_mm` 허용). 0 이상 유한수만 인정(음수·NaN·빈값 = 미전달). 규칙은 아래 **호스트 책등 규칙** |
| `pageCountMin` | 선택 | 도출 | **상품별 내지 최소 쪽수**(2026-09-29 신설, `page_count_min` 허용). 정수 1~500. 템플릿셋 `pageCountRange` 최소보다 우선 — 아래 **상품별 쪽수 범위·배수** |
| `pageCountMax` | 선택 | 도출 | **상품별 내지 최대 쪽수**(2026-09-29, `page_count_max`). 정수 1~500(펼침면 내지 세트는 400 이하). 템플릿셋 최대보다 우선. 상한 없는 상품은 `500` |
| `pageStep` | 선택 | 도출 | **내지 쪽수 배수**(2026-09-29, `page_step`). 정수 1~500, 0부터 센 배수(2=짝수, 4=4의 배수). **`1` = 배수 제약 없음**(템플릿셋 단위를 무시하고 1쪽씩 증감·완료 배수 검사 없음). 템플릿셋 `pageStep`보다 우선. 2 이상은 `pageCountMin` 이 이 값의 배수일 때만 보내세요 |
| `productId`, `productName`, `title`, `width`, `height` | 선택 | — | 메타. `width`·`height`(mm, 둘 다 보낼 때)는 템플릿셋 판형과의 방향(가로·세로) 불일치 판정에도 쓰입니다 — 3.2 `editor.ready` `orientationMismatch` |
| `coverFileId`, `contentFileId` | 선택 | — | 기존 파일 연결 |
| `callbackUrl`, `apiBaseUrl` | 선택 | — | — |
| `contentPdfAttach` | 선택 | 선택 | **내지 PDF 첨부 진입점**(2026-08-13 신설). 미전달=**노출**(book 모드 템플릿셋 한정). 끄려면 `contentPdfAttach=0` \| `false` |
| `allowSampleFallback` | 선택 | — | `1` 또는 DEV에서만 sample 폴백 |

> 프로덕션에서 템플릿셋을 찾을 수 없거나(401·408·429 를 뺀 4xx 거절 포함) 편집기에 불러올 수 없으면 `editor.error {code:'TEMPLATE_SET_NOT_FOUND', templateSetId, fatal:true}` 를, 템플릿셋 조회·로드가 네트워크·타임아웃·서버 오류(5xx·408·429)로 실패하면 `editor.error {code:'NETWORK_ERROR', fatal:true}`(`templateSetId` 없음)를 보냅니다(2026-10-03). 인증 만료는 `AUTH_EXPIRED` 1회입니다(3.2 초기화 실패의 code). 재편집에서 `TEMPLATE_SET_NOT_FOUND` 의 `templateSetId` 는 편집기가 마지막으로 열려고 한 세트입니다(아래 **재편집과 템플릿셋**).
> **상품별 쪽수 범위·배수 (2026-09-29, ADDITIVE)** — `pageCountMin`·`pageCountMax`·`pageStep` 은 모두 선택이며, 보내지 않으면 템플릿셋 `pageCountRange`·`pageStep` 을 그대로 씁니다(종전과 동일).
> - 값은 **물리 내지 쪽수**입니다(펼침면 내지 세트는 캔버스 1장 = 2쪽). 유효한 값은 호스트 `pageCount` 초기 보정, 내지 추가·삭제 상·하한(두 패널 모두), 편집완료 배수 검사에 템플릿셋 값 대신 적용됩니다.
> - 보낸 `pageCountMin` 은 제본별 최소 쪽수(무선 최소 32쪽)를, 보낸 `pageCountMax` 는 제본별 최대 쪽수(중철 최대 64쪽)를 대신합니다(2026-10-05). 보내지 않은 쪽은 템플릿셋 값과 제본별 값 중 좁은 쪽을 씁니다. 범위를 보낸 상품에서 그 쪽수로 실제 제작할 수 있는지는 호스트 상품 정의가 책임집니다 — 편집기는 이 경우 그 쪽의 제본 한도를 강제하지 않습니다. 업로드·첨부 PDF 검증(2.4)의 제본 규칙은 그대로입니다. 단일(비스프레드) 편집 모드는 제본 제약을 적용하지 않습니다.
> - **min 과 max 를 함께 보내세요.** 한쪽만 보내면 보내지 않은 쪽은 위와 같이 템플릿셋 값(현재 대부분 최대 100)과 제본별 값 중 좁은 쪽을 씁니다. 상한이 없는 상품은 `pageCountMax=500`.
> - `pageStep` 은 0부터 센 배수 조건입니다. `pageCountMin` 이 그 배수가 아니거나 범위 안에 배수가 없으면 무시됩니다. 표지 등 내지가 아닌 캔버스가 있는 단일 편집 템플릿에서도 무시되고 템플릿셋 값을 씁니다(단 `1` 은 제약 없음이라 그대로 적용). **`pageStep=1` 은 배수 제약 없음**입니다 — 템플릿셋에 단위가 있어도 무시하고, 편집완료 배수 검사를 하지 않으며, 템플릿셋 빈 페이지 자동 채움도 꺼집니다. 펼침면(2쪽/캔버스) 세트는 캔버스 단위라 여전히 2쪽씩 증감합니다(2026-09-29 추가).
> - 무효값(정수 아님·1 미만·500 초과·`pageStep` 0·`pageCountMin` > `pageCountMax`)은 편집기가 무시하고 브라우저 콘솔 경고만 남깁니다 — 진입은 막히지 않습니다. 펼침면 내지 세트의 최대는 400쪽입니다.
> - 첨부 PDF 표시전용(underlay) 모드는 종전처럼 쪽수 범위를 적용하지 않습니다(첨부 PDF 쪽수가 기준). 호스트 `pageStep` 이 템플릿셋과 다르면 템플릿셋 `padToPageStep` 자동 채움은 꺼지고 편집완료 배수 안내가 대신 표시됩니다.
> - 신규 세션을 만들 때 유효한 값이 `metadata.orderOptions` 에 기록되어, `/embed?sessionId=` 단독 재편집에서도 복원됩니다(URL 값이 있으면 키별로 URL 우선). 이 기능 이전에 만든 세션은 템플릿셋 값을 씁니다. 범위가 기록되지 않은 세션(이 기능 이전 세션 포함)을 범위 없이 다시 열면 제본별 최소·최대가 계속 적용됩니다. 재편집 URL 에 범위를 함께 보내면 그 값이 우선합니다.
> - 쪽수 범위가 적용된 세션은 재진입 시 **저장된 쪽수를 그대로 복원**합니다(URL `pageCount` 가 더 작아도 줄이지 않고, 너무 큰 값은 최대값으로 제한).

> **`paperType`·`bindingType` 의 `'-'`·공백은 미전달로 취급합니다(2026-09-28).**
>
> **호스트 책등 규칙(`spineWidthMm`, 2026-09-28):** 표지 모드가 `full`·`flat-spine` 인 스프레드 표지에만 적용되고, `flat-spread`(책등 고정)·내지 전용 펼침면·낱장 세트에서는 무시됩니다.
> - 표지 모드는 세트의 **표지 템플릿**(`templateDetails[]` 중 `type: 'spread'` 이고 `spreadConfig.regionScope` 가 `'inner'` 가 아닌 것)의 `spreadConfig.conversionMode ?? 'full'` 입니다. 내지펼침면(`regionScope: 'inner'`)은 표지가 아니므로 판정에서 뺍니다 — 표지펼침면 + 내지펼침면 세트의 표지 모드는 `flat-spread` 입니다(2026-10-05 표기 정정, 동작 변경 없음).
> - 편집기를 열 때 이 값을 초기 책등으로 쓰고 책등 계산 API 를 호출하지 않습니다.
> - `paperType`·`bindingType` 이 **둘 다** 있고 값이 0 보다 크면, 편집 중 내지 쪽수가 바뀔 때 책등을 다시 계산합니다(쪽수가 처음 값으로 돌아오면 호스트 값). 그 밖(코드 누락 또는 0)에는 **호스트 값으로 고정**합니다.
> - 미전달이면 종전 동작(템플릿·책등 API) 그대로입니다. 재편집은 URL → 세션 주문 옵션 → 직전 완료의 호스트 고정값 순으로 복원합니다.
> **쪽수 단위(`pageStep`, 2026-09-28 신설):** 템플릿셋 필드 `pageStep`(정수 ≥ 1, `null` = 제약 없음)이 설정된 세션은 **완료 payload 의 `pageCount` 와 같은 산식의 쪽수**가 그 배수여야 합니다(책·단일 모드 공통). 편집기의 `+`/삭제가 배수 단위로 움직이고, 호스트가 배수가 아닌 `pageCount` 로 열면 경고 배지를 띄우고 **완료를 막습니다**(UI 편집완료는 토스트만, 프로그래매틱 `complete()` 는 `editor.error {code:'INVALID_DATA'}` 후 reject — `editor.complete` 미발신). 유효 쪽수 범위(호스트 범위를 보낸 쪽은 그 값, 아니면 `pageCountRange`·제본 최소/최대)와 동시에 만족해야 합니다. 서버 측 완료 검증은 하지 않습니다. 첨부 내지 PDF 쪽수를 이 배수로 자동으로 맞추려면 템플릿셋 `padToPageStep` 을 켭니다(3.3 첨부 이벤트 단락).
>
> - ⚠️ 책등 가변(`full`·`flat-spine`) 표지 템플릿의 책등 영역에 객체가 있으면 책등 0 은 적용되지 않고 템플릿 책등이 유지됩니다. 책등 없는 스프링은 전용 `flat-spread` 세트(책등 0)를 쓰세요. 실제 적용값은 `editor.complete` 의 `spineWidthMm` 로 확인하세요.
>
> **표지 책등 방식·양장 표지 규격·쪽 추가 단위 — 템플릿 작성 규약(2026-10-05)**
> - **상품별 표지 책등 방식은 호스트가 정합니다.** 표지펼침면(`conversionMode: 'flat-spread'`, 책등 고정)과 표지3분할(`'full'`·`'flat-spine'`, 내지 쪽수에 따라 책등 가변) 중 어느 방식으로 팔지는 호스트 상품 정의가 결정하고, Storige 는 그 방식대로 표지 템플릿을 만들어 템플릿셋에 등록합니다. 편집기는 등록된 템플릿의 방식을 따릅니다(위 호스트 책등 규칙 — `flat-spread` 에서는 `spineWidthMm` 를 쓰지 않음). 방식 변경은 호스트가 결정한 경우에만 하며, Storige 는 템플릿 교체 시점을 호스트에 미리 알립니다.
> - **양장 표지 템플릿의 제작 기준은 업로드 검증 규격입니다.** 고객이 직접 올리는 양장 표지 PDF 의 검증 규격 — 싸바리 전개 폭 `(W+8)×2 + 책등 + 40`, 높이 `(H+8) + 40`(mm, `W×H` = 재단 사이즈, 도련 별도 가산 없음, 5.3.1) — 을 양장 표지 템플릿 크기 기준으로 삼습니다.
> - **쪽 추가 단위는 호스트 상품등록 값과 Storige 템플릿셋 `pageStep` 값을 같게 설정하세요**(URL `pageStep` 을 보내는 경우 그 값도 같게).
>
> **양장 싸바리 템플릿셋 표지(2026-10-06)** — Storige 가 양장 싸바리 규격으로 등록한 템플릿셋으로 편집하면 표지가 업로드 검증 규격(싸바리 전개, 5.3.1)대로 나옵니다. 첫 세트는 **`9e768d01-f2f7-4a1e-a1f6-f1ff45cb2fcb`(동화책 정사각형 하드커버 + 내지 펼침면, 판형 210×210mm, 쪽수 16~48·4쪽 단위)** 입니다.
> - 표지 화면에 사방 20mm 싸바리 여분(판지를 감싸 접히는 부분)이 보입니다. 표지 한 면은 판형 + 8mm(첫 세트 218×218mm)입니다.
> - **표지 PDF**(1쪽) = 폭 `(W+8)×2 + 책등 + 40`, 높이 `(H+8) + 40` mm(`W×H` = 템플릿셋 판형, 사방 20mm 여분 포함, 도련·재단 마커 가산 없음). 첫 세트는 **484×258mm** 입니다. 내지 PDF 는 바뀌지 않습니다(첫 세트는 펼침 2-up 420×210mm).
> - **책등**: 첫 세트는 표지펼침면(`flat-spread`) 책등 **8mm 고정**입니다 — 쪽수가 바뀌어도 다시 계산하지 않고 URL `spineWidthMm` 도 쓰지 않습니다(위 호스트 책등 규칙). `editor.complete`·`editor.pricingChange` 의 `spineWidthMm` 는 적용 책등 폭(8)이며 표지 총폭이 아닙니다. 두 이벤트의 payload 형식은 바뀌지 않습니다.
> - **`metadata.coverOutput`**: 편집 완료 세션에 기존 `widthMm`·`heightMm`·`bleedMm`(첫 세트 484·258·0)과 함께 `layout:'hardcover-wrap'`·`trimWidthMm`·`trimHeightMm`·`wrapMm`(20)이 기록됩니다(추가 키, 무시해도 됩니다).
> - **편집 완료 표지 검증**: 편집 완료 때 서버가 만드는 표지 검증 작업이 위 싸바리 전개 규격으로 크기를 검사합니다(허용 ±2mm). 벗어나면 `SPINE_SIZE_MISMATCH` 로 작업이 `FAILED` 가 됩니다. 주문 제본(`bindingType`)이 `hardcover` 이거나 보내지 않은 경우에 적용됩니다. Storige 가 인식하는 제본값은 `perfect`·`saddle`·`spring`·`spiral`·`hardcover`(대소문자 무시)이며, 그 밖의 값(`'-'`·한글 값 등)은 보내지 않은 것으로 처리되어 이 검사가 적용됩니다. `perfect`·`saddle`·`spring`·`spiral` 을 보내면 싸바리 전개 표지와 제본이 맞지 않으므로 표지 크기 검사를 생략합니다 — 기존 세트(`207c458f` 등)에서 이 제본값들은 펼침 기준 검사를 받았으므로, 매핑 전환 후 바뀌는 동작입니다. 결과는 작업 조회와 `validation.*`(v2 웹훅 구독 시)로 확인합니다 — 세션 상태와 `session.*` 는 바뀌지 않습니다(5.2).
> - 이 세트로 열 때 `wingEnabled` 로 날개를 켜면 싸바리 표지가 적용되지 않고 종전 출력이 됩니다. 이 세트에는 날개를 보내지 마세요.
> - **적용 시점**: 호스트가 상품의 템플릿셋 매핑을 이 세트로 바꾼 시각부터 새로 여는 편집에 적용됩니다. 매핑 전환은 Storige 사전 통지와 호스트 확인(ACK) 뒤에 하며, Storige 는 같은 시각에 Storige 측 상품 매핑(`GET /product-template-sets/by-product`)도 새 세트로 맞춥니다. 이미 만든 세션은 원래 세트로 열립니다 — 재편집 URL 에 새 세트 id 를 함께 보내도 세션을 만든 세트로 열립니다(아래 **재편집과 템플릿셋**, 2026-10-06).
> - 기존 세트 `207c458f…`(표지 496×276mm)는 삭제하지 않고 그대로 유지되며, 그 세트로 편집한 세션의 출력·검증은 바뀌지 않습니다. 되돌릴 때는 호스트가 매핑을 기존 세트로 되돌리고 Storige 가 상품 매핑을 원복합니다.
>
> **표지 날개 권위 규칙(2026-08-03):** 판형·책등과 달리 날개는 **상품(주문) 옵션이 템플릿 spec 보다 우선**합니다.
> 같은 표지 템플릿으로 날개 상품/비날개 상품을 함께 운영하기 위한 설계입니다. 규칙 3가지 —
> ① 미전달이면 템플릿 값 그대로(기존 동작 불변) ② `wingEnabled=true` 는 **유효한 폭(>0)이 함께 와야** 적용됩니다
> (폭 없이 켜면 렌더에서 폭 0 영역이 skip 되어 "켰는데 안 보이는" 상태가 되므로 편집기가 거부) ③ 좌우 동일 폭 단일 모델입니다(앞/뒤 비대칭 미지원).
> 날개를 주입하면 펼침면 총폭이 바뀌므로 편집기는 저장된 표지 아트워크를 영역 기준으로 재배치합니다.
> 주문 시점 값은 세션 `metadata.orderOptions` 에 기록되어 재편집 진입에서 복원됩니다.
>
> **`width`/`height` 는 메타 스냅샷일 뿐 캔버스 규격을 바꾸지 않습니다.** 실제 작업 규격(판형)의 권위는 템플릿셋·주문 옵션이며 임베드 편집기 안에서는 **read-only** 입니다(Canva 식 자유 커스텀 치수 불가). 완료 시점의 실제 규격은 `editor.complete` 의 `size` 로 되돌아오니, 파트너는 그 값으로 정합만 검증하세요 — 3.2 참조.
> **재편집(`sessionId`) URL 에는 `templateSetId` 를 생략하세요**(아래 **재편집과 템플릿셋**). 세션 세트와 같은 값을 함께 보내면 편집기가 시작 전 세션 조회 1회를 생략하지만, 다른 값을 보내도 세션 세트로 열립니다. `sessionId` 만 보냈는데 세션 조회가 실패하면 편집기는 편집 화면 대신 오류 화면으로 멈추고, 화면에는 호스트에 보내는 `editor.error` 의 `message` 와 같은 고정 문구가 표시됩니다(code·`reason` 은 3.3 재오픈 항목). 조회는 됐지만 세션에 템플릿셋 정보가 없으면 고정 안내 문구('이 상품의 편집 정보를 찾을 수 없습니다. …')만 표시하고 이벤트는 보내지 않습니다(2026-10-03).
>
> **재편집과 템플릿셋 (2026-10-06)** — 재편집(`sessionId`)은 그 세션에 기록된 템플릿셋(세션 세트)으로 엽니다. 편집 결과의 검증·합성도 세션 세트를 기준으로 합니다.
> - 재편집 URL 의 `templateSetId` 는 생략을 권장합니다. 보낸 값이 세션 세트와 다르면 세션 세트로 열고, `editor.ready`·`storige:ready` 의 `templateSetId` 는 세션 세트이며 `templateSetMismatch: {requested: <보낸 값>, session: <세션 세트>, resolution: 'session'}` 이 함께 실립니다.
> - 세션 세트가 삭제되어 조회가 HTTP 404 이고 세션 세트와 다른 `templateSetId` 를 보냈다면, 보낸 세트로 한 번 더 시도해 엽니다. 이때 `templateSetMismatch` 는 `resolution: 'requested'`, `reason: 'SESSION_SET_UNAVAILABLE'` 이고 `templateSetId` 는 보낸 세트입니다. 보낸 세트도 열 수 없으면 초기화 실패 code(3.2)로 1회 보내며, `TEMPLATE_SET_NOT_FOUND` 의 `templateSetId` 는 보낸 세트입니다.
> - 세션 세트 조회가 그 밖의 이유(네트워크·타임아웃·서버 오류, 404 가 아닌 4xx, 응답 형식 오류)로 실패하면 다른 세트로 시도하지 않고 초기화 실패 code 로 1회 보냅니다. `TEMPLATE_SET_NOT_FOUND` 의 `templateSetId` 는 세션 세트입니다. `templateSetId` 를 생략했거나 세션 세트와 같은 값을 보냈다면, 세션 세트를 열 수 없을 때 오류로 끝납니다.
> - 세션에 템플릿셋이 기록되어 있지 않으면 보낸 `templateSetId` 로 엽니다. `orderSeqno`·`mode` 진입에서 주문의 기존 세션을 열 때도 같은 규칙입니다(세션 세트 우선).
> - **템플릿셋을 바꾸려면 `sessionId` 없이 새로 편집**하세요. 재편집 세션의 템플릿셋을 바꾸는 파라미터는 없습니다.
> - **AI 패널**: 편집기에 AI 패널이 표시되는 경우, 편집 중인 디자인(`sessionId` 로 연 재편집, `orderSeqno` 진입으로 주문의 회원 세션을 열거나 새로 만든 편집)에서는 AI 패널에서 다른 템플릿셋을 고르거나 생성해도 세트를 바꾸지 않고 '편집 중인 디자인은 다른 템플릿셋으로 바꿀 수 없습니다. 새로 편집해 주세요.' 안내를 표시합니다. `sessionId` 없이 `templateSetId` 로 연 편집 등 그 밖의 신규 편집은 지금처럼 고른 세트로 다시 엽니다.
> - IIFE 번들(`window.StorigeEditor`)은 이 변경이 들어간 번들로 다시 빌드·배포되는 시점부터 같은 규칙을 따릅니다(배포 시 별도 안내). 그때부터 `onReady` 콜백에 선택 인자 `{templateSetId, templateSetMismatch?}` 가, `onComplete` 결과에 `templateSetId`·`templateSetMismatch` 가 실립니다.

> **상품 프로파일·캘린더 편집 모드 (2026-10-17 ADDITIVE — 운영 반영 2026-10-18 00:48 KST, CONTRACT v1.22):**
> - **템플릿셋 조회 응답에 `productProfile` 이 추가되었습니다**(`GET /api/template-sets/:id`, `/with-templates`, 목록 — JSON, 기본 `null`). 운영의 기존 세트는 전부 `null` 이며, 값이 있는 세트는 편집기가 상품별 편집 모드로 엽니다 — 현재 `kind:'calendar'`(달력 — **탁상·벽걸이 2단은 26면 양면**: 표지 1 + 12개월×2면 + 에필로그 1 = 고정 26캔버스 / **벽걸이 1단은 14면 단면**: 표지 1 + 12개월×1면 + 에필로그 1 = 고정 14캔버스(2026-10-26 프리셋 개정, 2026-10-26 14:17 KST 운영 반영). 어느 쪽이든 추가·삭제 없음, 달력 메뉴·패널에서 시작 연월·표기 옵션·기념일 선택), `kind:'sheet'`(낱장), `kind:'photo-print'`(사진인화, 3.2). 프로파일 JSON(`version`·`kind`·`editorType`·`pages`·`sheet`·`output` 등)은 Storige 관리자가 세트에 선언하는 값이며 호스트가 바꾸는 값이 아닙니다.
> - **`editor.complete`(레거시 `storige:completed`)에 선택 키 `product {kind:'sheet'|'calendar', editorType, canvasCount, sheetCount, faces:1|2}` 가 실립니다** — 프로파일이 있는 세트의 회원 완료에만(게스트 완료 `needsAuth:true` 에는 없음). `sheetCount` 는 `faces` 가 2 면 `ceil(canvasCount/2)`(탁상·벽걸이 2단 26캔버스 → 13장), 1 이면 `canvasCount`(벽걸이 1단 14캔버스 → 14장). `editorType` 은 운영 식별용 자유 코드(예: `calendar_desk_large`)라 분기 근거로 쓰지 마세요. `files`·`pages`·`pageCount` 산식과 독립이며, 3.2 의 다른 키·이벤트명·발신 순서·`files`/`pages` 중첩 구조는 바뀌지 않습니다. IIFE 번들 `onComplete` 결과(`EditorResult.product?`)도 같은 개정에 들어 있습니다.
> - **세션 `metadata`** 에는 편집기가 `productProfile`(세션 생성 시 프로파일 스냅샷)·`calendar {startYear, startMonth, show, anniversaries, dataVersion}` 를 기록합니다(3.3). 완료 검증 잡의 기대 쪽수·증감 단위(양면 2)는 **템플릿셋 프로파일**로 산출하며 세션 스냅샷은 템플릿셋에 프로파일이 없을 때만 씁니다. 프로파일 세트의 표지 슬롯 검증은 책등 없는 단일 판형 검사(`coverSpine:'none'` 서버 파생 — 5.3.1)입니다.
> - **캘린더 세트의 완료 PDF 는 프로파일 캔버스 수와 같은 쪽수의 단일 PDF** 입니다 — 탁상·벽걸이 2단 26쪽(쪽 순서 = 캔버스 순서 = 시트 순서([표지, 1월 앞, 1월 뒤, …, 12월 뒤, 에필로그]), 홀수 쪽 = 앞면·짝수 쪽 = 뒷면, 시트 k = 쪽 (2k−1, 2k)), **벽걸이 1단 14쪽**(단면 — 쪽 1장 = 시트 1장, `faces:1`, 뒷면 없음). 판형은 템플릿셋 판형 그대로이고(호스트가 `/embed` 에 `width`·`height` 를 보내도 상품 프로파일 세트의 완료 PDF 쪽 크기는 템플릿셋 판형 + 도련입니다 — 2026-11-20 편집기 보정, 그 전에는 보낸 값으로 생성됨. `editor.complete` 의 `size` 는 보낸 값 그대로) 도련·재단 마커는 세트 설정(`cropMarkEnabled`·`bleedMm`)을 따릅니다. 양면 세트의 시트별 분리는 기존 템플릿셋 `pdfOutputMode='duplex-split'` 로 서버가 13세트로 나눕니다(3.4 양면 분리 출력) — 단면 세트(`pdfOutputMode='single'`)는 분리 잡이 없습니다. 워커 계약 변경 없음.
> - **프로파일이 `null` 인 기존 세트는 응답·이벤트·세션 metadata·검증 잡 옵션이 종전과 바이트 동일**하며, 호스트가 새 키를 무시해도 동작이 바뀌지 않습니다. 운영 템플릿셋에는 아직 프로파일이 있는 세트가 등록되지 않았으므로(샘플 세트 등록은 별도 승인), 등록 전까지 호스트가 받는 응답·이벤트는 종전과 같습니다.
> - **SDK** `@storige/sdk` `./embed` 는 `EditorCompletePayload.product?`(`EditorCompleteProduct` export)를 노출하고, `readCompletePayload` 는 `kind`(`'sheet'|'calendar'`)·`editorType`(문자열)·`canvasCount`·`sheetCount`(0 이상 정수)·`faces`(1|2) 형식이 맞지 않으면 키를 생략합니다.
> - 바뀌지 않는 것: 동결 `/embed` 파라미터 12종(CONTRACT_FREEZE §1-D)·postMessage 엔벨로프·`editor.*` 이벤트명·shop-session 발급. 신규 URL 파라미터는 없습니다. 시작 연월을 서버 간으로 미리 지정하는 경로는 3.7 런처의 `calendar.startYm`(2026-10-21 운영 반영)뿐입니다.

### 3.2 postMessage 프로토콜

**표준 엔벨로프 (편집기 → 부모):**
```json
{ "source": "storige-editor", "version": "1", "event": "editor.xxx", "payload": { }, "timestamp": "2026-06-20T00:00:00.000Z" }
```
> `version` 은 **문자열 `"1"`**(`EMBED_MESSAGE_VERSION='1'`), `timestamp` 는 **ISO 8601 문자열**(`new Date().toISOString()`)입니다. 편집기는 인바운드 메시지에서 `version` 을 강제 검증하지 않으므로(검증 항목은 `e.origin`·`e.source`·봉투 `source` 3가지 — 3.2 참조) 호스트도 version 으로 게이팅하지 마세요.
> `parentOrigin` 명시 시에만 발신하며, `targetOrigin` 에 `parentOrigin` 을 그대로 사용 — **와일드카드 금지**.

| 방향 | 이벤트명 | 페이로드 | 설명 |
|---|---|---|---|
| 편집기→부모 | `editor.ready` | `{sessionId, templateSetId, version, (폴백시) fallback, effectiveTemplateSetId, orientationMismatch?, templateSetMismatch?}` | 초기화 완료. `templateSetId` = 편집기가 실제로 연 템플릿셋(재편집은 세션 세트). `templateSetMismatch {requested, session, resolution:'session'\|'requested', reason?:'SESSION_SET_UNAVAILABLE'}` = 보낸 `templateSetId` 와 세션 세트가 다를 때만(2026-10-06 additive, 3.1 재편집과 템플릿셋). `orientationMismatch {requested, template, requestedSize:{width,height}, templateSize:{width,height}}` = 보낸 `width`·`height`(3.1) 의 방향과 연 템플릿셋 판형의 방향(`'portrait'`\|`'landscape'`)이 다를 때만 — 두 변 차이 1mm 이하(정사각)·값 누락이면 판정하지 않고, 샘플 폴백으로 연 편집에는 없습니다. 비차단 안내이며 레거시 `storige:ready`·IIFE `onReady` 인자에는 없습니다(2026-07-09 additive, 2026-10-12 등재) |
| 편집기→부모 | `editor.save` | `{sessionId, savedAt, thumbnail}` | 자동/수동 저장 |
| 편집기→부모 | `editor.complete` | `{sessionId, orderSeqno, editCode, pages:{initial,final}, pageCount?, pricing?, size?:{width,height,unit:'mm'}, spineWidthMm?, templateSetId?, templateSetMismatch?, product?, items?, files:{coverFileId,contentFileId,thumbnailUrl}, savedAt}` | 편집완료 + 합성. `spineWidthMm` = 완료 시 표지에 적용된 책등 mm(스프레드 책만, 2026-09-28 additive). `templateSetId` = 이번 편집을 앉힌 템플릿셋(재편집은 세션 세트), `templateSetMismatch` = `editor.ready` 와 같은 값(2026-10-06 additive — 게스트 완료에도 실림, DEV 샘플 폴백으로 연 편집은 둘 다 없음). `product {kind:'sheet'\|'calendar', editorType, canvasCount, sheetCount, faces:1\|2}` = 템플릿셋에 상품 프로파일이 있는 세트의 회원 완료에만(2026-10-17 additive, 운영 반영 2026-10-18 — 3.1 상품 프로파일. 게스트 완료·프로파일 `null` 세트에는 키 없음). `product.kind` 에 `'photo-print'` 가 더해지고 `items?: PhotoItem[]` 이 실립니다 — 사진인화 세트(`productProfile.kind 'photo-print'`)의 회원 완료에만(2026-10-19 additive, CONTRACT v1.25 — 2026-10-21 운영 반영, 아래 사진인화 단락) |
| 편집기→부모 | `editor.cancel` | `{sessionId, reason?}` | 취소. `reason:'session_not_found'` = 세션을 열 수 없다는 중단 화면에서 고객이 '돌아가기'를 누름(2026-09-29 additive) |
| 편집기→부모 | `editor.error` | `{code, message, fatal?, templateSetId?, sessionId?, reason?, locked?}` | 오류. `locked:true` 는 `SAVE_FAILED` 가 파트너 세션 잠금(409 `SESSION_LOCKED`) 때문일 때만 실립니다(CONTRACT v1.39, 3.7.6a). `templateSetId` 는 `TEMPLATE_SET_NOT_FOUND` 일 때, `sessionId`·`reason`(`not_found`/`forbidden`/`invalid_id`/`guest_token_required`)은 `SESSION_NOT_FOUND` 일 때만 실립니다. `guest_token_required` 는 2026-10-01 additive(3.3 비회원 세션 재오픈). `fatal` 은 2026-09-29 additive(아래 표) |
| 편집기→부모 | `editor.needAuth` | `{guestToken, reason:'complete_save', ts}` | 게스트 폴백만 |
| 편집기→부모 | `editor.state` | `{requestId, ready, dirty, sessionId, pageCount?, currentPage?}` | getState 응답. `pageCount`·`currentPage` 는 2026-10-03 additive(아래 표 하단) |
| 편집기→부모 | `editor.saved` | `{requestId, ok, error}` | saveNow 응답 |
| 편집기→부모 | `editor.pricingChange` | `{sessionId, pageCount, pricing?, coverType?, spineWidthMm?}` | 가격 영향 변경(페이지 증감 등) 실시간 통지 (2026-07-06 additive) |
| 편집기→부모 | `editor.contentPdfAttached` | `{sessionId, contentPdfFileId, contentPdfPageCount, mode:'underlay'}` | 고객이 내지 PDF 를 첨부해 편집기에 앉힌 시점 (2026-08-13 additive) |
| **부모→편집기** | `getState` | `{requestId}` | **요청-응답** — `editor.state` 로 응답(`requestId` echo) |
| **부모→편집기** | `saveNow` | `{requestId}` | **요청-응답** — 저장 후 `editor.saved` 로 응답(`requestId` echo) |
| **부모→편집기** | `setBackGuard` | `{enabled}` | **fire-and-forget** — 뒤로가기 가드 on/off, **응답 이벤트 없음** |

> **발신 8종(`ready`/`save`/`complete`/`cancel`/`error`/`needAuth`/`state`/`saved`)이 동결 계약**이고, **`editor.pricingChange`·`editor.contentPdfAttached` 2종은 ADDITIVE**입니다 — 조건부 발신(아래 발신 조건 참조)이라 동결 표면에 포함되지 않습니다. 수신 명령은 위 3종이 전부이며, 확장은 additive(추가만)로만 이뤄집니다.
> **응답 유형을 구분하세요.** `setBackGuard` 는 응답이 없으므로 세 명령을 일괄 Promise 로 감싸면 이 명령만 영원히 pending 상태가 됩니다.
> ⚠️ **`editor.saved` 는 `ok:false` 일 수 있습니다 (2026-08-23).** 편집기가 초기화/재초기화 중(진입 로딩, 고객이 "변경 이력 → 여기로 복원"을 실행한 직후의 캔버스 재구성 구간)에 `saveNow` 를 받으면 저장을 **거부**하고 `{requestId, ok:false, error:'EDITOR_BUSY'}` 로 응답합니다 — 이 창에 저장하면 미완성 캔버스가 서버 작업물을 덮어쓰기 때문입니다. 호스트는 `ok` 를 반드시 분기하고, `EDITOR_BUSY` 면 잠시 후(1~3초) 재시도하거나 이탈 플로우를 그대로 진행하세요(직전 자동저장본은 서버에 안전). 종전에는 이 창에서도 `ok:true` 가 왔으므로, `ok` 를 무시하던 수신기는 동작이 달라지지 않지만 저장 확인 후 이탈하는 수신기는 재시도 처리가 필요합니다.
> **`editor.saved` 의 `error:'SAVE_FAILED'` (2026-12-09 additive).** `saveNow` 에 대해 편집기가 저장 요청을 서버에 보냈으나 실패한 경우(네트워크·인증 만료 401·서버 오류·파트너 세션 잠금 등)에는 `{requestId, ok:false, error:'SAVE_FAILED'}` 로 응답합니다. `EDITOR_BUSY` 는 지금처럼 **저장하지 않은** 경우(초기화·복원 중, 다른 저장 진행 중)에만 옵니다. `SAVE_FAILED` 는 잠시 뒤 재시도해도 같은 결과일 수 있으니 바쁨으로 보고 반복 재시도하지 말고, 고객에게 저장 실패를 알리세요(편집기 화면에도 실패 안내가 뜨고 변경 내용은 기기에 임시 보관됩니다). 종전에는 이 경우에도 `EDITOR_BUSY` 가 왔습니다.
> **`editor.state` 의 `pageCount`·`currentPage` (2026-10-03 additive).** 편집기 초기화가 끝난 뒤의 응답에만 실리는 선택 필드입니다. `editor.ready` 를 받은 뒤 요청하면 실리고, 고객이 변경 이력에서 복원하는 동안에는 다시 빠집니다.
> - `pageCount` = 회원 세션의 `editor.complete`·`editor.pricingChange` 와 같은 산식의 물리 쪽수(포토북 내지 펼침면 1장 = 2쪽, 아래 페이지/규격 정합).
> - `currentPage` = 1부터 센 현재 편집 화면(캔버스) 순번. 펼침면 세트는 펼침면 단위이고, 표지+내지 세트는 1 = 표지입니다. 편집 대상 화면을 알 수 없으면 초기화 뒤에도 이 키만 없습니다.
> - 두 값은 단위가 다르므로 `currentPage / pageCount` 로 진행률을 계산하지 마세요. 키가 없을 수 있는 선택 필드로 처리하세요. 가격·주문 기준값은 `editor.pricingChange`·`editor.complete` 입니다.
> - 기존 4개 필드, 명령명, 요청-응답 유형은 같습니다. IIFE 번들(3.1) 인스턴스의 `getState()` 는 `{ready, modified, currentPage, totalPages}` 를 돌려주며, 이 변경이 들어간 번들에서는 `totalPages` 가 위 `pageCount` 와 같은 값, `currentPage` 가 위와 같은 순번입니다. 초기화가 끝나기 전(변경 이력 복원 중 포함)에는 둘 다 0 이고, 편집 대상 화면을 알 수 없으면 `currentPage` 만 0 입니다.

> **완료 전 미리보기 (2026-12-09 운영 반영됨, additive — 이벤트·payload 변경 없음):** 고객이 편집기의 「편집완료」 버튼을 누르면 편집기가 먼저 **편집한 모든 페이지를 한 화면에 보여 주고** 「이대로 완료」/「수정하러 돌아가기」를 묻습니다.
> - 「이대로 완료」를 누른 뒤부터 종전 흐름(저장 → `editor.complete`)이 그대로 진행됩니다. 그래서 버튼을 누른 때와 `editor.complete` 가 오는 때 사이에 고객 확인 시간이 끼어듭니다.
> - 「수정하러 돌아가기」(또는 Esc·바깥 누름)는 **아무 이벤트도 보내지 않고** 편집 화면으로 돌아갑니다. 호스트는 별도 처리가 필요 없습니다.
> - 호스트가 SDK 인스턴스의 `complete()` 로 완료를 요청하는 경로에는 미리보기가 끼지 않습니다(종전 그대로).
> - 완료가 끝나면(회원 세션) 편집기가 「편집이 완료되었습니다」 끝 화면을 띄웁니다. 주 버튼은 「확인」(창 닫기를 시도하고, 닫히지 않는 창이면 "이 창을 닫아 주세요" 안내로 바뀜)이고 「계속 편집하기」는 보조 링크입니다. iframe 으로 열린 편집기는 `editor.complete` 를 보낸 뒤 잠깐 기다렸다가 띄우므로, 완료 이벤트를 받아 편집기를 바로 내리는 호스트에서는 보이지 않습니다. 비회원(`needsAuth`)·작업 정보 없음은 종전처럼 안내 문구만 나옵니다.
> - **화질이 낮은 사진(additive):** 사진의 유효 해상도가 150dpi 미만이면 편집 화면의 그 사진 위에 「화질저하 예상」이 표시되고(화면에만 — PDF·썸네일·미리보기 이미지에는 들어가지 않음), 사진을 넣거나 키울 때 안내가 뜹니다. 미리보기에는 「화질이 낮은 사진 N장」 목록과 「사진 바꾸러 가기」(주)/「이대로 완료」(보조)가 나옵니다. 「사진 바꾸러 가기」는 「수정하러 돌아가기」와 같이 **이벤트를 보내지 않고** 해당 사진으로 이동합니다. 완료를 막지는 않습니다.
> - 저해상 사진을 둔 채 완료하면 `editor.complete`(레거시 `storige:completed` 포함)에 선택 키 `lowResPhotos: { count, minDpi }`(장수·가장 낮은 유효 dpi)가 실립니다. 없으면 키가 없습니다. 같은 값이 세션 `metadata.lowResPhotos` 에 기록되고(없으면 `null`), 세션 조회 응답의 `metadata` 로 확인할 수 있습니다. 관리자 화면 표시 등 선택적으로 쓰세요.
> - 페이지별 이미지를 호스트 화면에 따로 보여야 하면 `GET /api/files/:fileId/thumbnail?page=N&width=W`(사이트 API 키, 서버에서 중계)를 쓰세요. `files.thumbnailUrl` 은 비어 있을 수 있고 상대 경로라 그대로 `<img>` 에 쓰기에 맞지 않습니다.

> **`editor.complete` 페이로드 구조 주의:** `coverFileId`·`contentFileId`·`thumbnailUrl` 은 최상위가 아니라 **`files` 객체 안에 중첩**되고, `pages` 는 **`{initial, final}` 객체**입니다. 이 shape 은 **동결 계약**이라 평탄화되지 않습니다 — `payload.coverFileId` 를 읽는 파서는 항상 `undefined` 를 얻고, `pages` 를 숫자로 가정하면 그대로 깨집니다. `product`(2026-10-17 additive, 3.1)·`items`(2026-10-19 additive — 사진인화 세트, 2026-10-21 운영 반영)는 최상위 **선택** 키이며 이 중첩 구조·`files`·`pages` 는 바뀌지 않습니다.
> **페이지/규격 정합 (2026-07-04 additive):** `pages.final`·`pageCount` = 편집 완료 시점 실측 페이지 수(포토북 내지 펼침면은 ×2 물리페이지). **2026-09-28 정정:** 표지+내지펼침면 세트도 표지를 뺀 내지 펼침면 1장 = 2쪽으로 셉니다(예: 표지 + 펼침면 8장 = 16). 종전에는 이 세트에서 1장 = 1쪽으로 절반이 집계됐고, 해당 세트의 완료 세션은 0건이었습니다(운영 실측 10:54Z). `editor.pricingChange` 와 쪽수 단위(`pageStep`) 판정도 같은 기준입니다. `size` = 완료 시점 캔버스 규격(mm, 감사/정합 검증용 — 규격의 권위는 상품 옵션이며 embed 편집기에서는 규격 변경 UI 가 잠겨 있음). **파트너 장바구니는 `pageCount` 가 주문 옵션 페이지수와 다르면 가격을 재계산하고 고객에게 고지해야 합니다** — 결제 시점 서버 재계산에서도 동일 정합 검증 권장.
> `pageCount`/`size`/`pricing` 은 legacy `storige:completed` 형식에도 동일하게 동봉됩니다. 단 **게스트(needsAuth=true) 완료 이벤트에는 미포함**(실제 완료가 아닌 로그인 유도 신호) — optional 처리 필수. `templateSetId`·`templateSetMismatch`(2026-10-06)는 게스트 완료에도 실립니다.
>
> 🚨 **게스트 완료 이벤트 순서 — `editor.complete` 가 `editor.needAuth` 보다 먼저 옵니다.**
> 게스트(비회원) 세션에서 편집완료를 누르면 편집기는 아래 **순서로** 두 이벤트를 보냅니다.
>
> ```
> ① editor.complete  { sessionId, needsAuth: true, guestToken, pages:{…}, files:{}, savedAt }   ← 먼저
> ② editor.needAuth  { guestToken, reason: 'complete_save', ts }                                 ← 나중(하위호환)
> ```
>
> **`editor.complete` 를 받으면 `needsAuth` 를 가장 먼저 확인하세요 — `true` 면 주문 생성·승격·합성을 일절 하지 말고 로그인 유도로 분기합니다.** `editor.needAuth` 를 기다렸다 분기하면 **이미 늦습니다**: ①에서 곧바로 후속 처리를 태우면 아직 회원 세션이 아닌 채로 진행되고, 뒤이어 도착한 ②가 화면을 덮어 원인 파악도 어려워집니다. 게스트 완료 payload 는 위 미포함 필드에 더해 **`files` 도 빈 객체**이므로, `files.contentFileId` 유무로 정상 완료를 판별하려는 시도도 실패합니다.
> 또한 게스트 세션의 **책 승격**(Partner API v1 `POST /api/v1/books` `creationType=EDITOR_SESSION` — 2.0 의 유형 1 표면이며 유형 2 의 기본 경로는 아닙니다) 가능 여부는 **세션을 만들 때 편집기가 유효한 shop-session 토큰을 들고 있었는지**로 갈립니다(2026-07-30 변경).
>
> | 게스트 세션 생성 방식 | 저장되는 `siteId` | 회원 전환 후 승격 |
> |---|---|---|
> | `/embed` 로 진입(= `token` 필수, shop-session JWT 보유) | 그 토큰의 `siteId` | **가능** — 같은 사이트의 API 키로만 |
> | 토큰 없이 생성(레거시 standalone `/`, 만료·위조 토큰) | `NULL` | **불가(404)** |
>
> 승격 게이트는 `siteId` 가 **없거나 호출한 API 키의 사이트와 다르면** `404` 로 거부합니다(교차테넌트 IDOR 방지 — 존재 은닉이라 "없음"과 "남의 것"이 같은 응답입니다). **`siteId` 가 비어 있는 세션이 승격되지 않는 것은 버그가 아니라 설계된 안전장치입니다** — 테넌트를 모르는 세션을 승격시키면 그 세션의 산출 PDF 가 엉뚱한 파트너의 책 자산이 되기 때문입니다. 따라서 storige 는 Origin·템플릿·회원번호 같은 간접 단서로 사이트를 **추측하지 않습니다**(전부 위조 가능하거나 파트너 간 중복).
>
> 실무 요약: 임베드 파트너는 항상 `/embed`+`token` 으로 진입하므로 별도 조치가 필요 없습니다. `guest/migrate` 는 종전대로 `memberSeqno`·`guestToken` 만 바꾸고 **`siteId` 는 절대 건드리지 않습니다**(생성 시점 테넌트가 영구 보존). 재편집과 `compose-mixed` 합성은 `siteId` 유무와 무관하게 정상 동작하니, 유형 2 파트너는 3.3·3.4 경로를 그대로 쓰면 됩니다.
> 방어적으로는 **`guestToken` 이 있는데 `needsAuth` 가 없는 형태도 게스트로 취급**하세요(fail-closed). 로그인 이후 처리는 3.3 의 "게스트 → 회원 전환" 을 따르세요.
> **`editCode` 형식:** `EDIT-XXXXXXXX` = 접두 `EDIT-` + 세션ID 앞 8자 대문자(`EDIT-${id.substring(0,8).toUpperCase()}`). 순수 8자리 숫자가 아닙니다.
> **`editor.pricingChange` (D-3, 2026-07-06 additive):** 편집 중 페이지 추가/삭제로 총 페이지 수가 바뀌면 ~300ms 디바운스로 발신됩니다. 가격 계산 주체는 **호스트**(storige 는 가격을 계산하지 않음) — `pageCount`(물리 페이지, 포토북 내지 펼침면 ×2)와 `pricing` 메타로 장바구니 표시가를 갱신하세요. **발신 조건(보수 기본):** 템플릿셋에 `pricing` 이 설정된 경우 + 회원 세션만(게스트 미발신) + 에디터 초기화/세션 복원 완료 후. `spineWidthMm`(2026-09-28 additive): 쪽수 변경 뒤 책등 재계산이 끝나 값이 바뀌면 **같은 형태의 `editor.pricingChange` 가 한 번 더**(약 300ms 뒤) 발신되어 확정값을 싣습니다 — 같은 `pageCount` 로 두 번 연속 올 수 있으니 **가장 최근 이벤트를 권위값**으로 쓰세요(페이지 변경당 추가 발신은 최대 1회, 값이 같으면 미발신). 주문에 기록할 최종값은 여전히 `editor.complete` 의 `spineWidthMm` 입니다. `coverType` 은 템플릿셋에 커버 종류 코드(string, 확장 가능 — `hardcover_wrap`/`softcover_variable_spine`/`ready_made` 시드)가 설정된 경우에만 동봉. 미지 이벤트를 무시하는 기존 수신부는 영향 없음(additive).

> **사진인화 세트의 `product.kind 'photo-print'`·`items` (2026-10-19 ADDITIVE, CONTRACT_FREEZE v1.25 — 2026-10-21 15:55~16:00 KST 편집기·api 운영 반영, master `11383962`):**
> - 템플릿셋 `productProfile.kind` 에 `'photo-print'`(사진인화 — `photoPrint {process:'chemical'|'digital', composition, sizes[1], options, copies{min,max}, backTemplateId?, upload{maxPhotos,maxMb}}` 블록 동반)가 추가됩니다. 운영 템플릿셋에는 아직 이 세트가 없습니다(샘플 세트 등록은 별도 승인).
> - `product` 의 shape 은 그대로이고 `kind` 값만 늘어납니다 — `sheetCount` 는 chemical(단면, `faces 1`) = `canvasCount`, digital(양면, `faces 2`) = `ceil(canvasCount/2)`.
> - **`items?: PhotoItem[]`** — `product.kind 'photo-print'` 세트의 **회원 완료에만** 실립니다(게스트 완료 `needsAuth:true` 미동봉, 캘린더·프로파일 `null` 세트는 키 없음 = 종전 payload 바이트 동일). 항목 1건 = 사진 1장 = 주문 항목 1건: `{index, canvasIndex, sourcePhotoId?, sizeCode, copies, border, fit, finish, brightnessFix, dateOverlay, grayscale, lowRes}`. `index` 는 0부터인 순번, `canvasIndex` 는 그 사진의 앞면 캔버스 번호(chemical `i`, digital `2i` — 뒷면은 `2i+1`), `sizeCode` 는 프로파일 `sizes[0].code` 고정, `copies` 는 고객이 패널에서 고른 매수를 프로파일 `copies {min,max}` 로 클램프한 1 이상 정수, `border` `'none'|'white'`·`fit` `'paper-full'|'image-full'`·`finish` `'matte'|'glossy'` 는 프로파일 허용 목록 안의 값, `brightnessFix`·`dateOverlay`·`grayscale` 는 불리언(프로파일이 끈 옵션은 항상 `false`), `sourcePhotoId` 는 편집기가 채운 사진의 업로드 파일 id(있을 때만 키 존재).
> - **`lowRes`** 는 편집기가 그 사진틀의 창 크기(mm)와 원본 픽셀로 산출한 dpi 가 프로파일 `sizes[0].minDpi` 미만일 때 `true` 인 **경고 플래그**입니다(같은 캔버스의 다른 채움이 저해상이어도 `true`). 완료를 막지 않으므로 재업로드 안내·주문 허용 여부는 호스트가 판단합니다.
> - 가격·수량은 호스트가 계산합니다 — `copies`·`finish`·`brightnessFix` 는 편집기가 통과만 시키는 값이며, `pageCount`·`files`·`pages` 산식과 독립입니다. 제작용 매수는 3.7 런처 deliverables 의 `items`·`files[].copies`(서버 정제본)로 다시 받을 수 있습니다.
> - 레거시 `storige:completed` 에도 같은 값으로 실립니다(아래 레거시 단락). **SDK** `@storige/sdk/embed` 는 `EditorCompletePayload.items?`·`EditorCompleteItem`·`EditorCompleteProduct.kind 'photo-print'` 를 노출하고, `readCompletePayload` 는 형식이 불량한 항목을 생략하므로 길이가 편집기 발신과 다를 수 있습니다 — `payload.items` 유무가 아니라 `product.kind === 'photo-print'` 로 분기하세요.
> - 바뀌지 않는 것: 이벤트명·발신 순서·엔벨로프·`files`/`pages` 중첩 구조·동결 `/embed` 파라미터 12종. 신규 URL 파라미터는 없습니다.

> **내지 PDF 첨부 + `editor.contentPdfAttached` (2026-08-13 additive):** 고객이 직접 만든 내지 PDF 를
> 편집기 안에서 첨부하면(우측 상단 "📎 내지 PDF 첨부"), 검증·도련 자동변환을 거쳐 **각 내지 페이지에
> 즉시 배치**되고 편집 화면의 내지 수가 PDF 페이지 수로 확장됩니다(표시 상한 200p).
> **인쇄 계약은 표시전용입니다** — 최종 내지 인쇄물은 **첨부한 원본 PDF 그대로**이며, 가이드 위에 올린
> 텍스트·이미지는 내지 인쇄에 반영되지 않습니다(표지는 종전대로 편집 결과가 인쇄됨).
> **노출 조건:** book 모드 템플릿셋 + 편집 세션이 있는 진입(`sessionId` 재편집, 또는 `orderSeqno`+`mode`
> 신규 진입). 쓰지 않는 호스트는 `contentPdfAttach=0` 으로 끕니다.
> **호스트 조치:** 첨부 시 총 페이지 수가 바뀌므로(가격·주문 수량 영향) 이 이벤트로 주문 정보를 갱신하세요.
> 첨부한 PDF 는 세션의 `contentPdfFileId` 에 저장됩니다. 합성 시에는 이 fileId 를 `compose-mixed` 의
> `contentPdfUrl`(`api://<contentPdfFileId>`)로 **호스트가 직접 전달**해야 내지로 들어갑니다 — 세션에서
> 자동으로 물려받지 않습니다(3.4).
> **빈 페이지 배수 채움(2026-09-28, 템플릿셋 opt-in `padToPageStep`):** 템플릿셋에 증감 단위(`pageStep`)와
> 이 설정이 켜져 있으면, 첨부 PDF 쪽수가 배수가 아닐 때 편집기가 **첨부 시점에** 끝에 빈 페이지를 붙인
> 채움본을 만들어 첨부합니다(원본 파일은 보존). 이때 이 이벤트의 `contentPdfFileId` 는 **채움본**이고
> `contentPdfPageCount` 는 **채움 후 쪽수**(예: 5p·단위 4 → 8p)입니다 — 받은 값을 그대로 보관·합성에 쓰면
> 됩니다. 설정이 꺼진 상품은 종전과 같습니다.
> **채움본 페이지 크기(2026-10-03):** 명시 TrimBox 가 템플릿셋 재단과 맞는 첨부 PDF(재단선·여백 영역까지
> 페이지로 내보낸 파일)는 채움본의 페이지 크기를 주문 작업사이즈(템플릿셋 재단 + 사방 템플릿셋 도련)로
> 맞춥니다(2.3 합성 산출 크기와 같은 규칙). 원본 파일은 그대로 보존됩니다.

`editor.error` code 종류: `AUTH_EXPIRED`, `NETWORK_ERROR`, `SAVE_FAILED`, `INVALID_DATA`, `SESSION_NOT_FOUND`, `TEMPLATE_SET_NOT_FOUND`.

> **`fatal` (2026-09-29 additive) — 편집기를 닫을지 판단하는 값입니다.**
>
> | `fatal` | 해당 오류 | 호스트 권장 처리 |
> |---|---|---|
> | `true` | `SESSION_NOT_FOUND`, `TEMPLATE_SET_NOT_FOUND`, `AUTH_EXPIRED`, 초기화 중 `NETWORK_ERROR`·`INVALID_DATA` | 이 iframe 으로는 더 진행할 수 없습니다. 안내 후 닫거나 새 토큰·세션으로 다시 여세요 |
> | `false` | `SAVE_FAILED`(저장·완료 실패), 쪽수 단위 위반 `INVALID_DATA`, 편집기 안 '불러오기'(저장된 작업 다시 열기) 실패 `INVALID_DATA` | **편집기를 닫지 마세요.** 비차단 안내만 하면 고객이 이어서 편집·재시도할 수 있습니다 |
> | 없음 | 구버전 편집기 | 기존 처리 유지 |
>
> **초기화 실패의 code (2026-10-03).** 편집기 초기화 단계(세션 조회·생성, 템플릿셋 조회·로드)의 실패는 아래 code 로 1회 보내며 모두 `fatal:true` 입니다.
> - 네트워크 끊김·타임아웃·서버 오류(5xx·408·429) → `NETWORK_ERROR`(단계와 관계없음)
> - 인증 만료(401) → `AUTH_EXPIRED` 1회. 같은 실패로 다른 code 를 더 보내지 않습니다.
> - 템플릿셋을 찾을 수 없음 → `TEMPLATE_SET_NOT_FOUND`, 세션을 열 수 없음 → `SESSION_NOT_FOUND`(3.3)
> - 세션 생성 요청 거절(그 밖의 4xx)·그 밖의 초기화 오류 → `INVALID_DATA`
>
> 저장·완료 중 인증이 만료되면(401) `AUTH_EXPIRED` 와 `SAVE_FAILED` 가 함께 올 수 있습니다.
>
> **완료 PDF 생성·업로드 실패 (2026-11-20 편집기 보정):** 회원 편집완료에서 완료 PDF 를 만들지 못하거나 올리지 못하면 편집기는 세션을 완료하지 않고 `editor.error`(`SAVE_FAILED`, `fatal:false`)를 보냅니다 — `editor.complete` 는 오지 않고 세션은 편집 중 상태로 남으며, 편집 내용은 저장돼 있어 고객이 편집완료를 다시 누를 수 있습니다. 그 전에는 같은 상황에서 `files` 의 두 id 가 모두 없는 `editor.complete` 가 왔습니다. 호스트의 `files` 판정(아래 3.2 주의)은 그대로 유지하세요. 생성 제한 시간은 캔버스당 30초(종전 15초)입니다.
>
> **색 처리 CMYK 세트의 완료 파일 (2026-11-21 추가 — **2026-11-22 12:21 KST 운영 적용**, CONTRACT_FREEZE v1.33; 운영 스위치 `COMPLETE_CMYK_CONVERT`):** 템플릿셋 색 처리가 `cmyk` 인 세트는 편집완료 때 서버가 편집기 PDF 를 인쇄용 CMYK(ICC 출력 의도 포함)로 변환한 뒤 완료합니다. `editor.complete` 의 `files` id 는 변환된 파일이고(쪽 크기·쪽수·썸네일은 같음, 원본 RGB 파일은 서버에 남음), 완료 검증 결과의 `metadata.colorMode` 는 `CMYK` 이며 CMYK 감지 경고(`CMYK_STRUCTURE_DETECTED`)는 붙지 않습니다. 변환에 실패하면 세션을 완료하지 않고 `editor.error`(`SAVE_FAILED`, `fatal:false`)를 보냅니다 — 위 PDF 생성 실패와 같은 처리입니다. 변환은 보통 몇 초 걸려 편집완료가 그만큼 늦어집니다. 호스트가 바꿀 것은 없습니다.

> **초기화 실패와 `SAVE_FAILED` 의 `message` 는 고객에게 그대로 보여 줄 수 있는 고정 한국어 문구입니다**(서버 원문·식별자를 담지 않습니다. 레거시 `storige:error` 의 `message` 도 같은 문구). 문구는 바뀔 수 있으니 처리 분기는 `code` 로 하세요.
> - 편집기 안 '불러오기'로 저장된 작업을 다시 열다 실패할 때 보내는 `INVALID_DATA`(`fatal:false`)의 `message` 도 고정 문구('작업을 불러오는데 실패했습니다.')입니다. 레거시 `storige:error` 도 같은 문구입니다(2026-10-03).
> - `templateSetId` 없이 `sessionId` 만으로 연 재오픈이 실패해 편집기가 멈추면, 화면에도 보낸 `message` 와 같은 고정 문구가 표시됩니다(3.1·3.3). 세션 조회가 인증 만료(401)로 멈춘 화면의 문구는 `AUTH_EXPIRED` 의 `message` 와 같습니다(2026-10-03).


**부모→편집기 엔벨로프:**
```json
{ "source": "storige-host", "version": "1", "command": "getState", "requestId": "abc", "payload": { } }
```
> 편집기는 **① `e.origin === parentOrigin` ② `e.source === window.parent`(직접 부모 프레임에서 온 것) ③ 봉투 `source === 'storige-host'`** 세 조건을 모두 만족하는 메시지만 처리하며, `requestId` 를 echo합니다.
> ⚠️ **②는 2026-07-29 additive 보강**입니다 — 같은 오리진의 **다른 프레임·팝업**이 명령을 주입하는 것을 막습니다. 표준 iframe 임베드(부모가 `iframe.contentWindow.postMessage(...)`)는 그대로 통과하므로 기존 파트너 영향은 없습니다. 단 **조부모가 `frames[0].frames[0]` 로 손자에게 직접 발신**하는 형태는 차단되니, 중첩 임베드에서는 **직접 부모가 중계**하세요(원래도 응답이 직접 부모로만 가서 요청-응답이 성립하지 않던 경로입니다).
> **미지원 `command` 는 조용히 무시(no-op)됩니다** — 오류 이벤트도 예외도 발신하지 않습니다. 따라서 호스트는 **응답 이벤트 타임아웃으로 미지원을 판정**하되 실패로 취급하지 마세요(구버전 편집기 ↔ 신버전 호스트 조합에서 정상 동작). 반대로 `requestId` 를 매번 새로 부여하지 않으면 응답 상관이 어긋나므로, 요청-응답 명령에는 반드시 고유 `requestId` 를 실으세요.

**레거시 dual-emit (EmbedView 라우트 한정, 하위호환):** `storige:ready`, `storige:saved`, `storige:completed`, `storige:cancel`, `storige:error`.

> **`templateSetId`·`templateSetMismatch` (2026-10-06).** `storige:ready` 는 `{templateSetId, sessionId, templateSetMismatch?}` 이며 `templateSetId` 는 `editor.ready` 와 같은 값(편집기가 실제로 연 템플릿셋)입니다. `storige:completed` 에는 `editor.complete` 와 같은 값의 `templateSetId`·`templateSetMismatch` 가 실립니다(값이 있을 때만, 게스트 완료 포함). 레거시가 정식 이벤트보다 먼저 오므로 완료 저장에 템플릿셋을 쓰면 이 값을 읽으세요. `product`(2026-10-17 additive, 3.1 상품 프로파일)도 `editor.complete` 와 같은 값으로 `storige:completed` 에 실립니다(프로파일 세트의 회원 완료에만 — 값이 없으면 키 없음). `items`(2026-10-19 additive, v1.25 — 2026-10-21 운영 반영)도 같은 규칙으로 `editor.complete` 와 같은 값이 실립니다(사진인화 세트의 회원 완료에만, `product.kind 'photo-print'` 동반 — 값이 없으면 키 없음. 자격증명이 아니므로 `parentOrigin` 미지정 와일드카드 송신에도 실립니다).

> 🔴 **레거시 `storige:completed` 의 `status` 를 신뢰하지 마세요 (2026-09-21).** 이 값은 **하드코딩 리터럴 `'completed'`** 이며,
> **게스트(비회원) 완료에도 `'completed'` 로 옵니다.** 게스트 완료는 실제 완료가 아니라 로그인 유도 신호이고 서버 세션은 `draft` 로 남습니다.
> 수신 측은 반드시 **`needsAuth` 와 `files` 로 판정**하세요 — `needsAuth === true` 이거나 `files.coverFileId`/`files.contentFileId` 가 **둘 다 없으면 완료로 확정하지 마세요**.
> `status === 'completed'` 로 판정하면 **파일 없는 항목이 주문으로 들어갑니다**(인쇄 불가 주문). 실제로 그 사고가 발생했습니다.
> `status` 리터럴은 기존 수신자 파손을 피하려고 **의도적으로 유지**합니다 — 앞으로도 교정하지 않을 수 있으니 판정 근거로 쓰지 마세요.

> ✅ **`needsAuth`·`guestToken` 동봉 (2026-09-21 additive).** 종전에는 이 2키가 정식 엔벨로프(`editor.complete`)에만 실려,
> 레거시를 먼저 처리하고 중복방지 플래그를 세우는 호스트에서는 **게스트 완료가 완료로 처리되고 로그인 유도가 전혀 뜨지 않았습니다**
> (발신 순서가 `storige:completed` → `editor.complete` → `editor.needAuth` 라 뒤의 둘이 버려짐. `editor.needAuth` 가 완료보다 먼저 나가는 경로는 없으므로 "needAuth 를 미리 받아 두는" 폴백도 발화하지 않습니다).
> 이제 레거시 payload 에도 실립니다.
> - `needsAuth?: true` — 게스트 완료일 때만 포함. **무조건 동봉**됩니다
> - `guestToken?: string` — 게스트 완료일 때만, **그리고 `parentOrigin` 을 지정한 경우에만** 포함됩니다
> 🔒 **`guestToken` 을 받으려면 `parentOrigin` 을 반드시 지정하세요.** 미지정 시 레거시 emit 은 `targetOrigin='*'` 로 송신되므로
> 게스트 토큰을 동봉하면 임베드 페이지의 다른 스크립트·프레임에 토큰이 샙니다. 그래서 **오리진을 고정하지 않은 파트너에게는 `guestToken` 을 보내지 않습니다.**
> 게스트 작업 승계(`POST /edit-sessions/guest/migrate`)가 필요하면 `parentOrigin` 지정이 전제입니다.
> ⚠️ **레거시 emit 은 `parentOrigin` 미지정 시 `targetOrigin='*'`(와일드카드)로 송신**됩니다(`EmbedView.tsx`: `parentOrigin || '*'`). 레거시 페이로드는 필드 화이트리스트라 `token`·`guestToken` 같은 자격증명은 실리지 않지만, **`sessionId`(= `editSessionId`)와 `coverFileId`/`contentFileId` 가 그대로 노출**됩니다. `editSessionId` 는 합성 잡 요청에 쓰이는 세션 식별자이므로 노출을 최소화하세요 — 잡 생성 시 서버는 호출자(사이트 키·shop-session)와 그 세션의 연결을 확인합니다(3.4 세션 연결 확인). 임베드 페이지에 다른 스크립트가 하나라도 있으면 그 스크립트가 값을 읽습니다. 신규 파트너(특히 유형 3 Shopify)는 **반드시 `parentOrigin` 을 지정**하고 정식 `storige-editor` 엔벨로프를 사용하세요. 정식 엔벨로프는 `parentOrigin` 이 없으면 아예 발신하지 않으며 와일드카드를 절대 쓰지 않습니다.

### 3.3 세션 저장 / 재편집

- 완료 시 `sessionId` 를 파트너가 저장 → 재편집 키로 `/embed?sessionId=<id>&token=&refreshToken=&parentOrigin=` 재진입.
- 재편집은 `sessionId` 만으로 `templateSetId`·`mode`·`orderSeqno`·spine 옵션을 세션 metadata에서 도출하여 멀티페이지 canvasData를 복원합니다. 템플릿셋은 세션에 기록된 세트로 엽니다 — URL `templateSetId` 보다 우선합니다(예외·`templateSetMismatch` 는 3.1 재편집과 템플릿셋, 2026-10-06).
- 30초 주기 자동저장 (`PATCH /api/edit-sessions/:id`, 게스트면 `updateGuest`).
- (2026-11-28, v1.38) **편집완료 세션은 열어 보기만 하면 `complete` 를 유지합니다**: 다시 연 뒤 실제로 고쳐 저장할 때만 `editing` 이 됩니다. 변경 없이 저장 버튼을 누르거나 호스트가 `save()` 를 보내도 서버에 저장하지 않고 `editor.save` 만 보냅니다(`savedAt` 은 세션의 기존 `updatedAt`). 호스트 변경 사항 없음.
- 상품 프로파일 세트(3.1)의 세션 `metadata` 에는 편집기가 `productProfile`(세션 생성 시 프로파일 스냅샷)·`calendar {startYear, startMonth, show, anniversaries, dataVersion}` 를 기록하고 재편집 때 복원합니다(2026-10-17 additive, 운영 반영 2026-10-18). `metadata` 는 종전부터 자유형이며 호스트는 두 키를 무시해도 됩니다. 완료 검증 잡의 기대 쪽수는 세션 스냅샷이 아니라 **템플릿셋 프로파일**이 권위입니다.
- (2026-10-21 운영 반영, v1.23) 3.7 런처로 만든 세션의 `metadata.launch`·`revision`·`production` 은 서버 소유 키라 `PATCH /api/edit-sessions/:id` 로 보낸 값은 무시됩니다. 기존 shop-session 경로의 세션 응답은 바뀌지 않습니다.
- (2026-10-21 운영 반영, v1.25 보정 2026-10-20) **`metadata.productProfile` 은 서버 소유 키입니다**: 세션 생성·`PATCH`(metadata 를 동봉한 저장)·완료 때 서버가 템플릿셋의 현재 프로파일로 (재)기록하고, 세트 프로파일이 `null` 이면 키를 제거합니다(템플릿셋 조회 실패 시에만 기존 서버 기록값 유지). 편집기·호스트가 `PATCH /api/edit-sessions/:id` 로 보낸 `productProfile` 은 `launch`·`revision`·`production` 과 같이 무시됩니다. 위 항목의 '편집기가 기록하는 스냅샷' 은 종전 동작(v1.22)이고 2026-10-21 부터는 이 규칙이 대신하며 호스트 쪽 변경은 없습니다(세트 프로파일을 `null` 로 되돌리면 새 세션은 즉시, 진행 중 세션은 다음 저장·완료 때 스냅샷이 제거돼 현행 동작으로 돌아갑니다).
- (2026-10-21 운영 반영, v1.25) **사진인화 세트(`productProfile.kind 'photo-print'`)의 `metadata.items`** — 편집기가 자동저장·완료(게스트 저장 포함) 때 사진별 항목 `PhotoItem[]`(3.2 사진인화 단락의 형식)을 기록하고 재편집 때 복원합니다. 3.7 런처가 보낸 `items`(부분형)는 기록만 되고 편집기가 진입·저장 시 정제한 완전형으로 덮어씁니다. 서버는 읽을 때마다 템플릿셋 프로파일로 정제(`copies` 범위 클램프·`sizeCode` 고정·상한 = min(세션 캔버스 수 기준 사진 수, `upload.maxPhotos`))하므로 `PATCH` 로 넣은 값이 그대로 산출물에 실리지 않습니다. 사진인화 세트가 아니면 편집기는 이 키를 보내지 않습니다(종전 payload 바이트 동일).

**비회원(게스트) 세션 재오픈 (2026-10-01 additive)**

- **같은 탭**에서 같은 비회원 세션을 다시 여는 경우(`/embed?sessionId=<id>&token=<shop JWT>&parentOrigin=<origin>`)는 편집기가 처리합니다. 편집기는 그 탭에서 성공적으로 연 비회원 세션의 게스트 토큰을 탭 저장소(sessionStorage)에 기억해 두었다가 씁니다.
- **그 밖(새 탭·다른 기기 등)**에서 호스트가 보관한 게스트 토큰으로 다시 열려면 URL fragment 로 넘깁니다:
  `/embed?sessionId=<id>&token=<shop JWT>&parentOrigin=<origin>#guestToken=<URL 인코딩한 게스트 토큰>`
  - 토큰은 **fragment(`#`)로만** 전달합니다. 쿼리 `?guestToken=` 은 읽지 않습니다(쿼리 금지). 편집기는 받은 즉시 주소창에서 fragment 의 토큰을 지웁니다.
  - `sessionId` 와 함께일 때만 쓰입니다. 편집기는 넘긴 토큰 → 탭에 기억된 토큰 → 회원 경로 순으로 1회씩 조회합니다.
  - SDK: `mountEditor`·`buildEmbedUrl` 의 최상위 `guestToken` 옵션을 쓰세요(fragment 로만 직렬화, `params.sessionId` 필수). `extraParams` 의 `guestToken`·`guest_token` 키는 거부되고, `EditorHandle.url` 에는 fragment 가 담기지 않습니다(`packages/sdk/README.md` 게스트 세션 재오픈 절).
  - iframe 요소의 `src` 속성에는 fragment 가 남으므로, 세션 리플레이·DOM 수집 도구를 쓰는 경우 편집기 iframe 의 `src` 속성을 마스킹 대상에 넣으세요.
- 열 수 없으면 편집기는 새 세션을 만들지 않고 `editor.error {code:'SESSION_NOT_FOUND', fatal:true, sessionId, reason}` 를 1회 보냅니다:
  - `reason:'guest_token_required'` — 게스트 토큰 없이 비회원 세션을 열 때. 보관한 게스트 토큰으로 다시 열거나 고객에게 안내하세요.
  - `reason:'not_found'` — 넘긴 토큰(또는 같은 탭에서 편집기가 기억한 토큰)이 만료된 경우. 새 편집 작업으로 안내하세요.
  - `reason:'forbidden'` — 넘긴 토큰이 그 세션의 토큰과 일치하지 않는 경우.
- **`orderSeqno` 로 진입한 경우(`sessionId` 없음)**: 주문별 세션 목록(`GET /api/edit-sessions?orderSeqno=`)의 비회원 세션 항목에는 게스트 토큰이 없으므로, 편집기가 고른 세션이 비회원 세션이면 **같은 탭에서 그 세션을 만들었거나 열었던 경우에만**(탭에 기억된 토큰) 다시 열립니다. 이 경로에서는 호스트가 넘긴 `#guestToken=` 을 쓰지 않습니다.
  - 열 수 없으면 새 세션을 만들지 않고 `editor.error {code:'SESSION_NOT_FOUND', fatal:true, sessionId:<목록에서 고른 세션 id>, reason}` 를 1회 보냅니다. `reason`: 기억된 토큰 없음 `guest_token_required` · 만료 `not_found` · 토큰 불일치 `forbidden` · 잘못된 id `invalid_id`.
  - 이때 호스트는 받은 `sessionId` 와 보관한 게스트 토큰으로 위 fragment 재오픈(`#guestToken=` 또는 SDK `guestToken` 옵션)을 하거나, 회원 흡수(`guest/migrate`) 뒤 회원 토큰으로 다시 여세요. 회원 세션의 `orderSeqno` 진입은 그대로입니다.
- 비회원 작업의 회원 승계(`editor.complete` `needsAuth:true` → `guest/migrate` → 회원 토큰으로 재오픈)는 아래 절차 그대로입니다.

**게스트 → 회원 전환 후 같은 세션 재오픈 (무로그인 퍼널)**

게스트로 편집하다 완료를 누른 사용자를 로그인시킨 뒤에는, **새 세션을 만들지 말고 같은 `sessionId` 를 회원 토큰으로 다시 여세요.** 새로 만들면 게스트가 편집한 작업물이 그대로 버려집니다.

1. `editor.complete`(`needsAuth:true`) 에서 받은 `guestToken` 을 보관하고 로그인을 유도합니다(3.2 의 이벤트 순서 주의).
2. 로그인으로 회원이 확정되면 파트너 서버가 그 회원의 shop-session JWT 를 발급받습니다(3.1).
3. **세션 소유권 이전** — 회원 JWT 로 `POST /api/edit-sessions/guest/migrate` 를 호출합니다. 이 호출이 게스트 세션을 회원 소유로 흡수하고 게스트 토큰을 무효화합니다.
   ```bash
   curl -X POST "https://api.papascompany.co.kr/api/edit-sessions/guest/migrate" \
     -H "Authorization: Bearer <MEMBER_ACCESS_TOKEN>" \
     -H "Content-Type: application/json" \
     -d '{ "guestToken": "<GUEST_TOKEN>" }'
   # → { "migratedCount": 1, "sessionIds": ["<same-session-id>"] }
   # 게스트 세션은 게스트 경로(PATCH /api/edit-sessions/guest/:id + X-Guest-Token 헤더)로만 저장되고,
   # 완료는 이 흡수 뒤 회원 토큰으로 합니다. 회원 경로(PATCH /api/edit-sessions/:id, :id/complete)로
   # 게스트 세션을 저장·완료하면 403(PERMISSION_DENIED / GUEST_COMPLETE_NOT_ALLOWED)입니다(2026-09-29 명확화).
   ```
   > 응답의 `sessionIds` 에는 그 `guestToken` 으로 만들어진 세션이 **전부** 들어옵니다(한 명이 여러 개를 편집했을 수 있음). 에러: 토큰 없음·만료·위조 `401`(전역 JWT 가드 — 이 라우트는 `@Public` 이 아닙니다), 토큰은 유효하나 회원 식별자가 없는 경우(회원 번호가 1 이상 정수가 아닌 토큰 포함) `403 AUTH_REQUIRED`, `guestToken` 누락/8자 미만 `400 GUEST_TOKEN_REQUIRED`. **shop-session 으로 발급한 회원 accessToken 을 쓰세요** — 운영자(admin) 로그인 토큰은 회원 식별자가 없어 `403` 입니다.
   > 🔒 **교차 사이트 흡수 거부 (2026-07-30)**: 흡수 대상 세션 중 **하나라도** 호출한 토큰의 사이트와 다른 사이트에서 만들어진 것이 있으면 요청 **전체**가 `403 CROSS_SITE_MIGRATION_DENIED` 로 거부됩니다(부분 흡수 없음). 자기 사이트에서 발급한 회원 토큰으로 호출하면 정상입니다. 또 **만료된 게스트 세션은 흡수 대상에서 제외**되므로 `migratedCount` 가 기대보다 작을 수 있습니다 — 24시간 창 안에 전환을 마치세요.
4. **같은 `sessionId` 로 재오픈** — `/embed?sessionId=<동일 id>&token=<회원 accessToken>&refreshToken=&parentOrigin=`. 작업물은 그대로 복원되고, 이제 편집완료를 누르면 게스트 분기 없이 **정상 완료**(`needsAuth` 없음 + `files` 채워짐 + PDF 생성)로 이어집니다.

> ⚠️ **3번을 건너뛰고 4번만 하면 무한 루프**가 됩니다 — 세션에 게스트 토큰이 남아 있는 동안에는 회원 토큰으로 열어도 편집기가 다시 게스트 분기를 타서 `editor.complete{needsAuth:true}` 만 반복 발신합니다.
> ⚠️ **게스트 세션은 발급 후 24시간**만 유효합니다(만료 후 게스트 저장은 `403 GUEST_SESSION_EXPIRED`). 무로그인 퍼널은 그 안에 전환을 마치도록 설계하세요.
> ⚠️ `guestToken` 은 **세션 자격증명**입니다 — 로그·DOM·URL 에 남기지 말고 전환 처리에만 쓰세요.
> 🔴 **흡수 후 이미 열린 편집기에서 in-place 재완료는 지원하지 않습니다 (2026-09-24 명시).** 3번 흡수가 성공한 뒤 **열어 둔 편집기에서 「편집완료」를 다시 누르게 하면 실패합니다.**
> 편집기는 게스트 여부를 **자기 메모리의 세션 상태(`guestToken`)** 로 판정하는데, 흡수는 서버에서 `guestToken` 을 지우므로 편집기의 저장·완료가 `403 NOT_A_GUEST_SESSION` → `editor.error`(`SAVE_FAILED`)로 끝납니다. 흡수 후에는 자동저장도 같은 이유로 매 주기 실패합니다.
> 호스트→편집기 명령(`getState`·`saveNow`·`setBackGuard`)에는 흡수 사실이나 회원 토큰을 열린 편집기에 전달하는 명령이 **없습니다.** 따라서:
> - 흡수 성공 후에는 **반드시 4번(같은 `sessionId` 를 회원 accessToken 으로 `/embed` 재오픈)** 으로 가세요. 재오픈된 편집기가 회원 세션으로 로드되어 정상 완료 경로를 탑니다.
> - **재오픈 전에 `saveNow` 를 호출하지 마세요** — 같은 이유로 403 입니다. 흡수 직전까지의 작업은 게스트 저장으로 이미 서버에 있습니다.
> - 재오픈할 `sessionId` 는 **완료 이벤트 payload 의 `sessionId` 를 1차로** 쓰세요(레거시 `storige:completed`·정식 `editor.complete` 모두 실립니다). 흡수 응답의 `sessionIds` 는 **첫 성공 호출에서만** 채워집니다 — 같은 토큰으로 재호출하거나 세션이 만료됐으면 빈 배열(`migratedCount: 0`)이므로 폴백으로만 쓰세요.
> - **흡수 후 자동저장 실패는 호스트에 통지되지 않습니다.** 편집기는 자동저장 오류를 사용자 흐름을 방해하지 않도록 콘솔에만 남기고 `editor.error` 를 보내지 않습니다. 흡수 성공 즉시 **옛 iframe 을 언마운트**하세요(열어 두면 매 주기 조용히 403 이 납니다).
> - **재오픈 시 세션을 불러오지 못하면 편집기는 멈추고 알립니다(2026-09-29 변경).** `sessionId` 를 넘겨 열었는데 그 세션을 불러오지 못하면, 편집기는 주문번호로 다른 세션을 찾거나 새 세션을 만들지 **않습니다.** 종전에는 이때 다른(또는 빈) 세션이 조용히 열려 그대로 주문·합성될 수 있었습니다.
>   - 없음·권한 없음·잘못된 id → `editor.error {code:'SESSION_NOT_FOUND', sessionId, reason:'not_found'|'forbidden'|'invalid_id', fatal:true}` 1회 + 편집기 안 안내 화면('돌아가기' → `editor.cancel {reason:'session_not_found'}`)
>   - 비회원 세션을 게스트 토큰 없이 열면 `reason:'guest_token_required'`(2026-10-01 additive — 위 비회원 세션 재오픈). `templateSetId` 없이 `sessionId` 만으로 연 경우에도 세션을 열 수 없으면 같은 `SESSION_NOT_FOUND` 를 1회 보냅니다(`parentOrigin` 지정 시)
>   - 네트워크·타임아웃·서버 오류 → `editor.error {code:'NETWORK_ERROR', fatal:true}`, 인증 만료 → 기존대로 `AUTH_EXPIRED` 1회
>   - `templateSetId` 없이 `sessionId` 만으로 연 경우도 세션 조회가 네트워크·타임아웃·서버 오류(5xx·408·429)면 `NETWORK_ERROR`, 인증 만료면 `AUTH_EXPIRED` 1회, 위 `SESSION_NOT_FOUND` 사유에 해당하지 않는 그 밖의 실패는 `INVALID_DATA` 를 보냅니다(모두 `fatal:true`, 레거시 `storige:error` 도 같은 문구로 1회 — 2026-10-03).
>   - `sessionId` 없이 `orderSeqno`+`mode` 로 열면 주문번호로 세션을 찾고, 없으면 새로 만듭니다. **주문번호 조회가 네트워크·타임아웃·서버 오류(5xx·408·429)로 실패하면 새 세션을 만들지 않고 `NETWORK_ERROR`(fatal)로 멈춥니다. 인증 만료(401)면 `AUTH_EXPIRED` 1회로 멈춥니다**(2026-10-03). 그 밖의 조회 실패(그 밖의 4xx 등)는 주문 세션이 없는 것으로 보고 새로 만듭니다.
>   - 새 회원 세션 생성이 회원 식별 없음(`400 MEMBER_REQUIRED` 또는 code 없는 `400`)이나 회원 세션을 만들 수 없는 토큰(`403 PERMISSION_DENIED`)으로 거절되면 비회원 세션으로 만듭니다. 그 밖의 생성 실패는 새 세션 없이 멈춥니다 — 네트워크·타임아웃·서버 오류는 `NETWORK_ERROR`, 인증 만료는 `AUTH_EXPIRED` 1회, 그 밖의 거절(4xx)은 `INVALID_DATA`(모두 fatal). 비회원 세션 생성 실패도 같은 code 로 멈춥니다(2026-10-03).
>   - 새 회원 세션 생성이 서버 오류(`5xx`·`408`)로 실패하면 편집기는 같은 주문번호·`mode`·`templateSetId` 의 회원 세션이 이미 만들어졌는지 확인해 있으면 그 세션으로 열고, 없으면 생성을 한 번 더 보냅니다. 다시 보낸 요청이 실패하면 위 생성 실패 규칙을 그대로 따릅니다(비회원 세션 전환 대상 거절이면 비회원 세션, 서버 오류는 `NETWORK_ERROR`, 인증 만료는 `AUTH_EXPIRED` 1회, 그 밖의 거절(4xx)은 `INVALID_DATA`). 확인 조회가 실패하면 `NETWORK_ERROR`, 확인 중 인증 만료(`401`)면 `AUTH_EXPIRED` 1회로 멈춥니다(모두 fatal). 응답 없는 실패(연결·타임아웃)는 확인·재전송 없이 위 규칙대로 `NETWORK_ERROR` 입니다 — code·`message` 는 같습니다(2026-10-05).
>   - 주문번호로 찾은 세션이 비회원 세션이면 위 비회원 세션 재오픈의 `orderSeqno` 진입 규칙을 따릅니다(열 수 없으면 `SESSION_NOT_FOUND`, 새 세션 생성 없음).
> - **호스트 회복 절차(권장).** ① `SESSION_NOT_FOUND` 에 고객용 문구를 매핑하세요. ② `reason:'not_found'` 이면 고객 확인 후 그 항목에 저장해 둔 `sessionId` 를 비우고 새 편집을 시작하는 선택지를 주세요 — **처리하지 않으면 낡은 `sessionId` 가 남은 항목은 '편집'을 누를 때마다 같은 오류로 다시 편집할 수 없습니다.** ③ 게스트 흡수 결과가 `migratedCount: 0` 인데 회원 재오픈이 `reason:'forbidden'` 으로 멈추면 '비회원 작업 보관 기간(24시간) 만료'로 안내하세요. ④ 재오픈 안내 배너 등 호스트 상태는 `editor.error` 수신 시 함께 초기화하세요. ⑤ 편집기를 여는 모든 화면에 오류 처리(`onError`)를 연결하세요.
> - 결제 후 주문번호를 다시 매기는 호스트는 **Storige 세션을 만들 때 쓴 원래 `orderSeqno`(예: 장바구니 id)를 보존해 전달**해야 주문 기준 조회(`/edit-sessions/external?orderSeqno=`)가 맞습니다.
> - 운영자(관리자)가 자기 회원 토큰(shop-session)으로 고객 세션을 열면 소유자가 달라 `reason:'forbidden'` 으로 멈춥니다. 관리자 재편집은 **3.3.2 운영자 대리 편집** 토큰으로 여세요.

### 3.3.2 운영자 대리 편집 (Partner Operator Grant) — ADDITIVE 2026-09-29

파트너 사이트 운영자(관리자)가 고객 주문의 편집 세션을 고객 대신 열람·편집·저장·완료하고, 필요하면 삭제할 수 있습니다. 이를 위해 파트너 서버가 **단기·범위 한정·취소 가능한 운영자 토큰**을 발급받습니다. 기존 `POST /auth/shop-session`, 편집기 URL 파라미터, 기존 라우트의 동작은 바뀌지 않습니다.

#### 발급 (서버 간 전용)
`POST /auth/partner-operator-session`
- 헤더: `X-API-Key: <사이트 편집기 키>`
- 브라우저에서 호출하지 마십시오. 키는 서버에만 둡니다.
- 분당 20회로 제한됩니다.

요청 본문:
- `operatorId` (필수, 1–128자, 영숫자와 `._:-`): 파트너 측 운영자 식별자. 불투명한 id(예: 사용자 UUID)를 사용하고, 이메일은 넣지 마십시오.
- `operatorName` (선택, 100자 이내): 감사 기록에 남는 표시용 라벨.
- `sessionIds` (필수, 1–20개, UUID): 편집할 세션입니다. 발급 시점에 고정되며, 이후 생성된 세션은 포함되지 않습니다.
- `allowDelete` (선택, 기본 false): true일 때만 삭제 권한이 포함됩니다.
- `ttlSeconds` (선택, 300–28800, 기본 7200): 권한 전체 유효 시간입니다. 갱신해도 연장되지 않습니다.
- `orderRef` (선택, 100자 이내): 파트너 주문 식별자(문자열 가능). 감사 기록용이며 권한 판단에는 쓰이지 않습니다.
- `reason` (선택, 200자 이내): 감사 메모.

응답:
`{ success, accessToken, refreshToken, expiresIn, grantId, grantExpiresAt, capabilities, operator: { id, name }, scope: { sessionIds }, orderRef }`
쿠키는 설정하지 않습니다. 액세스 토큰은 최대 15분이며, 편집기가 자동으로 갱신합니다.

발급 조건: 지정한 모든 세션이 호출 사이트 소속이어야 합니다. 다음 경우는 모두 동일하게 `404 SESSION_NOT_FOUND`입니다.
- 다른 사이트의 세션
- 사이트 미지정(레거시) 세션
- 삭제된 세션
- 존재하지 않는 세션
- 보관기간(24시간)이 지난 비회원 세션

오류 코드:
- `400 PARTNER_OPERATOR_SCOPE_REQUIRED`
- `403 PARTNER_OPERATOR_SITE_REQUIRED`(사이트 편집기 키가 아니거나 사이트가 운영중지 상태)
- `401`(키 무효)
- `503 PARTNER_OPERATOR_UNAVAILABLE`

#### 취소
`POST /auth/partner-operator-session/revoke`
- 헤더와 제한은 발급과 같습니다.
- 본문: `{ grantId }` 또는 `{ all: true }`
- 응답: `{ success, revoked }`

사이트가 운영중지되거나 사이트 키가 교체되면, 그 전에 발급된 운영자 권한은 자동으로 무효가 됩니다. 관리자 로그아웃, 권한 회수, 작업 종료 시에는 취소를 호출해 주십시오.

#### 사용
기존과 같이 `/embed?sessionId=<고객 세션>&token=<accessToken>&refreshToken=<refreshToken>&…`로 편집기를 엽니다. 운영자 모드에서는 반드시 `sessionId`를 지정해야 합니다. 권한이 만료되거나 취소된 뒤 갱신하면 `401 REFRESH_TOKEN_EXPIRED`가 반환되며, 편집기는 인증 만료 오류를 보냅니다. 호스트는 다시 발급받아 편집기를 열 수 있습니다.

허용 작업(범위 내 세션 한정):
- 세션 조회, 저장, 완료
- 버전 목록·조회·복원
- 삭제(`allowDelete`로 발급한 경우만, 소프트 삭제)
- 편집기 동작에 필요한 파일 업로드, 검증 작업(사이트는 권한의 사이트로 고정, 세션 연결은 범위 내 세션만), 편집 소재 조회

허용되지 않는 작업: 새 세션 생성(비회원 세션 포함), 세션 목록 조회, 비회원 세션 흡수, 삭제 세션 복구, 합성(`compose-mixed` 자동조립 — 합성은 파트너 서버가 사이트 키로 트리거), 관리자 기능.
- 허용되지 않은 기능: `403 PARTNER_OPERATOR_ROUTE_NOT_ALLOWED`
- 삭제 권한 없음: `403 PARTNER_OPERATOR_CAPABILITY_REQUIRED`
- 범위 밖 세션: `404 SESSION_NOT_FOUND`
- 참조 파일이 다른 사이트 소속: `400 FILE_NOT_IN_SCOPE`

비회원(게스트) 세션:
- 범위 내이고 호출 사이트 소속이면 편집·완료·삭제할 수 있습니다.
- 운영자 응답에는 게스트 토큰이 포함되지 않습니다.
- 비회원 세션은 기존 정책대로 생성 후 24시간이 지나면 삭제됩니다(운영자가 편집한 내용 포함). 보관기간이 지난 주문은 주문 파일로 대응해 주십시오.

주의 사항:
- 고객이 같은 세션을 동시에 편집하면 마지막 저장이 앞선 저장을 덮어쓸 수 있습니다.
- 운영자가 저장만 하고 완료하지 않으면 세션 상태가 '편집중'으로 남을 수 있습니다. 작업을 마칠 때 완료하거나, 버전 복원으로 되돌려 주십시오.

#### 감사 기록
Storige가 운영자 권한의 발급·취소를 기록하고, 운영자 토큰으로 들어온 요청과 상태 변경(저장 시 상태·파일 변경, 완료, 버전 복원, 삭제)을 별도의 감사 기록에 남깁니다.
- 요청 기록(`action: 'request'`)에는 메서드·라우트·응답 상태 코드(`statusCode`)가 담기고, 오류 응답이면 그 오류 코드가 `detail.errorCode` 에 담깁니다. 오류 응답의 상태 코드·오류 코드는 API 의 표준 오류 응답(`{code, message}` 본문) 기준입니다.
- 허용되지 않은 기능 호출(`403 PARTNER_OPERATOR_ROUTE_NOT_ALLOWED`)과, 취소·사이트 키 교체·사이트 운영중지 등으로 무효가 된 권한의 요청(`401 PARTNER_OPERATOR_GRANT_INVALID`)도 같은 형식으로 남습니다(2026-10-03 추가, 응답 형식은 같습니다).
- 다음은 기록 대상이 아닙니다: 액세스 토큰이 만료됐거나 형식이 맞지 않아 운영자 권한을 확인할 수 없는 요청, 요청 한도 초과(`429`)로 거절된 요청, 토큰 갱신 실패.
- 요청 기록은 응답을 기다리게 하지 않는 방식으로 저장되며, 저장 결과가 요청 결과에 영향을 주지 않습니다.
- 상태 변경은 감사 기록 저장에 실패하면 수행되지 않습니다(`503 PARTNER_OPERATOR_AUDIT_UNAVAILABLE`).
- 감사 기록은 세션이 삭제된 뒤에도 유지되며, 고객에게는 노출되지 않습니다.
- 조회: `GET /auth/partner-operator-session/audit?sessionId=&grantId=&limit=` (사이트 편집기 키, 자기 사이트 기록만)

#### 파트너 책임
Storige는 토큰의 사이트·세션 범위·유효 시간·취소 여부를 강제합니다. 다음 두 가지는 파트너 서버가 발급 전에 확인해야 합니다.
- 요청자가 실제 관리자인지
- 요청한 세션이 해당 주문에 속하는지. 요청자가 수정할 수 없는 서버 측 기준 데이터(예: 주문-자산 연결 레지스트리)로 확인해야 합니다.

### 3.3.3 Storige 관리자 편집데이터 관리·사이트별 편집데이터 보관기간 — ADDITIVE 2026-09-29

파트너가 호출하는 라우트, 요청·응답 형식, 인증 방식은 바뀌지 않습니다. 운영자 대리 편집 권한(3.3.2)의 발급·취소·감사 조회 동작도 이 절 때문에 달라지지 않습니다.

- **편집데이터 보관기간**
  - Storige 관리자가 사이트마다 `편집데이터 보관기간(일)`을 설정합니다. 기본값은 **미설정**이며, 현재 모든 사이트가 미설정입니다. 미설정이면 관리자 작업에 기한은 없지만 파일 보존을 보장하지도 않습니다.
  - 설정하면 세션 생성 시각부터 N일 동안 Storige 관리자가 해당 사이트의 편집데이터를 언제든 편집·수정·삭제·합성·재합성할 수 있습니다. 편집데이터는 편집 세션, 버전 스냅샷, 세션이 직접 참조하는 표지·내지·첨부 내지 PDF 파일, 합성 결과물입니다.
  - 기간 안의 세션이 참조하는 파일은 업로드 파일 자동삭제(`retentionDays`)와 48시간 뒤 영구삭제 대상에서 빠집니다. 다만 설정 전에 이미 영구삭제된 파일은 되살릴 수 없습니다.
  - 편집 캔버스 안에만 들어 있는 이미지는 보장 범위에 들어가지 않습니다.
  - 기간이 지나도 **자동으로 삭제하지 않습니다**. 대신 관리자 편집·완료·복구·합성이 막히고(삭제는 가능), 데이터 보존은 보장하지 않습니다.
  - 비회원(게스트) 세션은 종전대로 생성 24시간 뒤 삭제됩니다.
- **업로드 파일 자동삭제 기간(`retentionDays`)**: 파트너 API 키로 업로드한 파일의 만료 설정입니다. 종전과 같으며 편집데이터 보관기간과는 별개입니다.
- **Storige 관리자 작업이 파트너에게 보이는 효과**
  - 관리자가 편집기에서 세션을 저장하면 세션 내용(canvasData·파일 참조·상태)이 바뀌고, 이후 조회하면 바뀐 값이 보입니다. 같은 세션을 고객이 동시에 편집하면 나중에 저장한 쪽이 남습니다.
  - 관리자가 편집을 시작하면 버전 목록에 `staff-baseline`(관리자 편집 직전) 스냅샷이 추가됩니다. 이 스냅샷은 버전 정리 대상에서 보호됩니다.
  - 관리자가 편집기 안에서 편집완료를 누르거나 관리자 화면에서 **완료 처리**를 하면, 고객 완료와 같은 후속 처리(검증 잡 등)가 실행됩니다. 등록된 콜백·웹훅이 있으면 종전 규칙대로 호출될 수 있습니다.
  - 관리자 **삭제**는 먼저 소프트 삭제이고, 삭제 뒤 **48시간 동안** 관리자가 복구할 수 있습니다(보관기간 안일 때). 48시간이 지나면 세션과 그 세션만 쓰던 파일이 영구 삭제됩니다(2026-11-25, v1.36). 삭제된 동안과 영구 삭제 뒤 모두 해당 sessionId로 `/embed` 재편집이나 compose-mixed를 호출하면 404 `SESSION_NOT_FOUND`가 반환됩니다.
  - 관리자 **합성/재합성**은 세션 자산으로 새 합성 잡(compose-mixed)을 만들고, 이전 결과물은 지우지 않습니다. 관리자가 알림을 켠 경우를 제외하면 **파트너 콜백·웹훅(synthesis.\*, validation.\*)을 보내지 않습니다**. 세션의 workerStatus 는 알림 설정과 관계없이 바꾸지 않고 `session.*` 도 보내지 않습니다(5.2, 2026-10-03).
  - 알림을 켜지 않은 관리자 합성 잡은 파트너 조회(`GET /edit-sessions/external?orderSeqno=`·책 승격) 결과에 반영되지 않습니다. 관리자 재합성이 진행 중이거나 실패해도 파트너가 받던 결과는 그대로입니다(2026-10-03).
- **주문에 연결된 세션의 관리자 작업 — 운영 원칙 (2026-09-30)**
  - 대상: 파트너 주문에 연결된 세션(`orderSeqno` 있음). 주문 전 세션은 제한이 없습니다.
  - 이유: 파트너는 고객이 편집완료할 때 받은 fileId를 주문에 저장하고, 재합성·다운로드에 그 값을 씁니다. Storige 관리자 작업은 이 값을 바꾸지 않습니다.
    - 관리자가 편집기에서 편집완료하면 새 fileId가 생깁니다(저장만 하면 세션 내용만 바뀌고 fileId는 그대로입니다). 파트너가 새 fileId를 반영하지 않으면 파트너 재합성·다운로드에서 관리자 수정분이 빠집니다.
    - 관리자가 삭제하면 저장된 sessionId로 여는 재편집과 세션 기반 합성은 404 `SESSION_NOT_FOUND`가 됩니다. sessionId 없이 `orderSeqno`로 편집기를 열면 새 빈 세션이 만들어질 수 있습니다.
  - Storige는 관리자 수정·완료·삭제 **전에** 해당 파트너 창구에 알립니다. 작업 **뒤에는** 세션 id, 새 fileId(표지·내지·첨부 내지), 시각(UTC)을 전달합니다(삭제는 세션 id와 삭제 시각). 파트너는 이 정보로 주문을 수동 반영합니다.
  - **통지의 식별자는 세션 id입니다.** `orderSeqno`는 참고값입니다. 파트너가 세션 id로 실제 주문 여부와 주문번호를 회신하며, 주문하지 않은 세션이면 제한 없이 작업합니다.
    - `orderSeqno`는 세션을 만들 때 호스트가 보낸 값이 그대로 남으며, 이후 바뀌지 않습니다(수정 API에 해당 필드가 없음). sessionId로 재편집을 열면서 `orderSeqno`를 함께 보내도 세션 값은 그대로입니다.
    - bookmoa·printy는 주문 전 상품 화면에서 편집을 시작하므로 `orderSeqno`로 **장바구니 초안 id(13자리)**를 보냅니다. 이 값은 결제 뒤 주문번호와 다르며, 주문과 세션의 연결은 파트너 쪽(주문 `items[].storige.sessionId`, `order_asset_claims`)에만 있습니다.
  - 관리자 화면: 주문 연결 세션에는 `주문 연결` 태그가 붙습니다. 편집기 열기·완료 처리·삭제·합성/재합성은 확인 창을 거치며, '사전 통지했습니다'를 체크해야 진행됩니다(여러 건 선택 삭제에 주문 연결 세션이 섞인 경우도 같음). `통지 정보 복사` 버튼(편집 세션 목록·삭제 리스트)은 복사 직전에 세션을 다시 읽어 위 정보를 텍스트로 만듭니다.
  - 한계: Storige는 `orderSeqno` 유무로만 주문 연결을 판단합니다.
    - 과잉 표시: bookmoa·printy는 주문하지 않은 세션에도 장바구니 초안 id를 넣으므로, 미주문 세션도 `주문 연결`로 표시됩니다(안전 쪽). 실제 주문 여부는 세션 id로 파트너에 확인합니다.
    - 누락 가능: `orderSeqno` 없이(0으로) 만든 세션이 주문에 쓰이면 표시되지 않습니다. bookmoa·printy는 이런 경우가 없다고 확인했습니다(2026-09-30). 게스트 세션도 초안 id를 유지합니다.
  - 파트너 API, 웹훅, 응답 형식은 바뀌지 않습니다. 자동 반영(관리자 완료 시 파트너 웹훅으로 새 fileId 전달, 파트너 수신부 WH-005 v2)은 후속 과제입니다.
- **감사 기록**: 관리자 작업은 Storige 내부 감사 기록(관리자 식별자 포함)에 남습니다. `GET /auth/partner-operator-session/audit`는 파트너가 발급한 운영자 권한 기록만 반환합니다.

### 3.3.4 편집 세션 소유자 조회 (서버 간) — ADDITIVE 2026-09-30

파트너 서버가 편집 세션을 주문에 결속하기 전에, 세션이 호출 사이트 소속인지와 소유자(회원 번호·비회원 여부), 세션의 주문 번호, 상태를 여러 건 한 번에 확인합니다. 기존 라우트와 응답 형식은 바뀌지 않습니다.

`POST /partner/edit-sessions/owners`
- 헤더: `X-API-Key: <사이트 편집기 키>`
- 브라우저에서 호출하지 마십시오. 키는 서버에만 둡니다.
- 사이트 키당 분당 120회로 제한됩니다(IP 단위 전역 제한은 별도로 계속 적용).

```bash
curl -X POST "https://api.papascompany.co.kr/api/partner/edit-sessions/owners" \
  -H "X-API-Key: <사이트 편집기 키>" \
  -H "Content-Type: application/json" \
  -d '{ "sessionIds": ["0b8f2c1e-3d4a-4f5b-9c6d-7e8f9a0b1c2d", "5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f"] }'
```

요청 본문:
- `sessionIds` (필수, 1–50개): 소문자 UUID만 허용합니다. 대문자 UUID는 변환하지 않고 `400`입니다. 본문에 다른 필드를 넣어도 `400`입니다.

응답(`200`)은 **최상위 배열**입니다. 입력 순서와 길이가 그대로 유지되며, 같은 id를 여러 번 넣으면 같은 결과가 그 위치마다 반복됩니다.

```json
[
  { "sessionId": "0b8f2c1e-3d4a-4f5b-9c6d-7e8f9a0b1c2d", "found": true, "memberSeqno": 12345, "guest": false, "orderSeqno": 2026093000001, "status": "complete" },
  { "sessionId": "5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f", "found": false, "memberSeqno": null, "guest": false, "orderSeqno": null, "status": null }
]
```

| 필드 | 의미 |
|---|---|
| `sessionId` | 요청한 id(입력값 그대로) |
| `found` | 호출 사이트 소속이고 삭제되지 않은 세션이면 `true` |
| `memberSeqno` | 회원 세션의 회원 번호. 비회원(게스트) 세션과 `found:false`는 `null` |
| `guest` | 비회원(게스트) 세션이면 `true`. `found:false`는 `false` |
| `orderSeqno` | 세션을 만들 때 호스트가 보낸 주문 번호. 회원 세션은 저장된 값 그대로, 비회원 세션은 주문 번호가 없으면(0) `null`. `found:false`는 `null` |
| `status` | 세션 상태 `draft`·`editing`·`complete` 중 하나. `found:false`는 `null` |

`found:false` 규칙: 다음 경우는 모두 **같은 형태**(`found:false`, 나머지 `null`, `guest:false`)로 반환되며 서로 구분되지 않습니다.
- 다른 사이트의 세션
- 사이트 미지정(레거시) 세션
- 삭제된 세션
- 존재하지 않는 세션

오류:
- `400`: 형식 오류(0개 또는 51개 이상, 소문자 UUID가 아닌 값, 추가 필드)
- `401`: 키 없음·무효·비활성 사이트
- `403 PARTNER_SITE_KEY_REQUIRED`: 사이트 편집기 키가 아닌 키로 호출
- `429`: 한도 초과. `Retry-After`(초) 헤더만큼 기다린 뒤 재시도하고, 반복되면 백오프 간격을 늘리십시오.

권장 사용:
- 주문 결속 **직전**에 호출하고, `found:true`인지와 `memberSeqno`·`guest`가 주문 고객과 일치하는지 파트너 서버에서 대조하십시오.
- 타임아웃, `5xx`, 재시도 소진 시에는 결속을 **보류**하십시오(fail-closed). 확인되지 않은 세션을 결속하지 마십시오.

### 3.4 완료 → 합성 → 다운로드

1. 사용자 편집완료(`handleFinish`) → 전체 페이지 canvasData 저장 → `ServicePlugin` PDF 생성 → `filesApi.upload` → `editSessionsApi.complete` → `editor.complete` 발신.
   > 편집완료 산출 PDF 는 편집기 토큰의 사이트로 귀속되며 같은 사이트 키로 조회·다운로드합니다(다른 사이트 키는 404). 2026-09-30 이후 업로드분에 적용됩니다.
   > **양면 분리 출력(`duplex-split`) 적용 시작 (2026-10-16 — 운영 반영 2026-10-17, CONTRACT v1.21):** 템플릿셋 PDF 출력 모드가 `duplex-split` 인 낱장 상품은 편집 완료 때 서버가 편집기 산출 단일 PDF 를 앞/뒤 2쪽 세트별 PDF 로 나누는 분리 합성 잡(worker mode `duplex-split`)을 자동으로 만듭니다. 기대 쪽수는 편집기가 저장한 캔버스 수(없으면 세션 생성 때 보낸 `pages`)이며, 홀수면 잡을 만들지 않고 완료는 유지됩니다. 실제 PDF 쪽수가 기대치와 다르면 잡은 `PAGE_COUNT_MISMATCH` 로 `FAILED` 가 됩니다. 종전에는 이 모드에서 잡이 만들어지지 않았으므로, 이 세트를 쓰는 호스트는 `callbackUrl`·웹훅 v2 설정에 따라 `synthesis.*` 이벤트를 새로 받게 됩니다. 캘린더 프로파일 세트(3.1)의 26쪽 단일 PDF 도 같은 경로로 13세트(시트 k = 쪽 2k−1·2k)로 나뉩니다. 세트 파일은 작업 조회(`GET /api/worker-jobs/external/:id`)의 `result.outputFiles[]`(type `set`)로 확인하고 아래 4번의 서명 URL 재발급으로 회수합니다. `split-synthesize/external` 의 요청·응답 계약·`FAILED` 값·웹훅 본문은 바뀌지 않았습니다(FROZEN 표면 불변).
   > ⚠️ **운영 주의(2026-10-18 실측):** 운영 템플릿셋에 `duplex-split` 세트는 아직 0건(세션 0건)입니다. 2026-10-18 로컬 e2e 에서 드러난 결함 2건 — 자동 분리 잡의 `request_id` 가 DB 컬럼 길이(36자)를 넘어 strict 모드에서 잡 생성이 조용히 실패하던 것, 워커의 파일 메타 조회가 401 로 떨어져 분리(split·duplex-split·spread) 합성 잡이 `INTERNAL_ERROR` 로 실패하던 것 — 의 수정과 자동 분리 잡의 사이트 귀속(`siteId` 승계)은 **2026-10-21 15:55~16:00 KST 운영 반영**(master `11383962`)됐습니다. `duplex-split` 세트가 운영에 등록되면 그때부터 완료마다 `synthesis.*` 웹훅이 처음 나갑니다.
   > ℹ️ **2026-10-21 운영 반영(v1.24):** 상품 프로파일 `output.mode='sheet-map'` 세트는 완료 시 `duplex-split` 대신 시트 맵 합성 잡(worker mode `sheet-map`)을 발행합니다 — 3.7.5.
2. 파트너 백엔드: 주문확정 시 `POST /api/worker-jobs/compose-mixed` 로 **호출자가 파일 참조를 공급하는** 합성 트리거 (호스트가 명시적 호출, 자동발행 아님).
   > 🚩 **기본값에서 `editSessionId` 는 합성 입력이 아닙니다.** 서버는 이 세션에서 `metadata.spread`(펼침면 기대치) 하나만 읽어 스프레드 판정·표지 치수 검증에 쓰고, 잡에 `editSessionId` 를 기록(추적)합니다. **세션을 열어 편집 결과 PDF 를 자동으로 찾아 붙이는 일은 하지 않습니다** — 합성에 들어갈 파일은 호출자가 `coverUrl`·`frontEndpaperUrls`·`contentPdfUrl`·`backEndpaperUrls` 로 **직접** 지정해야 합니다.
   > ✅ **예외 — `assembleFromSession: true` (2026-08-13 추가).** 이 플래그를 **명시적으로 켠 요청에 한해** 서버가 세션에서 표지·내지·면지·판형을 도출해 **비어 있는 필드만** 채웁니다. 인증(shop-session JWT)이 필요하며, 미전달 시 위 기본 동작이 그대로 유지됩니다. 상세는 **3.4.1** 참조.
   > `editSessionId` 를 넣으면 잡 옵션(`options.editSessionId`)에 기록되고, 연결이 확인되면 잡(`editSessionId`, 2.2 단계 5a)에도 기록되어 세션별 잡 조회(Storige 관리자 화면, 같은 사이트 잡)에 쓰이고, 위 스프레드 판정(`outputMode='separate'` 강제·산출 크기)에 쓰입니다. compose-mixed 잡이 끝나도 **세션의 `workerStatus` 는 바뀌지 않고 세션 웹훅(`session.validated`/`session.failed`)도 발신되지 않습니다** — 종료 알림은 아래 3번의 `synthesis.*` 경로입니다.
   > 🔒 **세션 연결 확인 (2026-10-01).** 요청에 `editSessionId` 를 넣으면 서버가 잡을 만들기 전에 호출자와 그 세션의 연결을 확인합니다(`assembleFromSession` 을 켜지 않은 기본 경로). 확인되지 않으면 **`404 SESSION_NOT_FOUND`** 이고 잡은 만들어지지 않습니다(세션이 없을 때와 같은 응답).
   > - 사이트 키(`X-API-Key`): **같은 사이트에서 만든 세션**(회원·비회원 모두 — 비회원 세션도 `X-Guest-Token` 불필요) 또는 사이트가 지정되지 않은 회원 세션.
   > - shop-session 토큰(`Authorization: Bearer`): 세션 사이트가 토큰 사이트와 같거나 지정되지 않았고, 회원 세션이면 **같은 회원**(회원 번호 1 이상 정수 일치)이거나 토큰의 `allowedOrderSeqnos` 에 그 세션의 주문 번호가 들어 있어야 합니다. 비회원 세션은 만료 전이고 **`X-Guest-Token` 헤더**가 그 세션의 게스트 토큰과 일치해야 합니다.
   > - `editSessionId` 를 보내지 않는 요청과 `assembleFromSession:true` 요청(3.4.1)은 이 확인과 무관합니다. 같은 확인이 `validate/external`·`synthesize/external`·`split-synthesize/external`(`sessionId`) 에도 적용됩니다(5.1).
   ```bash
   # @Public 라우트 — 파트너 백엔드에서 사이트 키(X-API-Key)와 함께 호출합니다(editSessionId 연결 확인 기준 — 위 🔒)
   curl -X POST "https://api.papascompany.co.kr/api/worker-jobs/compose-mixed" \
     -H "X-API-Key: <SITE_API_KEY>" \
     -H "Content-Type: application/json" \
     -d '{
       "editSessionId": "<edit-session-uuid>",
       "coverUrl": "api://<coverFileId>",
       "coverEditable": true,
       "coverWidthMm": 210,
       "coverHeightMm": 297,
       "frontEndpaperUrls": ["/storage/uploads/front1.pdf", null],
       "backEndpaperUrls": [null],
       "contentPdfUrl": "api://<contentFileId>",
       "contentWidthMm": 210,
       "contentHeightMm": 297,
       "outputMode": "separate",
       "callbackUrl": "https://partner.example.com/api/storige/webhook",
       "orderId": "ORD-2026-99999"
     }'
   ```
   > 🛑 **자산이 하나도 없으면 `400 EMPTY_COMPOSE_INPUT` 입니다 (2026-08-13 변경).** 종전에는 `{"editSessionId": "...", "orderId": "..."}` 만 보내도 `201` 이 떨어지고 워커가 **A4 백지 1페이지를 `COMPLETED` 로** 산출했습니다. 이제 서버가 잡 생성 전에 자산 유무를 검사해 **0건이면 큐에 넣지 않고 `400`** 을 돌려줍니다.
   > ```json
   > { "code": "EMPTY_COMPOSE_INPUT",
   >   "message": "합성할 표지/내지 자산이 없습니다. coverUrl·contentPdfUrl 중 하나 이상이 필요합니다.",
   >   "details": { "editSessionId": "<uuid 또는 null>" } }
   > ```
   >
   > **"자산 0건" 의 정확한 정의**(워커 실동작과 1:1) — 아래 셋이 **모두** 거짓일 때만 `400` 입니다.
   >
   > | 자산 | 성립 조건 | 주의 |
   > |---|---|---|
   > | 표지 | `coverEditable !== false` **그리고** `coverUrl` 이 있음 | ⚠️ `coverEditable:false` 면 `coverUrl` 을 보내도 **자산으로 세지 않습니다** — 워커가 그 값을 무시하고 빈 표지를 만들기 때문입니다. `{"coverUrl":"api://…","coverEditable":false}` 단독 요청은 `400` 입니다 |
   > | 내지 | `contentPdfUrl` 이 있음 | — |
   > | 면지 | `frontEndpaperUrls`/`backEndpaperUrls` 안에 **빈 문자열이 아닌 실제 참조**가 1건 이상 | ⚠️ `null` 원소는 "빈 면지 페이지를 만들라"는 지시라 **자산이 아닙니다**. `[null, null]` 만 보내면 `400` |
   >
   > ⚠️ **`400` 은 자산이 0건일 때뿐입니다 — 부분 백지는 여전히 `201` 로 통과합니다.** 이 검사는 "전부 비었는가" 만 봅니다. 한 종류라도 있으면 잡은 정상 생성되고, 빠진 자리는 종전과 똑같이 조용히 메워집니다:
   >
   > - `contentPdfUrl` 만 보냄 → 기본 `merged` 에서 표지 자리에 **빈 페이지**(`coverWidthMm`/`coverHeightMm`, 미전달 시 210×297mm)가 들어간 `merged.pdf` 가 `COMPLETED`.
   > - `coverUrl` 만 보냄 → **내지가 통째로 빠진** 표지 1장짜리 PDF 가 `COMPLETED`(내지 누락에는 어떤 경고도 없습니다).
   > - 면지 참조만 보냄 → 표지는 빈 페이지, 내지는 없음 상태로 `COMPLETED`.
   > - `editSessionId` 가 **스프레드(펼침면) 책 세션**이면 서버가 `outputMode='separate'` 를 강제하므로(아래 outputMode 표) 부분 백지의 형태도 `merged.pdf` 1p 가 아니라 **`cover.pdf`(빈 1페이지) + `content.pdf`** 입니다 — `merged.pdf` 만 점검하는 방어는 이 흐름을 놓칩니다.
   >
   > ℹ️ 기본 경로의 `editSessionId` 는 위 🔒 세션 연결 확인을 거칩니다(확인되지 않으면 `404 SESSION_NOT_FOUND`, 잡 미생성). 세션에서 합성 입력까지 서버가 도출하길 원하면 **3.4.1** 의 `assembleFromSession` 경로를 쓰세요.
   >
   > ✅ **방어 2줄(여전히 필요):** `400` 은 "전부 비었을 때"만 막아 주므로, 부분 누락은 호출자가 계속 방어해야 합니다. (a) 요청 직전에 `coverUrl`·`contentPdfUrl` 이 실제로 채워졌는지 호출자 코드에서 검증하고, (b) 완료 후 **폴링(`GET /api/worker-jobs/external/:id`, X-API-Key)** 응답의 `result.totalPages` 를 기대 페이지 수와 대조하세요(`separate` 는 `result.outputFiles[].pageCount` 로도 대조 가능하지만, 기본 `merged` 는 `outputFiles` 가 **빈 배열**이라 반드시 `totalPages` 를 봐야 합니다). ⚠️ **이 두 값은 웹훅 페이로드에 실리지 않습니다** — 웹훅만 받는 파트너는 이 대조를 위해 폴링을 한 번 더 해야 합니다. "웹훅이 `completed` 로 왔다" 는 것만으로는 내용이 들어갔다는 증거가 되지 않습니다.

   **허용 필드 (`CreateComposeMixedJobDto`) — 파트너 호출에서는 아래 표의 필드만 사용하세요.** 표에 없는 키는 DTO 에 없어 전역 `forbidNonWhitelisted` 로 `400` 이거나, DTO 에 있더라도 내부 전용이라 파트너 대상이 아닙니다.

   | 필드 | 타입 | 기본/필수 | 비고 |
   |---|---|---|---|
   | `editSessionId` | UUID | optional (`assembleFromSession:true` 면 **필수**) | 스프레드 기대치 조회 + 잡 추적용. 기본 경로에서는 **합성 입력 아님** (3.4.1). 보내면 세션 연결 확인(위 🔒, 실패 시 `404 SESSION_NOT_FOUND`) |
   | `assembleFromSession` | boolean | optional (default `false`) | **opt-in 세션 자동조립**(3.4.1). `true` 면 서버가 빈 필드를 세션에서 채움 — shop-session JWT 필요 |
   | `coverUrl` | 파일참조 | conditional (`coverEditable=true` 면 사실상 필수) | 없으면 빈 표지 페이지가 생성됨 |
   | `coverEditable` | boolean | optional (default `true`) | `false` → `coverUrl` 무시하고 빈 표지 페이지 생성 (레더 커버). ⚠️ 이때 `coverUrl` 은 **자산으로 세지 않음**(위 `EMPTY_COMPOSE_INPUT` 표) |
   | `coverWidthMm` / `coverHeightMm` | number ≥1 | optional (default 210 / 297) | 빈 표지 페이지 치수 |
   | `frontEndpaperUrls` / `backEndpaperUrls` | `(string\|null)[]` | optional | `null` 원소 = 빈 면지 페이지 (= 자산 아님) |
   | `contentPdfUrl` | 파일참조 | optional (실질 필수) | 없으면 내지가 **무음으로 빠짐** — 표지/면지가 있으면 `400` 도 나지 않음 |
   | `contentWidthMm` / `contentHeightMm` | number ≥1 | optional (default 210 / 297) | 빈 면지 페이지 치수 |
   | `outputMode` | string | optional (default `merged`) | 아래 4종 설명 참조 |
   | `callbackUrl` | string | recommended | 완료 웹훅 수신지 (파일참조 제약 없음 — `https://` 정상) |
   | `orderId` | string | optional | 외부 주문번호. 웹훅에 echo-back |

   > ⚠️ **파일참조(`coverUrl`·`contentPdfUrl`·면지 배열) 는 `http://`·`https://` 를 거부합니다** (`IsSafeFileRef`, SSRF/미인증 큐적재 방어 → `400`). 허용되는 형태는 `api://<fileId>`(권장 — `editor.complete` 의 `files.coverFileId`/`files.contentFileId`, 첨부 내지의 `contentPdfFileId` 를 그대로 사용), 스토리지 경로(`/storage/...`), 그리고 배열 원소의 `null`(=빈 면지) 뿐입니다.
   > ⚠️ 필드명은 **`orderId`(문자열)** 입니다. `orderSeqno` 처럼 DTO 에 없는 키를 보내면 전역 `forbidNonWhitelisted` 검증에 걸려 **`400`** 이 납니다(선택 필드라 생략해도 됩니다). 같은 이유로 `partnerEnv` 같은 내부 인터페이스 전용 키도 보내면 `400` 입니다.
   > ⚠️ **보안 주의:** `compose-mixed` 는 `@Public`(`X-API-Key` 가 필수는 아님, ThrottlerGuard 적용)입니다. **파트너 백엔드에서 사이트 키(`X-API-Key`)와 함께** 호출하고, `editSessionId` 를 비밀로 취급해 브라우저 노출을 최소화하세요. `editSessionId` 를 보내면 위 🔒 세션 연결 확인을 거칩니다.
   > 🔒 `assembleFromSession:true` 경로에는 별도 인가가 걸립니다(검증된 shop-session + 사이트 일치 + 주문 스코프·세션 소유, 실패 시 `404`) — 3.4.1.
   > 🔒 **`siteId` 는 파트너 제어 필드가 아닙니다 (2026-08-13 변경).** 이 라우트는 `@Public` 이라 body 의 `siteId` 가 무검증 입력이므로, 서버는 **검증된 shop-session(`Authorization: Bearer …`)의 사이트와 일치할 때만** 그 값을 채택하고 그 외에는 **무시하고 `NULL` 로 저장**합니다(자동조립 경로는 세션의 `siteId` 를 씁니다 — 3.4.1). 종전에는 body 값이 그대로 기록돼 임의 테넌트로 귀속시킬 수 있었습니다. `400` 은 나지 않고 조용히 `NULL` 이 되므로, **웹훅이 필요하면 `callbackUrl` 을 직접 넣으세요**(아래 3번).

   **`outputMode` 4종** (미전달 시 워커가 `merged` 로 폴백)

   | 값 | 산출 | 주의 |
   |---|---|---|
   | `merged` (기본) | `merged.pdf` 1파일 — [표지, 앞면지, 내지, 뒷면지] 합본 | 표지/내지 중 **한쪽만** 없으면 빈 페이지·skip 으로 조용히 진행하고, **둘 다(+면지까지) 없으면 `400 EMPTY_COMPOSE_INPUT`** (위 경고) |
   | `separate` | `cover.pdf` + `content.pdf` 2파일 | 스프레드 책(세션 `metadata.spread` 존재) **이면서 `coverEditable !== false`** 일 때 서버가 이 값을 **강제**. 레더커버(`coverEditable=false`)는 강제 대상이 아니라 요청한 모드(미전달 시 `merged`)로 진행되므로 내지만 필요하면 `content-only` 를 명시하세요. ⚠️ **`outputFileUrl` 은 `content.pdf` 하나만 가리킵니다** — 표지는 `outputFiles[]` 의 `type:'cover'` 항목으로만 노출되므로 회수 경로를 따로 확인하세요(아래 4번) |
   | `content-only` | `content.pdf` 1파일 — [앞면지, 내지, 뒷면지] | 표지만 산출물에서 빠짐 (**면지는 포함** — 레더커버용) |
   | `single` | `pages.pdf` 1파일 — `contentPdfUrl` 만 담음 | ⚠️ **표지·면지를 경고 없이 버립니다** (로그·웹훅 어디에도 "빠졌다" 신호가 없음). 표지/면지를 보낼 거면 쓰지 마세요 |

   > DTO 의 `outputMode` enum 선언에는 `merged` 가 없지만 런타임 검증은 `@IsString` 뿐이라 `"merged"` 도 그대로 통과합니다(= 미전달과 동일).
   > 스프레드(펼침면) 책은 서버가 `outputMode='separate'` 강제(단 `coverEditable !== false` 일 때) → cover.pdf + content.pdf 2파일. `single` 보내도 무시. **단일파일 가정 금지.**
3. 완료 수신: 웹훅 또는 폴링 `GET /api/worker-jobs/external/:id` (X-API-Key).
   > ⚠️ **웹훅은 자동으로 오지 않습니다.** compose-mixed 잡의 종료 웹훅은 (a) 요청에 **`callbackUrl` 을 넣었거나**, (b) 잡에 `siteId` 가 있고 그 사이트에 v2 웹훅 설정이 있을 때만 발신됩니다. 사이트 키(`X-API-Key`)를 실어 호출하면 잡에 그 사이트가 기록되어 (b) 경로가 열립니다(v1.4, 2026-09-12). 사이트 키 없이 호출하면 `siteId` 가 기록되지 않으므로 **요청에 `callbackUrl` 을 직접 넣어야** 합니다. 둘 다 없으면 **`synthesis.completed`/`synthesis.failed` 는 발신되지 않습니다** — 그 경우 폴링으로만 확인됩니다.
   > ℹ️ 예외: `assembleFromSession:true` 로 호출하면 잡에 **세션의 `siteId` 가 스탬프**되고 `callbackUrl` 도 세션 값으로 폴백되므로, (b) 경로(사이트 v2 웹훅 설정)만으로도 `synthesis.*` 가 발신될 수 있습니다 (3.4.1).
   > ⚠️ **사이트 키 없이 호출한 기본(수동) 경로 잡은 v2 배달 대상이 아닙니다 (2026-08-13 변경, 사이트 키 호출은 2026-09-12 부터 예외).** body 의 `siteId` 는 검증된 shop-session 과 일치할 때만 채택되고 그 외에는 `NULL` 이므로(위 🔒), (b) 경로가 닫힙니다. 이때 `callbackUrl` 로 가는 웹훅은 **v1 레거시 헤더/서명**(전역 시크릿 기반)으로 배달되며, 사이트별 HMAC·`X-Storige-Delivery`·재시도 스토어가 붙는 **v2 배달은 일어나지 않습니다**. 수신기가 v2 서명만 검증한다면 자동조립 경로(3.4.1)를 쓰거나 shop-session Bearer 를 함께 보내세요.
   > ℹ️ 요청에 `editSessionId` 를 넣고 그 세션에 자체 `callbackUrl`(세션 생성 시 호스트가 넣는 필드)이 있어도, compose-mixed 잡 종료 시 세션 이벤트(`session.validated`/`session.failed`)는 발신되지 않습니다. 이 잡의 종료 웹훅은 위 (a)·(b) 경로의 `synthesis.*` 입니다.
   > ⚠️ `callbackUrl` 은 사이트별 `uploadCallbackUrl` 을 자동으로 물려받지 않습니다(compose-mixed 는 site default 병합 경로가 아님). 다만 **호스트**는 `sites` DB(`uploadCallbackUrl`/`domain`) 또는 `WEBHOOK_ALLOWED_HOSTS` 에 등록돼 있어야 실제로 전송됩니다 — 미등록이면 무음 차단(5.2).
4. 결과 회수 — **권장(2026-08-28 신설): 서명 URL 재발급 API** 로 인증 회수합니다.
   ```bash
   # 1) 서명 URL 발급 (파트너 표준 — API 키, 잡의 모든 산출물을 한 번에)
   curl "https://api.papascompany.co.kr/api/worker-jobs/external/<jobId>/output-url" -H "X-API-Key: <SITE_API_KEY>"
   #    → { jobId, expiresInSec: 300,
   #        files:[ {name:"content.pdf", url:"/storage-signed/outputs/<jobId>/content.pdf?md5=…&expires=…"},
   #                {name:"cover.pdf",   url:"/storage-signed/outputs/<jobId>/cover.pdf?md5=…&expires=…"} ] }

   # 2) 바이트 회수 — files[].url 을 그대로 GET (만료 시 410 → 1) 재호출로 재발급)
   curl "https://api.papascompany.co.kr/storage-signed/outputs/<jobId>/content.pdf?md5=…&expires=…" -o content.pdf
   ```
   > ✅ **서명 URL 은 단명(기본 300초)입니다.** DB 에는 URL 을 저장하지 말고 **`jobId` 를 저장**하세요 —
   > 다운로드가 필요할 때마다 1) 을 다시 호출하면 됩니다(재발급은 멱등·저비용). 서명 불일치는 `403`,
   > 만료는 `410` 입니다.
   > ✅ 인증·테넌트: 사이트 API 키 필수. 자기 사이트 잡이 아니면 `404`(존재 은닉) 입니다.

   **~~유예 경로(전환 기간 한정)~~ — 2026-09-11 cutover(D5)로 종료되었습니다.**
   ```bash
   # ❌ 더 이상 동작하지 않습니다
   curl -i "https://api.papascompany.co.kr/storage/outputs/<jobId>/content.pdf"
   # → HTTP/1.1 410 Gone
   #   X-Storige-Notice: gone — use GET /api/worker-jobs/external/:id/output-url
   ```
   > 🔴 **무인증 공개 경로는 2026-09-11 자로 폐쇄됐습니다(D5 cutover).** 산출물 회수는 위 1)·2) 의
   > **서명 URL 재발급 API 가 유일한 경로**입니다. `/storage/` 하위의 uploads·designs·thumbnails 는 무변경입니다.
   > ℹ️ **이력**: 폐쇄 전에는 `/storage/outputs/<jobId>/<name>.pdf` 가 `206 application/pdf` 로 응답했고
   > `separate` 의 `cover.pdf` 도 `outputFiles[].url` 로 회수됐습니다. 지금은 두 경우 모두 서명 URL 로 회수합니다
   > (`separate` 는 재발급 응답의 `files[]` 에 cover·content 2건이 모두 담깁니다).
   > ⚠️ compose-mixed 는 산출물을 `files` 레코드로 **등록하지 않습니다**(`registerExternalFile` 미호출) → 잡에 `outputFileId` 가 없고 웹훅 페이로드에도 없습니다. **다른 잡에서 쓰는 `GET /api/files/:fileId/download/external` 은 compose-mixed 에 성립하지 않습니다.**
   > ⚠️ **`GET /api/worker-jobs/:jobId/output` 은 파트너 경로가 아닙니다.** 이 라우트에는 `ApiKeyGuard` 가 붙어 있지 않아 **유효한 사이트 API 키로 호출해도 `401`** 입니다(2026-08-13 실측). 내부 JWT(admin 미리보기) 전용으로 보세요.
   > ✅ **URL 은닉 의존 위험은 cutover 로 해소됐습니다.** 종전 무인증 경로는 접근 통제를 `jobId`(UUID) 은닉에만 의존했으나, 이제 서명 URL 재발급 API 가 유일 경로라 노출 창이 단명 서명(기본 300초)으로 제한되고 만료 후에는 재발급 인증이 필요합니다. 다만 **발급받은 서명 URL 자체는 단명 자격증명**이므로 로그·클라이언트 코드·고객 화면에 박제하지 마세요 — DB 에는 `jobId` 만 저장합니다.
   > 🚨 **`separate` 주의:** `outputFileUrl` 은 `content.pdf` **하나만** 가리킵니다. 표지는 반드시 `result.outputFiles[]` 에서 `cover.pdf` 항목을 따로 받아야 합니다. 스프레드 책은 서버가 `separate` 를 강제하므로(아래 조건 참조) 이 흐름에 해당합니다 — **두 항목을 모두 받았는지 대조**하세요.

#### 3.4.1 세션 자동조립 (`assembleFromSession`) — opt-in (2026-08-13)

기본 경로에서는 합성에 들어갈 파일 참조를 파트너가 전부 직접 채워야 합니다(3.4). `editor.complete` 의 `files.coverFileId`/`files.contentFileId` 를 파트너 DB 에 보관하지 않는 연동이라면, **요청에 `assembleFromSession: true` 를 넣어** 서버가 세션에서 직접 도출하게 할 수 있습니다.

> ✅ **완전한 opt-in 입니다.** `assembleFromSession` 을 보내지 않거나 `false` 로 보내면 기존 동작과 **한 줄도 다르지 않습니다** — 인증 요구도, 세션 조회도 추가되지 않습니다. 기존 파트너는 아무 조치가 필요 없습니다.

**① 서버가 채우는 값 — 빈 자리만 채우고, `dto` 명시값이 항상 이깁니다**

| 큐로 나가는 값 | 우선순위 (왼쪽이 이김) | 비고 |
|---|---|---|
| `coverUrl` | `dto.coverUrl` → 세션의 표지 파일 | 저장 백엔드에 따라 `api://<fileId>` 또는 스토리지 경로로 변환됨 |
| `contentPdfUrl` | `dto.contentPdfUrl` → 세션의 **첨부 내지**(`contentPdfFileId`) → 세션의 편집 내지 파일 | 첨부와 편집은 배타 — **첨부가 있으면 언제나 첨부 원본**이 인쇄본입니다(underlay 편집 세션 포함) |
| `frontEndpaperUrls` / `backEndpaperUrls` | `dto` 배열 → 템플릿셋 `endpaperConfig` 의 앞/뒤 매수만큼 `null`(빈 면지) 배열 | 매수가 0/미설정이면 키 자체를 넣지 않음 |
| `contentWidthMm` / `contentHeightMm` | `dto` 값 → 템플릿 내지 스펙(펼침면은 한 면 폭 ×2) → 템플릿셋 판형. 재단선+도련 설정이 켜져 있으면 도련 2배가 더해짐 | **빈 면지 페이지 치수**로 쓰입니다 — 실제 내지 PDF 페이지 크기와 맞추기 위한 값 |
| `coverWidthMm` / `coverHeightMm` | `dto` 값 → 세션 `metadata.spread` 의 출력(wrap 포함) 치수 → 동 `total*` 치수 → 템플릿셋 판형 | 펼침면 책의 **빈 표지** 치수 |
| `callbackUrl` | `dto.callbackUrl` → **세션 생성 시 호스트가 넣은 세션 `callbackUrl`** | 종전에는 요청에 넣지 않으면 웹훅이 안 오는 사각이 있었습니다(3.4 3번) |
| 잡의 `siteId` | **body 의 `siteId` 로는 결정되지 않습니다** — 자동조립 경로는 세션의 `siteId`, 기본(수동) 경로는 **검증된 shop-session 과 일치할 때만** 채택하고 그 외에는 `NULL` | 자동조립 잡은 테넌트에 귀속되므로 **사이트 v2 웹훅 설정만으로도 `synthesis.*` 발신**이 성립합니다. 반대로 `NULL` 잡은 v2 배달 대상이 아니므로 `callbackUrl` 을 직접 넣어야 웹훅이 옵니다 |

그 밖의 필드(`outputMode`·`orderId`·`coverEditable` 등)는 자동조립 대상이 아니며 보낸 값이 그대로 쓰입니다.

**② 인가 — 이 경로에만 적용됩니다**

- 요청에 **검증된 `shop-session` accessToken**(`Authorization: Bearer …`)이 있어야 합니다. 라우트 자체는 종전대로 `@Public` 이라 **토큰이 없거나 위조여도 `401` 이 나지 않고**, 대신 자동조립이 아래 `404` 로 막힙니다.
- 토큰의 사이트와 **세션이 만들어진 사이트가 일치**해야 합니다.
- 토큰에 주문 스코프(`allowedOrderSeqnos`)가 실려 있으면 **세션의 주문번호가 그 목록 안**에 있어야 합니다. (같은 테넌트 안에서 다른 고객의 세션을 조립해 가는 것을 막습니다. 주문 스코프가 없는 토큰은 종전 호환 모드로 이 검사를 건너뜁니다.)
- **세션 소유 (2026-10-01)**: shop-session 토큰으로 호출할 때 비회원(게스트) 세션은 만료 전이고 **`X-Guest-Token` 헤더**가 그 세션의 게스트 토큰과 일치해야 합니다. 회원 세션은 **같은 회원 토큰**(회원 번호 1 이상 정수 일치)이거나 토큰의 `allowedOrderSeqnos` 에 **그 세션의 주문 번호**가 들어 있어야 합니다. 사이트 키(`X-API-Key`) 호출 결과는 바뀌지 않습니다.
- 위 조건 중 **무엇이 실패해도 응답은 동일한 `404`** 입니다 — 세션 존재 여부가 새어 나가지 않도록 미존재와 구분하지 않습니다.
  ```json
  { "code": "SESSION_NOT_FOUND", "message": "편집 세션을 찾을 수 없습니다.",
    "details": { "sessionId": "<uuid>" } }
  ```
  > ⚠️ **사이트 스탬프가 없는 오래된 세션**(`siteId` 가 비어 있는 세션)도 이 검사를 통과할 수 없어 `404` 입니다. 그런 세션은 파일 참조를 직접 공급하는 기본 경로로 합성하세요.

**③ 도출 실패 — `400 SESSION_ASSEMBLY_INCOMPLETE`**

인가는 통과했지만 세션·템플릿셋에서 필요한 값을 완성하지 못하면 잡을 만들지 않고 `400` 을 돌려줍니다. `missing` 배열에 어떤 값이 비었는지 담깁니다.

```json
{ "code": "SESSION_ASSEMBLY_INCOMPLETE",
  "message": "세션에서 합성 입력을 완성할 수 없습니다.",
  "missing": ["coverUrl", "contentPdfUrl"],
  "details": { "sessionId": "<uuid>" } }
```

`missing` 에 들어올 수 있는 값과 의미:

| 값 | 언제 | 대처 |
|---|---|---|
| `editSessionId` | `assembleFromSession:true` 인데 `editSessionId` 를 안 보냄 | `editSessionId` 를 함께 보내세요. ⚠️ **이 케이스만 봉투가 다릅니다** — 세션 조회 이전에 던져지므로 `message` 가 `"자동조립에는 editSessionId 가 필요합니다."` 이고 **`details` 키가 없습니다**(위 예시 JSON 과 달리 `details.sessionId` 를 읽으면 `undefined`) |
| `coverUrl` | 표지가 산출물에 들어가는 조합인데 세션에 표지 PDF 가 없음 | 편집 완료가 끝났는지 확인, 또는 `coverUrl` 을 직접 지정. (`coverEditable:false` 인 레더커버, 템플릿셋이 표지 비편집인 경우, 표지가 없는 **내지 전용 펼침면 세트**, `outputMode` 가 `content-only`/`single` 인 경우에는 요구하지 않습니다.) ⚠️ **단 스프레드(펼침면) 세션은 예외** — 세션 `metadata.spread` 에 `totalWidthMm`/`totalHeightMm` 이 있고 `coverEditable !== false` 이면 서버가 `outputMode='separate'` 를 **강제**하므로(3.4 `outputMode` 표), `content-only`/`single` 을 보내도 `coverUrl` 이 여전히 요구됩니다 |
| `contentPdfUrl` | 세션에 첨부 내지도 편집 내지도 없음 | 편집 완료/PDF 첨부가 끝난 뒤 호출하세요 |
| `coverWidthMm/coverHeightMm` | 빈 표지 페이지를 실제로 만들어야 하는데 판형을 못 구함 | 값을 직접 보내거나 템플릿셋 판형을 확인 |
| `contentWidthMm/contentHeightMm` | 빈 면지 페이지를 만들어야 하는데 판형을 못 구함 | 동상 |
| `frontEndpaperUrls` / `backEndpaperUrls` (`편집가능 면지 산출물 참조 없음`) | 아래 ④ 참조 | 면지 참조를 직접 보내세요 |

**④ 면지 — 편집 가능한 면지는 자동조립 대상이 아닙니다**

템플릿셋의 면지 설정이 **`frontEditable`/`backEditable = true`** 인 경우, 고객이 편집한 면지 산출물을 가리키는 참조가 **저장 스키마에 존재하지 않습니다**(세션은 표지·내지 두 파일만 보유). 서버가 이를 빈 면지로 대체하면 고객 편집물이 조용히 사라지므로, 그 조합은 자동조립을 거부하고 `SESSION_ASSEMBLY_INCOMPLETE` 로 막습니다 — 해당 면지 배열을 **직접** 보내세요. 편집 불가 면지(빈 면지 N장)는 매수만큼 `null` 배열로 정상 자동조립됩니다.

**⑤ 호출 예시**

```bash
# 파일 참조를 하나도 보내지 않고, 세션에서 전부 도출
curl -X POST "https://api.papascompany.co.kr/api/worker-jobs/compose-mixed" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <shop-session accessToken>" \
  -d '{
    "assembleFromSession": true,
    "editSessionId": "<edit-session-uuid>",
    "orderId": "ORD-2026-99999"
  }'
# → 201 WorkerJob (options 에 도출된 coverUrl/contentPdfUrl/판형/면지가 채워져 있음)
# → 401 은 나지 않습니다. 토큰이 없거나 사이트/주문/세션 소유가 맞지 않으면 404 SESSION_NOT_FOUND
```

일부만 덮어쓰고 싶으면 그 필드만 함께 보내면 됩니다(보낸 값이 이깁니다):

```bash
  -d '{
    "assembleFromSession": true,
    "editSessionId": "<edit-session-uuid>",
    "outputMode": "separate",
    "contentPdfUrl": "api://<파트너가 따로 관리하는 contentFileId>",
    "callbackUrl": "https://partner.example.com/api/storige/webhook"
  }'
```

> ℹ️ 자동조립을 거쳐도 **3.4 의 `EMPTY_COMPOSE_INPUT` 검사는 그대로 적용**됩니다(도출을 끝낸 뒤에 검사). 다만 자동조립은 `contentPdfUrl` 을 항상 요구하므로, 세션에서 자산을 못 찾은 경우는 실무상 먼저 `SESSION_ASSEMBLY_INCOMPLETE` 로 걸립니다. 어느 쪽이든 결과는 `400` 이고 백지 산출은 발생하지 않습니다.

### 3.5 부모페이지 통합 코드 스니펫

```html
<iframe
  id="storige"
  src="https://editor.papascompany.co.kr/embed?templateSetId=TS_8x8&token=<JWT_1H>&refreshToken=<REFRESH_30D>&orderSeqno=12345&parentOrigin=https://app.example.com&mode=both"
  style="width:100%;height:100vh;border:0"
  allow="clipboard-write"
></iframe>

<script>
  const EDITOR_ORIGIN = "https://editor.papascompany.co.kr";
  const iframe = document.getElementById("storige");
  // 게스트 완료는 editor.complete + editor.needAuth 두 이벤트로 도착한다 → 1회만 처리
  const handledGuest = new Set();

  window.addEventListener("message", (e) => {
    if (e.origin !== EDITOR_ORIGIN) return;            // origin 검증 필수
    const msg = e.data;
    if (!msg || msg.source !== "storige-editor") return;

    switch (msg.event) {
      case "editor.ready":
        console.log("ready", msg.payload.sessionId);
        break;
      case "editor.complete":
        // 🚨 needsAuth 를 가장 먼저 확인한다. 게스트 완료는 editor.needAuth 보다 먼저 도착한다.
        //    여기서 주문/합성을 태우면 안 된다(아직 회원 세션이 아니다).
        //    guestToken 만 있고 needsAuth 가 없는 형태도 게스트로 본다(fail-closed).
        if (msg.payload.needsAuth || msg.payload.guestToken) {
          handledGuest.add(msg.payload.guestToken);         // 뒤따라올 needAuth 중복 차단
          promptLoginThenMigrate(msg.payload.guestToken);   // 3.3 게스트 → 회원 전환
          break;
        }
        // sessionId 저장 → 주문확정 시 백엔드가 compose-mixed 호출
        // files.coverFileId / files.contentFileId (중첩 구조 주의)
        saveSessionToBackend(msg.payload.sessionId, msg.payload);
        break;
      case "editor.needAuth":
        // 하위호환 보조 신호 — 게스트 완료 시 편집기가 complete 직후 "항상" 함께 보낸다.
        // (payload 는 {guestToken, reason, ts} 뿐 — sessionId 는 없다.)
        // 가드 없이 여기서도 호출하면 로그인 유도/마이그레이션이 매번 두 번 실행된다.
        if (handledGuest.has(msg.payload.guestToken)) break;
        promptLoginThenMigrate(msg.payload.guestToken);
        break;
      case "editor.error":
        console.error(msg.payload.code, msg.payload.message);
        break;
    }
  });

  // 호스트 → 편집기 역명령 예시 (저장 강제)
  function saveNow() {
    iframe.contentWindow.postMessage(
      { source: "storige-host", version: "1", command: "saveNow", requestId: crypto.randomUUID() },
      EDITOR_ORIGIN   // 와일드카드 금지
    );
  }
</script>
```

### 3.6 유형 2 체크리스트

- [ ] `shop-session` 은 서버에서만 호출 (API 키 노출 없음)
- [ ] `memberSeqno` 에 0/음수 같은 비회원 값을 넣지 않음 (게스트 폴백 방지) — 회원 = 1 이상 정수, 비회원 방문자 = 0, 음수·소수는 `400` (3.1·1.5)
- [ ] iframe URL에 `parentOrigin` 반드시 포함 (없으면 정식 postMessage 비활성, 레거시는 와일드카드 송신)
- [ ] `/embed` 라우트 사용 (루트 `/` 는 레거시 — 완료 메시지 미발신)
- [ ] 리스너에서 `e.origin` + `source==='storige-editor'` 검증
- [ ] 401 시 `/api/auth/shop-refresh-body {refreshToken}` 로 토큰 갱신 (cross-origin이라 body 변형 사용)
- [ ] `saveNow` 역명령을 쓴다면 `editor.saved` 의 **`ok` 분기** — `ok:false, error:'EDITOR_BUSY'` 면 잠시 후 재시도 (3.2)
- [ ] 재편집·보관함은 **세션을 만든 Site 의 JWT** 로만 접근됨 — 다중 Site 운영 시 세션 공유 불가, 예기치 않은 `404`/빈 목록이면 키↔Site 대조 (1.5 세션 API 테넌트 격리)
- [ ] `editor.complete` 의 `sessionId` 저장 (재편집 키), `files`/`pages` 중첩 구조로 파싱
- [ ] `editor.complete` 수신 시 **`needsAuth` 를 먼저 확인** — `true`(또는 `guestToken` 존재)면 주문/승격 금지, 로그인 유도로 분기 (`editor.needAuth` 를 기다리지 않는다)
- [ ] 합성은 `compose-mixed` 명시적 트리거(파트너 백엔드에서 사이트 키 `X-API-Key` 와 함께 — `editSessionId` 는 같은 사이트 세션(또는 사이트 미지정 회원 세션)이어야 하며 아니면 `404 SESSION_NOT_FOUND`, editSessionId 비밀유지), 스프레드=2파일 처리 (3.4)
- [ ] `compose-mixed` 요청에 **파일 참조를 직접 채움**(`coverUrl`/`contentPdfUrl` = `api://<fileId>`). **전부 비면** `400 EMPTY_COMPOSE_INPUT` 이지만, **한쪽만 빠지면 `400` 없이 부분 백지/내지 누락이 `COMPLETED` 로** 나갑니다 (3.4)
- [ ] (선택) 파일 참조를 보관하지 않는 연동이면 `assembleFromSession:true` + `editSessionId` + shop-session `Authorization` 헤더로 서버 자동조립 사용 — 편집 가능 면지는 자동조립 대상이 아님 (3.4.1)
- [ ] 웹훅을 받을 거면 `compose-mixed` 요청에 **`callbackUrl` 을 직접 포함** (이 라우트는 사이트 `uploadCallbackUrl` 을 자동 사용하지 않음), 결과 바이트는 `download/external` 이 아니라 **`GET /api/worker-jobs/external/:id/output-url` 로 서명 URL 을 재발급받아** 회수(`separate` 는 `files[]` 에 cover·content 2건 모두 포함 — 권장). 종전 `outputFileUrl` 직접 GET 은 2026-09-11 cutover 로 **`410 Gone`** 입니다 (3.4)
- [ ] 완료 후 **폴링 응답의** `result.totalPages`(`separate` 는 `result.outputFiles[].pageCount` 도 가능)를 기대 페이지 수와 대조 — 웹훅 페이로드에는 이 값들이 없어 **폴링에서만 확인 가능** (백지 산출 조기 검출)
- [ ] 게스트 → 회원 전환 흐름 구현: `guest/migrate` 로 세션 소유권 이전 후 **같은 `sessionId`** 를 회원 토큰으로 재오픈 (3.3)
- [ ] 신규 연동은 iframe `/embed` 사용 (IIFE 번들은 업로드·템플릿·프레임 등 기능이 빠진 레거시 — 3.1)
- [ ] (프로덕션) `allowedOrigins` 수정(`PUT /api/sites/:id`) + 임베드 도메인 `frameAncestors` 등록(`PUT /api/sites/:id`) — 편집기 재배포 불필요, `frameAncestors` 반영은 캐시 2단으로 최대 약 2분(1.5)

### 3.7 편집 세션 런처 — 서버 간 2회 호출 연동 (2026-10-21 운영 반영)

> **상태(2026-10-21 갱신):** 계약은 CONTRACT_FREEZE v1.23(런처 3라우트·웹훅 `revision`)·v1.24(시트 맵 출력)·v1.25(사진인화 — `launch` `items` 입력 규칙(3.7.3)·deliverables `items`·`errorCode`/`errorDetail`·`files[].copies`/`label` 원천(3.7.4·3.7.5)·웹훅 `revision` 보정(3.7.8)) 전부 ADDITIVE 이며, **2026-10-21 15:55~16:00 KST 운영 반영**(master `11383962`; 절차·기록은 DEPLOYMENT 「P2-b」~「P2-d」 절)됐습니다. 아래 3라우트와 웹훅 `revision` 키는 그 시각부터 운영에서 유효합니다.

기존 연동(shop-session → `/embed` → `editor.complete` 수신 → 파일 처리)은 그대로 쓸 수 있습니다. 런처는 **파트너 서버가 세션을 먼저 만들고, 산출물을 서버 간 API 로 받는** 대안 경로입니다. 브라우저 쪽은 바뀌지 않습니다 — `/embed` 는 기존 동결 파라미터(`sessionId`·`token`·`refreshToken`·`parentOrigin`)로 진입하고 신규 URL 파라미터는 없습니다.

#### 3.7.1 전제

| 항목 | 값 |
|---|---|
| 인증 | `X-API-Key: <사이트 editor 키>` 만. 워커 키는 `403 ERR_FORBIDDEN`. env(test/live)는 키에 내재 — test 키로 만든 세션은 test 키로만 조회·재합성됩니다 |
| 봉투 | 파트너 v1 공통 `{success, message, data, pagination:null}` / 오류 `{success:false, errorCode, message, errors, fieldErrors, requestId}`(1.7) |
| 버킷 | `launch`·`synthesize` = heavy(100/min), `deliverables` = general(300/min)(1.6) |
| 멱등 | `launch` 는 `Idempotency-Key` 권장(주문 단위 고정 키 — 같은 키·같은 본문 재호출은 같은 세션·같은 토큰을 재전달, 24시간). `synthesize` 도 POST 멱등 대상이며, 키가 없어도 **최신 합성 잡이 진행 중(PENDING/PROCESSING)이면 새 잡을 만들지 않고 그 `jobId`·현재 `revision` 을 돌려줍니다** |
| 본문 상한 | `launch` 본문 직렬화 **256 KB**(`orderOptions`·`items`·`calendar`·`externalPhotos` 포함) 초과 = `400 ERR_VALIDATION_FAILED` |
| 킬스위치 | 운영 `PARTNER_SESSION_LAUNCH_ENABLED=off` → 3라우트 `503 ERR_SERVICE_UNAVAILABLE`(`deliverables` 는 서명 URL 시크릿 미설정 시에도 503) |

#### 3.7.2 시퀀스

```
파트너 서버                     Storige API                      브라우저(iframe)
   │  ① POST /api/v1/sessions/launch  │                              │
   │ ────────────────────────────────▶│ 세션 선생성 + 세션 토큰 발급  │
   │ ◀──────────────────────────────── │ 201 {sessionId, embed{…}}    │
   │  embed 파라미터를 페이지에 전달 ─────────────────────────────────▶│
   │                                  │ ◀── /embed?sessionId&token&refreshToken (+parentOrigin)
   │                                  │ ─── editor.complete(기존 이벤트, 변경 없음) ──▶ 호스트
   │                                  │ (duplex-split·sheet-map 세트: 자동 합성 → synthesis.* 웹훅)
   │  ② GET /api/v1/sessions/:id/deliverables                        │
   │ ────────────────────────────────▶│                              │
   │ ◀──────────────────────────────── │ 200 {status, revision, files[]}
   │  (선택) POST /api/v1/sessions/:id/synthesize → 201 {jobId, revision}  → synthesis.* 웹훅(revision 포함)
```

#### 3.7.3 ① 세션 런치 — `POST /api/v1/sessions/launch`

```bash
curl -X POST https://api.papascompany.co.kr/api/v1/sessions/launch \
  -H "X-API-Key: $STORIGE_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: order-12345-launch" \
  -d '{
    "member": { "seqno": 7, "id": "member-7", "name": "홍길동" },
    "templateSetId": "<TEMPLATE_SET_UUID>",
    "orderSeqno": 12345,
    "mode": "both",
    "callbackUrl": "https://partner.example.com/storige/callback",
    "orderOptions": { "quantity": 2 },
    "calendar": { "startYm": "2027-01" }
  }'
```

요청 필드

| 필드 | 필수 | 규칙 |
|---|---|---|
| `member.seqno` | O | 정수 ≥ 1(회원 식별 규칙 — 1.5). 세션 소유자·편집기 토큰 subject |
| `member.id`·`member.name` | O | 문자열(각 255자 이하) |
| `templateSetId` | O | UUID. 자기 사이트 세트 또는 사이트 미지정(공유) 세트, 활성만. 타 사이트·비활성·없음은 `404 ERR_NOT_FOUND` |
| `orderSeqno` | — | 정수 ≥ 1. 있으면 세션·`embed.orderSeqno`·deliverables 에 echo-back |
| `mode` | — | `both`(기본)·`cover`·`content`. `template`·`spread` 는 `400` |
| `callbackUrl` | — | `https` 공개 호스트만 — `https` 가 아니면 `400 ERR_VALIDATION_FAILED`, 사설·링크로컬·루프백 호스트면 `422 ERR_WEBHOOK_URL_FORBIDDEN`. 세션 `callbackUrl` 로 기록 |
| `orderOptions` | — | 자유형 객체 → 세션 `metadata.orderOptions`. 사진인화 세트는 `totalCopies`(주문 총 매수, 1 이상 정수 또는 정수형 문자열)를 읽습니다 — 아래 「사진인화 세트의 `items` 입력」 v1.35 |
| `items`·`externalPhotos` | — | 각 500 항목 이하(초과 `400`), 서버는 형식 검증 없이 `metadata.items`·`metadata.externalPhotos` 에 기록만 합니다. **`items` 는 사진인화 세트에서 편집기가 읽는 `PhotoItemInput[]`(v1.25 — 아래 「사진인화 세트의 `items` 입력」)**이고 그 밖의 세트에서는 쓰이지 않습니다. `externalPhotos` 는 아직 기록만(자동 채움 없음) |
| `calendar` | — | `{startYm:'YYYY-MM'}`(또는 `{startYear, startMonth}`) → 서버가 `metadata.calendar {startYear, startMonth, anniversaries:[]}` 로 풀어 기록하고 편집기가 그 시작 연월로 엽니다(캘린더 프로파일 세트). 형식이 맞지 않는 `startYm` 은 변환하지 않고 그대로 기록되며 편집기가 쓰지 않습니다 |

응답(201)

```json
{
  "success": true, "message": "Success", "pagination": null,
  "data": {
    "sessionId": "<session-uuid>", "accessToken": "<JWT_1H>", "refreshToken": "<REFRESH>", "expiresIn": 3600,
    "embed": { "sessionId": "<session-uuid>", "token": "<JWT_1H>", "refreshToken": "<REFRESH>", "orderSeqno": 12345 }
  }
}
```

- `embed` 를 그대로 페이지로 내려 기존 방식대로 `/embed` 에 넣습니다(`sessionId`+`token`+`refreshToken`+`parentOrigin` — 3.1 표). SDK: `mountEditor({ params: data.embed, parentOrigin, … })`.
- `accessToken`/`refreshToken` 은 shop-session 과 같은 **세션 토큰**(access 3600초 + refresh)입니다. 파트너 API 키가 아니며 브라우저로만 흘려보내고 서버 로그·DB 에 남기지 않습니다. 멱등 스냅샷(24시간)에는 이 토큰이 보존되어 같은 키·같은 사이트에만 재전달됩니다.
- 서버는 세션을 **선생성**합니다(`metadata.launch {via:'partner-v1', env, requestId, launchedAt}`·`revision: 0`·템플릿셋 프로파일 스냅샷 `productProfile`). 편집기는 이 세션을 `sessionId` 재편집 경로로 열며(저장된 캔버스가 없으면 템플릿셋으로 초기화, `metadata.calendar` 복원), 완료 이벤트·저장 규칙은 3.2·3.3 그대로입니다.
- `metadata` 의 `launch`·`revision`·`production` 은 서버 소유 키라 `PATCH /api/edit-sessions/:id` 로 보낸 값은 무시됩니다. v1.25 부터는 `productProfile` 도 서버 소유 키입니다(3.3 — 서버가 템플릿셋 프로파일로 기록·갱신·제거).
- test 키로 만든 세션의 합성 잡도 실제 산출물을 만듭니다(테스트 표시 없음).

> **사진인화 세트의 `items` 입력 (v1.25, 2026-10-21 운영 반영):** 템플릿셋 `productProfile.kind 'photo-print'` 세트에서만 편집기가 읽습니다.
> - 항목은 `PhotoItemInput` **부분형** = 3.2 `PhotoItem` 에서 `index`·`canvasIndex`·`lowRes` 를 뺀 `{sourcePhotoId?, sizeCode?, copies?, border?, fit?, finish?, brightnessFix?, dateOverlay?, grayscale?}` — 전부 선택이며 보통 `copies`(+옵션)만 보냅니다. 예: `"items": [{ "copies": 5 }, { "copies": "2", "border": "white", "fit": "image-full", "grayscale": true }]`.
> - `copies` 는 **1 이상 정수 또는 정수형 문자열(`"3"`)** 만 숫자로 받고, 그 밖의 값(0·소수·`"abc"`·누락)은 오류 없이 프로파일 하한 `copies.min` 으로, 범위 밖은 `[copies.min, copies.max]` 로 클램프됩니다. 어휘(`border`·`fit`·`finish`)가 프로파일 허용 목록 밖이면 첫 허용값, 플래그는 `true` 일 때만 켜지고 프로파일이 끈 옵션은 항상 `false` 입니다. `sizeCode` 는 P2 에서 프로파일 `sizes[0].code` 로 고정되어 보낸 값을 쓰지 않고, `sourcePhotoId` 는 편집기가 채움·교체 시점에 업로드 파일 id 로 덮어쓰거나(식별자가 없으면 키 제거) 하며, 아직 사진을 채우지 않은 항목에는 보낸 값이 남을 수 있습니다.
> - 서버는 기록만 하고(형식 검증 없음, 500 항목 초과만 `400`), **편집기가 신규 세션(저장 캔버스 없음) 진입 시 항목 수 × 사진당 캔버스 수(chemical 1 / digital 2)로 캔버스를 증설**해(프로파일 `pages.max` 이내 — 초과분은 시드하지 않음) 항목 옵션을 시드한 뒤, 정제한 완전형 `PhotoItem[]` 로 `metadata.items` 를 덮어씁니다. 재오픈(저장본 있음)은 저장본 캔버스 수가 우선이라 항목 수로 캔버스를 늘리지 않습니다. 고객은 편집기 패널에서 매수·옵션을 바꾸고 사진 단위로 페이지를 추가·삭제할 수 있으므로, **최종 수량의 권위는 `editor.complete.items`·deliverables `items`** 입니다.
> - **빈 칸 완료 차단 (v1.34, 2026-11-24):** 사진이 없는 사진틀이 남아 있으면 편집기가 완료하지 않습니다. 편집완료 버튼은 경고를 띄우고 멈추고, 프로그래매틱 `complete()` 는 `editor.error {code:'INVALID_DATA'}` 를 보내고 reject 합니다(pageStep 위반과 같은 경로). 고객은 사진을 넣거나 빈 칸(페이지)을 지운 뒤 다시 완료합니다. 그래서 정상 완료된 세션에는 빈 칸이 없습니다.
> - **주문 총 매수 `orderOptions.totalCopies` (v1.35, 2026-11-24):** 런처가 보내면 편집기 사진인화 패널에 「합계 N매 / 주문 M매」가 보이고, 사진별 `copies` 합계가 M 과 다르면 완료하지 않습니다(빈 칸 차단 다음 순서, 같은 `INVALID_DATA` 경로). 보통 `items` 를 `{copies:1}` × M 으로 함께 보냅니다. 보내지 않으면 매수 검사를 하지 않습니다. 책자의 `quantity`(부수)와 섞이지 않도록 사진인화는 `quantity` 를 읽지 않습니다. 재방문(shop-session)은 첫 launch 때 기록된 값을 그대로 씁니다.
> - **여러 장 업로드 (2026-11-24):** 사진인화 세트의 툴바 업로드는 여러 장을 받아 빈 사진틀을 페이지 순서대로 채웁니다(템플릿에 사진틀이 있어야 합니다 — 편집기는 사진틀을 자동으로 만들지 않습니다). 칸이 모자라 남은 사진은 이미지 패널에 보이고, 페이지를 추가한 뒤 '사진 자동편집'으로 넣습니다.
> - 서버는 읽을 때마다 템플릿셋 프로파일로 다시 정제합니다(상한 = min(세션 캔버스 수 기준 사진 수, `upload.maxPhotos`)) — `metadata.items` 를 `PATCH` 로 직접 고쳐도 deliverables·시트 맵에 그대로 실리지 않습니다.

#### 3.7.4 ② 산출물 조회 — `GET /api/v1/sessions/:id/deliverables`

```bash
curl https://api.papascompany.co.kr/api/v1/sessions/<session-uuid>/deliverables \
  -H "X-API-Key: $STORIGE_API_KEY"
```

```json
{
  "success": true, "message": "Success", "pagination": null,
  "data": {
    "sessionId": "<session-uuid>", "orderSeqno": 12345, "revision": 1, "status": "ready",
    "product": { "kind": "calendar", "editorType": "calendar_desk_basic", "canvasCount": 26, "sheetCount": 13, "faces": 2, "duplexFlip": "short-edge", "backRotation": 0 },
    "calendar": { "startYm": "2027-01", "dataVersion": "kr-2025-2035-v1" },
    "files": [
      { "role": "single", "fileId": "<file-uuid>", "url": "/api/files/<file-uuid>/download/external", "auth": "api-key", "pageCount": 26, "generatedAt": "2026-10-18T03:00:00.000Z" },
      { "role": "thumbnail", "fileId": "<file-uuid>", "url": "/api/files/<file-uuid>/thumbnail", "auth": "api-key" },
      { "role": "sheet", "jobId": "<job-uuid>", "sheetIndex": 0, "url": "/storage-signed/outputs/<job-uuid>/set_<i>.pdf?md5=…&expires=…", "auth": "signed", "pageCount": 2, "expiresAt": "2026-10-18T03:05:00.000Z" }
    ]
  }
}
```

| 키 | 의미 |
|---|---|
| `status` | `editing` → `complete` → (`synthesizing` → `ready` \| `failed`). 세션 완료 여부 + 파트너 가시 최신 합성 잡 상태의 요약. 합성 대상이 아닌 세트는 `complete` 에서 끝납니다. **v1.25:** `failed` 는 합성 잡 `FAILED` 외에 편집 완료·재합성 때의 **시트 맵 산출 실패**도 뜻하며 그때만 `errorCode`·`errorDetail` 이 함께 실립니다(status 어휘 자체는 그대로 — 아래 행) |
| `revision` | 합성 세대(런처 세션은 0 에서 시작, 완료·`synthesize` 마다 +1). 웹훅 `synthesis.*` 의 `revision` 과 대조 |
| `orderSeqno` | launch 값(없으면 0) |
| `product` | 템플릿셋 `productProfile`(없으면 세션 스냅샷) 요약 — `editor.complete` 의 `product` 와 같은 키 + `duplexFlip`·`backRotation`. 프로파일 없는 세트는 `null` |
| `calendar` | `{startYm:'YYYY-MM', dataVersion}`(세션 캘린더 메타가 있을 때) 또는 `null` |
| `files[].role` | `single` = 편집기 산출 단일 PDF(`auth:'api-key'`, `url` = `/api/files/<fileId>/download/external`, `pageCount`) · `thumbnail`(`auth:'api-key'`, `/api/files/<fileId>/thumbnail`) · `sheet` = 합성 잡 산출 세트 파일(`auth:'signed'`, `jobId`·`sheetIndex`(0-base)·`expiresAt`). 합성 잡이 1파일(`pages`)을 산출하면 그 파일은 `role:'single'`+`auth:'signed'` 입니다. **v1.36:** `photo` = 사진인화 인화형 세트의 사진별 JPEG(`auth:'signed'`, `jobId`·`photoIndex`(0-base)·`copies`·`label`·`filename`·`expiresAt`, 사진 수만큼 — 3.7.5a). `cover`·`content`·`face` 는 예약(현재 발행 안 함). `url` 은 API origin 에 붙이는 상대 경로입니다 |
| `files[].auth` | `api-key`: 같은 사이트 editor 키(`X-API-Key`)로 GET — **v1 전용 발급 키(1.2(C))로는 열리지 않습니다**(후속) · `signed`: 서명 URL **300초** — 만료되면 이 라우트를 다시 불러 새 URL 을 받습니다 |
| `sheets?` | 최신 합성 잡이 시트 맵(`sheet-map`) 잡일 때만 — 3.7.5 |
| `files[].photoIndex?`·`filename?` | **v1.36** — `role:'photo'` 파일에만. `photoIndex` = 사진 순번(0-base, `items[].index` 와 같은 번호), `filename` = `photo_<NNN>_<sizeCode>_x<copies>.jpg` |
| `files[].copies?`·`label?` | `role:'photo'`(v1.36): 그 사진의 인화 매수·`'사진 N'`. 그 밖에는 시트 맵 잡의 `sheet` 파일에만(해당 시트 `SheetSpec` 값이 있을 때). **사진인화 세트(v1.25)의 원천은 세션 `metadata.items`** — 시트 앞면 페이지가 항목 `canvasIndex` 와 같은 시트에 `copies` = 그 항목의 매수, `label` = `'사진 N'`(N = 항목 순번+1)을 넣습니다(후가공 시트 제외, 시트 맵 발행·재합성 시점의 서버 정제본 기준) |
| `production?` | 제작 단계 메모(`metadata.production`, 있을 때만). v1.25 부터 시트 맵 산출 실패 기록 `production.sheetMap {error, message, at}` 도 여기 보입니다 |
| `items?` | **사진인화 세트만(v1.25)** — `product.kind 'photo-print'` 인(검증된 템플릿셋 프로파일) 세션의 `metadata.items` 를 서버가 프로파일로 정제한 `PhotoItem[]`(항목 형식·`lowRes` 의미는 3.2 사진인화 단락과 같음. 상한 = min(세션 캔버스 수 기준 사진 수, `upload.maxPhotos`)). 런처가 보낸 `items` 가 그대로 echo 되지 않습니다. 그 밖의 세트·프로파일 무효는 키 없음(`product` 와 같은 판정 — 무효면 `product` 는 `null`, `items` 는 키 없음) |
| `locked`·`lockedAt` | **v1.39** — 파트너 세션 잠금 여부와 잠근 시각(ISO 8601, 잠기지 않았으면 `null`). 3.7.6a |
| `errorCode?`·`errorDetail?` | **v1.25** — `status:'failed'` 가 편집 완료·재합성 때의 시트 맵 산출 실패(`metadata.production.sheetMap`)에서 온 경우에만. `errorCode` = 매핑 오류 코드(예: digital 세트 홀수 캔버스 `PAGE_COUNT_MISMATCH`) 또는 잡 생성 실패 `SHEET_MAP_JOB_FAILED`(v1.36 인화형 사진 JPEG 잡 생성 실패는 `PHOTO_JPEG_JOB_FAILED`), `errorDetail` = 서버가 기록한 메시지. 그 기록보다 뒤에 만들어진 합성 잡이 있으면 잡 상태가 우선이라 키가 없고, 합성 잡 `FAILED` 로 인한 `failed` 에도 키가 없습니다(그 잡의 실패 사유는 종전처럼 `synthesis.failed` 본문·잡 조회로) |

- 타 사이트·타 env·런처로 만들지 않은 세션·없는 세션은 모두 `404 ERR_NOT_FOUND` 입니다(존재 은닉).
- 서명 URL 을 DB 에 저장하지 마세요 — 저장할 값은 `sessionId`·`revision`·`fileId`·`jobId` 입니다.

#### 3.7.5 시트 맵 세트(프로파일 `output.mode='sheet-map'`)의 산출물 — CONTRACT v1.24, 2026-10-21 운영 반영

상품 프로파일 `output.mode` 가 `sheet-map` 인 세트는 편집 완료 때 서버가 프로파일로 시트 앞/뒤 매핑(`SheetSpec[]` — `index`(0-base)·`front {page, rotate?}`·`back {page, rotate?} | null`(단면)·`sizeMm?`·`copies?`·`label?`·`role?:'post-process'`)을 만들어 `duplex-split` 대신 worker `sheet-map` 합성 잡을 발행합니다(운영 킬스위치 `SHEET_MAP_OUTPUT_ENABLED=off` 면 종전 `duplex-split` 분기). 산출은 프로파일 `output.sheetFiles` 에 따라 다릅니다 — `per-sheet`(기본): 시트마다 PDF 1개(1~2쪽, 뒷면 없는 시트는 1쪽) → deliverables `files[]` 에 `role:'sheet'`·`sheetIndex` = 시트 `index`·`auth:'signed'` 로 시트 수만큼; `merged-duplex`: 앞·뒤 교대 1파일(뒷면 없는 시트에는 빈 면 삽입, 양면 정렬 유지) → `role:'single'`·`auth:'signed'` 1건. `role:'post-process'` 시트는 항상 별도 세트 파일입니다. 뒷면 회전은 `SheetFaceRef.rotate`(운영 기본 0). deliverables 에는 발행 시 저장한 `sheets` 와 `files[].copies`/`label` 이 함께 실리고, 3.7.6 `synthesize` 는 이 세트도 재합성합니다. 매핑을 만들 수 없는 상품 구성(쪽수 불일치 등)은 `422 ERR_OUTPUT_MODE_UNSUPPORTED`, 워커 입력 오류는 기존 코드 `INVALID_OUTPUT_OPTIONS`·`PAGE_COUNT_MISMATCH` 입니다. 웹훅 본문(`outputFiles`)·`OutputFile.type` 값·기존 합성 mode 5종(split·duplex-split·spread·compose-mixed·merge)은 바뀌지 않습니다. 로컬 실측(2026-10-19): 탁상 베이직 26쪽 → 13시트 `per-sheet` 13파일(각 2쪽) → 재합성 `merged-duplex` 26쪽 1파일. 운영 템플릿셋에는 아직 sheet-map 프로파일 세트가 없습니다. **v1.25(2026-10-19~20, 2026-10-21 운영 반영) 보강:** 사진인화 세트(`kind 'photo-print'` 이고 프로파일 `output.mode 'sheet-map'` 인 digital 구성)도 같은 경로로 발행되며 시트 `copies`/`label` 의 원천은 세션 `metadata.items` 입니다(3.7.4). 편집 완료 때의 자동 발행이 실패하면(매핑 불가·잡 생성 실패) 세션 완료는 유지되고 서버가 `metadata.production.sheetMap {error, message, at}` 에 기록해 deliverables 가 `status:'failed'` + `errorCode`/`errorDetail` 로 노출합니다(종전 브랜치 구현은 로그만 남기고 `complete`·시트 없음으로 보였음). 다음 발행(재완료·3.7.6 재합성)이 성공하면 그 기록을 지웁니다.


#### 3.7.5a 사진인화 인화형 세트의 사진별 JPEG — CONTRACT v1.36 (2026-11-28 추가, 2026-11-28 19:04 KST 운영 반영)

인화소(미니랩)는 PDF 가 아니라 사진별 JPEG 를 받습니다. 그래서 프로파일이 `kind 'photo-print'` + `photoPrint.process 'chemical'` 인 세트는 편집 완료 때 서버가 worker `photo-jpeg` 합성 잡을 자동 발행합니다(request_id `photo-jpeg-r<revision>`). 워커는 편집기 단일 PDF 의 각 쪽(= 사진 1장, 인화형 세트는 도련 0 이라 쪽 크기 = 인화 크기)을 JPEG 로 래스터합니다.

| 항목 | 값 |
|---|---|
| 형식 | JPEG, sRGB ICC 내장, 크로마 4:4:4, 해상도 메타(dpi) |
| 해상도·품질 | 기본 300dpi·품질 95 (운영 설정 `PHOTO_JPEG_DPI` 150~600, `PHOTO_JPEG_QUALITY` 70~100). 예: 인스탁스 미니 54×86mm → 638×1016px, 4x6(102×152mm) → 1205×1795px |
| 파일 이름 | `photo_<NNN>_<sizeCode>_x<copies>.jpg` — NNN 은 1부터(사진이 1000장 이상이면 자릿수 증가), `sizeCode` 는 `sizes[0].code` 의 영숫자·하이픈. 이름순 정렬 = 사진 순서 |
| 매수 | 세션 `metadata.items[k].copies`(사진 k), 항목이 없으면 프로파일 `copies.min` |
| 인화 영역(v1.37) | 프로파일 `photoPrint.sizes[0].printAreaMm {left, top, width, height}`(재단 상자 기준 mm)가 있으면 JPEG 는 그 영역만입니다. 인스탁스 미니: 편집 화면은 필름 54×86mm 전체(흰 여백 포함)를 보여 주고, JPEG 는 사진 창 46×62mm(위·좌 4mm) = 300dpi 543×732px |
| deliverables | 편집기 원본 `role:'single'`(api-key) + 사진마다 `role:'photo'`(`auth:'signed'`·`photoIndex`·`copies`·`label`·`filename`). 잡 진행 중에는 `status:'synthesizing'`, 끝나면 `ready` |
| 웹훅 | `synthesis.completed` 의 `outputFiles[]` 에 `type:'photo'`·`photoIndex`·`url`, 본문 `revision` 포함 |
| 실패 | 잡 생성 실패는 완료를 막지 않고 `status:'failed'` + `errorCode:'PHOTO_JPEG_JOB_FAILED'`. 워커 실패는 잡 `FAILED`(`synthesis.failed`) |

호스트(판매자 콘솔 등)는 `role:'photo'` 파일을 `filename` 그대로 내려받아 인화소에 넘기면 됩니다. 서명 URL 은 300초라 내려받기 직전에 deliverables 를 다시 부르세요. JPEG 생성이 실패해도(`status:'failed'`) 편집기 원본 `role:'single'` PDF 는 그대로 남습니다. 다시 만들려면 3.7.6 `synthesize` 를 부릅니다 — 인화형 세트는 사진 JPEG 를 새 회차(`photo-jpeg-r<revision>`)로 다시 발행합니다(성공하면 실패 기록이 지워짐). 운영 스위치 `PHOTO_JPEG_OUTPUT_ENABLED=off` 면 종전처럼 편집기 단일 PDF 만 남습니다. digital(인쇄형, sheet-map) 사진인화 세트는 3.7.5 그대로입니다.
#### 3.7.6 (선택) 재합성 — `POST /api/v1/sessions/:id/synthesize`

```bash
curl -X POST https://api.papascompany.co.kr/api/v1/sessions/<session-uuid>/synthesize \
  -H "X-API-Key: $STORIGE_API_KEY" \
  -H "Idempotency-Key: order-12345-resynth-2"
```

→ `201 { "jobId": "<job-uuid>", "revision": 2 }`(본문 없음). 대상은 템플릿셋 `pdfOutputMode='duplex-split'` 세트(`duplex-split-r<revision>`) 또는 프로파일 `output.mode='sheet-map'` 세트(`sheet-map-r<revision>`), v1.36 부터 사진인화 인화형 세트(`photo-jpeg-r<revision>` — 3.7.5a)이며 그 밖은 `422 ERR_OUTPUT_MODE_UNSUPPORTED`, 편집 완료 전이거나 편집기 산출 PDF 가 없으면 `409 ERR_SESSION_NOT_COMPLETE` 입니다. 최신 합성 잡이 진행 중이면 새 잡 없이 그 `jobId`·현재 `revision` 을 돌려줍니다. 완료는 `synthesis.completed`/`synthesis.failed` 웹훅(payload `revision`)이나 deliverables 폴링으로 받습니다.

#### 3.7.6a 세션 잠금·해제 — `POST /api/v1/sessions/:id/lock` · `/unlock` (CONTRACT v1.39, 2026-12-09 추가 — 운영 반영됨)

편집 완료는 세션을 잠그지 않습니다. 고객은 완료한 뒤에도 다시 열어 고치고 다시 완료할 수 있고, 그때마다 편집기가 새 PDF 를 만들어 `coverFileId`·`revision` 이 바뀝니다. 주문 처리를 시작하는 시점(예: 관리자가 인쇄 파일을 내려받을 때)에 호스트가 세션을 잠그면, 그 뒤 고객이 손대지 못하게 됩니다.

```bash
curl -X POST https://api.papascompany.co.kr/api/v1/sessions/<session-uuid>/lock \
  -H "X-API-Key: $STORIGE_API_KEY" -H "Content-Type: application/json" \
  -d '{"reason":"인쇄 파일 수령"}'
# → 200 { "sessionId": "<session-uuid>", "locked": true, "lockedAt": "2026-12-09T03:00:00.000Z", "reason": "인쇄 파일 수령" }

curl -X POST https://api.papascompany.co.kr/api/v1/sessions/<session-uuid>/unlock -H "X-API-Key: $STORIGE_API_KEY"
# → 200 { "sessionId": "<session-uuid>", "locked": false, "lockedAt": null, "reason": null }
```

| 항목 | 내용 |
|---|---|
| 대상 | 자기 사이트 세션, 사이트 editor 키만. 런처로 만든 세션은 같은 env 키여야 하고, 런처를 거치지 않은 세션(`shop-session` 등으로 만든 세션)은 live 키로만 잠그고 풀 수 있습니다(2026-12-15 보완). 그 밖은 `404 ERR_NOT_FOUND` |
| 본문 | `lock`: `{reason?: string}`(200자 이하, 선택). `unlock`: 없음 |
| 멱등 | 이미 잠긴 세션을 다시 잠그면 처음 잠금 기록(`lockedAt`·`reason`)을 그대로 돌려줍니다. 잠기지 않은 세션 `unlock` 도 그대로 성공 |
| 편집 상태 | `editing`·`complete` 어느 쪽이든 잠글 수 있습니다. 잠금·해제는 `status`·`revision`·파일을 바꾸지 않습니다 |
| 잠긴 세션에서 막히는 것 | 고객(회원 토큰·게스트 토큰)의 저장(`PATCH /edit-sessions/:id`·`guest/:id`)·편집완료·삭제·버전 복원 → `409 {code:'SESSION_LOCKED', message, details:{lockedAt}}` |
| 막히지 않는 것 | 세션·산출물 조회(`GET /edit-sessions/:id`, `deliverables`), 파일 다운로드, `synthesize`, 운영자 대리 편집 토큰·Storige 관리자 경로 |
| 편집기 | 저장·완료가 거부되면 「주문 처리가 시작되어 더 이상 수정할 수 없습니다…」 안내를 띄우고 자동저장을 멈춥니다. 호스트에는 `editor.error {code:'SAVE_FAILED', fatal:false, locked:true}` 가 갑니다 |
| 확인 | `deliverables` 의 `locked`·`lockedAt` |

- 잠금은 고객이 이미 열어 둔 편집기를 닫지 않습니다. 열려 있는 화면은 다음 저장 시점에 거부되고 안내가 뜹니다. 잠그기 직전에 고객이 다시 완료했을 수 있으니, 내려받을 파일은 **잠근 뒤** `deliverables` 를 다시 읽어 `revision`·`fileId` 로 확정하세요.
- 고객에게 다시 고칠 기회를 주려면 `unlock` 하고 편집기를 다시 열게 하면 됩니다.

#### 3.7.6b 세션 즉시 파기 — `POST /api/v1/sessions/:id/purge` (CONTRACT v1.42, 2026-12-19 추가 — 운영 반영됨, 사이트별 개통)

고객 탈퇴나 보유기간 경과로 고객 편집 데이터를 지워야 할 때 호스트가 부릅니다. 요청 안에서 바로 영구 삭제하며 **되돌릴 수 없습니다.** 사이트별로 열어 드리는 기능이라, 열리기 전에는 `503` 입니다.

```bash
curl -X POST https://api.papascompany.co.kr/api/v1/sessions/<session-uuid>/purge \
  -H "X-API-Key: $STORIGE_API_KEY" -H "Content-Type: application/json" \
  -d '{"memberSeqno": 12345, "reason":"회원 탈퇴"}'
# → 200 { "sessionId": "<session-uuid>", "state": "purged", "purgedAt": "2026-12-19T03:00:00.000Z",
#         "counts": { "versions": 3, "jobs": 2, "files": 2, "photos": 5, "thumbnails": 4, "sharedKept": 0 },
#         "pendingObjects": 0 }

curl https://api.papascompany.co.kr/api/v1/sessions/<session-uuid>/purge -H "X-API-Key: $STORIGE_API_KEY"
# → 200 { "sessionId": "<session-uuid>", "state": "purged", "purgedAt": "...", "counts": {...}, "pendingObjects": 0 }
#   기록이 없으면 { "sessionId": "<session-uuid>", "state": "none" }
```

| 항목 | 내용 |
|---|---|
| 대상 | 자기 사이트 세션, 사이트 editor 키만. env 규칙은 잠금(3.7.6a)과 같습니다. 본문 `memberSeqno` 가 세션 회원 번호와 같아야 하며, 다르거나 비회원(게스트) 세션이면 `404 ERR_NOT_FOUND` 입니다. 이미 삭제한 세션도 파기할 수 있습니다 |
| 본문 | `{memberSeqno: number(1 이상 정수, 필수), reason?: string(200자 이하)}` |
| 지우는 것 | 세션, 세션 버전, 세션의 작업(잡) 기록, 그 세션만 쓰는 파일 — 편집기 PDF, 변환 전 원본, 합성 산출물, 편집 중 올린 사진, 각 파일의 미리보기 썸네일. 고객이 올린 PDF 의 변환 작업은 세션 id 없이 만들어지지만, 이 세션의 파일을 만든 같은 사이트의 변환 작업이면 함께 지우고 그 원본도 지웁니다(2026-12-19 보완). 다시 완료하기 전의 편집기 PDF·변환 작업, 세션 id 없이 만들어진 검증·쪽 미리보기 작업과 그 미리보기 이미지, 고객이 바꾸거나 뺀 첨부 PDF 도 지웁니다(2026-12-27 보완). 다만 올리기만 하고 세션에 저장하지 않은 PDF, 2026-12-27 보완 전에 바꾼 첨부 PDF, 사이트가 기록되지 않은 파일은 찾지 못합니다 |
| 남기는 것 | 다른 세션·작업·책 자산·편집 데이터가 함께 쓰는 파일(`counts.sharedKept`) |
| 멱등 | 같은 세션을 다시 부르면 `state:'alreadyPurged'` 와 처음 건수를 돌려줍니다. 지우는 작업은 다시 하지 않습니다 |
| 막는 경우 | 책에 연결된 세션, 처리 대기·처리 중 작업이 있는 세션 → `409 ERR_SESSION_PURGE_BLOCKED`. 작업이 끝난 뒤 다시 부르세요. 잠금·편집 완료 상태는 막지 않습니다 |
| `pendingObjects` | 행은 지웠지만 저장소 객체 삭제를 다시 시도 중인 파일 수입니다. 보통 0 이며, 0 이 아니면 Storige 가 매시 자동으로 마저 지웁니다(`GET` 으로 확인) |
| 기록 | 파기 기록(세션 id·회원 번호·시각·건수·사유)은 3년 보관 후 지웁니다. `GET` 은 자기 사이트 기록만 봅니다 |
| 레이트리밋 | heavy 버킷 |

- 파기 뒤 그 세션의 `deliverables`·편집기 진입은 `404` 입니다. 주문에 필요한 인쇄 파일은 파기 **전에** 받아 두세요.
- 한 회원의 세션을 모두 지울 때는 회원의 세션 목록(서버 간 세션 소유자 조회 등)으로 id 를 모은 뒤 세션마다 부르면 됩니다.

#### 3.7.7 오류 코드

| HTTP | `errorCode` | 언제 | 대응 |
|---|---|---|---|
| 400 | `ERR_VALIDATION_FAILED` | `member.seqno < 1`, `templateSetId` 누락·UUID 아님, 허용 외 `mode`, `callbackUrl` 이 `https` 아님, `items`/`externalPhotos` 500 초과, 본문 256 KB 초과 | 입력 수정(`fieldErrors` 참고) |
| 401 | `ERR_UNAUTHORIZED` | 키 없음/무효 | 키 확인 |
| 403 | `ERR_FORBIDDEN` | 사이트 editor 키가 아님(워커 키 등) | 키 종류 확인 |
| 404 | `ERR_NOT_FOUND` | 세션 없음·타 사이트·타 env·런처 세션 아님 / 템플릿셋 타 사이트·비활성·없음 | id·env 확인 |
| 409 | `ERR_SESSION_NOT_COMPLETE` | 편집 완료 전 `synthesize`, 또는 완료됐지만 편집기 산출 PDF 없음 | `editor.complete`(또는 `status != 'editing'`) 뒤 재호출 |
| 409 | `ERR_SESSION_PURGE_BLOCKED` | `purge` 대상이 책에 연결된 세션이거나 처리 대기·처리 중 작업이 있음(v1.42) | 작업이 끝난 뒤 재호출. 책 연결 세션은 Storige 에 문의 |
| 409 | `ERR_IDEMPOTENCY_IN_PROGRESS` | 같은 키 처리 중 | 짧은 백오프 후 재시도 |
| 422 | `ERR_IDEMPOTENCY_KEY_MISMATCH` | 같은 키 + 다른 본문 | 키를 바꾼다 |
| 422 | `ERR_WEBHOOK_URL_FORBIDDEN` | `callbackUrl` 이 공개 `https` 호스트가 아님(사설·링크로컬·루프백) | URL 수정 |
| 422 | `ERR_OUTPUT_MODE_UNSUPPORTED` | 재합성 대상 아님(`duplex-split`·`sheet-map` 세트가 아님) / 시트 매핑 불가 | deliverables 만 쓴다 |
| 429 | `ERR_RATE_LIMITED` | 버킷 초과 | `Retry-After` 준수 |
| 503 | `ERR_SERVICE_UNAVAILABLE` | 런처 킬스위치 off, `deliverables` 는 서명 시크릿 미설정 포함. `purge` 는 기능 미개통 사이트 포함(v1.42) | 통지 후 재시도. `purge` 는 개통 요청 |

분기는 `errorCode` 로만 합니다(`message` 는 예고 없이 바뀝니다). 모르는 코드는 일반 실패로 처리하세요(카탈로그는 additive 로만 자랍니다 — 1.7).

#### 3.7.8 완료 알림 — 웹훅(정본) + 폴링(백스톱)

- 웹훅 config(`PUT /api/v1/webhooks/config`)에 `synthesis.completed`·`synthesis.failed` 를 구독합니다. 런처 `synthesize` 로 만든 잡과 편집 완료 때 서버가 자동 발행하는 `sheet-map` 잡(3.7.5)의 payload 에는 `revision` 이 있습니다(편집 완료 자동 `duplex-split` 잡 등 그 밖의 합성 잡에는 키 자체가 없음 — 5.2, v1.25 보정 2026-10-20). 서명식·기존 키는 그대로입니다.
- 웹훅 본문 값으로 부수효과를 만들지 말고, `sessionId` 로 `deliverables` 를 재조회해 서버 값으로 확정하세요(5.2 "서명은 본문을 덮지 않습니다").
- 폴링은 `deliverables` 를 2초에서 시작해 최대 15초까지 지수 간격으로, 상한 10분(SDK `client.sessions.waitForDeliverables(id, { until: 'ready' | 'complete' })` 기본값). `failed` 는 예외가 아니라 값입니다.
- 편집 완료만 기다릴 때(합성 대상이 아닌 세트, 또는 완료 직후 `synthesize` 를 호출할 때)는 `until: 'complete'`.

#### 3.7.9 SDK 요약 (레포 `packages/sdk` — npm 미배포, 1.7)

```ts
import { StorigeClient } from '@storige/sdk/client';
const client = new StorigeClient({ apiKey: process.env.STORIGE_API_KEY!, baseUrl: 'https://api.papascompany.co.kr' });

const launched = await client.sessions.launch(input, { idempotencyKey: `order-${orderSeqno}-launch` });
// … 브라우저: mountEditor({ editorOrigin, parentOrigin, container, params: launched.embed })
const d = await client.sessions.waitForDeliverables(launched.sessionId, { until: 'ready' });
const { jobId, revision } = await client.sessions.synthesize(launched.sessionId); // duplex-split·sheet-map 세트만
```

타입: `SessionLaunchInput`·`SessionLaunchResult`·`SessionDeliverables`·`DeliverableFile`·`SessionSynthesizeResult`, 에러 코드 `ErrorCode.ERR_SESSION_NOT_COMPLETE`·`ERR_OUTPUT_MODE_UNSUPPORTED`, 웹훅 `SynthesisWebhookPayload.revision?`. v1.25(2026-10-21 운영 반영): `SessionDeliverables.items?: SessionDeliverablesItem[]`(배럴 export), 임베드 쪽 `@storige/sdk/embed` `EditorCompletePayload.items?`·`EditorCompleteItem`·`EditorCompleteProduct.kind 'photo-print'`(`packages/sdk/README.md` 사진인화 절).

#### 3.7.10 바뀌지 않는 것

기존 v1 16 경로/22 오퍼레이션·봉투·페이지네이션·동결 `/embed` 파라미터 12종·shop-session·`editor.*` postMessage 이벤트(엔벨로프·`editor.complete` `files`/`pages` 중첩 구조 포함)·웹훅 서명식. 런처를 쓰지 않는 파트너는 아무것도 바꾸지 않아도 됩니다.

---

## 4. 유형 3 상세 (제안 / 미구현) — 임베드 편집 + 외부가 합성 결과만 수신

> 대표(제안): Shopify. **현재 활성 연동 계약 없음 — 빌딩블록 조합으로 구성하는 방법과 갭을 명시합니다.**

### 4.1 구성 개념

유형 3은 **유형 2의 임베드를 그대로 재사용**하되, 합성 결과파일을 외부(예: Shopify 주문 시스템)로 전달하는 흐름입니다. 현재 빌딩블록으로 다음과 같이 구성할 수 있습니다.

```
[유형 2 임베드 그대로]
  shop-session(JWT) → /embed iframe (parentOrigin 필수) → 편집 → editor.complete(sessionId)

[합성 + 외부 수신 — 현재 빌딩블록 조합]
  파트너 백엔드: POST /worker-jobs/compose-mixed
       │   { editSessionId?, coverUrl, contentPdfUrl, frontEndpaperUrls?, backEndpaperUrls?,
       │     outputMode?, callbackUrl, orderId? }
       │           ⚠️ 파일 참조는 호출자가 공급 — 전부 비면 400 EMPTY_COMPOSE_INPUT,
       │              한쪽만 빠지면 400 없이 부분 백지 PDF 가 COMPLETED (3.4)
       │           ⚠️ 파일참조 필드는 http(s) 거부 → api://<fileId> 또는 /storage/... 만
       │           ⚠️ @Public(X-API-Key 선택)·테넌트 스코프 없음 — editSessionId 를 보내면 사이트 키·shop-session 호출자와 세션 연결을 확인하고, 확인되지 않으면 404 SESSION_NOT_FOUND (3.4·4.2)
       │           ℹ️ 대안: { assembleFromSession:true, editSessionId } + shop-session Bearer
       │              → 서버가 세션에서 표지·내지·면지·판형 도출 (인가 실패 시 404) (3.4.1)
       │
       ├─(A) 웹훅: 요청에 넣은 callbackUrl 로 종료 콜백 수신 (X-Storige-Event/Signature)
       │        (callbackUrl 도 siteId 도 없으면 미발신)   또는
       └─(B) 폴링: GET /worker-jobs/external/:id (X-API-Key)
       │
       ▼
  웹훅/폴링으로 COMPLETED 확인 → jobId 로 GET /worker-jobs/external/:id/output-url (X-API-Key)
  → files[].url(단명 서명 URL, 만료 410 → 재호출)을 GET 해 바이트 회수 → 외부 시스템(Shopify)으로 적재
       ⚠️ compose-mixed 산출물은 files 등록이 없어 outputFileId·download/external 이 없다
       ⚠️ separate 는 files[] 에 cover.pdf·content.pdf 2건이 담긴다 — 두 건 모두 받았는지 대조 (3.4)
```

### 4.2 현재 갭 / 추가구현 필요 항목 (명시)

유형 3을 프로덕션화하려면 아래 항목의 보강/결정이 필요합니다.

| 항목 | 현재 상태 | 필요 작업 |
|---|---|---|
| **웹훅 서명** | 사이트별 웹훅 설정(v2)을 발급하면 **HMAC 전용 발신**(`X-Storige-Signature-HMAC` + `X-Storige-Delivery`)이고, 설정이 없으면 레거시 발신(base64 `X-Storige-Signature` — **위조 가능**, 전역 시크릿 설정 시 HMAC 헤더 동반)으로 폴백합니다. | 신규 연동은 `PUT /api/v1/webhooks/config` 로 v2 설정을 발급받아 HMAC 검증 (5.2 참조). 레거시 폴백 구간에서는 웹훅을 트리거로만 취급하고 결과는 `GET /api/worker-jobs/external/:id` 의 `outputFileUrl`/`result.outputFiles` 로 재확인(`download/external` 재확인은 `fileId` 가 있는 잡에 한함 — compose-mixed 는 3.4 의 회수 경로). |
| **compose-mixed 무인증** | 기본 경로(파일 참조 직접 공급)는 `@Public`(`X-API-Key` 선택)이며, `editSessionId` 를 보내면 사이트 키·shop-session 호출자와 세션의 연결을 확인하고 확인되지 않으면 `404 SESSION_NOT_FOUND`(3.4). `assembleFromSession:true` 경로는 shop-session JWT + 사이트 일치 + 주문 스코프로 인가되고 실패 시 `404` (3.4.1) | 기본 경로의 프로덕션화 시 `ApiKeyGuard`+테넌트 스코핑 추가 검토 (오너 결정) |
| **Shopify 전용 Site 등록** | 미존재 (모든 Site는 운영자 생성) | 운영자가 `POST /api/sites` 로 Shopify 테넌트 생성 + 키 발급 |
| **frame-ancestors (Shopify 도메인 iframe)** | 운영자 등록 → 동적 CSP 합성 배선 완료(1.5) | 운영자가 `PUT /api/sites/:id` 로 Shopify 임베드 도메인을 `frameAncestors` 에 등록 (편집기 재배포 불필요) |
| **외부 결과 전달 표준 흐름** | 유형 1/2 빌딩블록은 존재하나 Shopify 주문 연결 어댑터는 미구현 | 파트너측 어댑터 + `uploadCallbackUrl` 등록 |
| **회원번호 체계** | 파트너 자체 정수 회원번호 필요 | Shopify customer ID → 정수 시퀀스 1:1 매핑 결정 (해시변환 금지 — 충돌) |

> 위 항목이 충족되면 유형 3은 유형 2 임베드 + 유형 1 다운로드/웹훅 빌딩블록의 합으로 동작합니다. 신규 발명 엔드포인트는 필요하지 않습니다.

---

## 5. 레퍼런스

### 5.1 전체 엔드포인트 표 (레거시 외부 표면 · Partner API v1)

**레거시 외부 표면** — 기존 파트너 호환용. 신규 연동은 아래 v1 표를 쓰세요.

| Method | Path | 인증 | 용도 |
|---|---|---|---|
| POST | `/api/auth/shop-session` | X-API-Key (@Public+ApiKeyGuard) | 편집기 임베드용 JWT 발급 (유형 2/3 진입점) |
| POST | `/api/auth/shop-refresh-body` | @Public (body refreshToken) | iframe 무음 토큰 갱신 (body 변형) |
| POST | `/api/files/presigned-upload` | JWT (Bearer) | R2 single-part presigned (인증 사용자) |
| POST | `/api/files/presigned-upload-public` | @Public | R2 single-part presigned (게스트/외부 임베드) |
| POST | `/api/files/multipart/init` | @Public | 멀티파트 시작 |
| POST | `/api/files/multipart/sign` | @Public + uploadToken | 파트 PUT URL 서명 |
| POST | `/api/files/multipart/complete` | @Public + uploadToken (선택: `X-API-Key` 사이트 키 또는 shop-session Bearer → 사이트 귀속, 사이트 키는 2026-10-03) | 멀티파트 완료 (`201`) |
| POST | `/api/files/multipart/abort` | @Public + uploadToken | 멀티파트 취소 |
| POST | `/api/files/:id/complete` | @Public + uploadToken (선택: `X-API-Key` 사이트 키 또는 shop-session Bearer → 사이트 귀속, 사이트 키는 2026-10-03) | single-part 완료 확정 (`201`) |
| POST | `/api/files/upload` | JWT (Bearer) (shop·운영자 토큰이면 해당 사이트로 귀속 — 2026-09-30) | PDF 직접 업로드 (내부 사용자) |
| POST | `/api/files/upload/external` | X-API-Key | 서버간 PDF 업로드 (≤100MB) |
| GET | `/api/files/:id/download` | JWT + 소유자/staff | 내부 다운로드 |
| GET | `/api/files/:id/download/external` | X-API-Key + site 대조 | 외부 결과 PDF 다운로드 |
| GET | `/api/files/:id/external` | X-API-Key + site 대조 | **(2026-10-21 운영 반영, v1.23)** 파일 메타 조회(`GET /api/files/:id` 와 같은 응답). 사이트 대조는 `download/external` 과 같음. 주 용도는 내부 워커의 합성 파일 메타 조회이며 사이트 키 호출은 선택 |
| GET | `/api/files/:id/raw` | @Public (이미지 전용) | 이미지 인라인 공개 표시 (PDF 거부) |
| GET | `/api/files/:id/thumbnail` | X-API-Key + site 대조 | PDF 썸네일 PNG (`?page=`, `?width=`) — 2026-07-03 인증 전환(구 @Public) |
| DELETE | `/api/files/:id/external` | X-API-Key + site 대조 | 외부 테넌트 하드삭제 — 소유 사이트가 기록되지 않은 파일은 `403 FILE_SITE_UNASSIGNED`(파일은 남음, v1.43, 2026-12-25 운영 반영) |
| POST | `/api/files/:id/expiry/external` | X-API-Key + site 대조 | 만료 예약 / 영구복원 — 소유 사이트가 기록되지 않은 파일은 `403 FILE_SITE_UNASSIGNED`(파일은 남음, v1.43, 2026-12-25 운영 반영) |
| GET | `/api/files/:id` | JWT + 소유자/staff | 파일 메타 조회 |
| GET | `/api/files` | JWT (Bearer) | 파일 목록 (본인/admin) |
| DELETE | `/api/files/:id` | JWT (Bearer) | 소프트 삭제 (48h 복구창) |
| POST | `/api/files/:id/restore` | JWT (Bearer) | 소프트삭제 복구 |
| POST | `/api/worker-jobs/validate/external` | X-API-Key | 인쇄 PDF 검증 잡. `orderOptions` 선택 필드 `productKind`·`pageStep`·`postProcessColorRule`(2026-10-17 운영 반영 — 2.4)·`coverSpine:'none'`(5.3.1). `editSessionId` 를 보내면 같은 사이트 세션(또는 사이트 미지정 회원 세션)이어야 함 — 아니면 `404 SESSION_NOT_FOUND`, 잡 미생성(3.4 세션 연결 확인) |
| POST | `/api/worker-jobs/synthesize/external` | X-API-Key | 표지+내지 합성 잡. `editSessionId` 세션 연결 확인은 `validate/external` 과 같음. `editSessionId` 를 보내면 그 세션 템플릿셋의 재단·도련으로 재단선 포함 내지의 산출 크기를 맞춤(재단 + 도련×2, 2026-10-03 — 2.3 합성 산출 크기). 잡 `options` 에 `contentTrim` 이 추가될 수 있음 |
| POST | `/api/worker-jobs/split-synthesize/external` | X-API-Key | 분할 합성 잡. `sessionId` 세션 연결 확인은 `validate/external` 과 같음 |
| POST | `/api/worker-jobs/check-mergeable/external` | X-API-Key | 합성 가능 dry-run |
| POST | `/api/worker-jobs/fix-pagecount/external` | X-API-Key (`@Public`+ApiKeyGuard+`@CurrentSite`) | **(LIVE)** 페이지수 보정 — 빈 페이지 추가로 배수 정합. Body `{fileId, targetMultiple}` → jobId, 폴링 시 `outputFileId`(새 fileId, 원본 보존). 2.6 |
| POST | `/api/worker-jobs/fix-pagecount` | 내부 RolesGuard | **(LIVE)** 페이지수 보정 — 내부 전용 변형 |
| POST | `/api/worker-jobs/fix-pagecount/attach` | `@Public` (게스트 편집기) | **(LIVE 2026-09-28)** 첨부 내지 PDF 빈 페이지 배수 채움 — 편집기 첨부 모달 전용. Body `{fileId, templateSetId}`, 배수는 서버가 템플릿셋 `pageStep`(`padToPageStep`=true 일 때만)으로 산출, 미설정 400 `PAGE_PAD_NOT_ENABLED`. 폴링 `GET /api/worker-jobs/:id` → `outputFileId`(원본 보존). 파트너 직접 호출 불요 — 3.3 첨부 이벤트 |
| POST | `/api/worker-jobs/compose-mixed` | **@Public** (`X-API-Key` 선택 — 파트너 백엔드는 사이트 키와 함께 호출) — `assembleFromSession:true` 경로는 shop-session Bearer 필요(실패 시 `404`) | 합성 트리거 — 기본은 **파일 참조를 호출자가 공급**(`coverUrl`/`contentPdfUrl`/면지 배열)하고 `editSessionId` 는 스프레드 기대치 조회·잡 추적용. **`assembleFromSession:true` 를 명시하면 서버가 세션에서 표지·내지·면지·판형을 도출**(빈 필드만, dto 우선 — 3.4.1). 표지·내지·면지 자산이 **0건이면 `400 EMPTY_COMPOSE_INPUT`**, 한쪽만 빠지면 종전대로 부분 백지가 `COMPLETED`(3.4). 산출물은 `files` 미등록 → `outputFileId` 없음 → 결과 바이트는 `GET /api/worker-jobs/external/:id/output-url` 로 서명 URL 을 재발급받아 회수(스토리지 경로 직접 GET 은 2026-09-11 폐쇄, 3.4). 기본 경로의 `editSessionId` 는 세션 연결 확인(사이트 키 = 같은 사이트 세션 또는 사이트 미지정 회원 세션, shop-session = 같은 회원·주문권한 세션·비회원 세션은 `X-Guest-Token`) — 아니면 `404 SESSION_NOT_FOUND`, 잡 미생성(3.4). 세션ID 비밀유지·브라우저 노출 최소화 |
| GET | `/api/worker-jobs/external/:id` | X-API-Key | 잡 상태 폴링. 응답 키는 14개(2.2 단계 5a 「작업 응답 키」 — 파트너 작업 생성 응답도 같음) |
| GET | `/api/worker-jobs/external/:id/output-url` | **X-API-Key** (자기 사이트 잡만 — 타 테넌트 잡은 `404`) | **산출물 서명 URL 재발급(2026-08-28 신설, 권장 회수 경로)** — 잡의 모든 산출물(`separate` 는 cover·content 2건)에 대해 단명(기본 300초) 서명 URL 을 반환. `files[].url` 을 그대로 GET(만료 `410` → 재호출). **URL 박제 대신 `jobId` 저장**이 정식 패턴. 무인증 `/storage/outputs/` 직접 GET 은 2026-09-11 cutover 로 폐쇄됐고, 이 라우트가 **유일한 회수 경로**다(3.4) |
| GET | `/api/worker-jobs/:id/output` | **JWT (전역 가드, @Public 아님 — `@Roles` 없음)** | 잡 결과 PDF 스트리밍(`result.outputFileUrl` 1개). **admin 미리보기 전용 — 파트너 사용 불가.** `ApiKeyGuard` 미적용이라 유효한 사이트 API 키로도 `401`(2026-08-13 실측). 파트너는 `GET /api/worker-jobs/external/:id/output-url` 로 서명 URL 을 재발급받아 그 URL 로 받으세요(3.4). `@CurrentSite` 격리 적용(타 테넌트 잡은 404) |
| PATCH | `/api/worker-jobs/external/:id/status` | **X-API-Key (@Public+ApiKeyGuard) — 내부 워커 키만** | **내부 워커 전용** — 워커가 잡 처리 상태를 보고하는 라우트. 사이트 키로 호출하면 `404`(2026-10-13 — api 배포 완료 통지 시각부터) |
| PATCH | `/api/worker-jobs/:id/status` | X-API-Key (@Public+ApiKeyGuard) — 내부 워커 키만 | **내부 워커 전용** — `external/:id/status` 와 같은 동작의 별칭 |
| GET | `/api/edit-sessions/external` | @Public + X-API-Key | 주문별 편집세션 조회 (`?orderSeqno=`) |
| GET | `/api/edit-sessions/:id/imposition-preview` | @Public + X-API-Key | 임포지션 프리뷰 |
| POST | `/api/partner/edit-sessions/owners` | X-API-Key (사이트 편집기 키, 사이트 키당 120/min) | **(ADDITIVE 2026-09-30)** 편집 세션 소유자 배치 조회 — Body `{sessionIds}`(1~50, 소문자 UUID) → 입력 순서·길이의 최상위 배열 `{sessionId, found, memberSeqno, guest, orderSeqno, status}`. 주문 결속 직전 확인용. 3.3.4 |
| GET | `/api/edit-sessions/guest/:id` | @Public + **`X-Guest-Token` 헤더 필수** | **(ADDITIVE 2026-09-30)** 편집기 내부 사용 · 비회원 세션 조회(`X-Guest-Token`). 에러 코드는 `PATCH guest/:id` 와 동일 |
| POST | `/api/edit-sessions` | JWT (shop-session 회원 토큰) | 편집세션 생성 — shop-session 토큰의 회원 번호로 생성(본문 `memberSeqno` 미사용). 회원 번호가 1 이상 정수가 아니면 `400 MEMBER_REQUIRED`(비회원은 `POST /api/edit-sessions/guest`). 1.5 |
| POST | `/api/edit-sessions/guest` | @Public (**Bearer 있으면 site 스탬프**) | 게스트 세션 생성. 토큰이 있으면 그 shop-session JWT 의 `siteId` 를 세션에 스탬프하고, 없거나 위조·만료면 `siteId=NULL` 로 생성(**401 이 되지 않음** — 무인증 생성은 계속 허용). Body 의 `siteId` 는 **무시**됩니다. 3.2 |
| PATCH | `/api/edit-sessions/guest/:id` | @Public + **게스트 토큰 필수** | 게스트 세션 저장. **`X-Guest-Token` 헤더**로 소유를 증명해야 합니다(쿼리 `?guestToken=` 은 받지 않음). 편집기 내부 사용 `GET guest/:id/versions`·`POST guest/:id/versions/:vid/restore` 도 같은 헤더 규칙입니다. 에러 `403 GUEST_TOKEN_REQUIRED`(미전송) · `403 GUEST_TOKEN_MISMATCH` · `403 GUEST_SESSION_EXPIRED`(24h) · `403 NOT_A_GUEST_SESSION` |
| POST | `/api/edit-sessions/guest/migrate` | **JWT (Bearer, shop-session 회원 토큰)** | 게스트 세션 → 회원 흡수. Body `{guestToken}` → `{migratedCount, sessionIds[]}`. 에러 `401`(토큰 없음/만료) · `403 AUTH_REQUIRED`(회원 식별자 없는 토큰, 회원 번호가 1 이상 정수가 아닌 토큰 포함) · `403 CROSS_SITE_MIGRATION_DENIED`(타 사이트 세션 포함 — 요청 전체 거부) · `400 GUEST_TOKEN_REQUIRED`(누락/8자 미만). `siteId` 는 바뀌지 않음(생성 시점 테넌트 영구 보존) → 승격 가능 여부는 **생성 시점**에 결정됨. 3.3 |
| GET/POST/PUT/DELETE | `/api/sites`, `/api/sites/:id` | JWT + ADMIN/MANAGER | 테넌트 생애주기 (운영자 전용, 파트너 비대상). **수정은 `PUT /api/sites/:id`** (`:id` 에 PATCH 라우트 없음) |
| PATCH | `/api/sites/:id/regenerate` | JWT + ADMIN/MANAGER | 키 회전 (`{target:'editor'\|'worker'\|'both'}`) |

> **참고:** `/external` 이 붙지 않은 `synthesize`/`convert`/`split-synthesize` 등은 JWT + ADMIN/MANAGER 전용이며 파트너 대상이 아닙니다. 파트너는 반드시 `/external` 변형을 사용하세요. 또한 워커 출력 되연결(`registerExternalFile`)은 HTTP 엔드포인트가 아니라 내부 서비스 메서드입니다 — 외부에서 직접 등록하는 엔드포인트는 없습니다.

**Partner API v1 (`/api/v1/*`) — 16 경로 / 22 오퍼레이션** (+ `sessions` 3 — 2026-10-21 운영 반영, 아래 표 끝)

전 라우트가 파트너 키 필수(`Authorization: Bearer` 또는 `X-API-Key` — 1.2(C)). 리밋 버킷은 general 300/min · heavy 100/min (1.6). `Idempotency-Key` 는 **POST 에 헤더가 있을 때만** 적용됩니다 (1.7).

| Method | Path | 버킷 | 용도 |
|---|---|---|---|
| GET | `/api/v1/ping` | general | 연결·키 확인 (온보딩 스모크) |
| GET | `/api/v1/book-specs` | general | 판형 목록 (페이지네이션 + `coverType`/`bindingType`/`isActive` 필터) |
| GET | `/api/v1/book-specs/{uid}` | general | 판형 상세 |
| GET | `/api/v1/book-specs/{uid}/calculated-size` | general | 페이지 수 기반 내지/표지/책등 실측 mm 산출 |
| POST | `/api/v1/books` | general | 도서 생성(DRAFT) — `creationType` 필수 (1.7) |
| GET | `/api/v1/books` | general | 도서 목록 (자기 site + env, `status`/`creationType` 필터) |
| GET | `/api/v1/books/{uid}` | general | 도서 상세 |
| POST | `/api/v1/books/{uid}/pdf-cover` | **heavy** | 표지 PDF 신규 투입 — 기존재 시 `409 ERR_ASSET_ALREADY_EXISTS` |
| PUT | `/api/v1/books/{uid}/pdf-cover` | **heavy** | 표지 PDF 교체 — 미존재 시 `404 ERR_ASSET_NOT_FOUND` |
| POST | `/api/v1/books/{uid}/pdf-contents` | **heavy** | 내지 PDF 신규 투입 |
| PUT | `/api/v1/books/{uid}/pdf-contents` | **heavy** | 내지 PDF 교체 |
| POST | `/api/v1/books/{uid}/photos` | **heavy** | 사진 자산 추가(다건, DRAFT 전용) — 이미지는 `fileId` 참조 전용(2.0) |
| POST | `/api/v1/books/{uid}/finalization` | **heavy** | 최종화 착수 — 진행 중이면 `409 ERR_FINALIZATION_IN_PROGRESS`(실패 아님) |
| GET | `/api/v1/books/{uid}/finalization` | general | 최종화 상태 폴링 (최신 attempt) |
| GET | `/api/v1/books/{uid}/pdf` | **heavy** | 최종 PDF 다운로드 — **봉투 없는 raw 스트림**, FINALIZED 전용 (1.7) |
| PUT | `/api/v1/webhooks/config` | general | 웹훅 설정 upsert — secret 은 생성/회전 응답에서 **1회만** 노출 |
| GET | `/api/v1/webhooks/config` | general | 웹훅 설정 조회 (secret 은 prefix 마스킹) |
| DELETE | `/api/v1/webhooks/config` | general | 웹훅 설정 삭제 (발송 중지, 이력은 보존) |
| POST | `/api/v1/webhooks/test` | general | 테스트 이벤트 발송 (구독 목록 무관) |
| GET | `/api/v1/webhooks/deliveries` | general | 발송 이력 목록 (`event`/`status`/`since` 필터) |
| GET | `/api/v1/webhooks/deliveries/{uid}` | general | 발송 이력 상세 (상태코드·실패사유코드·attempts·다음 재시도 시각) |
| POST | `/api/v1/webhooks/deliveries/{uid}/retry` | general | 수동 재발송 (소진됐거나 10분 이상 정체된 배달) |
| POST | `/api/v1/sessions/launch` | **heavy** | **(2026-10-21 운영 반영)** 편집 세션 선생성 + 임베드 파라미터·세션 토큰 발급. 사이트 editor 키만(워커 키 403), `Idempotency-Key` 권장, 본문 256 KB 상한 (3.7.3) |
| GET | `/api/v1/sessions/{id}/deliverables` | general | **(2026-10-21 운영 반영)** 산출물 조회 — `status`·`revision`·`product`·`calendar`·`files[]`(`auth:'api-key'\|'signed'`)·`sheets?` (3.7.4·3.7.5) |
| POST | `/api/v1/sessions/{id}/lock` | general | **(v1.39, 운영 반영됨)** 세션 잠금 — `200 {sessionId, locked:true, lockedAt, reason}`, 멱등 (3.7.6a) |
| POST | `/api/v1/sessions/{id}/unlock` | general | **(v1.39, 운영 반영됨)** 세션 잠금 해제 — `200 {sessionId, locked:false, lockedAt:null, reason:null}`, 멱등 (3.7.6a) |
| POST | `/api/v1/sessions/{id}/purge` | **heavy** | **(v1.42, 운영 반영됨·사이트별 개통)** 세션 즉시 파기(복구 불가) — 본문 `{memberSeqno, reason?}`, `200 {sessionId, state, purgedAt, counts, pendingObjects}`, 멱등, 책 연결·처리 중 작업 `409 ERR_SESSION_PURGE_BLOCKED` (3.7.6b) |
| GET | `/api/v1/sessions/{id}/purge` | general | **(v1.42, 운영 반영됨)** 파기 기록 조회 — `state:'none'\|'purged'` (3.7.6b) |
| POST | `/api/v1/sessions/{id}/synthesize` | **heavy** | **(2026-10-21 운영 반영)** 재합성(`duplex-split`·`sheet-map` 세트) — `201 {jobId, revision}`, 미완료 `409 ERR_SESSION_NOT_COMPLETE`, 대상 아님 `422 ERR_OUTPUT_MODE_UNSUPPORTED`, 진행 중 잡 재사용 (3.7.6) |

> 파라미터·요청 스키마·선언된 응답 코드는 서버 스펙에서 생성된 API 레퍼런스를 보세요. **응답 `data` 스키마는 서버에 선언돼 있지 않아 문서로 제공되지 않습니다** — 필드 구조는 실제 응답으로 확인하고, 분기는 `status`·`errorCode` 등 계약이 명시된 값으로만 하세요.

### 5.2 Webhook 서명 검증 (현 상태 정확히)

> **발신 경로가 2종입니다.** 사이트에 웹훅 설정(v2)이 있으면 **(B) HMAC 전용 발신**, 없으면 **(A) 레거시 발신**으로 폴백합니다. 수신 코드는 자기 사이트가 어느 쪽인지 알고 작성해야 합니다 — 두 경로는 헤더 구성부터 다릅니다.

**(A) 레거시 발신 — 웹훅 설정이 없는 사이트**

- 헤더: `X-Storige-Event`, `X-Storige-Signature`
- 알고리즘: **현재 `base64({identifier}:{event}:{timestamp})` — HMAC이 아닙니다.** `identifier` 는 페이로드에 `jobId` 가 있으면 `jobId`, 없으면(세션 페이로드) `sessionId` 를 사용합니다.
- ⚠️ **보안 주의:** base64는 인코딩일 뿐 서명이 아니므로 `X-Storige-Signature` **하나만으로는 위조 가능**합니다. 다만 전역 `WEBHOOK_SECRET` 이 설정된 배포에서는 같은 요청에 위조 불가 HMAC 헤더(`X-Storige-Signature-HMAC`)가 **동반 발신**됩니다 — 검증은 그쪽으로 하세요(아래 동반 발신 항목).
- **권장 대응:** HMAC 헤더(동반 발신 또는 (B) v2)가 있으면 그것을 1차 검증으로 쓰고, 없으면 웹훅 수신을 트리거로만 취급한 뒤 실제 결과를 `GET /api/worker-jobs/external/:id`(X-API-Key) 또는 `GET /api/files/:id/download/external`(X-API-Key — **fileId 가 있는 잡에 한함**, compose-mixed 는 해당 없음 3.4) 로 재확인하세요.
- 전송 주체: **API 의 `WebhookService`** (워커가 아님). 워커→API 상태 보고 후 API 가 `callbackUrl` 로 POST.
- 전송 특성: 타임아웃 10초, 1회 재시도. `callbackUrl` 호스트는 `sites` DB 또는 `WEBHOOK_ALLOWED_HOSTS` 에 등록돼야 전송됩니다 (SSRF 방어). 미등록 시 **무음으로 전송 안 됨**(서버 로그 `Blocked callback URL not in allowlist` 기록, 파트너는 아무 요청도 받지 못함 — HTTP 403 이 가는 게 아님). 같은 작업의 같은 종결 이벤트(`synthesis.*`·`validation.*`)는 앞선 발신이 성공했거나 진행 중이면 다시 보내지 않습니다(2.2 단계 5b, 2026-10-03).

**웹훅 POST 바디 예시** (`WebhookPayload` — 발췌, 검증 잡 콜백):
```json
{
  "event": "validation.completed",
  "jobId": "<jobId>",
  "timestamp": "2026-06-20T00:00:00.000Z",
  "status": "COMPLETED",
  "result": { "errors": [], "warnings": [], "metadata": {} }
}
```
> 세션 기반 콜백(`SessionWebhookPayload`)은 `jobId` 대신 `sessionId` 를 포함하며, 그 경우 서명 `identifier` 도 `sessionId` 가 됩니다. `session.*` 는 현재 발신하지 않습니다(아래 (B) 이벤트 카탈로그 노트, 2026-10-03).

> 전역 `WEBHOOK_SECRET` 이 설정된 배포에서는 위 base64 헤더와 **함께** HMAC 헤더(`X-Storige-Signature-HMAC`)가 동반 발신됩니다(`WEBHOOK_SECRET` 미설정이면 이 헤더만 빠지고 나머지는 동일). 포맷은 `t=<unixsec>,v1=<hex>` 이고 서명 대상 문자열은 `{t}.{identifier}:{event}:{timestamp}`(`identifier` 는 위 base64 와 동일 규칙) 를 `WEBHOOK_SECRET` 으로 HMAC-SHA256 한 값입니다. 다만 이 경로는 `X-Storige-Delivery` 를 **보내지 않으므로** 배달 단위 중복 판별이 불가능합니다 — 아래 (B) 의 중복 배달 항목 참조.

**(B) v2 발신 — 사이트별 웹훅 설정(HMAC 전용)**

**설정 발급**

- `PUT /api/v1/webhooks/config` — body `{url, events?, rotateSecret?}`.
- 응답의 서명 secret(`whsec_` + 48 hex)은 **발급/회전 응답에서 1회만 노출**됩니다. 재조회할 수 없으니 받는 즉시 보관하세요(`GET config` 는 prefix 마스킹만 반환). 회전은 `rotateSecret: true`.
- `url` 은 허용 호스트(사이트 등록 도메인) 검증을 통과해야 하며, 위반 시 `422 ERR_WEBHOOK_URL_FORBIDDEN`.
- `events` 미지정/빈 배열이면 **전체 구독**입니다.

**구독 가능 이벤트 — v1 기준 9종** (+ `webhook.test` 는 `POST /api/v1/webhooks/test` 전용이며 구독 목록과 무관하게 발송)

```
validation.completed | validation.fixable | validation.failed
synthesis.completed  | synthesis.failed
session.validated    | session.failed
book.finalization.completed | book.finalization.failed
```

> 위 9종 중 앞의 **7종은 레거시 동결 계약**이고, `book.finalization.*` 2종은 Partner API v1 의 도서 최종화와 함께 **추가된 이벤트**입니다. 카탈로그는 **additive 로만** 자랍니다 — **모르는 이벤트에서 던지지 마세요.** 던지면 5xx 로 응답되어 서버가 재시도를 반복하고 결국 소진 상태로 남습니다. 조용히 무시하는 것이 계약입니다.

> **`session.validated`·`session.failed` 는 카탈로그에 남아 있지만 현재 발신하지 않습니다(2026-10-03 기준).** 편집 세션에 연결된 작업의 결과는 작업 단위 `validation.*`·`synthesis.*`(세션이 연결된 작업은 본문에 `sessionId`) 또는 작업 조회(2.2 단계 5a)로 받으세요.

> **`duplex-split` 세트의 편집 완료 자동 분리 잡 (2026-10-17 운영 반영, v1.21):** 템플릿셋 `pdfOutputMode='duplex-split'` 세트는 편집 완료 때 분리 합성 잡이 만들어지므로 그 잡의 `synthesis.completed`/`synthesis.failed` 를 `callbackUrl`·v2 설정에 따라 새로 받게 됩니다(3.4 양면 분리 출력 — 운영 세트 0건, 결함 수정 배포 전까지 실제 발신 없음). 본문·서명식은 종전 `synthesis.*` 와 같습니다.

> **`synthesis.completed`·`synthesis.failed` 의 `revision?` (v1.23 · v1.25 보정 2026-10-20 — 2026-10-21 운영 반영):** 3.7 런처 `POST /api/v1/sessions/:id/synthesize` 로 만든 합성 잡과 **편집 완료 때 서버가 자동 발행하는 `sheet-map` 잡**(3.7.5 — v1.25 보정, 종전 '런처 잡에만' 문구 정정)의 본문(v1·v2)에 `revision`(number) 이 실리며, 그 호출 응답(자동 잡은 완료 회차)과 deliverables 의 `revision` 과 같은 값입니다. 그 밖의 합성 잡(`synthesize/external`·`split-synthesize(/external)`·`compose-mixed`·편집 완료 자동 `duplex-split` 합성·도서 최종화 합성) 본문에는 키가 없습니다(`null` 이 아니라 미포함). 서명식(`t.identifier:event:timestamp`)·기존 키·이벤트명·`outputFileUrl`/`outputFiles` 규약은 바뀌지 않으며 수신부가 무시해도 무해합니다.

> **편집 세션 완료 검증 잡의 사이트 기록(2026-09-29):** 편집 완료 시 서버가 만드는 표지·내지 검증 잡에 세션의 사이트가 기록됩니다(검증 옵션·결과는 종전과 같음). 그래서 v2 웹훅을 구독한 사이트는 이 잡들의 `validation.*` 도 받습니다(세션당 최대 2건, 편집 세션 이벤트 `session.validated`/`session.failed` 는 보내지 않음). 잡 조회(`GET /api/worker-jobs/external/:id`)는 세션을 만든 사이트의 키로만 됩니다 — 종전에는 사이트 미기록 잡이라 어느 키로든 조회됐습니다.

**발신 헤더**

| 헤더 | 값 |
|---|---|
| `X-Storige-Event` | 이벤트명 |
| `X-Storige-Delivery` | `whd_...` — **배달 1건에 1:1** 인 식별자(중복 판별 키) |
| `X-Storige-Signature-HMAC` | `t=<unix초>,v1=<hex>` |

- 레거시 base64 `X-Storige-Signature` 는 이 경로에서 **전송되지 않습니다**.
- 서명 대상 문자열은 `{t}.{identifier}:{event}:{timestamp}` 이며, `identifier` 는 `jobId` → `sessionId` → 배달 uid 순으로 결정됩니다.

**🚨 서명은 본문을 덮지 않습니다**

- 서명 대상은 위 **4개 값뿐**입니다. `status`·`outputFileId`·`errorCode`·`pageCount`·`result` 같은 나머지 본문 필드는 서명 밖이라 변조를 탐지할 수 없습니다(raw body 해시가 아닙니다).
- → **HTTPS 를 강제**하세요. 본문 무결성은 현재 전적으로 전송계층에 의존합니다.
- → **결제·발주·상태확정 같은 부수효과의 근거는 본문이 아니라 재조회**에서 취하세요(`GET /api/v1/books/{uid}/finalization` 등). 본문은 "무언가 바뀌었다"는 트리거로만 쓰는 것이 안전합니다.
- 대신 다른 웹훅 규격이 요구하는 *"JSON 파서보다 먼저 raw body 를 보존하라"* 는 곡예가 **필요 없습니다** — 일반 JSON 파서로 충분합니다.

**신선도(replay) 판정**

- 헤더의 `t`(서명 시각, unix 초)로 판정하고 창은 ±300초 안팎을 권장합니다. 창이 좁을수록 캡처된 서명의 재생 가능 시간이 줄어듭니다.
- ⚠️ **본문의 `timestamp` 로 신선도를 판정하지 마세요.** `t` 는 재시도마다 갱신되지만 본문 `timestamp` 는 이벤트 시각으로 고정이라, 30분 뒤 재시도가 정상인데도 거부됩니다.

**중복 배달 — 신뢰성 통제이지 인증 통제가 아닙니다**

- 재시도는 인라인 최초 1회 + 큐 재시도 3회(**1분 / 5분 / 30분**) = 최대 4회이며, 여기에 수동 재발송이 더해질 수 있습니다. 타임아웃은 10초입니다.
- 판별 키는 `X-Storige-Delivery` 입니다. ⚠️ **`jobId` 로 중복 판정하지 마세요** — 한 잡이 `validation.completed` 와 `synthesis.completed` 를 각각 발신하므로 정상 이벤트를 삼킵니다.
- ⚠️ `X-Storige-Delivery` 는 **서명 밖 헤더**입니다. 서명 `identifier` 가 `jobId`/`sessionId` 로 정해지는 이벤트(`validation.*` · `synthesis.*` · `session.*`)에서는 유효 서명 1건을 캡처한 쪽이 **재서명 없이 uid 헤더만 바꿔** 신선도 창 안에서 재생할 수 있습니다. 반대로 `book.finalization.*` 은 `identifier` 가 곧 배달 uid 라 이 재생이 성립하지 않습니다.
- → **부수효과가 있는 핸들러는 자체 도메인 멱등(주문 uid 등 본인 키 기준)을 병행**하고, 상태 전이는 조건부 갱신(CAS)으로 하세요. 이벤트마다 켜고 끄지 말고 전부에 거는 편이 안전합니다. 레거시 (A) 경로에는 배달 uid 자체가 없어 **도메인 멱등이 유일한 방어선**입니다.

**응답 규약**

| 상태 | 의미 |
|---|---|
| 2xx | 처리 완료 — 재시도 체인이 끊깁니다. **중복 배달을 단락했을 때도 2xx** 로 응답하세요 |
| 4xx | 재시도하지 않습니다 (서명 불일치·형식 오류 등) |
| 5xx | 서버가 재시도합니다 — 수신측 설정 오류를 5xx 로 두면 고친 뒤 재시도가 통과해 유실이 없습니다 |

- 발신 결과는 `GET /api/v1/webhooks/deliveries` 로 확인할 수 있습니다(상태코드·실패 사유 코드·시도 횟수·다음 재시도 시각). 소진된 배달은 `POST /api/v1/webhooks/deliveries/{uid}/retry` 로 수동 재발송합니다.

### 5.3 PDF 검증 규칙 요약 (워커 15단계)

| # | 검증 항목 | 기준 |
|---|---|---|
| 1 | 파일 크기 | **현재 검증 상한 2 GB** (§1.4) |
| 2 | 파일 무결성 | PDF 구조 유효성 |
| 3 | 페이지 수 / 제본 규격 | **데이터 주도**: `orderOptions.pageMultiple`/`pageCountMax`/`pageCountMin` 전송 시 그 값으로 검증, 미전송 시 binding 폴백. 배수 위반 → `PAGE_COUNT_INVALID`(FIXABLE), 상한 초과 → `PAGE_COUNT_EXCEEDED`(FAILED), 하한 미만 → `PAGE_COUNT_BELOW_MIN`(경고). binding 은 canonical 4종(`perfect`/`saddle`/`spiral`/`hardcover`). 글로벌 안전상한 `maxPages=1000p` 별도 유지. (2.4·2.5) |
| 4 | 판형 | ±1 mm |
| 5 | 재단 여백(bleed) | 3 mm |
| 6 | 책등(spine) | ±2 mm |
| 7~8 | CMYK (2단계) | GhostScript inkcov |
| 9 | 별색(spot color) | 노티 |
| 10 | 투명도 / 오버프린트 | 검출 |
| 11 | 해상도 | 150 DPI |
| — | 판정 | 에러 ≥ 1 → `isValid=false` 차단 |

> 결과는 잡 `result.errors` / `result.warnings` / `result.metadata` 에 담깁니다. `autoFixable` 이면 `FIXABLE`, 아니면 `FAILED`. (파일 크기 기준은 §1.4·FAQ 참조 — 코드 기본 100 MB, 현재 프로덕션 실값 2 GB.)

#### 5.3.1 표지 크기·책등 판정 규칙 (2026-09-28 확정)

검증 잡 `orderOptions` 키는 **`binding`·`pages`·`paperType`·`spineWidthMm`** 입니다(`bindingType`·`pageCount` 아님). `binding` 허용값: `perfect`·`saddle`·`spiral`·`spring`(레거시)·`hardcover`.

**① 서버 책등 재계산** — 표지이고 `binding` 이 `perfect`·`hardcover` 이며 `paperType` 과 `pages`(≥1)가 **모두** 있을 때만 서버가 v2 공식으로 `spineWidthMm` 를 덮어씁니다. 지종 미해석·v1 폴백이면 보낸 값을 유지합니다. 그 밖(스프링·중철, paperType 미전달)은 **보낸 `spineWidthMm` 를 그대로** 씁니다.

**② 워커 기대 책등** — `spineWidthMm`(0 이상 숫자) → 없으면 `paperThickness`+`pages` 폴백 → 둘 다 없으면 "기대치 없음".

**③ 표지 크기 검사** — `orderOptions.coverLayout: 'separate'` 이면 아래 표보다 우선해 단일 판형 검사(허용값 `'spread'`·`'separate'`, 그 밖의 값·미전송 = `'spread'` 취급)

| 조건 | 검사 |
|---|---|
| `binding` 이 `perfect`·`hardcover` **또는** 기대 책등 있음 | 단일 판형 검사 생략 → **펼침 검사**. 양장 = 싸바리 전개식(폭 `(W+8)×2 + 책등 + 40`, 높이 `(H+8) + 40`, 도련·날개 가산 없음), 그 외 = 폭 `2W + 책등 + 날개×2 + 도련×2`, 높이 `H + 도련×2` (±2 mm) |
| `perfect`·`hardcover` 인데 기대 책등 없음 | 크기 검사 **생략** + `SPINE_PARAMS_UNRESOLVED` 경고(비차단) |
| 그 밖 (스프링·중철 + 책등·두께 미전달) | **단일 판형** 검사 (`W + 도련×2`) |

**상품 유형별 권장 전송**

| 표지 형태 | 전송 |
|---|---|
| 무선·양장 펼침 (책등 가변) | `binding` + `paperType` + `pages` (+ 보낸 `spineWidthMm` 는 서버가 대조·교체) |
| 운영자 고정 책등 | `binding` + `spineWidthMm` (**paperType 미전송** → 서버가 덮지 않음) |
| 스프링·중철 펼침 1쪽 | `spiral`/`saddle` + `spineWidthMm: 0` → 폭 `2W + 도련×2`. `paperType` 은 보내지 않아도 됩니다 — 책등 0mm 이고 무선·양장이 아니면 편집 완료 스냅샷(`metadata.spine`)이 paperType 없이 기록되고 검증을 통과합니다(2026-09-29) |
| 앞·뒤 분리 2쪽 | **`coverLayout: 'separate'`**(2026-09-28 신설) → 제본과 무관하게 **단일 판형**(`W×H`, 도련 포함 `(W+2·도련)×(H+2·도련)`) 검사. 책등 필드는 보내도 무시되고 서버도 책등을 주입하지 않습니다. 2쪽(뒤표지)이 있으면 **뒤표지도 같은 규칙·허용오차로 검사**합니다(2026-09-29) — 불일치는 앞표지와 같은 `SIZE_MISMATCH` 오류이고 `details.page`(1=앞, 2=뒤)로 구분합니다. 쪽수는 강제하지 않으며(1쪽 PDF 는 종전과 같음) 3쪽 이후는 검사하지 않습니다. `coverLayout` 미전송 시 종전 규칙(perfect·hardcover 는 크기 검사 생략) |

- **중철 표지 (2026-09-28 변경)**: 사철 쪽수 규칙(4배수·64쪽)은 **내지에만** 적용합니다. 종전엔 표지에도 적용돼 1쪽 펼침 중철 표지가 `SADDLE_STITCH_INVALID` 로 막혔습니다. 표지 쪽수는 1·2·4쪽 규칙이 소유합니다.
- **합성 `spineWidth`** 는 결과에 기록만 되고 판형 계산에 쓰이지 않습니다(0 허용).
- **편집기 산출 표지 (2026-09-28)**: 편집 세션 완료 검증 잡은 스프레드 책이면 주문 제본(`orderOptions.bindingType`)·실제 내지 쪽수를 쓰고, 표지는 편집기가 기록한 실제 출력 규격(`metadata.coverOutput`)이 위 펼침 기대식과 일치할 때만 적용 책등(`metadata.spread.spec`)으로 펼침 검사합니다. 호스트가 고정한 책등은 `paperType` 을 싣지 않아 서버가 덮지 않습니다. **양장 편집기 표지는 양장 싸바리 템플릿셋으로 편집해 편집기가 싸바리 전개 표지(`metadata.coverOutput.layout:'hardcover-wrap'`)를 기록했을 때만 위 양장 싸바리 전개식으로 검사합니다**(2026-10-06, 3.1 양장 싸바리 템플릿셋 표지 — 기록 판형이 세션 템플릿셋 판형과 같고 출력 크기가 전개식과 맞을 때, 주문 제본이 `hardcover` 이거나 미전달일 때). 그 밖의 양장 편집기 표지는 현행(크기 검사 생략)입니다.
- **편집 완료 내지 쪽수 판정 (2026-10-06)**: 편집기에서 만든 내지의 완료 검증 잡은 편집기 완료 검사와 같은 쪽 단위로 쪽수를 판정합니다(세션 생성 때 보낸 `pageStep` → 템플릿셋 쪽 단위). 내지 펼침면 세트는 PDF 1쪽이 펼침면(2쪽)이므로 펼침 단위로 환산해 판정합니다(예: 4쪽 단위 → 펼침 2의 배수 — 20·28쪽 정상). 2쪽 단위 상품은 18·22쪽 등이 정상입니다. 중철은 4의 배수·64쪽 상한(보낸 `pageCountMax` 우선)을 유지합니다. 쪽 단위가 없는 낱장 세트는 종전 판정입니다. 위반 시 `PAGE_COUNT_INVALID` 의 문구는 'N의 배수'이고 `details.pageMultiple` 이 붙습니다 — 펼침면 세트에서는 숫자가 펼침 단위이므로, 보정할 때는 2.6 `targetMultiple` 에 상품 쪽 단위가 아니라 `details.pageMultiple` 을 쓰세요.
- **낱장 세션 정확 쪽수 판정 (2026-10-17, 운영 반영 2026-10-17)**: 낱장 세트(단일 편집 모드, 책등·날개·펼침면 템플릿 없음, 표지 전용 세트 제외)의 완료 검증 잡은 서버가 `orderOptions.productKind='sheet'`(+`pageStep`)을 넣어 표지·내지 슬롯과 무관하게 '정확히 세션 기록 쪽수' 검사를 합니다 — 불일치는 `PAGE_COUNT_INVALID`(autoFixable false, 빈 쪽 추가로 고칠 수 없음). 상세와 업로드형 파트너의 직접 전송은 2.4.
- **상품 프로파일 세트의 표지 슬롯 (2026-10-17, 운영 반영 2026-10-18)**: 템플릿셋에 `productProfile` 이 있는 세트(캘린더 26쪽·14쪽 단일 PDF 등)의 완료 검증 잡은 서버가 `orderOptions.coverSpine='none'` 을 넣어 제본과 무관하게 **단일 판형 검사**(판형·도련)를 하고 책등 검사(`SPINE_SIZE_MISMATCH`·`SPINE_PARAMS_UNRESOLVED`)·서버 책등 주입을 생략합니다. 기대 쪽수는 프로파일의 고정 캔버스 수입니다. 직접 전송(`validate/external`)에서도 `coverSpine:'none'` 을 보낼 수 있으며 미전송·무효값 = 종전 binding 기준 그대로입니다.
- **사진인화 세트의 완료 검증 잡 (2026-10-19, CONTRACT v1.25 — 2026-10-21 운영 반영)**: `productProfile.kind 'photo-print'` 세트도 위 상품 프로파일 규칙을 그대로 따릅니다 — cover 슬롯에 `productKind 'sheet'`·`coverSpine 'none'`(단일 판형·도련 검사, 책등 검사·주입 생략). 쪽 단위는 프로파일에서 옵니다: digital(양면, `faces 2`)은 `pageStep 2`, chemical(단면)은 프로파일이 단위를 더하지 않아 종전 산출(세션 `orderOptions.pageStep` → 템플릿셋 `pageStep`, 1 이하면 키 없음)입니다. 기대 쪽수는 `pages.kind 'range'` 세트라 프로파일 고정값이 아니라 세션 기록 캔버스 수(사진 N장 = chemical N쪽 / digital 2N쪽)입니다. **도련:** 세션 `metadata.bleed` 가 없을 때 검증 잡 `orderOptions.bleed` 기본값은 종전 3 이지만, 프로파일 세트이면서 템플릿셋이 재단선 없음(`cropMarkEnabled` 가 true 가 아니거나 `bleedMm` 0)이면 `0` 입니다(재단선 세트·프로파일 `null` 세트는 3 그대로 — 도련 없는 chemical 세트의 완료 PDF 가 `BLEED_MISSING` 경고를 받지 않도록). 직접 전송(`validate/external`)의 규칙은 바뀌지 않습니다.
- **편집기 산출물 검증 보정 3건 (2026-11-04, CONTRACT v1.31 ADDITIVE — **2026-11-04 14:23~14:25 UTC 운영 반영**, master `6ab73407`)**: ① `fileId` 입력 파일이 편집기 산출물(파일 metadata `generatedBy:'editor'`)이면 서버가 검증 잡 `orderOptions.source:'editor'` 를 넣고(호출자가 보낸 값은 무시·소독, 고객 업로드·`fileUrl` 직접 전달은 키 없음), 워커는 그 잡에서만 PDF 표준 14폰트(Helvetica·Courier·Times 각 4종·Symbol·ZapfDingbats)의 미임베드를 `FONT_NOT_EMBEDDED` 경고에서 빼고 결과 `metadata.ignoredStandardFonts` 에 남깁니다 — 고객 업로드 PDF 의 폰트 경고는 종전 그대로입니다. ② 내지 펼침면 세트(재단선 세트)의 편집 완료 내지 검증 잡은 `size` 와 함께 `trimSize`(펼침면 2W×H)·`workSize`(+도련)도 펼침면 기준으로 실려 정상 산출물의 `TRIMBOX_SIZE_MISMATCH`(비차단) 경고가 사라집니다(표지 잡·판정 규칙 불변). ③ 편집기 임베드는 편집 완료 뒤 사용자가 다시 편집하기 전에는 자동저장을 보내지 않아 완료 세션의 `status:'complete'` 가 유지됩니다(종전엔 완료 뒤 탭을 열어 두면 `editing` 으로 되돌아가는 경우가 있었음 — 3.3). 호스트 변경 사항 없음.
- **양장 싸바리 전개 표지의 재단 기하 검증 비적용 (2026-11-11, CONTRACT v1.32 ADDITIVE — **2026-11-12 05:58 UTC 운영 반영**(worker), master `11244d7c`)**: 재단선 검증 opt-in 세트의 편집 완료 **양장 표지**(싸바리 전개, `binding:'hardcover'`; 낱장 표지·책등 없음 표지 제외)는 워커가 TrimBox/BleedBox 검증을 건너뛰고 결과 `metadata.cropMarkSkipReason:'HARDCOVER_WRAP'` 만 남깁니다. 싸바리 전개 인쇄물은 사방 감싸기 여분이 있어 재단 기하 개념이 없고 편집기도 TrimBox 를 넣지 않으므로, 그 표지마다 나오던 비차단 `TRIMBOX_MISSING` 이 사라집니다. 전개 규격 판정(`SPINE_SIZE_MISMATCH`)은 종전 그대로이고 무선 표지·내지·고객 업로드 PDF 의 재단 기하 검증도 바뀌지 않습니다. 호스트 변경 사항 없음.

- **색 처리 CMYK 세트의 완료 검증 잡 (2026-11-21, CONTRACT v1.33 — **2026-11-22 12:21 KST 운영 적용**)**: 템플릿셋 색 처리가 `cmyk` 인 세트는 편집 완료 때 서버가 편집기 PDF 를 CMYK 로 변환한 파일(metadata `generatedBy:'worker-cmyk'`)을 검증합니다. 이 잡에는 서버가 `orderOptions.expectedColorMode:'cmyk'`(서버 전유 — 호출자 값은 버림)와 `source:'editor'` 를 싣고, 워커는 `CMYK_STRUCTURE_DETECTED` 경고를 내지 않으며 결과 `metadata.colorMode` 는 `CMYK` 입니다. 직접 검증(`validate/external`)에는 영향이 없습니다.

### 5.4 유형별 온보딩 체크리스트

**공통 (전 유형)**
- [ ] Storige 운영자가 `POST /api/sites` 로 Site 생성 + 키 발급 (보안 채널 전달)
- [ ] 파트너 전용 키 사용 (키 공유 금지)
- [ ] 회원번호: 파트너 자체 정수 시퀀스 (외부 UUID → 정수 1:1, 해시변환 금지)

**유형 1 추가**
- [ ] presigned 직결 시 R2 CORS origin + `ExposeHeaders: ETag` 등록 (오너 작업)
- [ ] `validate/external` `fileType`(enum) + `orderOptions` 전체 전달
- [ ] 검증 PDF가 2 GB 초과(현재 상한 — §1.4) 시 운영팀에 상한 상향 사전 요청
- [ ] 보존정책(`expiry/external` / `DELETE external`) 설계

**유형 2 추가**
- [ ] `allowedOrigins` 수정 = `PUT /api/sites/:id` (CORS)
- [ ] 임베드 도메인 `frameAncestors` 등록 = `PUT /api/sites/:id` (CSP frame-ancestors — 편집기 재배포 불필요, 반영 최대 약 2분)
- [ ] `uploadCallbackUrl` 수정 = `PUT /api/sites/:id` (웹훅 SSRF allowlist)
- [ ] `/embed` 라우트 + `parentOrigin` 사용
- [ ] (상품 프로파일 세트 사용 시) 템플릿셋 `productProfile`·`editor.complete.product` 는 선택 키로 처리, 캘린더 세트는 프로파일 캔버스 수(26 또는 14)의 단일 PDF, 양면 세트만 `duplex-split` 분리 산출(`synthesis.*` 수신) 설계 (3.1·3.4)
- [ ] (2026-10-21 운영 반영) 서버 간 런처 경로를 택하면 `Idempotency-Key`·`revision` 대조·서명 URL 미저장 규칙 적용 (3.7)

**유형 3 추가 (미구현)**
- [ ] 4.2 갭 표의 항목(웹훅 HMAC, compose-mixed 무인증 보강, Shopify Site, frame-ancestors, 외부 어댑터) 충족 확인

### 5.5 FAQ · 트러블슈팅

**Q. 업로드 시 `413` 또는 "Unexpected token R" 에러가 납니다.**
호스트 프록시(예: Vercel 4.5 MB) 또는 서버 경유 `multer`(100 MB) 한계입니다. 대용량은 **presigned 직결**(`presigned-upload-public` → R2 PUT → `:id/complete`)을 사용하세요. API를 경유하지 않으므로 프록시 한계를 우회합니다.

**Q. 멀티파트 `complete` 가 실패합니다.**
R2 CORS에 `ExposeHeaders: [ETag]` 가 없으면 브라우저가 파트 ETag를 못 읽어 실패합니다. R2 CORS에 파트너 origin + `ExposeHeaders: ETag` 등록이 필요합니다 (Storige 오너 작업). 실패 시 `/multipart/abort` 호출.

**Q. 브라우저 요청이 CORS로 차단됩니다.**
CORS는 (a) Origin 없음→무조건 허용 (b) env 정적 (c) `*.vercel.app`/`*.papascompany.co.kr` (d) DB `allowedOrigins` 합집합(60s 캐시) 순으로 결정됩니다. 프로덕션 도메인 허용은 `PUT /api/sites/:id` (DB만 변경, 재배포 불필요). **iframe 임베드 CSP frame-ancestors도 같은 `PUT /api/sites/:id` 의 `frameAncestors` 등록으로 반영**됩니다(정적 baseline + 등록분 합성, 반영 최대 약 2분 — 서버·편집기 캐시 각 60초가 직렬로 겹침, 1.5 참조). CORS 와 frame-ancestors 는 별개 필드이므로 임베드 파트너는 **둘 다** 등록해야 합니다.

**Q. iframe에서 postMessage가 안 옵니다.**
`parentOrigin` 파라미터가 없으면 정식 postMessage가 전면 비활성됩니다(레거시 storige:* 만 와일드카드로 폴백). 또한 루트 `/` 는 레거시 라우트로 완료 메시지를 발신하지 않습니다 — 반드시 `/embed` 를 사용하세요.

**Q. editor/worker 키를 분리해야 하나요?**
현재 두 코드는 생성 시 동일 값으로 발급됩니다(worker 코드 미지정 시 editor 코드 복사). 단일 키를 전권 키로 취급하고 비밀유지하세요. `regenerate` 로 독립 회전되면 값이 달라질 수 있습니다.

**Q. 1~2 GB 파일을 올릴 수 있나요?**
네. presigned 업로드는 2 GB까지 허용하고, **워커 PDF 검증 상한도 현재 2 GB** 입니다 — 두 상한이 같으므로 업로드에 성공한 파일이 크기 때문에 검증에서 막히지 않습니다(§1.4 표). 단 **v1 직접 업로드(멀티파트)는 100 MB** 이므로, 그보다 큰 파일은 presigned 로 올린 뒤 `fileId` 로 참조하세요(1.7). 검증 상한 초과 시 즉시 `FAILED`('N MB를 초과합니다')이며, 2 GB 를 넘는 파일이 필요하면 온보딩 시 협의하세요.

**Q. 페이지수가 제본 배수에 안 맞아 검증이 `FIXABLE` 로 떨어집니다.**
`orderOptions.pageMultiple` 을 전송하면 워커가 그 배수로 페이지수를 검증합니다. 배수 위반 시 `ErrorCode.PAGE_COUNT_INVALID`(autoFixable, `fixMethod='addBlankPages'`, `details.expected`=올림된 목표 페이지수)로 `FIXABLE` 판정됩니다. 보정하려면 `POST /api/worker-jobs/fix-pagecount/external {fileId, targetMultiple}`(비동기 — jobId 반환) 후 `GET /api/worker-jobs/external/:id` 폴링으로 `outputFileId`(빈 페이지 추가된 새 fileId, 원본 보존)를 받아 주문에 사용하세요. `pageMultiple`/`pageCountMax`/`pageCountMin` 을 셋 다 미전송하면 기존 binding 폴백으로 동작합니다(비파괴). 상세는 2.4·2.6 참조. (fix-pagecount 는 2026-06-25 배포 완료·LIVE)

**Q. `binding` 에 어떤 값을 보내야 하나요?**
책등 계산과 합성기는 canonical code 4종(`perfect`/`saddle`/`spiral`/`hardcover`)만 인지합니다. 자체 제본 라벨(무선날개·계단식중철 등)을 이 4종으로 매핑해 전송하세요. 페이지 규칙(배수/상한/하한)은 binding 문자열이 아니라 `pageMultiple` 등 값으로 구분하므로, 라벨 세분화는 파트너 주문기록에 유지하면 됩니다. bookmoa 매핑 예시는 2.5 참조.

**Q. shop-session에서 회원번호 관련 에러가 납니다.**
`memberSeqno` 는 0 이상 정수 필수 필드(`@IsInt() @Min(0)`)라 **누락·음수·소수·비숫자는 일반 검증 `400`**(코드명 `MEMBER_REQUIRED` 아님)이 납니다. `memberSeqno=0`(비회원 방문자)은 검증을 통과해 `sub='0'` 세션을 발급합니다(거부 안 함). `MEMBER_REQUIRED` 는 shop-session 이 아니라 `POST /api/edit-sessions`(세션 생성) 단계에서 토큰의 회원 번호가 1 이상 정수가 아닐 때(0 포함) 발생합니다(세션은 토큰의 회원 번호로 만들어지고 본문 `memberSeqno` 는 쓰지 않습니다). 파트너 자체 정수 회원번호(0/음수 아님)를 채우세요.

**Q. 게스트가 편집완료했는데 PDF가 없습니다.**
회원 식별 없는 토큰(예: `memberSeqno=0`)은 게스트 세션으로 폴백되어, 편집완료 시 PDF 없이 `editor.complete{needsAuth:true}` → `editor.needAuth` 순으로 발신합니다(순서 주의 — 3.2). 호스트가 로그인 유도 후 게스트→회원 세션 마이그레이션을 처리해야 합니다 (절차는 3.3). 편집기의 「편집완료」 버튼으로 완료한 경우 편집기 안에는 '작업이 저장되었습니다. 로그인하면 이어서 주문할 수 있어요.' 안내가 표시됩니다(2026-10-03, 호스트로 가는 이벤트는 같습니다).

---

*본 가이드는 추출된 사실(코드 대조)에 근거하며, 불확실 항목은 `TBD` 또는 `미구현(제안)` 으로 표기했습니다. 추가 엔드포인트/파라미터가 필요하면 Storige 팀에 문의하세요.*
