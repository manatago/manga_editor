/**
 * 章まわりの純粋ロジック。
 * ページは pages に 1 本の並びで持つ（書き出し・ページ番号は従来どおり通し）。
 * 章は chapters の並び順が正で、ページは「章なし → 章 1 → 章 2 …」の順に必ずまとまって並ぶ。
 */
import type { Bubble, Chapter, Page } from '../store/types'
import { kindOfBubble, type LineKind } from './script/lineKinds'

/** ページが属する章の位置（章なし・存在しない章は -1） */
export function chapterIndexOf(page: Pick<Page, 'chapterId'>, chapters: Chapter[]): number {
    if (!page.chapterId) return -1
    return chapters.findIndex((c) => c.id === page.chapterId)
}

/** ページ名（通し番号 001, 002, …）を振り直す */
export function renumberPages(pages: Page[]): Page[] {
    return pages.map((p, i) => {
        const name = String(i + 1).padStart(3, '0')
        return p.name === name ? p : { ...p, name }
    })
}

/**
 * ページを章の並び順にまとめ直し、通し番号を振り直す。同じ章の中の順番は変えない。
 * 存在しない章を指しているページは章なしに戻す。
 */
export function arrangePages(pages: Page[], chapters: Chapter[]): Page[] {
    const cleaned = pages.map((p) => {
        if (p.chapterId && !chapters.some((c) => c.id === p.chapterId)) {
            const { chapterId: _chapterId, ...rest } = p
            return rest as Page
        }
        return p
    })
    const keyed = cleaned.map((p, i) => ({ p, i, k: chapterIndexOf(p, chapters) }))
    keyed.sort((a, b) => a.k - b.k || a.i - b.i)
    return renumberPages(keyed.map((x) => x.p))
}

export interface PageGroup {
    /** null = 章なし */
    chapter: Chapter | null
    pages: Page[]
}

/** 表示用: 章ごとのページのまとまり（章なしは、ページがあるときだけ先頭に出す） */
export function groupPagesByChapter(pages: Page[], chapters: Chapter[]): PageGroup[] {
    const none = pages.filter((p) => chapterIndexOf(p, chapters) === -1)
    const groups: PageGroup[] = none.length > 0 ? [{ chapter: null, pages: none }] : []
    for (const c of chapters) groups.push({ chapter: c, pages: pages.filter((p) => p.chapterId === c.id) })
    return groups
}

/** 読む順（上→下、同じ段は右→左） */
function readingOrder<T extends { x: number; y: number }>(items: T[], rowTolerance: number): T[] {
    return [...items].sort((a, b) => (Math.abs(a.y - b.y) > rowTolerance ? a.y - b.y : b.x - a.x))
}

export interface PageContent {
    panels: { scene: string; protrude?: string[]; lines: { speaker: string; kind: LineKind; text: string }[] }[]
    /** 斜めの境目（台形のコマ）があるページ */
    tilted?: boolean
}

const EDGE_LABEL: Record<string, string> = { top: '上', right: '右', bottom: '下', left: '左' }

/** はみ出しの予定を、絵のメモに添える 1 行にする（予定が無ければ空文字） */
export function protrudePlanLabel(plan: string[] | undefined): string {
    const edges = (plan ?? []).map((e) => EDGE_LABEL[e]).filter(Boolean)
    return edges.length > 0 ? `【はみ出し：${edges.join('・')}】` : ''
}

/** いまのページの中身（絵のメモとセリフ）を、AI に渡す参考用の形で取り出す */
export function pageContent(page: Page): PageContent {
    const panels = readingOrder(page.panels, 60)
    return {
        ...(panels.some((p) => p.type === 'trapezoid-h' || p.type === 'trapezoid-v' || p.type === 'slanted') ? { tilted: true } : {}),
        panels: panels.map((panel) => ({
            scene: panel.sceneNote ?? '',
            ...(panel.protrudePlan?.length ? { protrude: panel.protrudePlan } : {}),
            lines: readingOrder(
                page.bubbles.filter((b: Bubble) => b.panelId === panel.id),
                40
            ).map((b) => ({ speaker: b.scriptSpeaker ?? '', kind: kindOfBubble(b), text: b.text ?? '' }))
        }))
    }
}

/** 画像や素材が入っている（＝作り直すと作業が失われる）ページの数 */
export function countPagesWithArt(pages: Page[]): number {
    return pages.filter((p) => p.panels.some((x) => !!x.imagePath) || p.materials.length > 0 || (p.mosaics?.length ?? 0) > 0).length
}

/** 読み込んだデータから章の一覧を取り出す（壊れた項目は捨て、欠けた値は補う） */
export function normalizeChapters(input: unknown): Chapter[] {
    if (!Array.isArray(input)) return []
    const seen = new Set<string>()
    const out: Chapter[] = []
    for (const raw of input) {
        const c = (raw ?? {}) as Partial<Chapter>
        if (typeof c.id !== 'string' || !c.id || seen.has(c.id)) continue
        seen.add(c.id)
        out.push({
            id: c.id,
            name: typeof c.name === 'string' ? c.name : '',
            writer: c.writer === 'ai' ? 'ai' : 'self',
            story: typeof c.story === 'string' ? c.story : '',
            pageCount: typeof c.pageCount === 'number' && c.pageCount >= 1 ? Math.floor(c.pageCount) : 8,
            outline: Array.isArray(c.outline)
                ? c.outline.map((o) => ({ summary: typeof o?.summary === 'string' ? o.summary : '' }))
                : [],
            revisionNote: typeof c.revisionNote === 'string' ? c.revisionNote : ''
        })
    }
    return out
}
