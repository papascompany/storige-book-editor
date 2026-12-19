/**
 * 편집 데이터 안의 파일 이름 참조 판정 — 고아 파일 정리(FilesService.findOrphanCandidates)용.
 *
 * 편집기 사진은 files 행이 세션 열·잡과 연결되지 않고 canvasData 안의 URL(`.../storage/uploads/<file_name>`)
 * 로만 쓰인다. 그래서 편집 데이터에 등장하는 파일 이름을 모아, 그 이름의 파일은 고아로 보지 않는다.
 *
 * 판정은 언제나 '덜 지우는' 쪽으로 틀리게 만든다:
 *  - 이름에 파일 이름으로 보기 어려운 글자가 있거나 점(확장자)이 없거나 8자 미만이면 판정할 수 없다고 보고 남긴다.
 *  - 편집 데이터 쪽은 파일 이름에 쓸 수 없는 글자에서 잘라 조각으로 모은다(`?v=1`·따옴표·슬래시 앞뒤가 끊긴다).
 */

/** 편집 데이터를 담는 테이블과 컬럼 — 삭제된 행도 읽는다(고객 삭제 세션은 보관·복구 대상) */
export const EDITOR_DATA_SOURCES: ReadonlyArray<{
  table: string;
  columns: readonly string[];
  /** 세션 하나를 빼고 훑을 때 그 세션을 가리키는 열(세션 파기의 사진 공유 판정용) */
  sessionColumn?: string;
}> = [
  { table: 'file_edit_sessions', columns: ['canvas_data', 'metadata'], sessionColumn: 'id' },
  { table: 'file_edit_session_versions', columns: ['canvas_data'], sessionColumn: 'session_id' },
  { table: 'edit_sessions', columns: ['canvas_data', 'pages'] },
  { table: 'edit_session_versions', columns: ['pages'] },
  { table: 'templates', columns: ['canvas_data'] },
];

/** 한 번에 읽는 행 수 — 버전 행 하나가 수 MB 일 수 있어 작게 둔다 */
export const EDITOR_DATA_PAGE_ROWS = 20;

/** SQL 후보를 최대 몇 페이지까지 이어 보는가(페이지 = 배치 크기) */
export const ORPHAN_CANDIDATE_MAX_PAGES = 5;

const FILE_NAME = /^[A-Za-z0-9._-]{8,255}$/;
const SPLIT = /[^A-Za-z0-9._-]+/;

/** 편집 데이터 값(문자열 또는 드라이버가 풀어 준 객체)에서 파일 이름 모양의 조각을 모은다 */
export function collectFileNameTokens(value: unknown, into: Set<string>): void {
  if (value === null || value === undefined) return;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (!text) return;
  for (const token of text.split(SPLIT)) {
    if (token.length >= 8 && token.length <= 255 && token.includes('.')) into.add(token);
  }
}

/**
 * 이 파일 이름이 편집 데이터에서 쓰이는가. 판정할 수 없는 이름이면 true(= 남긴다).
 */
export function isReferencedByEditorData(fileName: string | null | undefined, referenced: Set<string>): boolean {
  if (!fileName || !FILE_NAME.test(fileName) || !fileName.includes('.')) return true;
  return referenced.has(fileName);
}
