/**
 * IIFE 임베드 번들(vite.embed.config.ts)용 heic-to/csp 대체 — libheif 디코더(약 3MB)를 싣지 않는다.
 * 이 번들에서는 브라우저 기본 디코딩(사파리)만 HEIC 를 열고, 그 밖은 「JPG 로 저장」 안내로 끝난다.
 */
export function heicTo(): Promise<never> {
  return Promise.reject(new Error('HEIC decoder is not bundled in the embed build'))
}
