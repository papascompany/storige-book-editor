/** 화면용 폰트 파일 한 조각. unicodeRange 에 속한 글자를 쓸 때만 브라우저가 받는다. */
export interface FontWebSource {
  src: string
  unicodeRange?: string
}

/** 폰트 하나의 @font-face CSS. 분할 파일이 있으면 조각마다 규칙을 하나씩 만든다. */
export function buildFontFaceCss(family: string, src: string, webSources?: readonly FontWebSource[]): string {
  const sources: readonly FontWebSource[] = webSources && webSources.length > 0 ? webSources : [{ src }]
  return sources
    .map(
      (source) => `
      @font-face {
        font-family: '${family}';
        src: url('${source.src}') format('woff2');
        font-display: swap;
        font-style: normal;
        font-weight: normal;${source.unicodeRange ? `\n        unicode-range: ${source.unicodeRange};` : ''}
      }
      `,
    )
    .join('')
}

interface TextLike {
  text?: unknown
  fontFamily?: unknown
  styles?: Record<string, Record<string, { fontFamily?: unknown } | null> | null> | null
  objects?: unknown
  _objects?: unknown
}

/**
 * 객체(fabric 인스턴스 또는 저장 JSON)에서 패밀리별로 쓰인 글자를 모은다. 그룹은 안까지 본다.
 * 문자별 서식에 다른 패밀리가 있으면 그 패밀리에도 전체 텍스트를 넣는다(필요한 조각을 빠뜨리지 않게).
 */
export function collectTextByFamily(objects: readonly unknown[]): Map<string, string> {
  const result = new Map<string, string>()
  const add = (family: unknown, text: string): void => {
    if (typeof family === 'string' && family) result.set(family, (result.get(family) ?? '') + text)
  }
  const visit = (value: unknown): void => {
    if (!value || typeof value !== 'object') return
    const obj = value as TextLike
    if (typeof obj.text === 'string' && obj.text) {
      add(obj.fontFamily, obj.text)
      const styleFamilies = new Set<unknown>()
      for (const line of Object.values(obj.styles ?? {})) {
        for (const style of Object.values(line ?? {})) if (style?.fontFamily) styleFamilies.add(style.fontFamily)
      }
      styleFamilies.delete(obj.fontFamily)
      for (const family of Array.from(styleFamilies)) add(family, obj.text)
    }
    for (const children of [obj.objects, obj._objects]) if (Array.isArray(children)) children.forEach(visit)
  }
  objects.forEach(visit)
  return result
}
