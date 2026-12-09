/**
 * 캔버스 JSON 안의 data:image(base64) 이미지 src 를 storage 업로드 URL 로 바꾼다(2026-12-09).
 *
 * 배경: 사진틀 채우기·배경의 업로드 실패 폴백이 원본을 PNG data URL 로 캔버스에 넣으면, 그 값이
 * 자동저장 PATCH(장당 수 MB)·로컬 백업·복원에 그대로 실린다(운영 휴대폰 시험에서 6.7~13.4MB 본문).
 * 서버로 보내기 직전(edit-sessions update·updateGuest)과 로컬 초안 복원 직전에 이 함수를 거친다.
 *
 *  - 객체 어디에 있든 `src` 키의 문자열이 래스터 data URL(png·jpeg·webp)이면 대상이다(이미지·그룹 안·clipPath·배경 이미지).
 *  - 원본 JSON 은 바꾸지 않고 사본을 돌려준다. 바꿀 것이 없으면 입력을 그대로(참조 동일) 돌려준다.
 *  - 같은 data URL 은 이 탭에서 한 번만 올린다(저장마다 다시 올리지 않음).
 *  - 하나라도 올리지 못하면 `failed` 에 센다 — 호출부가 저장을 실패로 처리한다(base64 를 서버에 보내지 않음).
 */

export type DataImageUploader = (blob: Blob, filename: string) => Promise<string | null | undefined>

export interface ExternalizeResult<T> {
  data: T
  replaced: number
  failed: number
}

/** 업로드 API(upload-public)가 받는 래스터만 — svg·gif 등 그 밖의 data URL 은 건드리지 않는다(415 로 저장이 막히지 않게). */
const RASTER_DATA_URL = /^data:image\/(png|jpe?g|webp)[;,]/i
const uploadedUrlByDataUrl = new Map<string, string>()

/** 테스트 전용 — 업로드 캐시를 비운다. */
export function resetExternalizeCacheForTests(): void {
  uploadedUrlByDataUrl.clear()
}

export function isDataImageUrl(v: unknown): v is string {
  return typeof v === 'string' && RASTER_DATA_URL.test(v)
}

/** data URL → Blob(atob 기반 — fetch(data:) 를 쓰지 않아 jsdom·구형 WebView 에서도 동작) */
export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',')
  const header = dataUrl.slice(5, comma) // 'image/png;base64'
  const mime = header.split(';')[0] || 'application/octet-stream'
  const body = dataUrl.slice(comma + 1)
  if (header.includes(';base64')) {
    const bin = atob(body)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return new Blob([bytes], { type: mime })
  }
  return new Blob([decodeURIComponent(body)], { type: mime })
}

function extensionOf(mime: string): string {
  const sub = mime.split('/')[1] ?? 'png'
  if (sub === 'jpeg') return 'jpg'
  if (sub === 'svg+xml') return 'svg'
  return sub.replace(/[^a-z0-9]/gi, '') || 'png'
}

function collectDataUrls(node: unknown, out: Set<string>): void {
  if (Array.isArray(node)) {
    for (const v of node) collectDataUrls(v, out)
    return
  }
  if (node === null || typeof node !== 'object') return
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (k === 'src' && isDataImageUrl(v)) out.add(v)
    else if (v !== null && typeof v === 'object') collectDataUrls(v, out)
  }
}

function replaceDataUrls(node: unknown, map: Map<string, string>): unknown {
  if (Array.isArray(node)) return node.map((v) => replaceDataUrls(v, map))
  if (node === null || typeof node !== 'object') return node
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (k === 'src' && isDataImageUrl(v) && map.has(v)) out[k] = map.get(v)
    else if (v !== null && typeof v === 'object') out[k] = replaceDataUrls(v, map)
    else out[k] = v
  }
  return out
}

/** 캔버스 JSON 에 data:image src 가 있는가 */
export function hasDataImages(canvasData: unknown): boolean {
  const found = new Set<string>()
  collectDataUrls(canvasData, found)
  return found.size > 0
}

export async function externalizeDataImages<T>(
  canvasData: T,
  upload: DataImageUploader,
): Promise<ExternalizeResult<T>> {
  const found = new Set<string>()
  collectDataUrls(canvasData, found)
  if (found.size === 0) return { data: canvasData, replaced: 0, failed: 0 }

  const map = new Map<string, string>()
  let failed = 0
  let seq = 0
  for (const dataUrl of found) {
    const cached = uploadedUrlByDataUrl.get(dataUrl)
    if (cached) {
      map.set(dataUrl, cached)
      continue
    }
    try {
      const blob = dataUrlToBlob(dataUrl)
      seq += 1
      const url = await upload(blob, `canvas-image-${Date.now()}-${seq}.${extensionOf(blob.type)}`)
      if (typeof url === 'string' && url.length > 0 && !url.startsWith('data:')) {
        uploadedUrlByDataUrl.set(dataUrl, url)
        map.set(dataUrl, url)
      } else {
        failed += 1
      }
    } catch {
      failed += 1
    }
  }
  if (map.size === 0) return { data: canvasData, replaced: 0, failed }
  return { data: replaceDataUrls(canvasData, map) as T, replaced: map.size, failed }
}
