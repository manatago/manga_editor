/**
 * ラフ案（DraftPage）を、漫画野郎の通常のページ（Page/Panel/Bubble）へ展開する。
 * 台本モードの手動操作（レイアウト適用・セリフ追加）と同じ部品・同じ配置計算を使う。
 */
import type { Bubble, NovelAIAspect, NovelAIPanelConfig, Page, PageTemplate, Panel, ReferenceCharacter } from '../../store/types'
import { newId } from '../../store/helpers'
import { createPanel } from '../../store/slices/panelSlice'
import { createBubble } from '../../store/slices/bubbleSlice'
import { instantiate, LAYOUT_OUTER_MARGIN } from '../../data/layoutPresets'
import { PANEL_PADDING, BUBBLE_GAP, resolvePanelRects, type Box } from '../script/placement'
import { getBubbleAutoFitSafeRatio, layoutVerticalText } from '../../components/utils/bubbleTextLayout'
import { isNarrationKind, propsForKind } from '../script/lineKinds'
import { buildCharacterFontMap } from '../../data/fontFamilies'
import type { BubblePos, DraftNovelAI, DraftPage, PanelSkew } from './draft'

const PAGE_W = 840
const PAGE_H = 1188

/**
 * 文字がちょうど収まる吹き出しの大きさ。キャンバスの自動フィット（BubbleItem の expand-bubble）と
 * 同じ式で先に計算しておく。そうしないと表示時に中心基準で伸び縮みして、並べた位置がずれて重なる。
 */
function fittedSize(b: Bubble): { width: number; height: number } {
    if (!b.isVertical || b.type === 'megaphone' || !b.text) return { width: b.width, height: b.height }
    const m = layoutVerticalText({
        text: b.text,
        fontSize: b.fontSize,
        lineHeight: b.lineHeight ?? 1.0,
        letterSpacing: b.letterSpacing ?? 0
    })
    const ratio = getBubbleAutoFitSafeRatio(b.type, b.deformation)
    return {
        width: Math.ceil(Math.max(20, m.totalColumnsWidth / ratio)),
        height: Math.ceil(Math.max(20, m.tallestColumnHeight / ratio))
    }
}

/**
 * コマの中に吹き出しを置く。置き場所（pos）の指定があればそこへ、無ければ右上へ置き、
 * 先に置いた吹き出しと重なるときは、指定の側から内側へ（入りきらなければ上下へ）ずらす。
 * 指定がすべて無ければ「右上から左へ、入りきらなければ下の段へ」の並びになる。
 * コマに収まらないほど多いときは下へはみ出す（人が台本かキャンバスで直す）。
 */
function flowBubblesInPanel(rect: Box, bubbles: Bubble[], positions: (BubblePos | undefined)[] = []): Bubble[] {
    const left = rect.x + PANEL_PADDING
    const right = rect.x + rect.width - PANEL_PADDING
    const top = rect.y + PANEL_PADDING
    const bottom = rect.y + rect.height - PANEL_PADDING
    const placed: Box[] = []
    const hits = (a: Box, b: Box): boolean =>
        a.x < b.x + b.width + BUBBLE_GAP && b.x < a.x + a.width + BUBBLE_GAP && a.y < b.y + b.height + BUBBLE_GAP && b.y < a.y + a.height + BUBBLE_GAP
    return bubbles.map((b, i) => {
        const { width, height } = fittedSize(b)
        const [v, h] = (positions[i] ?? 'top-right').split('-')
        const ax = h === 'left' ? left : h === 'center' ? (left + right - width) / 2 : right - width
        const ay = v === 'bottom' ? bottom - height : v === 'middle' ? (top + bottom - height) / 2 : top
        let x = Math.max(left, ax)
        let y = Math.max(top, ay)
        // 横に入らないときに逃がす向き。下寄せは上へ、それ以外は下へ（上へ逃がして枠を出たら下へ切り替える）
        let up = v === 'bottom'
        for (let n = 0; n < 60; n++) {
            const hit = placed.find((p) => hits({ x, y, width, height }, p))
            if (!hit) break
            // 右寄せ・中央は左へ、左寄せは右へ逃がす
            const nx = h === 'left' ? hit.x + hit.width + BUBBLE_GAP : hit.x - BUBBLE_GAP - width
            if (nx >= left && nx + width <= right) {
                x = nx
                continue
            }
            x = Math.max(left, ax)
            if (up && hit.y - BUBBLE_GAP - height < top) up = false
            y = up ? hit.y - BUBBLE_GAP - height : hit.y + hit.height + BUBBLE_GAP
        }
        placed.push({ x, y, width, height })
        return { ...b, width, height, x: Math.round(x), y: Math.round(y) }
    })
}

/** 斜めの境目によるずれを、台形コマの型とピクセルのオフセットにする（drawPaths の頂点の並びに合わせる） */
function skewToShape(skew: PanelSkew | null | undefined): Partial<Panel> {
    if (!skew) return {}
    const base = (skew.axis === 'v' ? PAGE_H : PAGE_W) - LAYOUT_OUTER_MARGIN * 2
    const px = (v: number): number => Math.round(v * base)
    const [tl, tr, br, bl] = [px(skew.tl), px(skew.tr), px(skew.br), px(skew.bl)]
    if (!tl && !tr && !br && !bl) return {}
    return skew.axis === 'v'
        ? { type: 'trapezoid-v', slant: tl, offsetD: tr, offsetC: br, offsetB: bl }
        : { type: 'trapezoid-h', slant: tl, offsetB: tr, offsetC: br, offsetD: bl }
}

/** コマの縦横比に近い NovelAI の画像サイズ */
export function aspectForPanel(width: number, height: number): NovelAIAspect {
    const r = width / Math.max(1, height)
    if (r >= 2.4) return 'wide'
    if (r <= 0.42) return 'tall'
    if (r >= 1.25) return 'landscape'
    if (r <= 0.8) return 'portrait'
    return 'square'
}

/**
 * AI ラフ案の NovelAI 用プロンプトを、コマの NovelAI 生成の入力にする。
 * - 参照キャラに登録のある人物は、そのキャラを選んだ状態にし、しぐさを characterActions に入れる（見た目は登録プロンプト）
 * - 登録の無い人物は、英語の名前としぐさを場面のプロンプトの後ろへ足す（NovelAI が名前で知っているキャラ向け）
 * 参照キャラは最大 6 体まで（生成画面の上限）
 */
export function novelaiConfigFromDraft(
    n: DraftNovelAI,
    referenceCharacters: ReferenceCharacter[],
    size: { width: number; height: number }
): NovelAIPanelConfig {
    const byName = new Map(referenceCharacters.map((c) => [c.name.trim(), c]))
    const ids: string[] = []
    const actions: Record<string, string> = {}
    const extra: string[] = []
    for (const ch of n.characters) {
        const ref = byName.get(ch.name)
        if (ref && !ids.includes(ref.id) && ids.length < 6) {
            ids.push(ref.id)
            if (ch.action) actions[ref.id] = ch.action
        } else if (!ref) {
            extra.push([ch.name, ch.action].filter(Boolean).join(', '))
        }
    }
    const situation = [n.situation, ...extra].filter(Boolean).join(', ')
    return {
        ...(situation ? { situationPrompt: situation } : {}),
        aspect: aspectForPanel(size.width, size.height),
        ...(ids.length > 0 ? { characterRefIds: ids } : {}),
        ...(Object.keys(actions).length > 0 ? { characterActions: actions } : {})
    }
}

export function buildPagesFromDraft(
    draft: DraftPage[],
    opts: { referenceCharacters: ReferenceCharacter[]; existingPageCount?: number; templates?: PageTemplate[] }
): Page[] {
    const fontMap = buildCharacterFontMap(opts.referenceCharacters)
    return draft.map((dp, pageIndex) => {
        const rects = dp.template
            ? resolvePanelRects(dp.template, dp.panels.length, PAGE_W, PAGE_H, opts.templates ?? [])
            : instantiate({ id: 'draft', name: '', category: '', rects: dp.rects }, PAGE_W, PAGE_H)
        const panels: Panel[] = []
        const bubbles: Bubble[] = []
        // 背景のコマは配列の先頭（＝いちばん後ろ）に置く。その上にふつうのコマが重なる
        if (dp.backdrop && !dp.template) {
            const [r] = instantiate({ id: 'backdrop', name: '', category: '', rects: [dp.backdrop.rect] }, PAGE_W, PAGE_H)
            panels.push(
                createPanel({
                    type: 'rect',
                    x: r.x,
                    y: r.y,
                    width: r.width,
                    height: r.height,
                    slant: 0,
                    offsetB: 0,
                    offsetC: 0,
                    offsetD: 0,
                    backdrop: dp.backdrop.area,
                    ...(dp.backdrop.scene ? { sceneNote: dp.backdrop.scene } : {})
                })
            )
        }
        dp.panels.forEach((draftPanel, i) => {
            const rect = rects[i]
            const panel = createPanel({
                type: rect.type ?? 'rect',
                x: rect.x,
                y: rect.y,
                width: rect.width,
                height: rect.height,
                slant: rect.slant ?? 0,
                offsetB: rect.offsetB ?? 0,
                offsetC: rect.offsetC ?? 0,
                offsetD: rect.offsetD ?? 0,
                ...(dp.template ? {} : skewToShape(dp.skews?.[i])),
                ...(draftPanel.scene ? { sceneNote: draftPanel.scene } : {}),
                ...(draftPanel.novelai
                    ? { novelai: novelaiConfigFromDraft(draftPanel.novelai, opts.referenceCharacters, rect) }
                    : {}),
                // はみ出しは「予定」として持つ。人物の切り抜きを入れて「コマからはみ出す」を ON にしたとき、この辺だけ越える
                ...(draftPanel.protrude?.length
                    ? {
                          protrudePlan: draftPanel.protrude,
                          protrudeEdges: {
                              top: draftPanel.protrude.includes('top'),
                              right: draftPanel.protrude.includes('right'),
                              bottom: draftPanel.protrude.includes('bottom'),
                              left: draftPanel.protrude.includes('left')
                          }
                      }
                    : {})
            })
            panels.push(panel)
            const inPanel = draftPanel.lines.map((line) => {
                const narration = isNarrationKind(line.kind)
                const speaker = narration ? undefined : line.speaker || undefined
                const font = speaker ? fontMap[speaker] : undefined
                return createBubble({
                    ...propsForKind(line.kind),
                    panelId: panel.id,
                    isClipped: false,
                    text: line.text,
                    scriptSpeaker: speaker,
                    ...(font ? { fontFamily: font } : {})
                })
            })
            bubbles.push(...flowBubblesInPanel(rect, inPanel, draftPanel.lines.map((l) => l.pos)))
        })
        return {
            id: newId('page'),
            name: String((opts.existingPageCount ?? 0) + pageIndex + 1).padStart(3, '0'),
            pageWidth: PAGE_W,
            pageHeight: PAGE_H,
            gridEnabled: false,
            gridSize: 24,
            panels,
            bubbles,
            materials: [],
            backgroundColor: '#ffffff',
            backgroundOpacity: 1,
            ...(dp.template ? { layoutName: dp.template } : {})
        }
    })
}
