/**
 * HEIC/HEIF 사진을 업로드 전에 JPG 로 바꾼다(편집기·서버는 JPG·PNG·WEBP 만 다룬다).
 *
 * 순서:
 * 1. 브라우저 기본 디코딩(<img>) — 사파리(macOS·iOS)는 HEIC 를 직접 연다. 추가 내려받기 없음.
 * 2. 실패하면(Chrome·Android 등) 그때만 libheif 디코더(heic-to, 약 3MB)를 지연 로드해 변환한다.
 *
 * 방향(irot/imir)은 두 경로 모두 디코딩 때 반영된다. 새 JPG 에는 EXIF 가 없으므로 촬영일·위치는
 * 호출부가 원본 File 에서 읽는다(mobileImagePrep.rememberOriginal → exifSourceOf).
 * IIFE 임베드 번들은 디코더를 싣지 않는다(vite.embed.config.ts 의 heic-to/csp 별칭) — 사파리 경로만 동작.
 */
import { browserCodec, computeTargetSize, type ImageCodec } from './mobileImagePrep'

export const HEIC_JPEG_QUALITY = 0.92

const HEIC_TYPES = new Set(['image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence'])
const HEIC_EXTS = new Set(['heic', 'heif', 'hif'])
/** ISO BMFF ftyp 브랜드 중 HEIC/HEIF 정지 이미지 */
const HEIC_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1'])

/** type·확장자로 HEIC 인지 판정(파일을 읽지 않는다) */
export function looksLikeHeic(file: File): boolean {
  const type = (file.type || '').toLowerCase()
  if (HEIC_TYPES.has(type)) return true
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return HEIC_EXTS.has(ext)
}

/** 첫 12바이트의 ftyp 브랜드로 HEIC 인지 판정 — type 이 비었거나 틀린 파일 대비 */
export async function sniffHeic(file: Blob): Promise<boolean> {
  try {
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
    if (head.length < 12) return false
    const box = String.fromCharCode(head[4], head[5], head[6], head[7])
    if (box !== 'ftyp') return false
    const brand = String.fromCharCode(head[8], head[9], head[10], head[11]).toLowerCase()
    return HEIC_BRANDS.has(brand)
  } catch {
    return false
  }
}

/** HEIC 여부 — type·확장자가 HEIC 이거나, type 이 비었거나 일반 이미지가 아닌데 내용이 HEIC */
export async function isHeicFile(file: File): Promise<boolean> {
  if (looksLikeHeic(file)) return true
  const type = (file.type || '').toLowerCase()
  if (type === 'image/jpeg' || type === 'image/png' || type === 'image/webp' || type === 'image/gif') return false
  return sniffHeic(file)
}

export type HeicDecoder = (blob: Blob, quality: number) => Promise<Blob>

/** libheif 디코더 지연 로드(별도 청크) */
export const loadHeicDecoder = async (): Promise<HeicDecoder> => {
  const mod = await import('heic-to/csp')
  return (blob, quality) => mod.heicTo({ blob, type: 'image/jpeg', quality })
}

function jpgName(name: string): string {
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name || 'photo'
  return `${base}.jpg`
}

export interface HeicConvertDeps {
  codec?: ImageCodec
  loadDecoder?: () => Promise<HeicDecoder>
  /** 브라우저 기본 디코딩 경로에서 긴 변 상한(휴대폰 메모리 — 큰 캔버스를 두 번 만들지 않게). 없으면 원래 크기 */
  maxLongSide?: number
}

/**
 * HEIC → JPG File. 기본은 원래 크기(maxLongSide 를 주면 기본 디코딩 경로에서 바로 줄인다 — 디코더 경로 결과는
 * 이어지는 prepareTouchUpload 가 4MB 를 넘으면 줄인다).
 * 두 경로 모두 실패하면 null.
 */
export async function convertHeicToJpeg(file: File, deps: HeicConvertDeps = {}): Promise<File | null> {
  const codec = deps.codec ?? browserCodec
  const loadDecoder = deps.loadDecoder ?? loadHeicDecoder
  let blob: Blob | null = null

  let decoded: Awaited<ReturnType<ImageCodec['decode']>> | null = null
  try {
    decoded = await codec.decode(file)
    const src = decoded
    const { width, height } = deps.maxLongSide
      ? computeTargetSize(src.width, src.height, deps.maxLongSide)
      : { width: src.width, height: src.height }
    blob = await codec.encode(
      (ctx) => src.draw(ctx, width, height),
      width,
      height,
      'image/jpeg',
      HEIC_JPEG_QUALITY,
    )
  } catch {
    blob = null
  } finally {
    decoded?.release()
  }

  if (!blob || blob.size === 0) {
    try {
      const decode = await loadDecoder()
      blob = await decode(file, HEIC_JPEG_QUALITY)
    } catch {
      blob = null
    }
  }
  if (!blob || blob.size === 0) return null
  return new File([blob], jpgName(file.name), { type: 'image/jpeg', lastModified: file.lastModified })
}
