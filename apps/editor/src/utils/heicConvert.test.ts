import { describe, it, expect, vi } from 'vitest'
import { looksLikeHeic, sniffHeic, isHeicFile, convertHeicToJpeg, type HeicDecoder } from './heicConvert'
import { exifSourceOf, rememberOriginal, type ImageCodec } from './mobileImagePrep'

function ftyp(brand: string): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(new ArrayBuffer(16))
  b.set([0, 0, 0, 24], 0)
  b.set(Array.from('ftyp').map((c) => c.charCodeAt(0)), 4)
  b.set(Array.from(brand).map((c) => c.charCodeAt(0)), 8)
  return b
}

const file = (parts: BlobPart[], name: string, type = '') => new File(parts, name, { type, lastModified: 1234 })

function okCodec(w = 4000, h = 3000): ImageCodec & { encoded: Array<{ w: number; h: number; type: string }> } {
  const encoded: Array<{ w: number; h: number; type: string }> = []
  return {
    encoded,
    decode: async () => ({ width: w, height: h, draw: () => {}, release: () => {} }),
    encode: async (_draw, width, height, type) => {
      encoded.push({ w: width, h: height, type })
      return new Blob([new Uint8Array(10)], { type })
    },
  }
}

const failCodec: ImageCodec = {
  decode: async () => {
    throw new Error('no heic')
  },
  encode: async () => null,
}

describe('HEIC 판정', () => {
  it('type·확장자', () => {
    expect(looksLikeHeic(file(['x'], 'a.HEIC'))).toBe(true)
    expect(looksLikeHeic(file(['x'], 'a.bin', 'image/heif'))).toBe(true)
    expect(looksLikeHeic(file(['x'], 'a.jpg', 'image/jpeg'))).toBe(false)
  })

  it('ftyp 브랜드 sniff — heic·mif1 은 HEIC, avif 는 아님', async () => {
    expect(await sniffHeic(new Blob([ftyp('heic')]))).toBe(true)
    expect(await sniffHeic(new Blob([ftyp('mif1')]))).toBe(true)
    expect(await sniffHeic(new Blob([ftyp('avif')]))).toBe(false)
    expect(await sniffHeic(new Blob([new Uint8Array(4)]))).toBe(false)
  })

  it('type 이 비었으면 내용으로, jpeg 라고 선언된 파일은 읽지 않는다', async () => {
    expect(await isHeicFile(file([ftyp('heic')], 'IMG_0001'))).toBe(true)
    expect(await isHeicFile(file([ftyp('heic')], 'a.jpg', 'image/jpeg'))).toBe(false)
  })
})

describe('convertHeicToJpeg', () => {
  it('브라우저 기본 디코딩이 되면 디코더를 내려받지 않고 같은 크기 JPG 로', async () => {
    const codec = okCodec()
    const loadDecoder = vi.fn()
    const out = await convertHeicToJpeg(file(['x'], 'IMG_1.HEIC', 'image/heic'), { codec, loadDecoder })
    expect(out?.name).toBe('IMG_1.jpg')
    expect(out?.type).toBe('image/jpeg')
    expect(out?.lastModified).toBe(1234)
    expect(codec.encoded).toEqual([{ w: 4000, h: 3000, type: 'image/jpeg' }])
    expect(loadDecoder).not.toHaveBeenCalled()
  })

  it('maxLongSide 를 주면 기본 디코딩 경로에서 긴 변을 줄인다', async () => {
    const codec = okCodec(4032, 3024)
    await convertHeicToJpeg(file(['x'], 'a.heic', 'image/heic'), { codec, maxLongSide: 3000 })
    expect(codec.encoded[0]).toEqual({ w: 3000, h: 2250, type: 'image/jpeg' })
  })

  it('기본 디코딩이 실패하면 libheif 디코더로', async () => {
    const decode: HeicDecoder = vi.fn(async () => new Blob([new Uint8Array(5)], { type: 'image/jpeg' }))
    const out = await convertHeicToJpeg(file(['x'], 'a.heif', 'image/heif'), { codec: failCodec, loadDecoder: async () => decode })
    expect(decode).toHaveBeenCalledTimes(1)
    expect(out?.name).toBe('a.jpg')
  })

  it('둘 다 실패하면 null', async () => {
    const out = await convertHeicToJpeg(file(['x'], 'a.heic', 'image/heic'), {
      codec: failCodec,
      loadDecoder: async () => {
        throw new Error('chunk load failed')
      },
    })
    expect(out).toBeNull()
  })
})

describe('rememberOriginal — EXIF 원본 잇기', () => {
  it('HEIC → JPG → 축소본에서도 맨 처음 HEIC 를 가리킨다', () => {
    const heic = file(['h'], 'a.heic', 'image/heic')
    const jpg = file(['j'], 'a.jpg', 'image/jpeg')
    const small = file(['s'], 'a.jpg', 'image/jpeg')
    rememberOriginal(jpg, heic)
    rememberOriginal(small, jpg)
    expect(exifSourceOf(small)).toBe(heic)
    expect(exifSourceOf(heic)).toBe(heic)
  })
})
