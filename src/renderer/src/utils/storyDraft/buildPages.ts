/**
 * ラフ案（DraftPage）を、漫画野郎の通常のページ（Page/Panel/Bubble）へ展開する。
 * 台本モードの手動操作（レイアウト適用・セリフ追加）と同じ部品・同じ配置計算を使う。
 */
import type { Bubble, Page, PageTemplate, Panel, ReferenceCharacter } from '../../store/types'
import { newId } from '../../store/helpers'
import { createPanel } from '../../store/slices/panelSlice'
import { createBubble } from '../../store/slices/bubbleSlice'
import { instantiate, LAYOUT_OUTER_MARGIN } from '../../data/layoutPresets'
import { PANEL_PADDING, BUBBLE_GAP, resolvePanelRects, type Box } from '../script/placement'
import { getBubbleAutoFitSafeRatio, layoutVerticalText } from '../../components/utils/bubbleTextLayout'
import { isNarrationKind, propsForKind } from '../script/lineKinds'
import { buildCharacterFontMap } from '../../data/fontFamilies'
import type { DraftPage, PanelSkew } from './draft'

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
 * コマの中に吹き出しを読む順（右上から左へ、入りきらなければ下の段へ）で重ならないよう並べる。
 * コマに収まらないほど多いときは下へはみ出す（人が台本かキャンバスで直す）。
 */
function flowBubblesInPanel(rect: Box, bubbles: Bubble[]): Bubble[] {
    const left = rect.x + PANEL_PADDING
    const right = rect.x + rect.width - PANEL_PADDING
    let cursorX = right
    let rowY = rect.y + PANEL_PADDING
    let rowH = 0
    return bubbles.map((b) => {
        const size = fittedSize(b)
        if (cursorX - size.width < left && cursorX < right) {
            cursorX = right
            rowY += rowH + BUBBLE_GAP
            rowH = 0
        }
        const x = Math.max(left, cursorX - size.width)
        cursorX = x - BUBBLE_GAP
        rowH = Math.max(rowH, size.height)
        return { ...b, ...size, x: Math.round(x), y: Math.round(rowY) }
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
            bubbles.push(...flowBubblesInPanel(rect, inPanel))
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
