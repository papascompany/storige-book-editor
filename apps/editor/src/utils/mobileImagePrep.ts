/**
 * 휴대폰·태블릿(터치 기기) 사진 업로드 준비 — 큰 사진을 거부하지 않고 줄여서 올린다.
 *
 * 배경: 터치 기기는 레티나 캔버스에 대용량 이미지를 넣으면 iOS Safari 가 메모리 부족으로
 * 페이지를 죽여서 4MB 초과 파일을 사전 거부했다. 그런데 요즘 휴대폰 사진은 대부분 4MB 를
 * 넘어 고객이 사진을 거의 넣지 못했다.
 *
 * 정책(터치 기기만 — 데스크톱은 종전과 같이 원본 그대로):
 * - 4MB 이하: 원본 그대로(재압축으로 화질을 깎지 않는다).
 * - 4MB 초과 래스터 사진: 긴 변 MAX_LONG_SIDE_PX 로 줄이고 JPEG(PNG 는 PNG) 로 다시 저장.
 *   방향(EXIF Orientation)은 브라우저 디코딩이 반영하고, 메타데이터는 새 파일에 남지 않는다.
 *   촬영일·위치 등 EXIF 가 필요한 곳은 exifSourceOf() 로 원본 File 을 읽는다.
 * - 줄일 수 없는 형식(gif·svg 등)이나 디코딩 실패: 종전처럼 안내 후 거부.
 * - 원본이 MAX_INPUT_BYTES 를 넘으면 디코딩 자체가 위험해 거부.
 *
 * 3000px 근거: A3 가로 415mm 전체 폭 ≈ 184dpi, 297mm 이하 사진 영역 ≈ 256dpi — 캘린더·일반
 * 사진 인쇄에 충분하고, 디코딩 후 메모리(약 27MB)도 기존 4MB 원본(12MP≈48MB)보다 작다.
 */

export const MOBILE_MAX_FILE_BYTES = 4 * 1024 * 1024
export const MAX_LONG_SIDE_PX = 3000
export const JPEG_QUALITY = 0.88
export const MAX_INPUT_BYTES = 40 * 1024 * 1024

/** 다시 저장할 수 있는 래스터 사진 형식(type 이 비어 있으면 확장자로 판정) */
const RESIZABLE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
const RESIZABLE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'])

/** 축소본 → 원본(EXIF 읽기용) */
const originalByPrepared = new WeakMap<File, File>()

/** EXIF(촬영일·GPS)를 읽을 File — 축소본이면 원본, 아니면 자기 자신 */
export function exifSourceOf(file: File): File {
  return originalByPrepared.get(file) ?? file
}

/** 변환본(prepared)의 EXIF 원본을 기록한다 — 이미 변환본에서 나온 파일이면 맨 처음 원본을 잇는다(HEIC→JPG→축소) */
export function rememberOriginal(prepared: File, original: File): void {
  if (prepared === original) return
  originalByPrepared.set(prepared, exifSourceOf(original))
}

export function isResizableImage(file: File): boolean {
  const type = (file.type || '').toLowerCase()
  if (type) return RESIZABLE_TYPES.has(type)
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return RESIZABLE_EXTS.has(ext)
}

/** 긴 변을 maxLong 이하로 줄인 크기(이미 작으면 그대로) */
export function computeTargetSize(
  width: number,
  height: number,
  maxLong: number = MAX_LONG_SIDE_PX
): { width: number; height: number; scaled: boolean } {
  const long = Math.max(width, height)
  if (long <= maxLong || long <= 0) return { width, height, scaled: false }
  const ratio = maxLong / long
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
    scaled: true,
  }
}

export type PrepareRejectReason = 'too-large-input' | 'unsupported' | 'decode-failed'

export type PrepareResult =
  | { ok: true; file: File; resized: boolean }
  | { ok: false; reason: PrepareRejectReason }

/** 디코딩·인코딩 — 테스트에서 바꿔 끼울 수 있게 분리 */
export interface ImageCodec {
  decode: (file: File) => Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; release: () => void }>
  encode: (draw: (ctx: CanvasRenderingContext2D) => void, width: number, height: number, type: string, quality: number) => Promise<Blob | null>
}

/** 브라우저 기본 구현 — <img> 디코딩은 EXIF 방향을 반영한다(현행 Chrome·Safari·Firefox). */
export const browserCodec: ImageCodec = {
  decode: (file) =>
    new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file)
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => {
        resolve({
          width: img.naturalWidth,
          height: img.naturalHeight,
          draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
          release: () => {
            URL.revokeObjectURL(url)
            img.src = ''
          },
        })
      }
      img.onerror = () => {
        URL.revokeObjectURL(url)
        reject(new Error('decode failed'))
      }
      img.src = url
    }),
  encode: (draw, width, height, type, quality) =>
    new Promise((resolve) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(null)
        return
      }
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      // JPEG 는 투명 영역이 검게 나오므로 흰 바탕을 먼저 깐다
      if (type === 'image/jpeg') {
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, width, height)
      }
      draw(ctx)
      canvas.toBlob(
        (blob) => {
          // iOS 메모리 회수 — 캔버스 백킹스토어를 즉시 비운다
          canvas.width = 0
          canvas.height = 0
          resolve(blob)
        },
        type,
        quality
      )
    }),
}

function renameExt(name: string, ext: string): string {
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name || 'photo'
  return `${base}.${ext}`
}

/**
 * 터치 기기 업로드 준비(순수 정책 + 코덱). 터치 여부 판정과 안내 문구는 호출부(useImageStore)가 맡는다.
 */
export async function prepareTouchUpload(file: File, codec: ImageCodec = browserCodec): Promise<PrepareResult> {
  if (file.size <= MOBILE_MAX_FILE_BYTES) return { ok: true, file, resized: false }
  if (file.size > MAX_INPUT_BYTES) return { ok: false, reason: 'too-large-input' }
  if (!isResizableImage(file)) return { ok: false, reason: 'unsupported' }

  let decoded: Awaited<ReturnType<ImageCodec['decode']>> | null = null
  try {
    decoded = await codec.decode(file)
    const { width, height } = computeTargetSize(decoded.width, decoded.height)
    const outType = (file.type || '').toLowerCase() === 'image/png' ? 'image/png' : 'image/jpeg'
    const src = decoded
    const blob = await codec.encode((ctx) => src.draw(ctx, width, height), width, height, outType, JPEG_QUALITY)
    if (!blob || blob.size === 0) return { ok: false, reason: 'decode-failed' }
    const out = new File([blob], renameExt(file.name, outType === 'image/png' ? 'png' : 'jpg'), {
      type: outType,
      lastModified: file.lastModified,
    })
    rememberOriginal(out, file)
    return { ok: true, file: out, resized: true }
  } catch {
    return { ok: false, reason: 'decode-failed' }
  } finally {
    decoded?.release()
  }
}
