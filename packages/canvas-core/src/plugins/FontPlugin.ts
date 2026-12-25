import { fabric } from 'fabric'
import Editor from '../Editor'
import FontFaceObserver from 'fontfaceobserver'
import { PluginBase } from '../plugin'
import { parseColorValue } from '../utils'
import { convertSvgTextToPath, OpenTypeFontResolver } from '../converters/svgTextToPath'
import { validateTextGlyphs as validateGlyphs } from '../converters/validateGlyphs'
import { dlog, dwarn } from '../utils/debugLog'
import { resolveFontFamily, type FontFamilyResolution } from './fontFamilyResolve'
import { buildFontFaceCss, collectTextByFamily, type FontWebSource } from './fontWebSources'

/**
 * 미등록 폰트 패밀리가 기본 폰트로 대체될 때 Editor 로 발행되는 이벤트 payload.
 * 같은 요청 패밀리에 대해 FontPlugin 인스턴스당 1회만 발행한다(편집기 토스트용).
 */
export interface FontSubstitutedEvent {
  /** 객체·JSON 에 적혀 있던 원문 패밀리(첫 항목, 따옴표 제거) */
  requested: string
  /** 실제로 적용·출력되는 기본 폰트 */
  applied: string
}
export const FONT_SUBSTITUTED_EVENT = 'fontSubstituted'

// FontSource 인터페이스 정의 (src 사용)
interface FontSource {
  name: string
  /** 원본 파일 — PDF 외곽선은 항상 이 파일을 쓴다 */
  src: string
  /** 화면용 분할 WOFF2(첫 항목 = 기본 글자). 없으면 src 를 화면에도 쓴다 */
  webSources?: FontWebSource[]
}

// 한글 유니코드 정규화 함수들
const normalizeToNFC = (text: string): string => {
  try {
    return text.normalize('NFC')
  } catch (e) {
    dwarn('font', 'NFC 정규화 실패:', text, e)
    return text
  }
}

const normalizeToNFD = (text: string): string => {
  try {
    return text.normalize('NFD')
  } catch (e) {
    dwarn('font', 'NFD 정규화 실패:', text, e)
    return text
  }
}

// NFD와 NFC 둘 다 반환하는 함수 (매칭용)
const getNormalizedVariants = (text: string): string[] => {
  const nfc = normalizeToNFC(text.trim())
  const nfd = normalizeToNFD(text.trim())

  // 중복 제거하여 반환
  return nfc === nfd ? [nfc] : [nfc, nfd]
}

// 기본 폰트 이름 정규화 (NFD 사용 - 서버와 일관성)
const normalizeFontName = (fontName: string): string => {
  try {
    return normalizeToNFD(fontName.trim())
  } catch (e) {
    dwarn('font', '폰트명 정규화 실패:', fontName, e)
    return fontName.trim()
  }
}

// 모든 폰트 정규화는 NFD를 기본으로 사용

// 폰트 테스트용 정규화된 텍스트 생성
const createNormalizedTestText = (): string => {
  const testTexts = [
    'ABCabc123',
    '가나다라마',
    '한글테스트',
    '字体测试',
    'フォント',
    'Test Font',
    '🔤📝' // 이모지도 테스트
  ]

  return testTexts.map((text) => normalizeToNFD(text)).join('')
}

/** 분할 폰트의 기본 조각에 반드시 들어 있는 글자 */
const BASE_TEST_TEXT = 'ABCabc123가나다라마'

// 폰트 매칭 함수 (NFD/NFC 교차 비교)
const findFontVariantMatch = (targetName: string, loadedFonts: Map<string, any>): string | null => {
  const targetVariants = getNormalizedVariants(targetName)

  for (const [loadedName] of loadedFonts) {
    const loadedVariants = getNormalizedVariants(loadedName)

    // 어떤 조합이라도 일치하면 매칭 성공
    for (const targetVar of targetVariants) {
      for (const loadedVar of loadedVariants) {
        if (targetVar === loadedVar) {
          dlog('font', `✅ 폰트 매칭 성공: ${targetName} → ${loadedName}`)
          return loadedName
        }
      }
    }
  }

  return null
}

// FontPlugin 클래스
class FontPlugin extends PluginBase {
  name = 'FontPlugin'
  hotkeys = []
  events = []
  private fontLoadingStatus = new Map<string, 'loading' | 'loaded' | 'failed'>()
  private loadingQueue = new Map<
    string,
    Array<{ object: fabric.Object; resolve: Function; reject: Function }>
  >()
  // 폰트 이름(정규화 변형 포함) → WOFF2 URL 매핑
  private fontUrlByName = new Map<string, string>()
  // 폰트 바이너리 fetch용 프록시 (문자열: 베이스 URL, 함수: URL 리라이터)
  private fontProxy?: string | ((originalUrl: string) => string)
  // woff2ToTtf API 베이스 URL (예: https://api.papascompany.co.kr/api).
  // 프로덕션에서 에디터는 Vercel(editor.papascompany.co.kr)에서 서빙되므로
  // 상대 경로 '/api/woff2ToTtf' 는 Vercel 오리진으로 잘못 해석되어 404 가 난다.
  // 반드시 NestJS API 오리진을 가리켜야 한다.
  private apiBaseUrl?: string
  // TTF buffer 캐시 (fontFamily별로 캐싱)
  private ttfBufferCache = new Map<string, ArrayBuffer>()
  // TTF buffer 실패(음수) 캐시 — URL 없음/woff2ToTtf 실패한 폰트를 기억해
  // 같은 폰트의 텍스트가 여럿일 때 반복 fetch/실패를 1회로 줄인다(PDF 저장·글리프검증 속도).
  private ttfBufferFailed = new Set<string>()
  // 파싱된 opentype.Font 캐시 — 아웃라인(getPath) 시 TTF buffer 재파싱 비용 제거.
  // 키: 폰트패밀리(요청 원본 이름). PDF 저장에서 같은 폰트 텍스트가 여럿이어도 1회만 파싱.
  private opentypeFontCache = new Map<string, any>()
  // 기본 폰트(생성자 인자) — 미등록 패밀리의 대체 대상(fontFamilyResolve 참조).
  private defaultFontName = ''
  // 기본 폰트로 대체된 요청 패밀리 → 적용 폰트. 이벤트는 패밀리당 1회만 발행하고,
  // 늦게 구독하는 편집기(ready 이후)가 지난 대체 내역을 재생할 수 있게 보관한다.
  private substitutions = new Map<string, string>()
  // 글자 범위별로 나눠 받는 패밀리(정규화 이름). 나머지 폰트는 종전 경로 그대로다.
  private splitFamilies = new Set<string>()
  private readonly onFontsLoaded = (event: Event): void => this.handleFontsLoaded(event)
  private readonly onTextEvent = (event: fabric.IEvent): void => {
    if (event.target) void this.ensureTextGlyphs([event.target])
  }

  constructor(
    canvas: fabric.Canvas,
    editor: Editor,
    fontList: FontSource[],
    defaultFont: string,
    apiBaseUrl?: string
  ) {
    super(canvas, editor, {})

    // woff2ToTtf 호출에 사용할 API 베이스 URL 저장 (끝의 슬래시 제거).
    this.apiBaseUrl = apiBaseUrl?.replace(/\/$/, '') || undefined
    this.defaultFontName = defaultFont
    for (const font of fontList) {
      if (font.webSources && font.webSources.length > 1) this.splitFamilies.add(normalizeFontName(font.name))
    }
    if (this.splitFamilies.size > 0 && document.fonts) {
      document.fonts.addEventListener?.('loadingdone', this.onFontsLoaded)
      canvas.on('text:changed', this.onTextEvent)
      canvas.on('object:added', this.onTextEvent)
    }

    dlog('font', 'create fonts', fontList.length)
    this.createFontCSS(fontList)
      .then(() => {
        // CSS 적용 후 기본 폰트와 주요 폰트들을 실제로 로드
        return this.preloadEssentialFonts(fontList, defaultFont)
      })
      .catch((err) => {
        console.error('초기 폰트 로딩 실패:', err)
      })
  }

  dispose(): void {
    if (this.splitFamilies.size > 0) {
      document.fonts?.removeEventListener?.('loadingdone', this.onFontsLoaded)
      this._canvas.off('text:changed', this.onTextEvent)
      this._canvas.off('object:added', this.onTextEvent)
    }
    super.dispose()
  }

  /** 나중에 받은 글자 조각이 도착하면, 대체 글꼴 폭으로 재 둔 텍스트를 다시 재고 그린다. */
  private handleFontsLoaded(event: Event): void {
    const faces = (event as Event & { fontfaces?: FontFace[] }).fontfaces ?? []
    const families = new Set<string>()
    for (const face of faces) {
      const family = normalizeFontName(face.family.replace(/^["']|["']$/g, ''))
      if (this.splitFamilies.has(family)) families.add(family)
    }
    if (families.size > 0) this.remeasureTexts(families, this._canvas)
  }

  private remeasureTexts(families: Set<string>, canvas: fabric.Canvas): void {
    // fabric 은 글자 폭을 패밀리별로 캐시한다 — 비우지 않으면 대체 글꼴의 폭이 계속 쓰인다.
    // 객체에는 NFC·NFD 어느 쪽 이름도 올 수 있어 두 표기를 모두 비운다.
    families.forEach((family) => getNormalizedVariants(family).forEach((name) => fabric.util.clearFabricFontCache(name)))
    let changed = false
    const visit = (obj: fabric.Object): boolean => {
      let touched = false
      const children = (obj as fabric.Group)._objects
      if (Array.isArray(children)) {
        for (const child of children) touched = visit(child) || touched
      } else if (Array.from(collectTextByFamily([obj]).keys()).some((name) => families.has(normalizeFontName(name)))) {
        ;(obj as fabric.Text).initDimensions()
        obj.setCoords()
        touched = true
      }
      if (touched) {
        obj.dirty = true
        changed = true
      }
      return touched
    }
    canvas.getObjects().forEach(visit)
    if (changed) canvas.requestRenderAll()
  }

  /**
   * 텍스트에 쓰인 글자의 폰트 조각을 받는다. 분할 폰트가 아니거나 이미 받았으면 즉시 끝난다.
   * @returns 새로 받은 패밀리
   */
  public async ensureTextGlyphs(objects: readonly unknown[], timeoutMs = 5000): Promise<Set<string>> {
    const loaded = new Set<string>()
    if (this.splitFamilies.size === 0 || !document.fonts) return loaded
    const jobs: Promise<void>[] = []
    collectTextByFamily(objects).forEach((text, name) => {
      const family = normalizeFontName(this.resolveFontFamily(name).family)
      if (!this.splitFamilies.has(family)) return
      const spec = `40px "${family}"`
      if (document.fonts.check(spec, text)) return
      jobs.push(
        document.fonts.load(spec, text).then(
          () => void loaded.add(family),
          (err) => dwarn('font', `글자 조각 로드 실패: ${family}`, err),
        ),
      )
    })
    if (jobs.length === 0) return loaded
    let timer: ReturnType<typeof setTimeout> | undefined
    await Promise.race([
      Promise.all(jobs),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs)
      }),
    ])
    clearTimeout(timer)
    return loaded
  }

  /** PDF 저장 직전 — 모든 글자 조각을 받고 글자 폭을 원본 폰트 기준으로 맞춘다. */
  public async prepareTextForExport(canvases: fabric.Canvas[]): Promise<void> {
    if (this.splitFamilies.size === 0) return
    const loaded = await this.ensureTextGlyphs(canvases.flatMap((c) => c.getObjects()), 15000)
    if (loaded.size > 0) canvases.forEach((canvas) => this.remeasureTexts(loaded, canvas))
  }

  // WASM 경로 설정자 제거

  loadFont(font: FontSource): Promise<void> {
    // 기본 NFD로 정규화
    const serverFontName = normalizeFontName(font.name)

    // 이미 로드된 폰트는 스킵
    if (this.fontLoadingStatus.get(serverFontName) === 'loaded') {
      return Promise.resolve()
    }

    // 로딩 중인 폰트는 대기
    if (this.fontLoadingStatus.get(serverFontName) === 'loading') {
      return new Promise((resolve, reject) => {
        if (!this.loadingQueue.has(serverFontName)) {
          this.loadingQueue.set(serverFontName, [])
        }
        this.loadingQueue.get(serverFontName)!.push({ object: null, resolve, reject })
      })
    }

    this.fontLoadingStatus.set(serverFontName, 'loading')

    // 브라우저 네이티브 CSS Font Loading API 사용
    return this.loadFontNative(serverFontName)
      .then(() => {
        this.fontLoadingStatus.set(serverFontName, 'loaded')
        this.processLoadingQueue(serverFontName, true)
      })
      .catch((err) => {
        console.error(`❌ 폰트 로딩 실패: ${serverFontName}`, err)
        this.fontLoadingStatus.set(serverFontName, 'failed')
        this.processLoadingQueue(serverFontName, false, err)
        throw err
      })
  }

  /**
   * 브라우저 네이티브 CSS Font Loading API를 사용한 폰트 로딩
   * FontFaceObserver보다 더 정확하고 신뢰할 수 있음
   */
  private async loadFontNative(fontName: string): Promise<void> {
    if (!document.fonts) {
      // CSS Font Loading API 미지원 브라우저 (폴백)
      dwarn('font', 'CSS Font Loading API 미지원, FontFaceObserver 사용')
      const fontFaceObserver = new FontFaceObserver(fontName)
      const testText = createNormalizedTestText()
      await fontFaceObserver.load(testText, 5000)
      return
    }

    try {
      // 1. 네이티브 API로 폰트 로드 요청
      // 분할 폰트는 기본 글자 조각만 시험한다 — 한자를 넣으면 쓰지 않는 조각까지 받는다.
      const testText = this.splitFamilies.has(fontName) ? BASE_TEST_TEXT : createNormalizedTestText()
      const fontSpec = `40px "${fontName}"`

      await document.fonts.load(fontSpec, testText)

      // 2. 폰트가 실제로 사용 가능한지 검증
      const isReady = document.fonts.check(fontSpec)
      if (!isReady) {
        throw new Error(`폰트 로드는 완료되었으나 사용 불가: ${fontName}`)
      }

      // 3. 브라우저가 폰트 메트릭을 완전히 계산할 시간 확보
      // requestAnimationFrame 2회 + 추가 대기
      // ⚠️ 숨김 탭/오프스크린 iframe 에서는 RAF 가 정지해 영원히 대기 → setTimeout 과 race (applyFont 와 동일).
      const rafOrTimeout = () =>
        Promise.race([
          new Promise<void>(resolve => requestAnimationFrame(() => resolve())),
          new Promise<void>(resolve => setTimeout(resolve, 200)),
        ])
      await rafOrTimeout()
      await rafOrTimeout()
      await new Promise(resolve => setTimeout(resolve, 30))

      // 4. 최종 검증
      const finalCheck = document.fonts.check(fontSpec)
      if (!finalCheck) {
        throw new Error(`폰트 최종 검증 실패: ${fontName}`)
      }

    } catch (error) {
      console.error(`네이티브 폰트 로딩 실패: ${fontName}`, error)
      throw error
    }
  }

  beforeLoad(): Promise<void> {
    return Promise.resolve()
  }

  /**
   * 폰트 리소스만 로드 (객체에 적용하지 않음)
   * loadJSON 전 사전 로딩용
   */
  public async ensureFontLoaded(name: string): Promise<void> {
    // 미등록 패밀리는 기본 폰트로 해석 — 브라우저가 알지 못하는 이름을 '로드 완료'로
    // 오판(document.fonts.check 는 미지 패밀리에 true)하던 경로를 기본 폰트 로드로 바꾼다.
    const resolvedName = this.resolveFontFamily(name).family
    const matchedFont = findFontVariantMatch(resolvedName, this.fontLoadingStatus)
    const targetFont = matchedFont || normalizeFontName(resolvedName)

    // 이미 로드된 폰트
    if (this.fontLoadingStatus.get(targetFont) === 'loaded') {
      return
    }

    // 로딩 중인 폰트는 대기
    if (this.fontLoadingStatus.get(targetFont) === 'loading') {
      return new Promise((resolve, reject) => {
        if (!this.loadingQueue.has(targetFont)) {
          this.loadingQueue.set(targetFont, [])
        }
        this.loadingQueue.get(targetFont)!.push({ object: null, resolve, reject })
      })
    }

    // 새로운 폰트 로딩 (객체 없이)
    return this.loadFontWithRetry(targetFont, null, 1)
  }

  /**
   * 이미 로드된 폰트를 객체에 안전하게 적용
   * afterLoad에서 실제 객체에 적용할 때 사용
   */
  public async applyFontToObject(object: fabric.Object, name: string): Promise<void> {
    // 미등록 패밀리는 객체 자체를 기본 폰트로 바꾼다 — 화면·글리프 검증·PDF 벡터화가
    // 모두 같은 폰트를 보게 하는 지점(WYSIWYG). 대체 시 fontSubstituted 이벤트 1회.
    const resolvedName = this.resolveFontFamily(name).family
    const matchedFont = findFontVariantMatch(resolvedName, this.fontLoadingStatus)
    const targetFont = matchedFont || normalizeFontName(resolvedName)

    // 폰트가 로드되지 않았으면 먼저 로드
    if (this.fontLoadingStatus.get(targetFont) !== 'loaded') {
      dwarn('font', `폰트가 로드되지 않음, 먼저 로드 시도: ${targetFont}`)
      await this.ensureFontLoaded(targetFont)
    }

    // 1. 폰트 설정
    object.set('fontFamily', targetFont)

    // 2. 브라우저가 폰트 메트릭을 계산할 시간 확보
    // ⚠️ requestAnimationFrame 은 백그라운드/숨김 탭(임베드 iframe 비활성)에서 정지되어
    //   영원히 대기할 수 있다 → 폰트 적용(afterLoad)이 hang → 복원 콜백 미발화.
    //   setTimeout 과 race 하여 RAF 정지 시에도 진행 보장.
    const rafOrTimeout = () =>
      Promise.race([
        new Promise<void>(resolve => requestAnimationFrame(() => resolve())),
        new Promise<void>(resolve => setTimeout(resolve, 200)),
      ])
    await rafOrTimeout()
    await rafOrTimeout()

    // 3. 크기 재계산 (폰트 메트릭이 반영된 후)
    object.initDimensions()
    object.dirty = true
    object.setCoords()

    // 4. 렌더링
    this._canvas.requestRenderAll()
  }

  /**
   * 레거시 호환용: 폰트 로드 + 적용을 한 번에
   * @deprecated 새 코드에서는 ensureFontLoaded()와 applyFontToObject()를 분리해서 사용하세요
   */
  public async applyFont(name: string, object: fabric.Object | null): Promise<void> {
    // 폰트 로드 먼저
    await this.ensureFontLoaded(name)

    // 객체가 있으면 적용
    if (object) {
      await this.applyFontToObject(object, name)
    }
  }

  /**
   * 요청 패밀리를 라이브러리 기준으로 해석한다(미등록 → 기본 폰트 대체).
   * 대체가 일어나면 요청 패밀리당 1회 `fontSubstituted` 이벤트를 Editor 로 발행한다.
   * 규칙·가드는 fontFamilyResolve.ts 참조.
   */
  public resolveFontFamily(requested: string): FontFamilyResolution {
    const resolution = resolveFontFamily(requested, this.fontUrlByName, this.defaultFontName)
    if (resolution.substituted) {
      this.noteSubstitution(resolution)
    }
    return resolution
  }

  /** 지금까지 기본 폰트로 대체된 요청 패밀리 → 적용 폰트(늦은 구독자 재생용 스냅샷) */
  public getFontSubstitutions(): Array<FontSubstitutedEvent> {
    return Array.from(this.substitutions.entries()).map(([requested, applied]) => ({
      requested,
      applied
    }))
  }

  /**
   * 캔버스에 이미 올라온 텍스트 객체의 미등록 폰트를 기본 폰트로 정규화한다(복원 경로용).
   *
   * 세션 복원(`core.loadFromJSON`, 임베드 세션·로컬 백업)은 ServicePlugin.loadJSON 의
   * beforeLoad/afterLoad 를 거치지 않아 applyFontToObject 가 호출되지 않는다 — 저장본의
   * 'Times New Roman' 등이 화면에 브라우저 대체 글꼴로 그대로 남고, PDF 저장 시점에야
   * 기본 폰트로 벡터화돼 화면과 출력이 달라진다. 복원 직후 이 메서드를 호출해 객체의
   * 기본 fontFamily 와 styles 의 문자별 fontFamily 를 같은 규칙으로 맞춘다(WYSIWYG).
   *
   * 그룹은 재귀 처리한다. 변경이 있으면 치수 재계산 뒤 렌더를 요청하고 변경 객체 수를 돌려준다.
   * 대체 이벤트(fontSubstituted)는 resolveFontFamily 가 요청 패밀리당 1회 발행한다.
   */
  public normalizeCanvasFonts(canvas: fabric.Canvas = this._canvas): number {
    if (!canvas || typeof canvas.getObjects !== 'function') return 0
    let changed = 0

    const visit = (obj: fabric.Object): void => {
      const anyObj = obj as fabric.Object & {
        fontFamily?: string
        styles?: Record<string, Record<string, { fontFamily?: string }>>
        _objects?: fabric.Object[]
      }
      if (obj.type === 'text' || obj.type === 'i-text' || obj.type === 'textbox') {
        let touched = false
        if (typeof anyObj.fontFamily === 'string' && anyObj.fontFamily) {
          const r = this.resolveFontFamily(anyObj.fontFamily)
          if (r.substituted) {
            obj.set('fontFamily', r.family)
            touched = true
          }
        }
        const styles = anyObj.styles
        if (styles && typeof styles === 'object') {
          for (const line of Object.values(styles)) {
            if (!line || typeof line !== 'object') continue
            for (const charStyle of Object.values(line)) {
              if (!charStyle || typeof charStyle.fontFamily !== 'string' || !charStyle.fontFamily) continue
              const r = this.resolveFontFamily(charStyle.fontFamily)
              if (r.substituted) {
                charStyle.fontFamily = r.family
                touched = true
              }
            }
          }
        }
        if (touched) {
          const t = obj as fabric.Text
          if (typeof t.initDimensions === 'function') t.initDimensions()
          obj.dirty = true
          obj.setCoords()
          changed += 1
        }
      }
      if (Array.isArray(anyObj._objects)) {
        anyObj._objects.forEach(visit)
      }
    }

    canvas.getObjects().forEach(visit)
    if (changed > 0) canvas.requestRenderAll()
    return changed
  }

  private noteSubstitution(resolution: FontFamilyResolution): void {
    const key = resolution.primary || resolution.requested
    if (this.substitutions.has(key)) return
    this.substitutions.set(key, resolution.family)
    dwarn('font', `미등록 폰트 → 기본 폰트 대체: "${key}" → "${resolution.family}"`)
    const payload: FontSubstitutedEvent = { requested: key, applied: resolution.family }
    try {
      this._editor?.emit?.(FONT_SUBSTITUTED_EVENT, payload)
    } catch (err) {
      dwarn('font', 'fontSubstituted 이벤트 발행 실패', err)
    }
  }

  /**
   * TTF 버퍼를 폰트패밀리별로 캐싱하여 반환
   * @param fontFamily - 폰트 패밀리 이름
   * @returns TTF buffer (ArrayBuffer)
   */
  private async getTtfBuffer(fontFamily: string): Promise<ArrayBuffer> {
    // 캐시 확인
    if (this.ttfBufferCache.has(fontFamily)) {
      dlog('font', `✅ TTF buffer cache hit: ${fontFamily}`)
      return this.ttfBufferCache.get(fontFamily)!
    }
    // 음수 캐시: 직전에 실패한 폰트는 네트워크 재시도 없이 즉시 실패 처리
    if (this.ttfBufferFailed.has(fontFamily)) {
      throw new Error(`TTF buffer unavailable (cached miss): ${fontFamily}`)
    }

    dlog('font', `📥 TTF buffer cache miss, fetching: ${fontFamily}`)

    try {
      // 폰트 파일 URL 가져오기 (woff2 / ttf / otf 가능).
      // 미등록 패밀리는 기본 폰트 URL 로 해석 — 종전에는 여기서 throw → convertTextToPath 가
      // null → ServicePlugin 이 화면 2배 래스터(PNG)로 폴백했다. 이제 기본 폰트로 벡터화한다.
      const resolved = this.resolveFontFamily(fontFamily)
      const fontUrl = this._getWoff2FontUrl(resolved.family)
      if (!fontUrl) {
        throw new Error(`WOFF2 font URL not found for: ${fontFamily}`)
      }

      let ttfBuffer: ArrayBuffer

      // Fast-path: 원본이 이미 TTF/OTF 면 opentype.js 가 직접 파싱 가능하므로
      // 서버 변환(woff2ToTtf) 없이 폰트 바이트를 그대로 받아온다.
      // (?query 가 붙은 URL 도 대응하기 위해 확장자를 정규화 후 검사)
      const pathname = fontUrl.split(/[?#]/)[0].toLowerCase()
      const isSfnt = pathname.endsWith('.ttf') || pathname.endsWith('.otf')

      if (isSfnt) {
        dlog('font', `⏩ TTF/OTF 원본 직접 로드 (변환 스킵): ${fontUrl}`)
        ttfBuffer = await this.fetchFontArrayBuffer(fontUrl)
      } else {
        // woff2 → TTF 변환은 서버(NestJS API)에서 수행.
        // ⚠️ 반드시 API 오리진을 향해야 한다. 상대 '/api/woff2ToTtf' 는
        //   프로덕션(Vercel 에디터 오리진)에서 404 가 난다.
        // apiBaseUrl 은 전역 프리픽스 '/api' 까지 포함 (예: https://api.papascompany.co.kr/api).
        // NestJS 라우트는 'library/woff2ToTtf' → 최종 '/api/library/woff2ToTtf'.
        // apiBaseUrl 미주입(레거시/테스트) 시 상대 경로 폴백.
        const base = this.apiBaseUrl ?? '/api'
        const endpoint = `${base}/library/woff2ToTtf`
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            woff2Url: fontUrl
          })
        })

        if (!response.ok) {
          throw new Error(`woff2ToTtf API failed: ${response.status} ${response.statusText}`)
        }

        ttfBuffer = await response.arrayBuffer()
      }

      dlog('font', `✅ TTF buffer received: ${ttfBuffer.byteLength} bytes`)

      // 캐시에 저장
      this.ttfBufferCache.set(fontFamily, ttfBuffer)

      return ttfBuffer
    } catch (err) {
      // 실패 폰트 기록 → 같은 폰트 재요청 시 즉시 단락(반복 fetch 방지)
      this.ttfBufferFailed.add(fontFamily)
      throw err
    }
  }

  /**
   * 폰트패밀리의 파싱된 opentype.Font 를 반환(캐싱).
   * 아웃라인(getPath)·글리프 처리에 쓰인다. 실패 시 throw — 호출부에서 폴백 처리.
   * @param fontFamily 폰트 패밀리 이름
   */
  private async getOpenTypeFont(fontFamily: string): Promise<any> {
    const cached = this.opentypeFontCache.get(fontFamily)
    if (cached) return cached

    const ttfBuffer = await this.getTtfBuffer(fontFamily)
    const opentype = await import('opentype.js')
    const font = opentype.parse(ttfBuffer)
    this.opentypeFontCache.set(fontFamily, font)
    return font
  }

  /**
   * 텍스트 객체를 path 객체로 변환
   * SVG 기반 벡터화 (convertSvgTextToPath 사용)
   *
   * ### 지원 기능:
   * - ✅ 회전 (angle), 기울임 (skewX, skewY), 반전 (flipX, flipY)
   * - ✅ 혼합 스타일 (runs) - fontSize, fontWeight, fill 등
   * - ✅ 다중 줄 텍스트
   *
   * @param textObj - 변환할 텍스트 객체 (Text, IText, Textbox)
   * @returns 벡터화된 Group 객체 (실패 시 null)
   */
  public async convertTextToPath(
    textObj: fabric.Text | fabric.IText | fabric.Textbox
  ): Promise<fabric.Object | null> {
    try {
      dlog('font', `🔄 SVG 기반 텍스트 벡터화 시작: "${textObj.text}" (${textObj.fontFamily})`)

      // 1. textObj를 SVG로 변환
      const svgString = textObj.toSVG()

      // 2. 기본 폰트와 styles 속성의 모든 폰트 수집
      const fontFamily = textObj.fontFamily || 'Arial'
      const fontsToLoad = new Set<string>([fontFamily])

      // styles 속성에서 사용된 폰트도 수집
      const styles = (textObj as any).styles
      if (styles && typeof styles === 'object') {
        Object.values(styles).forEach((lineStyles: any) => {
          if (lineStyles && typeof lineStyles === 'object') {
            Object.values(lineStyles).forEach((charStyle: any) => {
              if (charStyle?.fontFamily && typeof charStyle.fontFamily === 'string') {
                fontsToLoad.add(charStyle.fontFamily)
              }
            })
          }
        })
      }

      dlog('font', `📦 벡터화에 필요한 폰트: ${Array.from(fontsToLoad).join(', ')}`)

      // 3. 사용된 모든 폰트를 opentype.Font 로 파싱해 리졸버 맵 구성(혼합폰트 정확도).
      //    키는 SVG 의 font-family 매칭을 위해 "원본 이름 + 정규화(NFD/NFC) 변형" 모두 등록.
      //    (fabric 은 applyFontToObject 에서 정규화된 이름을 객체에 적용 → SVG 에도 정규화명이 나온다.)
      //    한 폰트라도 실패하면 그 폰트만 스킵(기본 폰트로 폴백) — 절대 throw 안 함.
      const fontByFamily = new Map<string, any>()
      for (const font of fontsToLoad) {
        try {
          const otFont = await this.getOpenTypeFont(font)
          for (const variant of getNormalizedVariants(font)) {
            fontByFamily.set(variant, otFont)
          }
          fontByFamily.set(font, otFont)
          dlog('font', `✅ opentype.Font ready for vectorization: ${font}`)
        } catch (err) {
          dwarn('font', `⚠️ opentype.Font 로드 실패, 기본폰트 폴백 예정: ${font}`, err)
        }
      }

      // 4. 기본 폰트(폴백)의 TTF buffer (convertSvgTextToPath 에 전달)
      const mainTtfBuffer = await this.getTtfBuffer(fontFamily)

      // 5. 혼합폰트 리졸버: tspan 의 font-family → 해당 opentype.Font.
      //    정규화 변형까지 시도 후 미스면 null 반환(→ 컨버터가 기본폰트로 폴백).
      const fontResolver: OpenTypeFontResolver = (family: string) => {
        if (!family) return null
        const direct = fontByFamily.get(family)
        if (direct) return direct
        for (const variant of getNormalizedVariants(family)) {
          const v = fontByFamily.get(variant)
          if (v) return v
        }
        return null
      }

      // 6. SVG text → path 변환 (혼합폰트 리졸버 전달)
      //    각 tspan 은 자기 font-family 로 아웃라인되며, 미해결 폰트는 기본 폰트로 폴백.
      dlog('font', '🔄 Converting SVG text to paths...')
      const { svg: pathSvg } = await convertSvgTextToPath(mainTtfBuffer, svgString, fontResolver)

      // 4. Fabric.js로 로드
      return new Promise((resolve, reject) => {
        fabric.loadSVGFromString(pathSvg, (objects) => {
          if (!objects || objects.length === 0) {
            console.error('❌ No objects loaded from SVG')
            reject(new Error('Failed to load SVG'))
            return
          }

          const group = new fabric.Group(objects)
          dlog('font', `✅ 텍스트 벡터화 완료: "${textObj.text}"`)
          resolve(group)
        })
      })
    } catch (error) {
      console.error('텍스트 벡터화 중 오류:', error)
      return null
    }
  }

  private buildProxiedUrl(originalUrl: string): string {
    if (!this.fontProxy) return originalUrl
    if (typeof this.fontProxy === 'function') {
      return this.fontProxy(originalUrl)
    }
    const hasQuery = this.fontProxy.includes('?')
    const joiner = hasQuery ? '&' : '?'
    return `${this.fontProxy}${joiner}url=${encodeURIComponent(originalUrl)}`
  }

  private async fetchFontArrayBuffer(originalUrl: string): Promise<ArrayBuffer> {
    const url = this.buildProxiedUrl(originalUrl)
    const response = await fetch(url)
    if (!response.ok) {
      throw new Error(`폰트 다운로드 실패: ${response.status} ${response.statusText} (${url})`)
    }
    return await response.arrayBuffer()
  }

  // 필수 폰트들을 미리 로드하는 함수
  private async preloadEssentialFonts(fontList: FontSource[], defaultFont: string): Promise<void> {

    try {
      // 기본 폰트를 fontList에서 찾기 (정확한 매칭)
      const normalizedDefaultFont = normalizeFontName(defaultFont)
      const defaultFontInfo = fontList.find((font) => {
        const normalizedFontName = normalizeFontName(font.name)
        return normalizedFontName === normalizedDefaultFont
      })

      if (defaultFontInfo) {
        // 기본 폰트를 실제로 로드
        await this.loadFont(defaultFontInfo)
      } else {
        dwarn('font', `❌ 기본 폰트를 fontList에서 찾을 수 없음: ${defaultFont}`)
      }
    } catch (err) {
      console.error('필수 폰트 로딩 중 오류:', err)
    }
  }

  private applyFallbackFont(object: fabric.Object): void {
    object.set('fontFamily', 'Arial, sans-serif')
    object.setCoords()
    this._canvas.requestRenderAll()
  }

  private async processLoadingQueue(fontName: string, success: boolean, error?: any): Promise<void> {
    const queue = this.loadingQueue.get(fontName)
    if (!queue) return

    // 대기 중인 모든 요청 처리
    for (const { object, resolve, reject } of queue) {
      if (success) {
        // 폰트 로드 성공
        if (object) {
          // 객체가 있으면 안전하게 적용
          try {
            await this.applyFontToObject(object, fontName)
            resolve()
          } catch (err) {
            console.error('폰트 적용 중 오류:', err)
            this.applyFallbackFont(object)
            reject(err)
          }
        } else {
          // 객체 없음 (폰트 리소스만 로드)
          resolve()
        }
      } else {
        // 폰트 로드 실패
        if (object) {
          this.applyFallbackFont(object)
        }
        reject(error)
      }
    }

    this.loadingQueue.delete(fontName)
  }

  private async loadFontWithRetry(
    name: string,
    object: fabric.Object | null,
    retries: number
  ): Promise<void> {
    this.fontLoadingStatus.set(name, 'loading')

    for (let i = 0; i < retries; i++) {
      try {
        // 1. 네이티브 API로 폰트 리소스 로딩
        await this.loadFontNative(name)

        this.fontLoadingStatus.set(name, 'loaded')

        // 2. 객체가 있으면 폰트 적용 (선택적)
        if (object) {
          await this.applyFontToObject(object, name)
        }

        // 3. 대기열의 다른 요청들도 처리
        await this.processLoadingQueue(name, true)
        return
      } catch (err) {
        dwarn('font', `폰트 로딩 시도 ${i + 1}/${retries} 실패:`, name, err)

        if (i === retries - 1) {
          // 최종 실패 시 처리
          this.fontLoadingStatus.set(name, 'failed')
          if (object) {
            this.applyFallbackFont(object)
          }
          await this.processLoadingQueue(name, false, err)
          throw new Error(`폰트 로딩 최종 실패: ${name}`)
        } else {
          // 지수적 백오프로 재시도 대기
          await new Promise((resolve) => setTimeout(resolve, 1000 * Math.pow(2, i)))
        }
      }
    }
  }

  private createFontCSS(arr: FontSource[]): Promise<void> {
    return new Promise((resolve) => {
      let code = ''
      arr.forEach((item) => {
        if (
          ['arial', 'serif', 'sans-serif', 'monospace', 'cursive', 'fantasy'].includes(
            item.name.toLowerCase()
          )
        )
          return

        // 기본 NFD로 정규화하고 모든 정규화 변형(NFD/NFC)을 맵에 저장
        const serverFontName = normalizeFontName(item.name)
        const nameVariants = getNormalizedVariants(item.name)
        for (const variant of nameVariants) {
          this.fontUrlByName.set(variant, item.src)
        }

        code += buildFontFaceCss(serverFontName, item.src, item.webSources)
      })

      if (!code) {
        resolve()
        return
      }

      const styleId = 'dynamic-font-faces'
      let style = document.getElementById(styleId) as HTMLStyleElement | null

      // 이미 붙어 있는 CSS 와 완전히 동일하면 재기입도 정착 대기(rAF+300ms)도 건너뛴다.
      // @font-face 규칙은 textContent 대입 시점에 CSSOM 에 동기 반영되므로, 내용이 같다면
      // 앞서 만들어진 규칙이 그대로 유효하고 브라우저가 다시 파싱할 것도 없다.
      // createFontCSS 는 생성자에서만 호출되므로 이 분기가 걸리는 경우는 **같은 폰트 목록으로
      // FontPlugin 이 재생성될 때**다(에디터 재초기화·StrictMode 이중 마운트 등).
      // ⚠️ fontUrlByName 채우기는 위 forEach 에서 이미 끝났다 — 스킵해도 새 인스턴스의
      //    URL 맵은 정상 구성된다. 이 검사를 forEach 앞으로 올리면 맵이 빈 채로 남는다.
      if (style && style.textContent === code) {
        dlog('font', '📝 폰트 CSS 동일 — 재기입/정착 대기 스킵')
        resolve()
        return
      }

      if (!style) {
        style = document.createElement('style')
        style.id = styleId
        document.head.appendChild(style)
      }

      style.textContent = code

      dlog('font', '📝 폰트 CSS 생성 완료 (NFD 기본 사용)')

      // CSS가 완전히 적용될 시간을 충분히 제공
      requestAnimationFrame(() => {
        // 브라우저가 CSS를 파싱하고 폰트 정보를 준비할 시간 제공
        setTimeout(() => {
          dlog('font', '📝 폰트 CSS 적용 대기 완료')
          resolve()
        }, 300) // 100ms에서 300ms로 증가
      })
    })
  }

  /**
   * 텍스트가 현재 폰트에서 지원되는지 검증 (클라이언트 측 처리)
   * @param text 검증할 텍스트
   * @param fontFamily 폰트 이름
   * @returns 검증 결과 { hasMissingGlyphs: boolean, missingChars: string[] }
   */
  public async validateTextGlyphs(
    text: string,
    fontFamily: string
  ): Promise<{ hasMissingGlyphs: boolean; missingChars: string[] }> {
    try {
      dlog('font', `🔍 [validateTextGlyphs] 시작 - 폰트: "${fontFamily}", 텍스트 길이: ${text.length}`)

      // 1. TTF buffer 가져오기 (캐싱됨)
      const ttfBuffer = await this.getTtfBuffer(fontFamily)
      dlog('font', `✅ TTF buffer retrieved: ${ttfBuffer.byteLength} bytes`)

      // 2. 클라이언트 측 글리프 검증 실행
      const result = await validateGlyphs(ttfBuffer, text)

      dlog('font', `✅ [validateTextGlyphs] 검증 완료 - 미지원 문자 수: ${result.missingChars.length}`)
      if (result.missingChars.length > 0) {
        dlog('font', `⚠️ [validateTextGlyphs] 미지원 문자:`, result.missingChars)
      }

      return {
        hasMissingGlyphs: result.hasMissingGlyphs,
        missingChars: result.missingChars
      }
    } catch (error) {
      console.error('글리프 검증 오류:', error)
      return { hasMissingGlyphs: false, missingChars: [] }
    }
  }

  /**
   * 폰트 이름으로 WOFF2 파일 URL 찾기
   */
  private _getWoff2FontUrl(fontFamily: string): string | null {
    // 0) 맵에 저장된 폰트 URL 우선 조회 (정규화 변형 모두 시도)
    const variants = getNormalizedVariants(fontFamily)
    for (const variant of variants) {
      const mapped = this.fontUrlByName.get(variant)
      if (mapped) {
        return mapped
      }
    }

    // 1) 현재 로드된 폰트들의 CSS에서 WOFF2 파일 URL 추출 (폴백)
    const normalizedFontName = normalizeFontName(fontFamily)

    // CSS에서 @font-face 규칙 찾기
    const styleSheets = Array.from(document.styleSheets)
    for (const sheet of styleSheets) {
      try {
        const rules = Array.from(sheet.cssRules || sheet.rules)
        for (const rule of rules) {
          if (rule.type === CSSRule.FONT_FACE_RULE) {
            const fontFace = rule as CSSFontFaceRule
            const fontFamilyValue = fontFace.style.getPropertyValue('font-family')

            if (fontFamilyValue.includes(normalizedFontName)) {
              // src 속성에서 WOFF2 URL 추출
              const src = fontFace.style.getPropertyValue('src')
              const woff2Match = src.match(/url\(['"]?([^'")]+\.woff2[^'")]*)/i)
              if (woff2Match) {
                return woff2Match[1]
              }
            }
          }
        }
      } catch (e) {
        // CORS 오류 등으로 접근할 수 없는 스타일시트는 무시

      }
    }

    return null
  }
}

export default FontPlugin
