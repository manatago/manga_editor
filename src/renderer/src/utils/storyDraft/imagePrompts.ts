/**
 * コマごとの「画像を作るためのプロンプト」を AI に作らせる。
 * 人物と背景は別々に作って後で合成する前提なので、人物用と背景用を分け、
 * さらに imgcreate（Illustrious / NoobAI 系＋キャラ LoRA）用と NovelAI 用の 2 つの書き方で出す。
 */
import type { Page, Panel, PanelImagePrompts, ReferenceCharacter } from '../../store/types'
import { readingOrder } from '../chapters'
import { kindOfBubble } from '../script/lineKinds'

/** 1 回の依頼で扱うページ数 */
export const PROMPT_CHUNK_PAGES = 4

const PAIR = {
    type: 'object',
    properties: { imgcreate: { type: 'string' }, novelai: { type: 'string' } },
    required: ['imgcreate', 'novelai'],
    additionalProperties: false
} as const

export const IMAGE_PROMPT_SCHEMA = {
    type: 'object',
    properties: {
        panels: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    key: { type: 'string' },
                    background: PAIR,
                    characters: {
                        type: 'array',
                        items: {
                            type: 'object',
                            properties: { name: { type: 'string' }, imgcreate: { type: 'string' }, novelai: { type: 'string' } },
                            required: ['name', 'imgcreate', 'novelai'],
                            additionalProperties: false
                        }
                    }
                },
                required: ['key', 'background', 'characters'],
                additionalProperties: false
            }
        }
    },
    required: ['panels'],
    additionalProperties: false
} as const

export const IMAGE_PROMPT_SYSTEM = `あなたは、アニメ絵の画像生成 AI に渡すプロンプトを書く専門家です。
漫画の各コマの「絵のメモ」（構図・人物・背景）をもとに、そのコマの画像を作るためのプロンプトを書きます。

# 作り方の前提
作者の作り方は、コマに写る人物の数で変わります。
- 人物が 1 人だけのコマ: 人物と背景を 1 枚の絵として一緒に作る。だから、その人物のプロンプトに背景（場所・時間帯・光・小物）も続けて書く。
- 人物が 2 人以上のコマ: 人物を 1 人ずつ別々の絵として作り、あとで切り抜いて背景に重ねる。だから、人物のプロンプトには背景を書かない。場所や時間帯のタグ（classroom、sunset など）も入れない。
- 抱き合う・手をつなぐ・肩を組むなど体が触れ合っている人物は別々に作れないので、1 つにまとめ、name を「太郎＋花子」のように「＋」でつなぐ。コマに写るのがその 1 組だけなら、1 人だけのコマと同じ扱いで背景も一緒に書く。
- background（背景だけのプロンプト）は、どのコマでも必ず書く。人物を入れない。背景がほとんど見えないコマ（顔のアップなど）でも、場所が分かるように書く。
- 人物のいないコマは characters を空の配列にする。
- 「no humans」「simple background」「white background」は書かない（必要なときは作者が自分で足す）。
- 書いてよいのは絵のメモにあることだけ。メモにない物・人物・出来事を足さない。
- 吹き出し・セリフ・効果音・文字・コマ枠は絵に入れない（プロンプトに書かない）。
- 白黒にするのは後の工程なので、monochrome や greyscale は書かない。色は自然に書いてよい。
- 成人向けの描写は書かない。絵のメモが「（作者が記入）」のコマは、characters を空の配列にし、background だけ書く。
- プロンプトは英語で書く。日本語を混ぜない。

# 2 つの書き方
同じ内容を、次の 2 つの書き方でそれぞれ書きます。

## imgcreate 用（Illustrious / NoobAI 系。主要キャラはキャラ LoRA を使う）
- Danbooru のタグを、英語の小文字・カンマ区切りで並べる。アンダースコアは使わずスペースにする（例: looking at viewer）。文章は書かない。
- 強調が必要なときだけ (tag:1.2) の形を使う。使いすぎない。
- 否定の言い方（no ～、without ～）は効かないので書かない。
- 品質のタグ（masterpiece、best quality など）は自動で付くので書かない。
- 人物用:
  - 「登録あり」のキャラは、見た目（髪・目・服・体型・名前）を書かない。imgcreate 側のキャラ登録に入っているため。書くのは次のものだけ。
    - カメラの距離: close-up / portrait / upper body / cowboy shot / full body / wide shot のどれか
    - カメラの角度: from side / from behind / from above / from below / dutch angle など（正面なら書かない）
    - 姿勢・しぐさ: standing, sitting, running, arms crossed, pointing, leaning forward, hand on own cheek など
    - 表情: smile, angry, frown, surprised, open mouth, closed eyes, tears, blush など
    - 視線: looking at viewer / looking to the side / looking away / looking back / looking down / looking up
    - 手に持つ物や、その場の小道具（椅子に座るなら chair など、人物と一緒に描く物）
    - 人物が 1 人だけのコマでは、このあとに背景のタグ（下の「背景用」と同じ内容）を続ける
  - 「登録なし」のキャラ（モブなど）は、上に加えて、先頭に 1girl または 1boy と solo、続けて髪・服・年ごろなどの見た目を書く。同じ人物は、どのコマでも同じ見た目のタグにする。
  - 左右の向き（右向き・左向き）はタグでは安定しないので書かない（作者が画像を反転する）。
- 背景用:
  - scenery で始める。
  - 続けて、屋内か屋外か（indoors / outdoors）、場所、時間帯と光（morning, sunset, night, sunlight, backlighting など）、画面に入る物、カメラの距離と角度（wide shot, from above など）を並べる。
  - 人物用と同じカメラの角度にそろえる（人物があおりなら背景も from below）。

## NovelAI 用（V4 系）
- Danbooru のタグを英語の小文字・カンマ区切りで並べる。タグで言いにくい所は、最後に短い英語の文を 1 つ足してよい。
- 強調は {tag}（強める）、[tag]（弱める）。(tag:1.2) の形は NovelAI では使えないので書かない。使いすぎない。
- 品質のタグは自動で付くので書かない。
- 人物用:
  - 先頭に 1girl, solo または 1boy, solo（まとめた 2 人なら 1boy, 1girl など）。
  - 「登録あり」のキャラは、見た目を書かない（漫画野郎のキャラ登録のプロンプトが別に入る）。「登録なし」のキャラは見た目も書く。
  - カメラ・姿勢・表情・視線は imgcreate 用と同じ内容にする。人物が 1 人だけのコマでは、背景も続けて書く。
- 背景用: scenery で始め、imgcreate 用と同じ内容を書く。

# 返し方
渡された各コマについて、key をそのまま付けて返す。コマを飛ばさない。返答は指定された型の JSON だけにする。`

interface PanelRef {
    key: string
    pageId: string
    panelId: string
}

/** プロンプトを作る対象のコマ（読む順。背景のコマは先頭）と、依頼文に入れる中身 */
export function collectPanels(pages: Page[], opts: { onlyMissing?: boolean } = {}): { refs: PanelRef[]; items: unknown[] }[] {
    return pages.map((page, pi) => {
        const ordered: Panel[] = [...page.panels.filter((p) => p.backdrop), ...readingOrder(page.panels.filter((p) => !p.backdrop), 60)]
        const refs: PanelRef[] = []
        const items: unknown[] = []
        ordered.forEach((panel, i) => {
            if (!panel.sceneNote?.trim()) return
            if (opts.onlyMissing && panel.imagePrompts) return
            const key = `${pi + 1}-${i + 1}`
            refs.push({ key, pageId: page.id, panelId: panel.id })
            const lines = readingOrder(
                page.bubbles.filter((b) => b.panelId === panel.id),
                40
            ).map((b) => `${b.scriptSpeaker || (kindOfBubble(b) === 'narration' ? 'ナレーション' : '?')}「${(b.text ?? '').replace(/\n/g, '')}」`)
            items.push({
                key,
                page: page.name,
                ...(panel.backdrop ? { kind: '後ろに敷く背景のコマ（人物なし）' } : {}),
                shape: panel.width >= panel.height * 1.3 ? '横長' : panel.height >= panel.width * 1.3 ? '縦長' : '正方形に近い',
                scene: panel.sceneNote,
                ...(lines.length > 0 ? { lines } : {})
            })
        })
        return { refs, items }
    })
}

export function buildImagePromptRequest(items: unknown[], characters: ReferenceCharacter[]): string {
    const list =
        characters.length > 0
            ? characters
                  .map((c) => {
                      const g = c.gender === 'male' ? '男' : c.gender === 'female' ? '女' : ''
                      return `- ${c.name}${g ? `（${g}）` : ''}: 登録あり`
                  })
                  .join('\n')
            : '（登録なし）'
    return `# キャラの登録
次の名前のキャラは「登録あり」です。一覧にない人物（先生、通行人など）は「登録なし」として扱います。
${list}

# コマ
各コマの scene が絵のメモ、lines はそのコマのセリフ（表情や気持ちを読み取るための参考。絵には入れない）、shape はコマの形です。
${items.map((it) => JSON.stringify(it)).join('\n')}

# 依頼
上の ${items.length} コマぶんのプロンプトを、panels に入れて返してください。`
}

const text = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')

/** AI の返答を key ごとのプロンプトにする（空のものは捨てる） */
export function normalizeImagePrompts(data: unknown): Map<string, PanelImagePrompts> {
    const out = new Map<string, PanelImagePrompts>()
    const panels = (data as { panels?: unknown } | null)?.panels
    if (!Array.isArray(panels)) return out
    for (const raw of panels) {
        const p = (raw ?? {}) as { key?: unknown; background?: unknown; characters?: unknown }
        if (typeof p.key !== 'string' || !p.key) continue
        const bg = (p.background ?? {}) as { imgcreate?: unknown; novelai?: unknown }
        const characters = (Array.isArray(p.characters) ? p.characters : [])
            .map((c) => {
                const ch = (c ?? {}) as { name?: unknown; imgcreate?: unknown; novelai?: unknown }
                return { name: text(ch.name), imgcreate: text(ch.imgcreate), novelai: text(ch.novelai) }
            })
            .filter((c) => c.imgcreate || c.novelai)
        const background = { imgcreate: text(bg.imgcreate), novelai: text(bg.novelai) }
        if (!background.imgcreate && !background.novelai && characters.length === 0) continue
        out.set(p.key, { background, characters })
    }
    return out
}
