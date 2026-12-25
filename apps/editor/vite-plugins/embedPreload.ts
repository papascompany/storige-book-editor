import type { Plugin } from 'vite'

interface ChunkLike {
  type: string
  fileName: string
  isEntry?: boolean
  moduleIds?: string[]
  imports?: string[]
}

/** EmbedView 청크와 그 정적 의존 중 진입 HTML 이 이미 싣지 않는 파일 */
export function collectEmbedChunks(bundle: Record<string, ChunkLike>): string[] {
  const chunks = Object.values(bundle).filter((c) => c.type === 'chunk')
  const byName = new Map(chunks.map((c) => [c.fileName, c]))
  const walk = (start: ChunkLike | undefined, seen: Set<string>): Set<string> => {
    if (!start || seen.has(start.fileName)) return seen
    seen.add(start.fileName)
    for (const name of start.imports ?? []) walk(byName.get(name), seen)
    return seen
  }
  const eager = new Set<string>()
  for (const c of chunks) if (c.isEntry) walk(c, eager)
  const embed = chunks.find((c) =>
    c.moduleIds?.some((id) => id.replace(/\\/g, '/').endsWith('/src/views/EmbedView.tsx')),
  )
  return Array.from(walk(embed, new Set())).filter((name) => !eager.has(name))
}

/**
 * /embed 로 열렸을 때만 편집 화면 청크를 미리 받는 인라인 스크립트를 index.html 에 넣는다.
 * 없으면 진입 청크를 모두 받아 실행한 뒤에야 편집 화면 청크 요청이 시작된다.
 * 다른 경로(/, /my-works …)에서는 아무것도 받지 않는다.
 */
export function embedPreloadPlugin(apiBaseUrl: string | undefined): Plugin {
  let base = '/'
  return {
    name: 'storige-embed-preload',
    apply: 'build',
    configResolved(config) {
      base = config.base
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const files = collectEmbedChunks((ctx.bundle ?? {}) as Record<string, ChunkLike>)
        if (files.length === 0) {
          throw new Error('[embed-preload] EmbedView 청크를 찾지 못했다 — 라우트 파일 경로를 확인할 것')
        }
        const hrefs = files.map((f) => `${base}${f}`)
        const code =
          `if(/\\/embed\\/?$/.test(location.pathname))${JSON.stringify(hrefs)}.forEach(function(h){` +
          `var l=document.createElement("link");l.rel="modulepreload";l.crossOrigin="";l.href=h;document.head.appendChild(l)})`
        const tags: { tag: string; attrs?: Record<string, string>; children?: string; injectTo: 'head-prepend' | 'head' }[] = [
          { tag: 'script', children: code, injectTo: 'head' },
        ]
        if (apiBaseUrl && /^https?:\/\//.test(apiBaseUrl)) {
          tags.unshift({
            tag: 'link',
            attrs: { rel: 'preconnect', href: new URL(apiBaseUrl).origin, crossorigin: '' },
            injectTo: 'head',
          })
        }
        return tags
      },
    },
  }
}
