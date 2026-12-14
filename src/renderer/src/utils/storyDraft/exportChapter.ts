/**
 * 章のラフ（コマ割り・絵のメモ・セリフ）を、画像生成 AI などへ渡すための JSON にする。
 * 保存用の manga.json と違い、絵を描くのに要る情報だけを、読みやすい形と単位（ページに対する ％）で並べる。
 */
import type { Chapter, Page, Panel, PanelImagePrompts, ReferenceCharacter } from '../../store/types'
import { getPanelPoints } from '../../components/utils/drawPaths'
import { bubblePosIn, readingOrder } from '../chapters'
import { kindOfBubble } from '../script/lineKinds'

const round1 = (v: number): number => Math.round(v * 10) / 10

export interface ChapterExport {
    format: 'mangayarou-rough'
    version: 1
    guide: string[]
    chapter: { name: string; story: string }
    characters: { name: string; gender?: string }[]
    pages: {
        page: string
        aspect: string
        panels: {
            order: number
            behind?: true
            x: number
            y: number
            w: number
            h: number
            corners?: [number, number][]
            scene: string
            protrude?: string[]
            prompts?: PanelImagePrompts
            lines: { speaker: string; kind: string; text: string; pos: string }[]
        }[]
    }[]
}

const GUIDE = [
    '日本の漫画（右から左へ読む・縦書き）のラフ案。pages は読む順。',
    'panels の x, y, w, h は、ページの左上を原点とした、ページの幅・高さに対する割合（％）。',
    'corners があるコマは長方形ではない（台形）。左上・右上・右下・左下の順の頂点（％）。',
    'order はページ内の読む順（1 から）。behind が true のコマは、ほかのコマの後ろに敷く背景のコマ（order は 0）。',
    'scene はそのコマに描く絵（構図・人物・背景）。protrude は、人物がコマの枠を越えてはみ出す辺。',
    'prompts は、そのコマの画像を作るためのプロンプト（人物ごと・背景。imgcreate 用と novelai 用）。',
    'lines はそのコマの吹き出し（読む順）。pos はコマの中の置き場所、kind は吹き出しの種類。'
]

function panelEntry(panel: Panel, page: Page, order: number): ChapterExport['pages'][number]['panels'][number] {
    const W = page.pageWidth || 840
    const H = page.pageHeight || 1188
    const pts = getPanelPoints(panel)
    const corners: [number, number][] = []
    for (let i = 0; i + 1 < pts.length; i += 2) corners.push([round1(((panel.x + pts[i]) / W) * 100), round1(((panel.y + pts[i + 1]) / H) * 100)])
    return {
        order,
        ...(panel.backdrop ? { behind: true as const } : {}),
        x: round1((panel.x / W) * 100),
        y: round1((panel.y / H) * 100),
        w: round1((panel.width / W) * 100),
        h: round1((panel.height / H) * 100),
        ...(panel.type !== 'rect' && corners.length >= 3 ? { corners } : {}),
        scene: panel.sceneNote ?? '',
        ...(panel.protrudePlan?.length ? { protrude: panel.protrudePlan } : {}),
        ...(panel.imagePrompts ? { prompts: panel.imagePrompts } : {}),
        lines: readingOrder(
            page.bubbles.filter((b) => b.panelId === panel.id),
            40
        ).map((b) => ({ speaker: b.scriptSpeaker ?? '', kind: kindOfBubble(b), text: b.text ?? '', pos: bubblePosIn(panel, b) }))
    }
}

export function buildChapterExport(chapter: Pick<Chapter, 'name' | 'story'> | null, pages: Page[], characters: ReferenceCharacter[]): ChapterExport {
    return {
        format: 'mangayarou-rough',
        version: 1,
        guide: GUIDE,
        chapter: { name: chapter?.name || '章なし', story: chapter?.story ?? '' },
        characters: characters.map((c) => ({ name: c.name, ...(c.gender ? { gender: c.gender } : {}) })),
        pages: pages.map((page) => {
            const back = page.panels.filter((p) => p.backdrop)
            const front = readingOrder(
                page.panels.filter((p) => !p.backdrop),
                60
            )
            return {
                page: page.name,
                aspect: `${page.pageWidth || 840}:${page.pageHeight || 1188}`,
                panels: [...back.map((p) => panelEntry(p, page, 0)), ...front.map((p, i) => panelEntry(p, page, i + 1))]
            }
        })
    }
}

/** 保存ダイアログに出すファイル名（ファイル名に使えない文字は除く） */
export function chapterExportFileName(chapterName: string): string {
    const safe = (chapterName || '章なし').replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '')
    return `${safe || 'chapter'}_rough.json`
}
