/**
 * 기능 플래그 기동 스냅샷.
 *
 * 부팅 시 각 플래그의 **유효 불리언**을 한 줄 로그로 남긴다. 값은 소비 코드와 같은 소스·같은
 * 술어로 얻는다(원값을 다시 해석하지 않도록, 가능하면 소비 서비스의 getter 를 쓴다):
 *  - CUTOUT_ENABLED: worker-jobs.controller 와 같은 isFlagOn 술어. 컨트롤러는 요청 시점마다
 *    평가하므로 기동 스냅샷은 그 시점의 표본이다(env 는 런타임에 바뀌지 않음).
 *  - QUEUE_MONITOR_ENABLED: QueueMonitorService.isEnabled().
 *  - FILE_ORPHAN_ENABLED / FILE_ORPHAN_DRY_RUN: FileOrphanService.getEnvFlags() — **env 계층 값**.
 *    최종 유효값은 sweep 시점에 관리자 보존정책과 합쳐진다(enabled = env AND admin,
 *    dryRun = env OR admin).
 *  - FILE_RETENTION_ENABLED / FILE_RETENTION_DRY_RUN: storage-config.service 의 env 폴백 식과
 *    같은 식. 관리자 설정 행에 값이 있으면 그 값이 우선하므로 이 스냅샷은 env 계층 값이다.
 *    보존정책이 실제로 쓰는 값은 별도 줄(formatEffectiveRetentionLine,
 *    `[FLAGS] api retention-effective ...`)로 남긴다 — 삭제 모드 확인은 그 줄로 한다.
 *  - THUMBNAIL_CLEANUP_DRY_RUN: thumbnail-cleanup.service 생성자와 같은 식.
 *  - SPREAD_SNAPSHOT_HARD_FAIL: edit-sessions.service 의 호출 시점 식과 같은 식.
 *  - JOB_LINK_STRICT / JOB_FILE_SITE_STRICT: worker-jobs.controller 와 같은 isFlagOn 술어.
 *    CUTOUT_ENABLED 처럼 컨트롤러가 요청 시점마다 평가하므로 기동 스냅샷은 그 시점의 표본이다.
 *  - SESSION_JOB_OUTPUT_LOOKUP: edit-sessions.service 가 호출 시점에 쓰는 isSessionJobOutputLookupOn 과
 *    같은 소스(process.env)·같은 술어(isFlagOn).
 *  - EDITOR_CONTENT_PAGE_RULES: edit-sessions.service 가 호출 시점에 쓰는 isEditorContentPageRulesOn 과
 *    같은 소스(process.env)·같은 술어(isEditorContentPageRulesOnRaw — 미설정 ON, 'off' 만 OFF).
 *  - EDITOR_SPREAD_VALIDATION_MAPPING: edit-sessions.service 가 호출 시점에 쓰는
 *    isEditorSpreadValidationMappingOn 과 같은 소스(process.env)·같은 술어(정확히 'off' 만 OFF).
 *  - PARTNER_JOB_VIEW: worker-jobs.controller 와 같은 소스(ConfigService)·같은 술어(isPartnerJobViewOn).
 *    컨트롤러가 요청 시점마다 평가하므로 기동 스냅샷은 그 시점의 표본이다.
 *  - VALIDATION_BLEED_FROM_TEMPLATE_SET: edit-sessions.service 의 resolveDefaultBleedMm 이 호출 시점에 쓰는
 *    isValidationBleedFromTemplateSetOn 과 같은 소스(process.env)·같은 술어(정확히 'off' 만 OFF).
 *
 * 파싱 규칙은 플래그마다 다르다(통일하지 않음 — 동작 변경이므로 테스트로 현행을 고정).
 * 스냅샷 입력은 collectApiFeatureFlagInputs 한 곳에서 모은다(main.ts·compose 정합 spec 공용).
 *
 * 플래그 추가 방법: API_FEATURE_FLAG_KEYS 에 키 1개, 입력 필드 1개, collect 에 1줄, build 에 1줄,
 * docker-compose.yml api environment 에 `KEY=${KEY:-<코드 기본값과 같은 리터럴>}` 매핑 1줄
 * (compose-env-parity.spec 이 매핑·기본값 일치를 강제). 스냅샷 타입이 키 배열에서 파생되므로
 * 한쪽만 추가하면 컴파일 오류가 난다. 배포할 때 운영 `.env` 의 기대값 프로필(FLAGS_EXPECTED_API)에도
 * 키를 더한다 — 빠지면 기동 시 `[FLAGS-CHECK] api mismatch … (unlisted)` 가 남는다.
 */

/**
 * CUTOUT_ENABLED 진리값 술어 — worker(apps/worker/src/config/feature-flags.ts isFlagOn)와
 * **같은 술어**. 앞뒤 공백 제거 + 대소문자 무시, 'true' 또는 '1' 이면 ON.
 */
export function isFlagOn(raw: unknown): boolean {
  const v = String(raw ?? '').trim().toLowerCase();
  return v === 'true' || v === '1';
}

export const API_FEATURE_FLAG_KEYS = [
  'CUTOUT_ENABLED',
  'QUEUE_MONITOR_ENABLED',
  'FILE_ORPHAN_ENABLED',
  'FILE_ORPHAN_DRY_RUN',
  'FILE_RETENTION_ENABLED',
  'FILE_RETENTION_DRY_RUN',
  'THUMBNAIL_CLEANUP_DRY_RUN',
  'SPREAD_SNAPSHOT_HARD_FAIL',
  'JOB_LINK_STRICT',
  'JOB_FILE_SITE_STRICT',
  'SESSION_JOB_OUTPUT_LOOKUP',
  'EDITOR_CONTENT_PAGE_RULES',
  'EDITOR_SPREAD_VALIDATION_MAPPING',
  'PARTNER_JOB_VIEW',
  // 2026-10-17(낱장 분류 검증) 킬스위치 — 줄 끝에 붙는다(운영 FLAGS_EXPECTED_API 프로필에도 추가).
  'EDITOR_SHEET_VALIDATION_RULES',
  // 2026-10-18(1-call 런처 /api/v1/sessions/*) 킬스위치 — 줄 끝에 붙는다(운영 FLAGS_EXPECTED_API 프로필에도 추가).
  'PARTNER_SESSION_LAUNCH_ENABLED',
  // 2026-10-18(sheet-map 출력) 킬스위치 — 줄 끝에 붙는다(운영 FLAGS_EXPECTED_API 프로필에도 추가).
  'SHEET_MAP_OUTPUT_ENABLED',
  // 2026-10-25(완료 검증 기본 도련 = 재단선 세트 도련) 킬스위치 — 줄 끝에 붙는다(운영 FLAGS_EXPECTED_API 프로필에도 추가).
  'VALIDATION_BLEED_FROM_TEMPLATE_SET',
  // 2026-11-21(색 처리 cmyk 세트 완료 시 CMYK 변환) — 기본 OFF. 줄 끝에 붙는다(운영 FLAGS_EXPECTED_API 프로필에도 추가).
  'COMPLETE_CMYK_CONVERT',
  // 2026-11-28(사진인화 인화형 사진별 JPEG 출력, 계약 v1.36) 킬스위치 — 기본 ON. 줄 끝에 붙는다(운영 FLAGS_EXPECTED_API 프로필에도 추가).
  'PHOTO_JPEG_OUTPUT_ENABLED',
  // 2026-12-19(파트너 세션 즉시 파기 /api/v1/sessions/:id/purge) — 기본 OFF. 줄 끝에 붙는다(운영 FLAGS_EXPECTED_API 프로필에도 추가).
  'PARTNER_SESSION_PURGE_ENABLED',
] as const;

export type ApiFeatureFlagKey = (typeof API_FEATURE_FLAG_KEYS)[number];
export type ApiFeatureFlagSnapshot = Readonly<Record<ApiFeatureFlagKey, boolean>>;

export interface ApiFeatureFlagInputs {
  /** configService.get('CUTOUT_ENABLED') 원값 — 컨트롤러와 동일 소스 */
  cutoutRaw: unknown;
  /** QueueMonitorService.isEnabled() */
  queueMonitorEnabled: boolean;
  /** FileOrphanService.getEnvFlags() — env 계층만 */
  fileOrphan: { enabled: boolean; dryRun: boolean };
  /** configService.get('FILE_RETENTION_ENABLED', 'true') — storage-config.service 와 동일 호출 */
  fileRetentionEnabledRaw: unknown;
  /** configService.get('FILE_RETENTION_DRY_RUN', '0') — storage-config.service 와 동일 호출 */
  fileRetentionDryRunRaw: unknown;
  /** configService.get('THUMBNAIL_CLEANUP_DRY_RUN') — thumbnail-cleanup.service 와 동일 호출 */
  thumbnailCleanupDryRunRaw: unknown;
  /** process.env.SPREAD_SNAPSHOT_HARD_FAIL — edit-sessions.service 와 동일 소스 */
  spreadSnapshotHardFailRaw: unknown;
  /** configService.get('JOB_LINK_STRICT') 원값 — worker-jobs.controller 와 같은 소스·같은 술어 */
  jobLinkStrictRaw: unknown;
  /** configService.get('JOB_FILE_SITE_STRICT') 원값 — worker-jobs.controller 와 같은 소스·같은 술어 */
  jobFileSiteStrictRaw: unknown;
  /** process.env.SESSION_JOB_OUTPUT_LOOKUP — edit-sessions.service 와 같은 소스·같은 술어 */
  sessionJobOutputLookupRaw: unknown;
  /** process.env.EDITOR_CONTENT_PAGE_RULES — edit-sessions.service 와 같은 소스·같은 술어 */
  editorContentPageRulesRaw: unknown;
  /** process.env.EDITOR_SPREAD_VALIDATION_MAPPING — edit-sessions.service 와 같은 소스·같은 술어 */
  editorSpreadValidationMappingRaw: unknown;
  /** configService.get('PARTNER_JOB_VIEW') 원값 — worker-jobs.controller 와 같은 소스·같은 술어 */
  partnerJobViewRaw: unknown;
  /** process.env.EDITOR_SHEET_VALIDATION_RULES — edit-sessions.service 와 같은 소스·같은 술어(2026-10-17) */
  editorSheetValidationRulesRaw: unknown;
  /** process.env.PARTNER_SESSION_LAUNCH_ENABLED — partner-sessions.service 와 같은 소스·같은 술어(2026-10-18) */
  partnerSessionLaunchEnabledRaw: unknown;
  /** process.env.SHEET_MAP_OUTPUT_ENABLED — edit-sessions.service 와 같은 소스·같은 술어(2026-10-18) */
  sheetMapOutputEnabledRaw: unknown;
  /** process.env.VALIDATION_BLEED_FROM_TEMPLATE_SET — edit-sessions.service 와 같은 소스·같은 술어(2026-10-25) */
  validationBleedFromTemplateSetRaw: unknown;
  /** process.env.COMPLETE_CMYK_CONVERT — edit-sessions.service 와 같은 소스·같은 술어(isFlagOn, 2026-11-21) */
  completeCmykConvertRaw: unknown;
  /** process.env.PHOTO_JPEG_OUTPUT_ENABLED — edit-sessions.service 와 같은 소스·같은 술어(2026-11-28) */
  photoJpegOutputEnabledRaw: unknown;
  /** process.env.PARTNER_SESSION_PURGE_ENABLED — partner-session-purge.service 와 같은 소스·같은 술어(isFlagOn, 2026-12-19) */
  partnerSessionPurgeEnabledRaw: unknown;
}

export function buildApiFeatureFlagSnapshot(i: ApiFeatureFlagInputs): ApiFeatureFlagSnapshot {
  return {
    CUTOUT_ENABLED: isFlagOn(i.cutoutRaw),
    QUEUE_MONITOR_ENABLED: i.queueMonitorEnabled === true,
    FILE_ORPHAN_ENABLED: i.fileOrphan.enabled === true,
    FILE_ORPHAN_DRY_RUN: i.fileOrphan.dryRun === true,
    // storage-config.service: `env('FILE_RETENTION_ENABLED', 'true') !== 'false'`
    FILE_RETENTION_ENABLED: i.fileRetentionEnabledRaw !== 'false',
    // storage-config.service: `env('FILE_RETENTION_DRY_RUN', '0') === '1'`
    FILE_RETENTION_DRY_RUN: i.fileRetentionDryRunRaw === '1',
    // thumbnail-cleanup.service: `configService.get('THUMBNAIL_CLEANUP_DRY_RUN') === '1'`
    THUMBNAIL_CLEANUP_DRY_RUN: i.thumbnailCleanupDryRunRaw === '1',
    // edit-sessions.service: isSpreadSnapshotHardFail() = isSpreadSnapshotHardFailRaw(process.env.SPREAD_SNAPSHOT_HARD_FAIL)
    SPREAD_SNAPSHOT_HARD_FAIL: isSpreadSnapshotHardFailRaw(i.spreadSnapshotHardFailRaw),
    // worker-jobs.controller strictFlag: isFlagOn(configService.get(key))
    JOB_LINK_STRICT: isFlagOn(i.jobLinkStrictRaw),
    JOB_FILE_SITE_STRICT: isFlagOn(i.jobFileSiteStrictRaw),
    // edit-sessions.service: isSessionJobOutputLookupOn() = isFlagOn(process.env.SESSION_JOB_OUTPUT_LOOKUP)
    SESSION_JOB_OUTPUT_LOOKUP: isFlagOn(i.sessionJobOutputLookupRaw),
    // edit-sessions.service: isEditorContentPageRulesOn() = isEditorContentPageRulesOnRaw(process.env.EDITOR_CONTENT_PAGE_RULES)
    EDITOR_CONTENT_PAGE_RULES: isEditorContentPageRulesOnRaw(i.editorContentPageRulesRaw),
    // edit-sessions.service: isEditorSpreadValidationMappingOn() = isEditorSpreadValidationMappingOnRaw(process.env.EDITOR_SPREAD_VALIDATION_MAPPING)
    EDITOR_SPREAD_VALIDATION_MAPPING: isEditorSpreadValidationMappingOnRaw(
      i.editorSpreadValidationMappingRaw,
    ),
    // edit-sessions.service: isEditorSheetValidationRulesOn() = isEditorSheetValidationRulesOnRaw(process.env.EDITOR_SHEET_VALIDATION_RULES)
    EDITOR_SHEET_VALIDATION_RULES: isEditorSheetValidationRulesOnRaw(i.editorSheetValidationRulesRaw),
    // partner-sessions.service: isPartnerSessionLaunchEnabled() = isPartnerSessionLaunchEnabledRaw(process.env.PARTNER_SESSION_LAUNCH_ENABLED)
    PARTNER_SESSION_LAUNCH_ENABLED: isPartnerSessionLaunchEnabledRaw(i.partnerSessionLaunchEnabledRaw),
    // edit-sessions.service: isSheetMapOutputEnabled() = isSheetMapOutputEnabledRaw(process.env.SHEET_MAP_OUTPUT_ENABLED)
    SHEET_MAP_OUTPUT_ENABLED: isSheetMapOutputEnabledRaw(i.sheetMapOutputEnabledRaw),
    // edit-sessions.service: isValidationBleedFromTemplateSetOn() = isValidationBleedFromTemplateSetOnRaw(process.env.VALIDATION_BLEED_FROM_TEMPLATE_SET)
    VALIDATION_BLEED_FROM_TEMPLATE_SET: isValidationBleedFromTemplateSetOnRaw(
      i.validationBleedFromTemplateSetRaw,
    ),
    // edit-sessions.service: isCompleteCmykConvertOn() = isFlagOn(process.env.COMPLETE_CMYK_CONVERT)
    COMPLETE_CMYK_CONVERT: isFlagOn(i.completeCmykConvertRaw),
    // edit-sessions.service: isPhotoJpegOutputEnabled() = isPhotoJpegOutputEnabledRaw(process.env.PHOTO_JPEG_OUTPUT_ENABLED)
    PHOTO_JPEG_OUTPUT_ENABLED: isPhotoJpegOutputEnabledRaw(i.photoJpegOutputEnabledRaw),
    // partner-session-purge.service: isPartnerSessionPurgeEnabled() = isFlagOn(process.env.PARTNER_SESSION_PURGE_ENABLED)
    PARTNER_SESSION_PURGE_ENABLED: isFlagOn(i.partnerSessionPurgeEnabledRaw),
    // worker-jobs.controller partnerView: isPartnerJobViewOn(configService.get('PARTNER_JOB_VIEW'))
    PARTNER_JOB_VIEW: isPartnerJobViewOn(i.partnerJobViewRaw),
  };
}

/** ConfigService.get 과 같은 모양(기본값 인자 선택). */
export type ApiConfigGetter = (key: string, defaultValue?: string) => string | undefined;

/** 스냅샷 입력 중 서비스 인스턴스에서 읽는 값의 출처. */
export interface ApiFeatureFlagSources {
  queueMonitor: { isEnabled(): boolean };
  fileOrphan: { getEnvFlags(): { enabled: boolean; dryRun: boolean } };
}

/**
 * 스냅샷 입력 수집 — main.ts 와 compose 정합 spec 이 같은 경로를 쓴다.
 * 소비 코드와 같은 소스(ConfigService 또는 process.env)·같은 기본값 인자로 읽는다.
 */
export function collectApiFeatureFlagInputs(
  get: ApiConfigGetter,
  src: ApiFeatureFlagSources,
  env: NodeJS.ProcessEnv = process.env,
): ApiFeatureFlagInputs {
  return {
    cutoutRaw: get('CUTOUT_ENABLED'),
    queueMonitorEnabled: src.queueMonitor.isEnabled(),
    fileOrphan: src.fileOrphan.getEnvFlags(),
    fileRetentionEnabledRaw: get('FILE_RETENTION_ENABLED', 'true'),
    fileRetentionDryRunRaw: get('FILE_RETENTION_DRY_RUN', '0'),
    thumbnailCleanupDryRunRaw: get('THUMBNAIL_CLEANUP_DRY_RUN'),
    spreadSnapshotHardFailRaw: env.SPREAD_SNAPSHOT_HARD_FAIL,
    jobLinkStrictRaw: get('JOB_LINK_STRICT'),
    jobFileSiteStrictRaw: get('JOB_FILE_SITE_STRICT'),
    sessionJobOutputLookupRaw: env.SESSION_JOB_OUTPUT_LOOKUP,
    editorContentPageRulesRaw: env.EDITOR_CONTENT_PAGE_RULES,
    editorSpreadValidationMappingRaw: env.EDITOR_SPREAD_VALIDATION_MAPPING,
    partnerJobViewRaw: get('PARTNER_JOB_VIEW'),
    editorSheetValidationRulesRaw: env.EDITOR_SHEET_VALIDATION_RULES,
    partnerSessionLaunchEnabledRaw: env.PARTNER_SESSION_LAUNCH_ENABLED,
    sheetMapOutputEnabledRaw: env.SHEET_MAP_OUTPUT_ENABLED,
    validationBleedFromTemplateSetRaw: env.VALIDATION_BLEED_FROM_TEMPLATE_SET,
    completeCmykConvertRaw: env.COMPLETE_CMYK_CONVERT,
    photoJpegOutputEnabledRaw: env.PHOTO_JPEG_OUTPUT_ENABLED,
    partnerSessionPurgeEnabledRaw: env.PARTNER_SESSION_PURGE_ENABLED,
  };
}

/**
 * PARTNER_JOB_VIEW 진리값 술어 — 기본 false. isFlagOn 과 같다('true'·'1', 앞뒤 공백 제거·대소문자 무시).
 * 켜지면 파트너 잡 라우트(조회·생성) 응답이 정해진 키만 싣는 형태가 된다(worker-jobs/partner-job-view.ts).
 * 컨트롤러와 [FLAGS] 스냅샷이 이 함수를 같이 쓴다.
 */
export function isPartnerJobViewOn(raw: unknown): boolean {
  return isFlagOn(raw);
}

/**
 * 외부 세션 조회(GET /edit-sessions/external)·EDITOR_SESSION 승격이 세션에 연결된 최신 합성 잡 산출물을
 * 쓰는가. 기본 false(편집기 원본 파일). 호출 시점마다 env 를 읽는다. 규칙 (A).
 */
export function isSessionJobOutputLookupOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return isFlagOn(env.SESSION_JOB_OUTPUT_LOOKUP);
}

/** SPREAD_SNAPSHOT_HARD_FAIL 진리값 술어 — 규칙 (C): 정확히 'true'(대소문자 구분)일 때만 HARD. */
export function isSpreadSnapshotHardFailRaw(raw: unknown): boolean {
  return raw === 'true';
}

/** 스프레드 스냅샷 HARD 차단 여부. 호출 시점마다 env 를 읽는다. */
export function isSpreadSnapshotHardFail(env: NodeJS.ProcessEnv = process.env): boolean {
  return isSpreadSnapshotHardFailRaw(env.SPREAD_SNAPSHOT_HARD_FAIL);
}

/**
 * EDITOR_SPREAD_VALIDATION_MAPPING 진리값 술어 — 규칙 (C): 정확히 'off' 일 때만 해제.
 * 앞뒤 공백 제거·소문자 변환을 하지 않는다(EDITOR_CONTENT_PAGE_RULES 와 다름 — 통일하지 않음).
 */
export function isEditorSpreadValidationMappingOnRaw(raw: unknown): boolean {
  return raw !== 'off';
}

/**
 * 편집기 스프레드 책 세션의 검증 잡에 주문 제본·내지 쪽수·표지 책등 기하를 연결하는가.
 * 기본 true. 호출 시점마다 env 를 읽는다.
 */
export function isEditorSpreadValidationMappingOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return isEditorSpreadValidationMappingOnRaw(env.EDITOR_SPREAD_VALIDATION_MAPPING);
}

/**
 * EDITOR_CONTENT_PAGE_RULES 진리값 술어(편집기 쪽 단위 주입 킬스위치) — 기본 ON. 앞뒤 공백 제거 + 대소문자 무시,
 * 'off' 일 때만 OFF(미설정·빈 문자열·그 밖의 값은 ON).
 */
export function isEditorContentPageRulesOnRaw(raw: unknown): boolean {
  return String(raw ?? '').trim().toLowerCase() !== 'off';
}

/**
 * 편집 완료 content 검증 잡에 편집기 실효 쪽 단위(pageMultiple·중철 pageCountMax)를 싣는가.
 * 기본 true. 호출 시점마다 env 를 읽는다(롤백 = env 'off' + 재시작).
 */
export function isEditorContentPageRulesOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return isEditorContentPageRulesOnRaw(env.EDITOR_CONTENT_PAGE_RULES);
}

/**
 * EDITOR_SHEET_VALIDATION_RULES 진리값 술어(2026-10-17(낱장 분류 검증) 킬스위치) — 기본 ON.
 * EDITOR_CONTENT_PAGE_RULES 와 같은 해석(앞뒤 공백 제거 + 대소문자 무시, 'off' 일 때만 OFF).
 */
export function isEditorSheetValidationRulesOnRaw(raw: unknown): boolean {
  return String(raw ?? '').trim().toLowerCase() !== 'off';
}

/**
 * 편집 완료 낱장(single 세트, spine/wing/spread 없음) 세션의 검증 잡에 productKind='sheet'(+pageStep)을
 * 싣는가(2026-10-17(낱장 분류 검증)). 기본 true. 호출 시점마다 env 를 읽는다.
 * off 는 상품 프로파일 NULL 세트에만 적용된다 — 프로파일 세트(캘린더·사진인화)는 off 여도
 * 규칙을 유지한다(edit-sessions.service createValidationJobs 의 profileRulesOn 게이트).
 * 롤백 = .env 에 EDITOR_SHEET_VALIDATION_RULES=off → api 재생성 → nginx 재시작. [FLAGS] api 줄 끝 키로 확인한다
 * (API_FEATURE_FLAG_KEYS 등록 + docker-compose api environment 매핑, 2026-10-17).
 */
export function isEditorSheetValidationRulesOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return isEditorSheetValidationRulesOnRaw(env.EDITOR_SHEET_VALIDATION_RULES);
}

/**
 * PARTNER_SESSION_LAUNCH_ENABLED 진리값 술어(1-call 런처 킬스위치) — 기본 ON.
 * EDITOR_SHEET_VALIDATION_RULES 와 같은 해석(앞뒤 공백 제거 + 대소문자 무시, 'off' 일 때만 OFF).
 */
export function isPartnerSessionLaunchEnabledRaw(raw: unknown): boolean {
  return String(raw ?? '').trim().toLowerCase() !== 'off';
}

/**
 * 파트너 v1 세션 런처 3라우트(POST /api/v1/sessions/launch · GET :id/deliverables · POST :id/synthesize)를
 * 받는가. 기본 true. 호출 시점마다 env 를 읽는다. off 면 세 라우트가 503 ERR_SERVICE_UNAVAILABLE.
 * 롤백 = .env 에 PARTNER_SESSION_LAUNCH_ENABLED=off → api 재생성 → nginx 재시작. [FLAGS] api 줄 끝 키로 확인한다.
 */
export function isPartnerSessionLaunchEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return isPartnerSessionLaunchEnabledRaw(env.PARTNER_SESSION_LAUNCH_ENABLED);
}

/**
 * SHEET_MAP_OUTPUT_ENABLED 진리값 술어(sheet-map 출력 킬스위치) — 기본 ON.
 * PARTNER_SESSION_LAUNCH_ENABLED 와 같은 해석(앞뒤 공백 제거 + 대소문자 무시, 'off' 일 때만 OFF).
 */
export function isSheetMapOutputEnabledRaw(raw: unknown): boolean {
  return String(raw ?? '').trim().toLowerCase() !== 'off';
}

/**
 * 편집 완료 시 프로파일 `output.mode='sheet-map'` 세션에 워커 sheet-map 잡을 발행하는가. 기본 true.
 * 호출 시점마다 env 를 읽는다. off 면 프로파일을 보지 않고 종전 pdfOutputMode(duplex-split 등) 경로로 떨어진다.
 * 파트너 v1 synthesize 의 sheet-map 재합성 게이트도 같은 플래그를 본다.
 * 롤백 = .env 에 SHEET_MAP_OUTPUT_ENABLED=off → api 재생성 → nginx 재시작. [FLAGS] api 줄 끝 키로 확인한다.
 */
export function isSheetMapOutputEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return isSheetMapOutputEnabledRaw(env.SHEET_MAP_OUTPUT_ENABLED);
}

/**
 * VALIDATION_BLEED_FROM_TEMPLATE_SET 진리값 술어(2026-10-25 킬스위치) — 기본 ON.
 * EDITOR_SPREAD_VALIDATION_MAPPING 과 같은 해석: 정확히 'off'(대소문자 구분, 앞뒤 공백 없음)일 때만 OFF.
 */
export function isValidationBleedFromTemplateSetOnRaw(raw: unknown): boolean {
  return raw !== 'off';
}

/**
 * 편집 완료 검증 잡 orderOptions.bleed 기본값(세션 metadata.bleed 가 없을 때)에 재단선 세트(cropMarkEnabled true,
 * bleedMm > 0)의 세트 bleedMm 을 쓰는가. 기본 true. off 면 재단선 세트는 종전 기본 3. 호출 시점마다 env 를 읽는다.
 * 롤백 = .env 에 VALIDATION_BLEED_FROM_TEMPLATE_SET=off → api 재생성 → nginx 재시작. [FLAGS] api 줄 끝 키로 확인한다.
 */
export function isValidationBleedFromTemplateSetOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return isValidationBleedFromTemplateSetOnRaw(env.VALIDATION_BLEED_FROM_TEMPLATE_SET);
}

/** 한 줄, `KEY=true|false` 토큰만. 값은 boolean 으로 강제(env 원문 출력 불가). */
export function formatFeatureFlagSnapshot(service: 'api', snap: ApiFeatureFlagSnapshot): string {
  return (
    `[FLAGS] ${service} ` +
    API_FEATURE_FLAG_KEYS.map((k) => `${k}=${snap[k] === true}`).join(' ')
  );
}

/** StorageConfigService.getEffectiveConfig().retention 의 불리언 두 개 */
export interface EffectiveRetentionFlags {
  enabled: boolean;
  dryRun: boolean;
}

/**
 * 보존정책 실효값 한 줄. 관리자 저장소 설정(storage_settings 행)이 env 보다 우선하므로
 * 스냅샷 줄의 FILE_RETENTION_* 와 다를 수 있다. file-retention 이 실제로 쓰는 값은 이 줄이다.
 * 기동 시점 표본이며, 관리자 화면에서 저장하면 런타임에 바뀐다. 값은 boolean 으로 강제.
 */
export function formatEffectiveRetentionLine(service: 'api', r: EffectiveRetentionFlags): string {
  return (
    `[FLAGS] ${service} retention-effective ` +
    `FILE_RETENTION_ENABLED=${r.enabled === true} FILE_RETENTION_DRY_RUN=${r.dryRun === true}`
  );
}

/**
 * 기대값 프로필 대조(FLAGS_EXPECTED, compose 매핑 `FLAGS_EXPECTED=${FLAGS_EXPECTED_API:-}`).
 *
 * 프로필은 [FLAGS] 줄과 같은 `KEY=true|false` 토큰을 공백 또는 쉼표로 나열한 문자열이다.
 * production 에서만 대조하고, 결과는 `[FLAGS-CHECK]` 한 줄로 남긴다(부팅은 막지 않는다).
 *  - 프로필이 비어 있으면 missing
 *  - KEYS 의 유효값이 프로필과 다르거나 프로필에 없으면 mismatch(키·유효값·기대값 또는 unlisted)
 *  - KEYS 밖 키·형식 오류 토큰·중복 키는 invalid(개수와 키 형식에 맞는 이름만 — 토큰 원문은 남기지 않는다)
 * 접두어가 `[FLAGS-CHECK]` 라 `\[FLAGS\]` 정규식에 걸리지 않는다(기존 [FLAGS] 줄 확인 방식 불변).
 */
export interface ApiFlagExpectationMismatch {
  readonly key: ApiFeatureFlagKey;
  readonly actual: boolean;
  /** 프로필 값. 프로필에 키가 없으면 undefined(unlisted). */
  readonly expected: boolean | undefined;
}

export type ApiFlagExpectationResult =
  | { readonly status: 'skipped' }
  | { readonly status: 'missing' }
  | { readonly status: 'ok'; readonly n: number }
  | {
      readonly status: 'problem';
      readonly invalidCount: number;
      readonly invalidNames: readonly string[];
      readonly mismatches: readonly ApiFlagExpectationMismatch[];
    };

const FLAG_PROFILE_NAME = /^[A-Z][A-Z0-9_]{0,63}$/;
const FLAG_PROFILE_MAX_NAMES = 20;

function isApiFeatureFlagKey(name: string): name is ApiFeatureFlagKey {
  return (API_FEATURE_FLAG_KEYS as readonly string[]).includes(name);
}

export function checkFlagExpectation(
  snap: ApiFeatureFlagSnapshot,
  profileRaw: unknown,
  production: boolean,
): ApiFlagExpectationResult {
  if (!production) return { status: 'skipped' };
  const raw = typeof profileRaw === 'string' ? profileRaw.trim() : '';
  if (raw === '') return { status: 'missing' };

  const expected = new Map<ApiFeatureFlagKey, boolean>();
  const invalidNames: string[] = [];
  let invalidCount = 0;
  for (const token of raw.split(/[\s,]+/)) {
    if (token === '') continue;
    const eq = token.indexOf('=');
    const name = eq > 0 ? token.slice(0, eq) : '';
    const value = eq > 0 ? token.slice(eq + 1) : '';
    const validName = FLAG_PROFILE_NAME.test(name);
    if (
      !validName ||
      !isApiFeatureFlagKey(name) ||
      (value !== 'true' && value !== 'false') ||
      expected.has(name)
    ) {
      invalidCount++;
      if (validName && !invalidNames.includes(name) && invalidNames.length < FLAG_PROFILE_MAX_NAMES) {
        invalidNames.push(name);
      }
      continue;
    }
    expected.set(name, value === 'true');
  }

  const mismatches: ApiFlagExpectationMismatch[] = [];
  for (const key of API_FEATURE_FLAG_KEYS) {
    const actual = snap[key] === true;
    const want = expected.get(key);
    if (want !== actual) mismatches.push({ key, actual, expected: want });
  }

  if (invalidCount === 0 && mismatches.length === 0) {
    return { status: 'ok', n: API_FEATURE_FLAG_KEYS.length };
  }
  return { status: 'problem', invalidCount, invalidNames, mismatches };
}

/** `[FLAGS-CHECK]` 한 줄. production 이 아니어서 건너뛰었으면 null. */
export function formatFlagExpectationLine(
  service: 'api',
  r: ApiFlagExpectationResult,
): string | null {
  switch (r.status) {
    case 'skipped':
      return null;
    case 'missing':
      return `[FLAGS-CHECK] ${service} missing`;
    case 'ok':
      return `[FLAGS-CHECK] ${service} ok n=${r.n}`;
    case 'problem': {
      const parts: string[] = [];
      if (r.invalidCount > 0) {
        const names = r.invalidNames.length > 0 ? ` names=${r.invalidNames.join(',')}` : '';
        parts.push(`invalid n=${r.invalidCount}${names}`);
      }
      if (r.mismatches.length > 0) {
        const items = r.mismatches.map(
          (m) =>
            `${m.key}=${m.actual}(${m.expected === undefined ? 'unlisted' : `expected=${m.expected}`})`,
        );
        parts.push(`mismatch ${items.join(' ')}`);
      }
      return `[FLAGS-CHECK] ${service} ${parts.join(' ')}`;
    }
  }
}

/**
 * COMPLETE_CMYK_CONVERT 진리값 술어(2026-11-21) — 기본 OFF(isFlagOn: 'true'·'1').
 * 켜지면 색 처리 'cmyk' 템플릿셋의 편집 완료가 편집기 PDF 를 워커로 CMYK 변환해 세션 파일을 그 결과로 바꾼 뒤
 * 완료한다(변환 실패 = 완료 안 함). 꺼져 있으면 종전 그대로(색 처리 설정은 저장만).
 * 롤백 = .env 에 COMPLETE_CMYK_CONVERT=false → api 재생성 → nginx 재시작. [FLAGS] api 줄 끝 키로 확인한다.
 */
export function isCompleteCmykConvertOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return isFlagOn(env.COMPLETE_CMYK_CONVERT);
}

/**
 * PHOTO_JPEG_OUTPUT_ENABLED 진리값 술어(2026-11-28, 계약 v1.36) — 기본 ON. 정확히 'off'(대소문자·공백 무시)일 때만 OFF.
 */
export function isPhotoJpegOutputEnabledRaw(raw: unknown): boolean {
  return String(raw ?? '').trim().toLowerCase() !== 'off';
}

/**
 * 편집 완료 시 사진인화 인화형(chemical) 세션에 워커 photo-jpeg 잡(사진별 JPEG)을 발행하는가. 기본 true.
 * off 면 종전처럼 편집기 산출 단일 PDF 만 남는다(deliverables files 에 role 'photo' 없음).
 * 롤백 = .env 에 PHOTO_JPEG_OUTPUT_ENABLED=off → api 재생성 → nginx 재시작. [FLAGS] api 줄 끝 키로 확인한다.
 */
export function isPhotoJpegOutputEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return isPhotoJpegOutputEnabledRaw(env.PHOTO_JPEG_OUTPUT_ENABLED);
}

/**
 * 파트너 세션 즉시 파기(POST·GET /api/v1/sessions/:id/purge)를 받는가(2026-12-19). 기본 false — 되돌릴 수 없는
 * 기능이라 꺼 둔 채 배포한다. isFlagOn 술어('true'·'1'). 켜져 있어도 PARTNER_SESSION_PURGE_SITES 에 없는 사이트는 503.
 * 롤백 = .env 에 PARTNER_SESSION_PURGE_ENABLED=false → api 재생성 → nginx 재시작. [FLAGS] api 줄 끝 키로 확인한다.
 */
export function isPartnerSessionPurgeEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return isFlagOn(env.PARTNER_SESSION_PURGE_ENABLED);
}

/**
 * 파기를 허용한 사이트 id 목록 — PARTNER_SESSION_PURGE_SITES(쉼표 구분, 앞뒤 공백 무시). 비면 아무 사이트도 허용하지 않는다.
 */
export function partnerSessionPurgeSites(env: NodeJS.ProcessEnv = process.env): ReadonlySet<string> {
  return new Set(
    String(env.PARTNER_SESSION_PURGE_SITES ?? '')
      .split(',')
      .map((v) => v.trim())
      .filter((v) => v.length > 0),
  );
}
