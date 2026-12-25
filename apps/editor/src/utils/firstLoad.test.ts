import { beforeEach, describe, expect, it, vi } from 'vitest'
import { collectEmbedChunks } from '../../vite-plugins/embedPreload'
import { isPdfOnlyDependency, isUnusedPdfOptional, packageNameOf } from '../../vite-plugins/pdfOnlyDependencies'

const { getFonts } = vi.hoisted(() => ({ getFonts: vi.fn() }))
vi.mock('@/api/library', () => ({ libraryApi: { getFonts } }))

describe('첫 화면 번들 분리 규칙', () => {
  const pnpm = (dir: string, pkg: string) => `/repo/node_modules/.pnpm/${dir}/node_modules/${pkg}/index.js`

  it('pnpm 중첩 경로와 scope 패키지의 이름을 읽는다', () => {
    expect(packageNameOf(pnpm('jspdf@3.0.0', 'jspdf'))).toBe('jspdf')
    expect(packageNameOf(pnpm('@pdf-lib+upng@1.0.1', '@pdf-lib/upng'))).toBe('@pdf-lib/upng')
    expect(packageNameOf('/repo/src/main.tsx')).toBeNull()
  })

  it('PDF 전용 의존만 골라내고 첫 화면 의존은 건드리지 않는다', () => {
    expect(isPdfOnlyDependency(pnpm('opentype.js@1.3.4', 'opentype.js'))).toBe(true)
    expect(isUnusedPdfOptional(pnpm('html2canvas@1.4.1', 'html2canvas'))).toBe(true)
    for (const pkg of ['axios', 'react', 'fabric', 'tapable', 'tslib', '@babel/runtime']) {
      expect(isPdfOnlyDependency(pnpm(`${pkg}@1`, pkg)) || isUnusedPdfOptional(pnpm(`${pkg}@1`, pkg))).toBe(false)
    }
  })
})

describe('collectEmbedChunks', () => {
  it('EmbedView 의 정적 의존 중 진입 청크가 이미 싣는 파일은 뺀다', () => {
    const chunk = (fileName: string, imports: string[] = [], extra = {}) => ({ type: 'chunk', fileName, imports, ...extra })
    const bundle = {
      a: chunk('index.js', ['vendor.js'], { isEntry: true }),
      b: chunk('vendor.js'),
      c: chunk('embed.js', ['index.js', 'shared.js'], { moduleIds: ['/repo/apps/editor/src/views/EmbedView.tsx'] }),
      d: chunk('shared.js', ['vendor.js']),
      e: chunk('other.js'),
    }
    expect(collectEmbedChunks(bundle)).toEqual(['embed.js', 'shared.js'])
  })
})

describe('preloadDefaultFont', () => {
  beforeEach(() => {
    vi.resetModules()
    getFonts.mockReset()
    document.head.innerHTML = ''
  })
  const links = () => Array.from(document.head.querySelectorAll('link[rel="preload"]'))

  it('기본 폰트를 한 번만 미리 받는다', async () => {
    const { preloadDefaultFont, DEFAULT_FONT_FAMILY } = await import('./fontManager')
    getFonts.mockResolvedValue([{ name: DEFAULT_FONT_FAMILY, fileUrl: 'https://files.example.test/a.otf' }])
    await preloadDefaultFont()
    await preloadDefaultFont()
    expect(getFonts).toHaveBeenCalledTimes(1)
    expect(links()).toHaveLength(1)
    expect(links()[0].getAttribute('href')).toBe('https://files.example.test/a.otf')
    expect(links()[0].getAttribute('as')).toBe('font')
  })

  it('분할 폰트는 첫 조각만 미리 받고, 원본은 편집기가 열린 뒤 따로 받는다', async () => {
    const { preloadDefaultFont, prefetchOriginalDefaultFont, DEFAULT_FONT_FAMILY } = await import('./fontManager')
    const fetchMock = vi.fn().mockResolvedValue({ arrayBuffer: async () => new ArrayBuffer(0) })
    vi.stubGlobal('fetch', fetchMock)
    vi.useFakeTimers()
    try {
      getFonts.mockResolvedValue([{
        name: DEFAULT_FONT_FAMILY,
        fileUrl: 'https://files.example.test/a.otf',
        webSources: [{ url: 'https://files.example.test/base.woff2' }, { url: 'https://files.example.test/han.woff2' }],
      }])
      await preloadDefaultFont()
      expect(links().map((el) => el.getAttribute('href'))).toEqual(['https://files.example.test/base.woff2'])
      prefetchOriginalDefaultFont(10)
      expect(fetchMock).not.toHaveBeenCalled()
      vi.advanceTimersByTime(10)
      expect(fetchMock.mock.calls[0][0]).toBe('https://files.example.test/a.otf')
    } finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })

  it('목록 조회가 실패하거나 기본 폰트가 없으면 아무것도 하지 않는다', async () => {
    const { preloadDefaultFont } = await import('./fontManager')
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    getFonts.mockRejectedValue(new Error('network'))
    await expect(preloadDefaultFont()).resolves.toBeUndefined()
    expect(links()).toHaveLength(0)
  })
})
