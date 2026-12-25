/** node_modules 경로에서 마지막 패키지 이름을 얻는다(pnpm 의 중첩 경로 포함). */
export function packageNameOf(id: string): string | null {
  const rest = id.replace(/\\/g, '/').split('/node_modules/').pop()
  if (!rest || rest === id) return null
  const [first, second] = rest.split('/')
  return first.startsWith('@') && second ? `${first}/${second}` : first
}

/** jspdf 가 html()·addSvgAsImage() 에서만 동적으로 부르는 패키지와 그 전용 의존 */
const UNUSED_PDF_OPTIONAL = new Set([
  'html2canvas',
  'dompurify',
  'canvg',
  'core-js',
  'raf',
  'performance-now',
  'rgbcolor',
  'stackblur-canvas',
  'svg-pathdata',
])

/** jspdf·svg2pdf.js·pdf-lib·글자 외곽선 변환에서만 쓰는 패키지 */
const PDF_ONLY = new Set([
  'jspdf',
  'svg2pdf.js',
  'pdf-lib',
  '@pdf-lib/standard-fonts',
  '@pdf-lib/upng',
  'opentype.js',
  'fflate',
  'fast-png',
  'iobuffer',
  'pako',
  'svgpath',
  'specificity',
  'cssesc',
  'font-family-papandreou',
])

export function isUnusedPdfOptional(id: string): boolean {
  const name = packageNameOf(id)
  return name !== null && UNUSED_PDF_OPTIONAL.has(name)
}

export function isPdfOnlyDependency(id: string): boolean {
  const name = packageNameOf(id)
  return name !== null && PDF_ONLY.has(name)
}
