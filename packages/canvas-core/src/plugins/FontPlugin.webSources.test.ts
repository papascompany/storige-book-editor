// @vitest-environment jsdom
// 글자 범위별로 나눠 받는 폰트: 첫 화면에서 필요 없는 조각은 받지 않고,
// 나중에 받은 조각이 도착하면 대체 글꼴로 재 둔 글자 폭을 버린다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import FontPlugin from './FontPlugin'
import { buildFontFaceCss, collectTextByFamily } from './fontWebSources'

const FAMILY = 'Split Sans'
const WEB = [
  { src: 'https://cdn.example/base.woff2', unicodeRange: 'U+0-2E7F' },
  { src: 'https://cdn.example/han.woff2', unicodeRange: 'U+4E00-9FFF' },
]

describe('buildFontFaceCss', () => {
  it('조각마다 규칙을 만들고, 분할이 없으면 원본 하나만 쓴다', () => {
    const split = buildFontFaceCss(FAMILY, 'https://cdn.example/full.otf', WEB)
    expect(split.match(/@font-face/g)).toHaveLength(2)
    expect(split).toContain('unicode-range: U+4E00-9FFF;')
    expect(split).not.toContain('full.otf')
    const plain = buildFontFaceCss(FAMILY, 'https://cdn.example/full.otf')
    expect(plain.match(/@font-face/g)).toHaveLength(1)
    expect(plain).not.toContain('unicode-range')
  })
})

describe('collectTextByFamily', () => {
  it('저장 JSON 의 그룹과 문자별 서식까지 모은다', () => {
    const found = collectTextByFamily([
      { type: 'i-text', text: '가나', fontFamily: 'A', styles: { 0: { 1: { fontFamily: 'B' } } } },
      { type: 'group', objects: [{ type: 'textbox', text: '漢字', fontFamily: 'A' }] },
      { type: 'rect' },
    ])
    expect(found.get('A')).toBe('가나漢字')
    expect(found.get('B')).toBe('가나')
  })
})

describe('FontPlugin 분할 폰트', () => {
  const load = vi.fn()
  const check = vi.fn()
  const listeners = new Map<string, (event: unknown) => void>()

  beforeEach(() => {
    load.mockReset().mockResolvedValue([])
    check.mockReset().mockReturnValue(false)
    listeners.clear()
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: {
        load,
        check,
        addEventListener: (name: string, fn: (event: unknown) => void) => listeners.set(name, fn),
        removeEventListener: (name: string) => listeners.delete(name),
      },
    })
  })
  afterEach(() => {
    document.getElementById('dynamic-font-faces')?.remove()
    Reflect.deleteProperty(document, 'fonts')
  })

  const create = (objects: unknown[], webSources?: typeof WEB) => {
    const canvas = { on: vi.fn(), off: vi.fn(), getObjects: () => objects, requestRenderAll: vi.fn() }
    const list = [{ name: FAMILY, src: 'https://cdn.example/full.otf', webSources }]
    const Plugin = FontPlugin as unknown as new (...args: unknown[]) => FontPlugin
    return { canvas, plugin: new Plugin(canvas, { emit: vi.fn() }, list, FAMILY) }
  }
  const text = (value: string) => ({
    type: 'i-text', text: value, fontFamily: FAMILY, dirty: false, initDimensions: vi.fn(), setCoords: vi.fn(),
  })

  it('쓰인 글자로 조각을 받고, 이미 받은 글자는 다시 요청하지 않는다', async () => {
    const { plugin } = create([], WEB)
    load.mockClear()
    await plugin.ensureTextGlyphs([text('漢字')])
    expect(load).toHaveBeenCalledWith(`40px "${FAMILY}"`, '漢字')
    load.mockClear()
    check.mockReturnValue(true)
    await plugin.ensureTextGlyphs([text('漢字')])
    expect(load).not.toHaveBeenCalled()
  })

  it('조각이 도착하면 폭 캐시를 비우고 그 폰트를 쓰는 텍스트만 다시 잰다', () => {
    const target = text('漢字')
    const other = { ...text('abc'), fontFamily: 'Other', initDimensions: vi.fn() }
    const { canvas } = create([target, other], WEB)
    fabric.charWidthsCache[FAMILY.toLowerCase()] = { normal_normal: { 漢: 1 } }
    listeners.get('loadingdone')?.({ fontfaces: [{ family: `"${FAMILY}"` }] })
    expect(fabric.charWidthsCache[FAMILY.toLowerCase()]).toBeUndefined()
    expect(target.initDimensions).toHaveBeenCalledTimes(1)
    expect(other.initDimensions).not.toHaveBeenCalled()
    expect(canvas.requestRenderAll).toHaveBeenCalled()
  })

  it('분할이 없는 폰트는 종전처럼 아무 이벤트도 걸지 않는다', async () => {
    const { plugin, canvas } = create([text('漢字')])
    load.mockClear()
    await plugin.prepareTextForExport([canvas as unknown as fabric.Canvas])
    expect(load).not.toHaveBeenCalled()
    expect(canvas.on).not.toHaveBeenCalled()
    expect(listeners.size).toBe(0)
  })

  it('정리하면 걸어 둔 이벤트를 모두 뗀다', () => {
    const { plugin, canvas } = create([], WEB)
    plugin.dispose()
    expect(canvas.off).toHaveBeenCalledTimes(2)
    expect(listeners.size).toBe(0)
  })
})
