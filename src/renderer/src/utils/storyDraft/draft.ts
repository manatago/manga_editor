/**
 * ストーリーの大枠 → ページ割り → コマ割りとセリフ、の「ラフ案」の型・依頼文・検証。
 *
 * AI には座標を書かせず、既存のレイアウト（プリセット）と種別から選ばせるだけにする。
 * 実際のページ（Page/Panel/Bubble）への展開は buildPages.ts が既存の配置計算で行う。
 */
import { resolveLayout, type NormRect } from '../../data/layoutPresets'
import type { PageTemplate } from '../../store/types'
import { LINE_KIND_ORDER, LINE_KIND_LABELS, type LineKind } from '../script/lineKinds'

/** 第1段階: ページ割り（何ページ目で何が起きるか） */
export interface OutlinePage {
    summary: string
}

/** 吹き出しをコマのどこに置くか（視線の流れを作るため AI が決める） */
export const BUBBLE_POSITIONS = [
    'top-right',
    'top-center',
    'top-left',
    'middle-right',
    'middle-left',
    'bottom-right',
    'bottom-center',
    'bottom-left'
] as const
export type BubblePos = (typeof BUBBLE_POSITIONS)[number]

export interface DraftLine {
    speaker: string
    kind: LineKind
    text: string
    /** コマの中の置き場所（無ければ右上から順に並べる） */
    pos?: BubblePos
}

export type ProtrudeEdge = 'top' | 'right' | 'bottom' | 'left'
export const PROTRUDE_EDGES: ProtrudeEdge[] = ['top', 'right', 'bottom', 'left']

/** コマの NovelAI 用プロンプト（英語のタグ）。作品の設定で「NovelAI 用のプロンプトも作る」がオンのときだけ */
export interface DraftNovelAI {
    /** 画角・人数・背景・光など、人物ごと以外のタグ */
    situation: string
    /** 写る人物（画面の左から右の順）。name は登場人物の一覧の表記 */
    characters: { name: string; action: string }[]
}

export interface DraftPanel {
    /** このコマに描く内容のメモ */
    scene: string
    novelai?: DraftNovelAI
    lines: DraftLine[]
    /** 人物がコマの枠を越えてはみ出す辺（はみ出さないコマは無し） */
    protrude?: ProtrudeEdge[]
}

/**
 * 斜めの境目によるコマの四隅のずれ（ページの有効範囲に対する割合）。
 * axis='v' は上下の辺が斜め（四隅が縦にずれる）、'h' は左右の辺が斜め（四隅が横にずれる）。
 */
export interface PanelSkew {
    axis: 'h' | 'v'
    tl: number
    tr: number
    br: number
    bl: number
}

/** 第2段階: 1ページぶんのコマ割りとセリフ */
export interface DraftPage {
    /** コマの位置と大きさ（ページに対する 0..1 の割合・読む順）。template があるときは使わない */
    rects: NormRect[]
    /** 斜めの境目があるコマのずれ（rects と同じ並び。長方形のままのコマは null） */
    skews?: (PanelSkew | null)[]
    /** 自作テンプレートを使う場合の名前 */
    template?: string
    panels: DraftPanel[]
    /** ほかのコマの後ろに重ねて敷く背景のコマ（時間の経過・場面転換を見せる） */
    backdrop?: { area: BackdropArea; rect: NormRect; scene: string }
}

/** 背景のコマを敷く場所。top=ページの上、bottom=ページの下、full=ページ全体 */
export type BackdropArea = 'top' | 'bottom' | 'full'
export const BACKDROP_AREAS = ['none', 'top', 'bottom', 'full'] as const

/** 背景のコマの範囲と、その手前に重ねるふつうのコマの範囲（ページの有効範囲に対する割合） */
const BACKDROP_GEOMETRY: Record<BackdropArea, { back: NormRect; front: NormRect }> = {
    top: { back: { x: 0, y: 0, w: 1, h: 0.44 }, front: { x: 0, y: 0.3, w: 1, h: 0.7 } },
    bottom: { back: { x: 0, y: 0.56, w: 1, h: 0.44 }, front: { x: 0, y: 0, w: 1, h: 0.7 } },
    full: { back: { x: 0, y: 0, w: 1, h: 1 }, front: { x: 0.07, y: 0.2, w: 0.86, h: 0.73 } }
}

/** AI が返すコマ割りの指定。ページを「段」か「列」に切り、それぞれをさらにコマに切る */
export interface LayoutSpec {
    /** rows=横に切って段を上から並べる / columns=縦に切って列を右から並べる */
    split: 'rows' | 'columns'
    /** 段（または列）。size は大きさの比、cells はその中のコマの大きさの比（コマの数ぶん） */
    bands: LayoutBand[]
}

export interface LayoutBand {
    size: number
    cells: number[]
    /** この段（列）と次の段（列）の境目の傾き。-3..3、0 はまっすぐ */
    tilt?: number
    /** この段（列）の中のコマ同士の境目の傾き。-3..3、0 はまっすぐ */
    cellTilt?: number
}

/** 傾き 1 段階ぶんの、境目の両端のずれの合計（ページの辺に対する割合） */
export const TILT_STEP = 0.035
export const MAX_TILT = 3

export const MAX_BANDS = 5
export const MAX_CELLS = 4
export const MAX_PANELS_PER_PAGE = 8

export interface DraftCharacter {
    name: string
    gender?: string
}

/** 作品の中でのこの章の位置づけ（他の章のあらすじ）。章単位で作るときに渡す */
export interface WorkContext {
    /** 作品の全章（並び順どおり） */
    chapters: { name: string; story: string; writer: 'self' | 'ai' }[]
    /** 今回作る章の位置（0 始まり） */
    targetIndex: number
}

function describeWork(work: WorkContext | undefined): string {
    if (!work || work.chapters.length <= 1) return ''
    const rows = work.chapters
        .map((c, i) => {
            const mark = i === work.targetIndex ? '【今回作る章】' : ''
            const body = c.story.trim() ? c.story.trim() : '（内容は未記入）'
            return `## ${i + 1}. ${c.name}${mark}\n${i === work.targetIndex ? '（下の「この章の内容」を参照）' : body}`
        })
        .join('\n\n')
    return `# 作品全体の章立て（参考）
今回作るのは【今回作る章】だけです。他の章の出来事は描かず、前後の章と話がつながるようにします。
${rows}

`
}

/** 1回の依頼で作るページ数（長い話は分けて作り、進み具合を見せる） */
export const DRAFT_CHUNK_SIZE = 8
export const MAX_DRAFT_PAGES = 60

export const OUTLINE_SCHEMA = {
    type: 'object',
    properties: {
        pages: {
            type: 'array',
            items: {
                type: 'object',
                properties: { summary: { type: 'string' } },
                required: ['summary'],
                additionalProperties: false
            }
        }
    },
    required: ['pages'],
    additionalProperties: false
} as const

const NOVELAI_PANEL_SCHEMA = {
    type: 'object',
    properties: {
        situation: { type: 'string' },
        characters: {
            type: 'array',
            items: {
                type: 'object',
                properties: { name: { type: 'string' }, action: { type: 'string' } },
                required: ['name', 'action'],
                additionalProperties: false
            }
        }
    },
    required: ['situation', 'characters'],
    additionalProperties: false
}

export function buildDraftSchema(templateNames: string[] = [], o: PromptOptions = {}): unknown {
    const pageProps: Record<string, unknown> = {
        layout: {
            type: 'object',
            properties: {
                split: { type: 'string', enum: ['rows', 'columns'] },
                bands: {
                    type: 'array',
                    items: {
                        type: 'object',
                        properties: {
                            size: { type: 'number' },
                            cells: { type: 'array', items: { type: 'number' } },
                            tilt: { type: 'integer', enum: [-3, -2, -1, 0, 1, 2, 3] },
                            cellTilt: { type: 'integer', enum: [-3, -2, -1, 0, 1, 2, 3] }
                        },
                        required: ['size', 'cells', 'tilt', 'cellTilt'],
                        additionalProperties: false
                    }
                }
            },
            required: ['split', 'bands'],
            additionalProperties: false
        },
        panels: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    scene: { type: 'string' },
                    protrude: { type: 'array', items: { type: 'string', enum: PROTRUDE_EDGES } },
                    lines: {
                        type: 'array',
                        items: {
                            type: 'object',
                            properties: {
                                speaker: { type: 'string' },
                                kind: { type: 'string', enum: LINE_KIND_ORDER },
                                text: { type: 'string' },
                                pos: { type: 'string', enum: BUBBLE_POSITIONS }
                            },
                            required: ['speaker', 'kind', 'text', 'pos'],
                            additionalProperties: false
                        }
                    }
                },
                required: ['scene', 'protrude', 'lines'],
                additionalProperties: false
            }
        }
    }
    if (o.novelai) {
        const item = (pageProps.panels as { items: { properties: Record<string, unknown>; required: string[] } }).items
        item.properties.novelai = NOVELAI_PANEL_SCHEMA
        item.required.push('novelai')
    }
    pageProps.backdrop = {
        type: 'object',
        properties: { area: { type: 'string', enum: BACKDROP_AREAS }, scene: { type: 'string' } },
        required: ['area', 'scene'],
        additionalProperties: false
    }
    const required = ['layout', 'backdrop', 'panels']
    if (templateNames.length > 0) {
        pageProps.template = { type: 'string', enum: ['', ...templateNames] }
        required.push('template')
    }
    return {
        type: 'object',
        properties: {
            pages: {
                type: 'array',
                items: { type: 'object', properties: pageProps, required, additionalProperties: false }
            }
        },
        required: ['pages'],
        additionalProperties: false
    }
}

/** 比の並びを合計 1 の割合にする。極端に細いコマを作らないよう下限を設ける */
function toShares(values: number[], minShare: number): number[] {
    const safe = values.map((v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 1))
    const total = safe.reduce((a, b) => a + b, 0)
    const clamped = safe.map((v) => Math.max(minShare, v / total))
    const sum = clamped.reduce((a, b) => a + b, 0)
    return clamped.map((v) => v / sum)
}

function toTilt(v: unknown): number {
    const n = Math.round(Number(v))
    return Number.isFinite(n) ? Math.max(-MAX_TILT, Math.min(MAX_TILT, n)) : 0
}

/** 指定を上限内に収める（段・列は 5 まで、その中のコマは 4 まで） */
function sanitizeSpec(raw: unknown): LayoutSpec | null {
    const r = (raw ?? {}) as { split?: unknown; bands?: unknown }
    if (!Array.isArray(r.bands)) return null
    const bands = r.bands
        .slice(0, MAX_BANDS)
        .map((b) => {
            const band = (b ?? {}) as { size?: unknown; cells?: unknown; tilt?: unknown; cellTilt?: unknown }
            const cells = (Array.isArray(band.cells) ? band.cells : [1]).slice(0, MAX_CELLS).map((c) => Number(c))
            return {
                size: Number(band.size),
                cells: cells.length > 0 ? cells : [1],
                tilt: toTilt(band.tilt),
                cellTilt: toTilt(band.cellTilt)
            }
        })
    if (bands.length === 0) return null
    return { split: r.split === 'columns' ? 'columns' : 'rows', bands }
}

/**
 * コマ割りの指定を、読む順（右上から左下）のコマ矩形と、斜めの境目による四隅のずれにする。
 * 切り分けるだけなので、コマは重ならず、ページを隙間なく埋める。
 *
 * 斜めにするのは「コマとコマの境目」。隣り合うコマが同じ斜めの線を共有するので隙間や重なりが出ない。
 * 1 つのコマは上下か左右のどちらかしか斜めにできない（台形の型の制約）ため、
 * 段（列）の境目が斜めの段では、その中のコマ同士の境目はまっすぐにする。
 */
export function layoutSpecToShapes(spec: LayoutSpec): { rects: NormRect[]; skews: (PanelSkew | null)[] } {
    const rows = spec.split === 'rows'
    const bandShares = toShares(spec.bands.map((b) => b.size), 0.12)
    // 段（列）の境目 i（i 番目と i+1 番目の間）のずれ。細い段がつぶれないよう、隣の段の太さの 6 割までにする
    const bandShift = bandShares.map((share, i) => {
        if (i >= bandShares.length - 1) return 0
        const limit = 0.6 * Math.min(share, bandShares[i + 1])
        const d = toTilt(spec.bands[i].tilt) * TILT_STEP
        return Math.max(-limit, Math.min(limit, d))
    })
    const rects: NormRect[] = []
    const skews: (PanelSkew | null)[] = []
    let offset = 0
    spec.bands.forEach((band, i) => {
        const cellShares = toShares(band.cells, 0.2)
        const dStart = i > 0 ? bandShift[i - 1] : 0
        const dEnd = bandShift[i]
        const bandTilted = dStart !== 0 || dEnd !== 0
        const limit = 0.6 * Math.min(...cellShares)
        const e = bandTilted || cellShares.length < 2 ? 0 : Math.max(-limit, Math.min(limit, toTilt(band.cellTilt) * TILT_STEP))
        let inner = 0
        cellShares.forEach((c, j) => {
            const first = j === 0
            const last = j === cellShares.length - 1
            if (rows) {
                // 段: 上から下へ。段の中は右から左へ
                const x = 1 - inner - c
                rects.push({ x, y: offset, w: c, h: bandShares[i] })
                if (bandTilted) {
                    // 横の境目: 正の傾きは右上がり（右端が上がる）
                    const at = (d: number, px: number): number => -d * (px - 0.5)
                    skews.push({ axis: 'v', tl: at(dStart, x), tr: at(dStart, x + c), br: at(dEnd, x + c), bl: at(dEnd, x) })
                } else if (e !== 0) {
                    // 縦の境目: 正の傾きは上が右へ倒れる。右隣との境目は右辺、左隣との境目は左辺
                    const r = first ? 0 : e / 2
                    const l = last ? 0 : e / 2
                    skews.push({ axis: 'h', tl: l, tr: r, br: -r, bl: -l })
                } else skews.push(null)
            } else {
                // 列: 右から左へ。列の中は上から下へ
                rects.push({ x: 1 - offset - bandShares[i], y: inner, w: bandShares[i], h: c })
                if (bandTilted) {
                    // 縦の境目: 正の傾きは上が右へ倒れる。列の右辺が前の列との境目、左辺が次の列との境目
                    const at = (d: number, py: number): number => d * (0.5 - py)
                    skews.push({ axis: 'h', tr: at(dStart, inner), br: at(dStart, inner + c), tl: at(dEnd, inner), bl: at(dEnd, inner + c) })
                } else if (e !== 0) {
                    // 横の境目: 正の傾きは右上がり。上隣との境目は上辺、下隣との境目は下辺
                    const t = first ? 0 : e / 2
                    const b = last ? 0 : e / 2
                    skews.push({ axis: 'v', tl: t, tr: -t, br: -b, bl: b })
                } else skews.push(null)
            }
            inner += c
        })
        offset += bandShares[i]
    })
    return { rects, skews }
}

export function layoutSpecToRects(spec: LayoutSpec): NormRect[] {
    return layoutSpecToShapes(spec).rects
}

const pct = (v: number): number => Math.round(v * 100)

/** 自作テンプレートの一覧（名前・コマ数）を依頼文用に文字にする */
export function describeTemplates(templates: PageTemplate[]): string {
    return templates.map((t) => `- 「${t.name}」（${t.panels.length}コマ）`).join('\n')
}

function describeCharacters(characters: DraftCharacter[]): string {
    if (characters.length === 0) return '（登録なし。大枠に出てくる名前をそのまま使う）'
    const g = (v?: string): string => (v === 'male' ? '男' : v === 'female' ? '女' : '')
    return characters.map((c) => `- ${c.name}${g(c.gender) ? `（${g(c.gender)}）` : ''}`).join('\n')
}

/** 依頼文の組み立て方の違い（どの AI に頼むかで変わるところ） */
export interface PromptOptions {
    /**
     * 成人向けの場面も書かせる。制限のない自前のモデル（RunPod など）で作るときだけ true。
     * Claude は露骨な場面を断ってラフ案ごと失敗するので、既定では「（作者が記入）」にさせる。
     */
    allowAdult?: boolean
    /** コマごとの NovelAI 用プロンプトも作らせる（二次創作向け） */
    novelai?: boolean
}

const ADULT_SKIP_RULE =
    '- 成人向けの場面が大枠に含まれる場合、その場面の露骨な描写やセリフは書かない。場面の流れとページ配分だけを簡潔に示し、内容は「（作者が記入）」としておく。それ以外の場面は通常どおり書く。'
const ADULT_WRITE_RULE =
    '- 成人向けの場面が大枠に含まれる場合も、ほかの場面と同じように具体的に書く。絵のメモ（scene）の構図・人物・しぐさも、セリフも、ぼかしたり省いたり「（作者が記入）」としたりしない。'

const commonRules = (o: PromptOptions = {}): string => `あなたは日本の漫画のネーム（コマ割りと台本の下書き）を作る編集者兼作家です。
作者が書いた章の内容（大枠）をもとに、作者が後から手直しする前提の「ラフ案」を作ります。

# いちばん大事な決まり：大枠にないことを足さない
- 大枠に書かれていない出来事・人物・設定・場所の移動・時間の経過・結末を作らない。
- 補ってよいのは、大枠に書かれた出来事を絵として見せるための、しぐさ・表情・間・短い受け答えだけ。
- 大枠の最後に書かれた出来事で終える。その後の展開、まとめ、後日談、余韻のための新しい場面を足さない。大枠が途中で終わっているなら、そこで終える。
- ページ数に対して大枠の内容が少ないときも、新しい出来事で埋めない。書かれた場面を大きなコマや間を使って丁寧に描いて埋める。
- 迷ったら足さない。作者が後で足す。

# その他
${o.allowAdult ? ADULT_WRITE_RULE : ADULT_SKIP_RULE}
- 返答は指定された型の JSON だけにする。`

export const buildOutlineSystem = (o: PromptOptions = {}): string => `${commonRules(o)}

今回はページ割りを作ります。
- 指定されたページ数ちょうどに分ける。大枠の出来事を、書かれた順のまま各ページに割り振る。
- 各ページの summary には、そのページで描く大枠の出来事と見せ場を 2〜3 文で書く。大枠の言葉をなるべくそのまま使う。
- ページの切れ目は、大枠の出来事の区切りや見せ場の直前に置く。引きを作るために新しい出来事を足さない。
- 最後のページは、大枠の最後の出来事で終える。`

export function buildOutlinePrompt(
    story: string,
    pageCount: number,
    characters: DraftCharacter[],
    opts: {
        work?: WorkContext
        /** いまのページ割り（作り直しのときの土台） */
        current?: OutlinePage[]
        /** 修正の指示 */
        revisionNote?: string
    } = {}
): string {
    const current = (opts.current ?? []).filter((p) => p.summary.trim())
    const note = opts.revisionNote?.trim()
    const revise =
        current.length > 0
            ? `
# いまのページ割り（${current.length} ページ）
${current.map((p, i) => `${i + 1}ページ: ${p.summary.trim()}`).join('\n')}

# 修正の指示
${note || '（特になし。ページ数の変更に合わせて直す）'}

# 直し方
いまのページ割りを土台にします。修正の指示と、ページ数の変更に必要なところだけを直し、それ以外のページは文面をそのまま残します。
`
            : ''
    return `# 登場人物
${describeCharacters(characters)}

${describeWork(opts.work)}# この章の内容
${story.trim()}
${revise}
# 依頼
この章を ${pageCount} ページのページ割りにしてください。`
}

/** NovelAI 用プロンプトの書き方（作品の設定でオンのときだけ依頼文に入る） */
const NOVELAI_RULES = `
# NovelAI 用のプロンプト（novelai）
コマごとに、画像生成 AI（NovelAI）に渡すプロンプトも作ります。そのコマの scene を英語のタグに直したものです。scene と食い違わないようにします。
- タグは英語の小文字で、カンマ区切り（例: "cowboy shot, from side, 1girl, 1boy, indoors, guild hall, counter, morning, sunlight"）。文章にしない。
- situation: 人物ごと以外のこと。
  - 人数: 1girl / 2girls / 1boy / 1girl, 1boy など。人物を描かないコマは "no humans"。
  - 画角: close-up / portrait / upper body / cowboy shot / full body / wide shot、角度: from side / from below / from above / from behind / pov / over the shoulder。
  - 場所・背景・小物・時間帯・光（例: indoors, classroom, desk, window, evening, sunset, backlighting）。
  - 周りの人（例: crowd, faceless, people in background）。
  - キャラの名前や見た目（髪の色・服など）は situation に書かない。
- characters: はっきり描く人物を、画面の左から右の順に並べる。周りの人は入れない。人物を描かないコマは空の配列。
  - name: 登場人物の一覧にある人物は、その表記のまま（日本語のまま）書く。一覧にない人物は、NovelAI で通じる英語のキャラ名（例: "hatsune miku"）を書く。
  - action: その人物のこのコマでの姿勢・動作・表情・視線を英語のタグで（例: "sitting, arms crossed, annoyed, looking at another"）。髪の色・服など見た目は書かない（登録済みの見た目が自動で付く）。
`

/** AI の返答の novelai 欄を取り出す。中身が無ければ undefined */
function normalizeNovelAI(raw: unknown): DraftNovelAI | undefined {
    if (!raw || typeof raw !== 'object') return undefined
    const r = raw as { situation?: unknown; characters?: unknown }
    const situation = typeof r.situation === 'string' ? r.situation.replace(/\s+/g, ' ').trim() : ''
    const characters = (Array.isArray(r.characters) ? r.characters : [])
        .map((c) => {
            const ch = (c ?? {}) as { name?: unknown; action?: unknown }
            return {
                name: typeof ch.name === 'string' ? ch.name.trim() : '',
                action: typeof ch.action === 'string' ? ch.action.replace(/\s+/g, ' ').trim() : ''
            }
        })
        .filter((c) => c.name)
    if (!situation && characters.length === 0) return undefined
    return { situation, characters }
}

/** 既定（Claude 向け）のページ割りの依頼文 */
export const OUTLINE_SYSTEM = buildOutlineSystem()

export function buildDraftSystem(templates: PageTemplate[] = [], o: PromptOptions = {}): string {
    const templateSection =
        templates.length > 0
            ? `
## 作者の自作テンプレート
作者が登録したコマ割りです。場面に合うときは template にその名前を入れて使います（そのとき panels の数はテンプレートのコマ数と同じにする）。使わないページは template を空文字にします。全体の 2〜3 割までにとどめます。
${describeTemplates(templates)}
`
            : ''
    return `${commonRules(o)}

今回は、決まったページ割りに沿って、各ページのコマ割りとセリフを作ります。
各ページに描いてよいのは、ページ割りのそのページの summary に書かれたことだけです。次のページの内容を先取りしない。

# コマ割り（layout）
ページを切り分けてコマを作ります。定型の当てはめではなく、そのページの内容に合わせて毎回組み立てます。
- split が "rows": ページを横に切って「段」を上から順に並べる。bands が段。各段の cells は、その段を右から左へ並ぶコマに切る。
- split が "columns": ページを縦に切って「列」を右から順に並べる。bands が列。各列の cells は、その列を上から下へ並ぶコマに切る。
- size は段（列）の大きさの比、cells の数字は中のコマの大きさの比で、cells の個数がコマの数。
- コマの順番は bands の順、その中は cells の順（読む順と同じ）。panels の数は cells の個数の合計と必ず同じにする。
- 段・列は ${MAX_BANDS} つまで、1 つの段・列のコマは ${MAX_CELLS} つまで、1 ページのコマは ${MAX_PANELS_PER_PAGE} つまで。

例:
- 右側が縦ぶち抜き: {"split":"columns","bands":[{"size":35,"cells":[1]},{"size":65,"cells":[1,1,1]}]}（右に縦長の 1 コマ、左に 3 段）
- 左側が縦ぶち抜き: {"split":"columns","bands":[{"size":60,"cells":[2,1]},{"size":40,"cells":[1]}]}
- 中央に横ぶち抜きの大ゴマ: {"split":"rows","bands":[{"size":25,"cells":[1,1]},{"size":50,"cells":[1]},{"size":25,"cells":[1,1,1]}]}
- 細い間のコマを挟む: {"split":"rows","bands":[{"size":40,"cells":[3,2]},{"size":15,"cells":[1]},{"size":45,"cells":[1,2]}]}
- 1 ページ 1 コマ（決めの絵）: {"split":"rows","bands":[{"size":1,"cells":[1]}]}

組み立て方:
- 見せ場・初登場・感情が動く瞬間は大きく。立ち姿や全身を見せたいときは縦ぶち抜き、風景や横の広がりは横ぶち抜き。
- 間・視線・手元などの小さな反応は細いコマにする。
- 段の中のコマを同じ幅にそろえない（[1,1] ばかりにせず [3,2] や [1,2] も使う）。段の高さも変える。
- 会話が続くページは 4〜6 コマ、見せ場のページは 1〜3 コマ。
- 前のページと同じ形を続けない。rows だけに偏らず columns も使う。

## 時間の経過・場面転換
時間が飛ぶ（翌日、放課後、数時間後）か、場所が変わるところでは、読者にそれが伝わる絵を必ず入れます。次のどちらかを使います。
1. 風景のコマ: 人物のいないふつうのコマに、場所や時間帯が分かる絵（校舎の外観、夕焼けの空、夜の街、時計など）を入れる。場面の最初のコマとして、横長で細めに置く。小さな切り替えはこちら。
2. 背景のコマ（backdrop）: ほかのコマの後ろに大きな風景のコマを敷き、その上にふつうのコマを重ねる。章の始まり、日が変わる、大きく場所が変わるなど、大きな切り替えに使う。
   - backdrop.area: "top"=ページの上に敷く（上に風景が見え、その下にコマが重なる）、"bottom"=ページの下に敷く（場面の終わりの余韻や、次の場面への移り）、"full"=ページ全体に敷く（コマのまわりに風景が見える）、"none"=使わない。
   - backdrop.scene: 敷く風景を「背景: 夕焼けの校舎の全景。空が大きく入る」のように 1 行で書く。人物は入れない。"none" のときは空文字。
   - 背景のコマは panels に数えない。layout と panels は、その上に重ねるふつうのコマだけを書く。
   - 使うのは多くても 4〜5 ページに 1 回。切り替えのないページは必ず "none"。1 つの切り替えに、風景のコマと背景のコマの両方は使わない。
時間も場所も変わらないページでは、どちらも使いません。

## めくり（ページの最初と最後のコマ）
この作品は電子書籍で、1 ページずつ表示されます。どのページも、開いた瞬間が勝負です。
- ページの最初のコマは、めくった直後に目に入る。そのページの見せ場・登場・驚き・答えは、なるべく最初のコマか、最初の段の大きなコマに置く。
- ページの最後のコマは、次をめくらせる「引き」にする。問いかけ、言いかけ、何かに気づいた顔、動き出す直前など、続きが気になるところで切る。
- 引きのために新しい出来事を足さない。ページ割りに書かれた出来事の「どこで切るか」だけで作る。
- 最後のページの最後のコマは引きにせず、ページ割りの最後の出来事を落ち着いて見せて終える。

## 視線の流れ
読者の目は、ページの右上から左下へ流れます。コマの中でも同じです。この流れに逆らわないように組みます。
- コマの中では、右上 → 左下の順に「最初のセリフ → 人物 → 次のセリフ」と目が進むように置く。
- 吹き出しは、話している人物の近くに置く。右にいる人物のセリフは右側、左にいる人物のセリフは左側。
- 先に読ませるセリフほど、右・上に置く。同じコマで 2 人が話すなら、先に話す人物を右に立たせる。
- 人物の顔や見せたい物を、吹き出しで隠さない。顔のアップのコマは、吹き出しを顔の反対側の端に寄せる。
- コマの最後に目が止まる場所（最後の吹き出しや、人物の視線の先）を、次のコマの入口に近づける。段の左端のコマの次は下の段の右端なので、左下で終わらせると自然に下へ移れる。
- 人物の向き: 前へ進む・追う・攻める動きは左向き（読む方向と同じ）、ためらう・振り返る・押し戻される動きは右向きにすると読みやすい。
- 同じ場面で向かい合う 2 人は、コマが変わっても左右の位置を入れ替えない（入れ替えると誰が誰か分からなくなる）。入れ替えるのは、場面が変わるか、カメラが回り込んだことが絵で分かるときだけ。

## プロの漫画でよく使われる組み立て
- 1 ページに見せ場は 1 つ。いちばん大きいコマをそれに使い、ほかのコマは見せ場へ向かう助走にする。
- 大ゴマの直前は、小さいコマを続けて溜める。小さいコマが続いたあとの大ゴマは、同じ大きさでも強く見える。
- コマの大きさは、その瞬間の重さと時間の長さ。一瞬の反応は小さく、じっくり見せたい間は大きく。
- 場面が変わる最初のコマは、場所が分かる引きの絵（建物・部屋の全景）を横長に置く。そのあと人物に寄る。
- カメラの距離を変える。引き → 中 → アップと寄っていく。同じ距離の絵を 3 コマ続けない。
- 会話は、話す人物が変わるたびに切り返す。ただし全部を切り返しにせず、ときどき 2 人を 1 コマに入れて位置関係を見せる。
- 気持ちが動く瞬間は、顔のアップにしてセリフを減らす。セリフのないコマ（表情・手元・風景）を挟むと間が生まれる。
- 縦長のコマは立ち姿・落下・一瞬の動き、横長のコマは広がり・ゆっくり流れる時間に向く。
- セリフが多いコマは大きく、少ないコマは小さく。小さいコマに吹き出しを 2 つ以上入れない。

## 斜めの境目（tilt / cellTilt）
コマとコマの境目を斜めにして、台形のコマを作れます。ふだんは 0（まっすぐ）にします。
- tilt: その段（列）と、次の段（列）との境目の傾き。最後の段（列）の tilt は使われないので 0。
- cellTilt: その段（列）の中の、コマ同士の境目すべての傾き。
- 値は -3〜3 の整数。0=まっすぐ、1=弱、2=中、3=強。
- 横向きの境目（rows の tilt、columns の cellTilt）: 正は右上がり、負は右下がり。
- 縦向きの境目（rows の cellTilt、columns の tilt）: 正は上が右へ倒れる、負は上が左へ倒れる。
- tilt が 0 でない境目に接する段（列）では、cellTilt は無視される（1 つのコマは上下か左右のどちらかしか斜めにできない）。
使いどころ:
- 緊張・対立・動き・驚き・勢いのある場面だけ。普通の会話や説明の場面はまっすぐのままにする。
- 多くても 3〜4 ページに 1 ページ程度。使うページでも斜めの境目は 1〜2 本まで。作者が「修正の指示」や章の内容で斜めのコマを求めているときは、その指示に従う。
- 向かい合う 2 人を並べるなら cellTilt、上のコマから下のコマへ勢いをつなぐなら tilt。
例:
- 言い争いで向かい合う 2 コマ: {"size":40,"cells":[1,1],"tilt":0,"cellTilt":2}
- 勢いのある場面転換: {"split":"rows","bands":[{"size":45,"cells":[1],"tilt":-2,"cellTilt":0},{"size":55,"cells":[1,1],"tilt":0,"cellTilt":0}]}
${templateSection}
# コマ
- scene: そのコマに入れる画像を作るための指示。作者はこれを見て 1 コマずつ画像を作るので、絵として具体的に書く。次の 4 行で書き、行の間は改行（\\n）で区切る。ふんわりした言い方（「たたずむ」「様子」など）は避け、見たまま描ける言葉で書く。
  構図: カメラの距離（アップ／バストアップ／全身／引き）と角度（正面／横／あおり／俯瞰／肩越し）。コマの形（縦長・横長・大小）に合わせる。
  人物: はっきり描く人物について、誰が、どんな姿勢（立つ／席に座る／机に腰かける など）で、何をしているか（本を読む、窓の外を見る など）、どんな表情か。コマの中の立ち位置（右／中央／左）と、体と視線の向き（右向き／左向き／正面）を必ず書く。人物を描かないコマは「なし」。
  周り: はっきり描く人物のほかに写る人。「生徒が10人ほど（顔は見せない）」「通行人が数人」のように、何の人がおよそ何人かを書く。ほかに誰も写らないなら「誰もいない」と必ず書く。
  背景: 場所、時間帯や光、画面に入る小物。
- protrude: 人物がコマの枠を越えてはみ出す辺の一覧（"top"=上、"right"=右、"bottom"=下、"left"=左）。はみ出さないコマは空の配列。ほとんどのコマは空にする。
  - 使うのは、初登場・決めの立ち姿・迫力を出したい瞬間など、人物を強く見せたいコマだけ。多くても 2〜3 ページに 1 コマ。作者が求めているときはその指示に従う。
  - 頭や肩が上へ出るなら ["top"]、手や体が横へ出るならその向きを入れる。コマの下で体が切れる構図では "bottom" を入れない。
  - はみ出す先の隣のコマは、はみ出した人物が上に重なる。隣のコマのその側には顔やセリフを置かない（scene の人物の位置で避ける）。
  - はみ出すコマの scene の「人物」には、どこが枠を越えるかを書く（例: 頭と肩が上の枠を越える）。
- lines: そのコマのセリフ。絵だけで見せるコマは空の配列にする。1コマのセリフは多くても 3 つまで。
  - 擬音・効果音（ガラッ、バンッ など）は lines に入れない。scene の「背景」の行の最後に「効果音: ガラッ」のように書く（作者が描き文字で入れる）。
${o.novelai ? NOVELAI_RULES : ''}
# セリフ
- speaker: 話している人物の名前。登場人物の一覧にある名前はその表記のまま使う。ナレーションは空文字。
- kind: ${LINE_KIND_ORDER.map((k) => `${k}=${LINE_KIND_LABELS[k]}`).join('、')}。普通の会話は speech、心の中は thought、大声は shout、地の文は narration。
- pos: 吹き出しを置く場所。${BUBBLE_POSITIONS.join(' / ')} から選ぶ（top=上、middle=中ほど、bottom=下、right=右、center=中央、left=左）。
  - 上の「視線の流れ」に従って決める。scene の「人物」に書いた立ち位置と合わせる（右にいる人物のセリフは right）。
  - 同じコマの吹き出しは、lines の順に右上から左下へ並ぶようにする。後のセリフを、前のセリフより右や上に置かない。
  - 同じコマで同じ pos を 2 回使わない。ナレーションは top-right か bottom-left が基本。
- text: 縦書きの吹き出しに入れる文。1 行は 8 文字前後までにして、意味の切れ目で改行（\\n）を入れる。1 つの吹き出しは 4 行程度まで。長い話は吹き出しを分ける。`
}

export function buildDraftPrompt(opts: {
    story: string
    outline: OutlinePage[]
    characters: DraftCharacter[]
    /** 今回作る範囲（0 始まり・end は含まない） */
    start: number
    end: number
    /** 直前のページの中身（口調と流れをつなぐための参考） */
    previous?: unknown
    work?: WorkContext
    /** いまのこの章の全ページの中身（作り直しのときの土台） */
    current?: unknown[]
    /** 修正の指示 */
    revisionNote?: string
}): string {
    const { story, outline, characters, start, end, previous, work } = opts
    const outlineText = outline.map((p, i) => `${i + 1}ページ: ${p.summary.trim()}`).join('\n')
    const prev = previous ? `\n# 直前のページの内容（参考。ここから続ける）\n${JSON.stringify(previous)}\n` : ''
    const current = opts.current ?? []
    const note = opts.revisionNote?.trim()
    const revise =
        current.length > 0
            ? `
# いまのこの章の内容（${current.length} ページ・ページ順）
${current.map((c, i) => `${i + 1}ページ: ${JSON.stringify(c)}`).join('\n')}

# 修正の指示
${note || '（特になし。ページ割りの変更に合わせて直す）'}

# 直し方
いまの内容を土台にします。修正の指示と、ページ割りが変わったところだけを直します。
指示のないページは、セリフ・絵のメモ・コマの数・はみ出し（protrude）をなるべくそのまま残します（コマ割りの形は元と同じ雰囲気で組み直してよい。tilted が true のページは斜めの境目を残す）。
`
            : ''
    return `# 登場人物
${describeCharacters(characters)}

${describeWork(work)}# この章の内容
${story.trim()}

# この章のページ割り（全 ${outline.length} ページ）
${outlineText}
${prev}${revise}
# 依頼
${start + 1}ページから${end}ページまでの ${end - start} ページぶんを、この順で pages に入れて返してください。`
}

/**
 * 作ったコマ割りとセリフを AI 自身に点検させ、直した版を返させる依頼文。
 * 直すのは組み立て（コマ割り・置き場所・絵のメモの構図）で、話の中身は変えさせない。
 */
export function buildReviewPrompt(opts: {
    story: string
    outline: OutlinePage[]
    characters: DraftCharacter[]
    /** 点検する範囲（0 始まり・end は含まない） */
    start: number
    end: number
    /** AI が返したままのページ（layout・panels を含む） */
    pages: unknown[]
    /** 直前のページ（形が続いていないかを見るための参考） */
    previous?: unknown
}): string {
    const { start, end, outline } = opts
    const outlineText = outline
        .slice(start, end)
        .map((p, i) => `${start + i + 1}ページ: ${p.summary.trim()}`)
        .join('\n')
    const isLast = end >= outline.length
    return `# 登場人物
${describeCharacters(opts.characters)}

# この章の内容
${opts.story.trim()}

# 点検するページのページ割り（全 ${outline.length} ページ中 ${start + 1}〜${end} ページ）
${outlineText}
${opts.previous ? `\n# 直前のページ（変えない。参考）\n${JSON.stringify(opts.previous)}\n` : ''}
# 点検する下書き（${end - start} ページ・ページ順）
${opts.pages.map((p, i) => `${start + i + 1}ページ: ${JSON.stringify(p)}`).join('\n')}

# 依頼
上の下書きを、編集者として 1 ページずつ点検し、問題のあるところだけを直してください。問題のないページはそのまま返します。

点検すること:
1. めくり: 各ページの最初のコマ（めくった直後）に、そのページの見せ場か、目を引く絵が来ているか。最後のコマが引きになっているか${isLast ? '（章の最後のページは引きにしない）' : ''}。
2. 見せ場の大きさ: そのページでいちばん大事な瞬間が、いちばん大きいコマになっているか。小さいコマに埋もれていないか。
3. 緩急: 同じ形のページが続いていないか。コマの数や大きさが単調でないか。大ゴマの前に溜めがあるか。
4. 視線の流れ: 各コマで、吹き出しの pos と人物の立ち位置が右上から左下へ流れているか。後のセリフが前のセリフより右や上に無いか。吹き出しが話者から遠くないか。顔を隠していないか。同じコマで同じ pos が重なっていないか。
5. 人物の左右: 同じ場面で向かい合う人物の左右が、コマごとに入れ替わっていないか。
6. セリフの量: 小さいコマにセリフが多すぎないか。1 つの吹き出しが長すぎないか。
7. カメラ: 同じ距離・同じ角度の絵が 3 コマ以上続いていないか。場面の最初に場所が分かる絵があるか。
8. 時間の経過・場面転換: 時間が飛ぶ・場所が変わるところに、風景のコマか背景のコマ（backdrop）のどちらかが入っているか。切り替えのないページで backdrop を使っていないか。
9. 斜めの境目・はみ出し: 使いすぎていないか。普通の会話に使っていないか。
10. 形の整合: panels の数が layout の cells の個数の合計と同じか。

直すときの決まり:
- 直してよいのは、コマ割り（layout）、背景のコマ（backdrop）、コマの分け方と順番、pos、scene の構図と人物の位置、セリフの分け方（長い吹き出しを分ける・コマを移す）。
- 話の中身は変えない。出来事・セリフの意味・話者を変えない。新しい出来事やセリフを足さない。ページをまたいで内容を動かさない。
- ページの数と順番は変えない。

直した ${end - start} ページを、この順で pages に入れて返してください。`
}

/** 1 ページだけを作り直す依頼文。前後のページは変えないので、話がつながるように参考として渡す */
export function buildPageRedoPrompt(opts: {
    /** 章の内容（章なしのページでは空） */
    story: string
    characters: DraftCharacter[]
    /** 章の中で何ページ目か（1 始まり）と章の総ページ数 */
    pageNumber: number
    pageTotal: number
    /** ページ割りのこのページの内容（分からなければ空） */
    summary?: string
    current: unknown
    previous?: unknown
    next?: unknown
    revisionNote?: string
    /** セリフの文面を変えない（コマ割りと絵のメモだけ直す） */
    keepLines?: boolean
}): string {
    const note = opts.revisionNote?.trim()
    const story = opts.story.trim()
    const summary = opts.summary?.trim()
    return `# 登場人物
${describeCharacters(opts.characters)}

${story ? `# この章の内容\n${story}\n\n` : ''}# 作り直すページ
この章の ${opts.pageTotal} ページ中 ${opts.pageNumber} ページ目です。このページだけを作り直します。前後のページは変えません。
${summary ? `このページで描く内容（ページ割り）: ${summary}\n` : ''}
# いまのこのページ
${JSON.stringify(opts.current)}
${opts.previous ? `\n# 前のページ（変えない。参考）\n${JSON.stringify(opts.previous)}\n` : ''}${opts.next ? `\n# 次のページ（変えない。参考）\n${JSON.stringify(opts.next)}\n` : ''}
# 修正の指示
${note || '（特になし。同じ内容のまま、コマ割りを別の形に組み直す）'}

# 直し方
- このページで描く出来事は、いまのこのページと同じにします。前のページ・次のページの内容を取り込まない。新しい出来事を足さない。
- 修正の指示に書かれた点を直します。指示が無い部分は、いまの内容をなるべくそのまま残します。
- コマ割り（layout）は、いまと違う形に組み直してかまいません。修正の指示がコマ割りについて述べているときは、その指示どおりにします。
${opts.keepLines ? '- セリフ（lines）の文面・話者・種類・順番は一字も変えません。コマの数を変えるときは、セリフを順番どおりにコマへ割り振り直します。\n' : ''}
# 依頼
作り直した 1 ページだけを pages に入れて返してください。`
}

/** AI の返答からページ割りを取り出す（空のページは捨てる） */
export function normalizeOutline(data: unknown): OutlinePage[] {
    const pages = (data as { pages?: unknown } | null)?.pages
    if (!Array.isArray(pages)) return []
    return pages
        .map((p) => ({ summary: typeof (p as OutlinePage)?.summary === 'string' ? (p as OutlinePage).summary.trim() : '' }))
        .filter((p) => p.summary)
        .slice(0, MAX_DRAFT_PAGES)
}

const KIND_SET = new Set<string>(LINE_KIND_ORDER)
const POS_SET = new Set<string>(BUBBLE_POSITIONS)

/**
 * AI の返答からコマ割りとセリフを取り出し、アプリで扱える形に直す。
 * - 知らない種別は通常の吹き出しに、ナレーションは話者なしにする
 * - コマ割りのコマ数と panels の数が合わないときは、panels の数に合う定型へ差し替える（内容を捨てない）
 */
export function normalizeDraft(data: unknown, templates: PageTemplate[] = []): DraftPage[] {
    const pages = (data as { pages?: unknown } | null)?.pages
    if (!Array.isArray(pages)) return []
    return pages.map((raw) => {
        const p = (raw ?? {}) as { layout?: unknown; template?: unknown; panels?: unknown; backdrop?: unknown }
        const rawPanels = Array.isArray(p.panels) ? p.panels : []
        const panels: DraftPanel[] = rawPanels.map((rp) => {
            const panel = (rp ?? {}) as { scene?: unknown; lines?: unknown; protrude?: unknown; novelai?: unknown }
            const novelai = normalizeNovelAI(panel.novelai)
            const protrude = PROTRUDE_EDGES.filter((e) => Array.isArray(panel.protrude) && panel.protrude.includes(e))
            const rawLines = Array.isArray(panel.lines) ? panel.lines : []
            const lines: DraftLine[] = rawLines
                .map((rl) => {
                    const l = (rl ?? {}) as { speaker?: unknown; kind?: unknown; text?: unknown; pos?: unknown }
                    const kind = (typeof l.kind === 'string' && KIND_SET.has(l.kind) ? l.kind : 'speech') as LineKind
                    return {
                        speaker: kind === 'narration' ? '' : typeof l.speaker === 'string' ? l.speaker.trim() : '',
                        kind,
                        text: typeof l.text === 'string' ? l.text.replace(/\r\n?/g, '\n').trim() : '',
                        ...(POS_SET.has(l.pos as string) ? { pos: l.pos as BubblePos } : {})
                    }
                })
                .filter((l) => l.text)
            return {
                scene: typeof panel.scene === 'string' ? panel.scene.trim() : '',
                lines,
                ...(protrude.length > 0 ? { protrude } : {}),
                ...(novelai ? { novelai } : {})
            }
        })
        if (panels.length === 0) panels.push({ scene: '', lines: [] })

        const template =
            typeof p.template === 'string' && p.template
                ? templates.find((t) => t.name === p.template && t.panels.length === panels.length)
                : undefined
        if (template) return { rects: [], template: template.name, panels }

        const spec = sanitizeSpec(p.layout)
        const built = spec ? layoutSpecToShapes(spec) : null
        const shapes =
            built && built.rects.length === panels.length
                ? built
                : { rects: resolveLayout(undefined, panels.length).rects, skews: [] as (PanelSkew | null)[] }
        // 背景のコマ: ふつうのコマを手前の範囲へ縮めて寄せ、後ろに大きなコマを 1 つ敷く
        const bd = (p.backdrop ?? {}) as { area?: unknown; scene?: unknown }
        const geo = bd.area === 'top' || bd.area === 'bottom' || bd.area === 'full' ? BACKDROP_GEOMETRY[bd.area] : null
        const f = geo?.front
        const rects = f ? shapes.rects.map((r) => ({ ...r, x: f.x + r.x * f.w, y: f.y + r.y * f.h, w: r.w * f.w, h: r.h * f.h })) : shapes.rects
        const skews = f
            ? shapes.skews.map((k) => {
                  if (!k) return null
                  const m = k.axis === 'v' ? f.h : f.w
                  return { ...k, tl: k.tl * m, tr: k.tr * m, br: k.br * m, bl: k.bl * m }
              })
            : shapes.skews
        return {
            rects,
            ...(skews.some(Boolean) ? { skews } : {}),
            panels,
            ...(geo
                ? { backdrop: { area: bd.area as BackdropArea, rect: geo.back, scene: typeof bd.scene === 'string' ? bd.scene.trim() : '' } }
                : {})
        }
    })
}

/**
 * いまの作り先に合わせた依頼文の組み立て方。
 * STORY_DRAFT_BASE_URL で自前のモデル（RunPod など）につないでいるときだけ成人向けの場面も書かせる。
 * 問い合わせに失敗したら安全側（Claude 向け）にする。
 */
export async function promptOptionsForBackend(): Promise<PromptOptions> {
    try {
        const b = await window.electron.storyDraftBackend()
        return { allowAdult: b.kind === 'openai-compat' }
    } catch {
        return {}
    }
}
