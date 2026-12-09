/**
 * 임베드 인증 토큰 저장소 선택 헬퍼 (관리자 편집데이터 관리).
 *
 * - 기본(파트너 임베드·기타 라우트): 종전과 동일하게 `localStorage` 를 쓴다.
 * - 관리자 편집 탭(`/embed?...&adminEdit=session`): EmbedView 가 탭 플래그를 켜면
 *   `auth_token`·`auth_refresh_token` 을 **탭 단위** `sessionStorage` 에 둔다.
 *   → 여러 관리자 탭이 서로 다른 세션 권한 토큰을 덮어쓰지 않는다.
 *
 * 로그인 흐름의 'refresh_token' 키(useAuthStore)는 이 헬퍼를 거치지 않는다(종전 그대로).
 * 모든 접근은 try/catch — SSR·프라이버시 모드에서 Storage 접근 예외를 무시한다.
 * Storage 는 호출 시점에 전역에서 다시 읽는다(캐시하지 않음).
 */

export const ADMIN_EDIT_FLAG = 'storige_admin_edit'
export const AUTH_TOKEN_KEY = 'auth_token'
export const EMBED_REFRESH_TOKEN_KEY = 'auth_refresh_token'

function sessionStore(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

function localStore(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** 현재 탭이 관리자 편집 탭(adminEdit=session 으로 진입)인지. */
export function isAdminEditTab(): boolean {
  try {
    return sessionStore()?.getItem(ADMIN_EDIT_FLAG) === '1'
  } catch {
    return false
  }
}

/** 관리자 편집 탭 플래그 설정(true) 또는 해제(false). */
export function setAdminEditTab(on: boolean): void {
  try {
    const s = sessionStore()
    if (!s) return
    if (on) s.setItem(ADMIN_EDIT_FLAG, '1')
    else s.removeItem(ADMIN_EDIT_FLAG)
  } catch {
    /* SSR/프라이버시 모드 무시 */
  }
}

/** 토큰 저장소 — 관리자 편집 탭이면 sessionStorage, 아니면 localStorage. */
export function authStore(): Storage | null {
  return isAdminEditTab() ? sessionStore() : localStore()
}

/**
 * 탭 메모리 사본(2026-12-09) — 저장소에 쓴 토큰을 이 탭의 메모리에도 둔다.
 * 읽을 때 저장소 값이 없으면 메모리 사본을 쓴다.
 *  - iOS 인앱 브라우저 등에서 iframe 저장소 쓰기가 막히거나(쓰기 예외·무시) 비어 돌아와도 Bearer 를 계속 싣는다.
 *  - 같은 저장소를 쓰는 다른 탭·iframe(이전 세션 편집기)이 401 처리로 공유 키를 지워도 이 탭의 토큰이 남는다.
 * 저장소 값이 있으면 종전대로 그 값을 쓴다(다른 탭의 갱신 공유·기존 동작 불변). 지울 때는 둘 다 지운다.
 * 관리자 편집 탭(sessionStorage)과 일반 임베드(localStorage)는 사본을 따로 둔다.
 */
const memoryCopy: Record<'local' | 'session', Map<string, string>> = {
  local: new Map(),
  session: new Map(),
}

function memoryFor(): Map<string, string> {
  return memoryCopy[isAdminEditTab() ? 'session' : 'local']
}

/** 저장소를 실제로 읽고 쓸 수 있는가(진단용 — 401 보고에 싣는다). */
export function isAuthStoreWritable(): boolean {
  try {
    const s = authStore()
    if (!s) return false
    const probe = '__storige_auth_probe__'
    s.setItem(probe, '1')
    const ok = s.getItem(probe) === '1'
    s.removeItem(probe)
    return ok
  } catch {
    return false
  }
}

/** 테스트 전용 — 탭 메모리 사본을 비운다. */
export function resetAuthTokenMemoryForTests(): void {
  memoryCopy.local.clear()
  memoryCopy.session.clear()
}

function readKey(key: string): string | null {
  let stored: string | null = null
  try {
    stored = authStore()?.getItem(key) ?? null
  } catch {
    stored = null
  }
  return stored ?? memoryFor().get(key) ?? null
}

function writeKey(key: string, value: string): void {
  memoryFor().set(key, value)
  try {
    authStore()?.setItem(key, value)
  } catch {
    /* SSR/프라이버시 모드 무시 — 메모리 사본으로 계속 동작 */
  }
}

function removeKey(key: string): void {
  memoryFor().delete(key)
  try {
    authStore()?.removeItem(key)
  } catch {
    /* SSR/프라이버시 모드 무시 */
  }
}

export function getAuthToken(): string | null {
  return readKey(AUTH_TOKEN_KEY)
}

export function setAuthToken(token: string): void {
  writeKey(AUTH_TOKEN_KEY, token)
}

export function removeAuthToken(): void {
  removeKey(AUTH_TOKEN_KEY)
}

/** 임베드 사일런트 리프레시용 refreshToken('auth_refresh_token'). */
export function getEmbedRefreshToken(): string | null {
  return readKey(EMBED_REFRESH_TOKEN_KEY)
}

export function setEmbedRefreshToken(token: string): void {
  writeKey(EMBED_REFRESH_TOKEN_KEY, token)
}

export function removeEmbedRefreshToken(): void {
  removeKey(EMBED_REFRESH_TOKEN_KEY)
}
