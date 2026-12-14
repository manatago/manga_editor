import { describe, it, expect, beforeEach } from 'vitest'
import { kindOfBubble } from '../../script/lineKinds'
import { useMangaStore } from '../../../store/useMangaStore'
import {
    buildDraftPrompt,
    buildDraftSchema,
    buildDraftSystem,
    layoutSpecToRects,
    OUTLINE_SYSTEM,
    normalizeDraft,
    normalizeOutline
} from '../draft'
import { buildPagesFromDraft } from '../buildPages'

const rows = (bands: { size: number; cells: number[] }[]) => ({ split: 'rows', bands })
const blank = (n: number) => Array.from({ length: n }, (_, i) => ({ scene: `s${i}`, lines: [] }))

/** コマが重ならず、ページをちょうど埋めているか */
function expectTiles(rects: { x: number; y: number; w: number; h: number }[]): void {
    const area = rects.reduce((a, r) => a + r.w * r.h, 0)
    expect(area).toBeCloseTo(1, 6)
    for (const r of rects) {
        expect(r.x).toBeGreaterThanOrEqual(-1e-9)
        expect(r.y).toBeGreaterThanOrEqual(-1e-9)
        expect(r.x + r.w).toBeLessThanOrEqual(1 + 1e-9)
        expect(r.y + r.h).toBeLessThanOrEqual(1 + 1e-9)
    }
    for (let a = 0; a < rects.length; a++) {
        for (let b = a + 1; b < rects.length; b++) {
            const A = rects[a]
            const B = rects[b]
            const e = 1e-9
            const apart = A.x + A.w <= B.x + e || B.x + B.w <= A.x + e || A.y + A.h <= B.y + e || B.y + B.h <= A.y + e
            expect(apart).toBe(true)
        }
    }
}

describe('ラフ案: 依頼文と型', () => {
    it('型は種別を選択肢で縛り、自作テンプレートがあるときだけ template を持つ', () => {
        const page = (buildDraftSchema() as any).properties.pages.items
        expect(page.properties.panels.items.properties.lines.items.properties.kind.enum).toContain('narration')
        expect(page.properties.layout.properties.split.enum).toEqual(['rows', 'columns'])
        expect(page.properties.template).toBeUndefined()
        const withT = (buildDraftSchema(['自作A']) as any).properties.pages.items
        expect(withT.properties.template.enum).toEqual(['', '自作A'])
    })

    it('依頼文に「足さない」決まり・作る範囲・自作テンプレートが入る', () => {
        expect(OUTLINE_SYSTEM).toContain('大枠にないことを足さない')
        const system = buildDraftSystem([{ id: 't', name: '自作A', panels: [{}, {}] as never }])
        expect(system).toContain('大枠にないことを足さない')
        expect(system).toContain('「自作A」（2コマ）')
        expect(buildDraftSystem()).not.toContain('自作テンプレート')
        const prompt = buildDraftPrompt({
            story: '大枠',
            outline: [{ summary: 'a' }, { summary: 'b' }, { summary: 'c' }],
            characters: [{ name: '花子', gender: 'female' }],
            start: 1,
            end: 3
        })
        expect(prompt).toContain('2ページから3ページまでの 2 ページぶん')
        expect(prompt).toContain('花子（女）')
    })
})

describe('ラフ案: コマ割りの組み立て', () => {
    it('段に切る: 上から下、段の中は右から左の順', () => {
        const rects = layoutSpecToRects({ split: 'rows', bands: [{ size: 1, cells: [1, 1] }, { size: 1, cells: [1] }] })
        expect(rects).toHaveLength(3)
        expect(rects[0]).toMatchObject({ x: 0.5, y: 0, w: 0.5, h: 0.5 })
        expect(rects[1]).toMatchObject({ x: 0, y: 0 })
        expect(rects[2]).toMatchObject({ x: 0, y: 0.5, w: 1, h: 0.5 })
        expectTiles(rects)
    })

    it('列に切る: 右側の縦ぶち抜き＋左に 3 段', () => {
        const rects = layoutSpecToRects({
            split: 'columns',
            bands: [{ size: 35, cells: [1] }, { size: 65, cells: [1, 1, 1] }]
        })
        expect(rects).toHaveLength(4)
        // 1 コマ目はページ右端で上から下まで
        expect(rects[0].h).toBeCloseTo(1)
        expect(rects[0].x + rects[0].w).toBeCloseTo(1)
        expect(rects[0].w).toBeCloseTo(0.35)
        // 残りは左側で上から下へ
        expect(rects[1].x).toBeCloseTo(0)
        expect(rects[1].y).toBeLessThan(rects[2].y)
        expectTiles(rects)
    })

    it('極端な比やおかしな数字でも、細すぎるコマを作らずページを埋める', () => {
        const rects = layoutSpecToRects({
            split: 'rows',
            bands: [{ size: 1000, cells: [100, 1] }, { size: 1, cells: [NaN, -3, 0] }]
        })
        expectTiles(rects)
        expect(Math.min(...rects.map((r) => r.h))).toBeGreaterThan(0.1)
        expect(Math.min(...rects.map((r) => r.w))).toBeGreaterThan(0.15)
    })
})

describe('ラフ案: 返答の整形', () => {
    it('ページ割りは空のページを捨てる', () => {
        expect(normalizeOutline({ pages: [{ summary: ' a ' }, { summary: '' }, {}] })).toEqual([{ summary: 'a' }])
        expect(normalizeOutline(null)).toEqual([])
    })

    it('コマ割りどおりのコマ矩形になる', () => {
        const [p] = normalizeDraft({ pages: [{ layout: rows([{ size: 2, cells: [1] }, { size: 1, cells: [1, 1] }]), panels: blank(3) }] })
        expect(p.rects).toHaveLength(3)
        expect(p.rects[0].h).toBeCloseTo(2 / 3)
        expectTiles(p.rects)
    })

    it('コマ数が合わない・壊れたコマ割りは、コマ数に合う定型へ差し替える', () => {
        const [a, b] = normalizeDraft({
            pages: [
                { layout: rows([{ size: 1, cells: [1] }]), panels: blank(3) },
                { layout: 'こわれた', panels: blank(2) }
            ]
        })
        expect(a.rects).toHaveLength(3)
        expect(b.rects).toHaveLength(2)
        expectTiles(a.rects)
    })

    it('自作テンプレートはコマ数が合うときだけ使う', () => {
        const templates = [{ id: 't', name: '自作A', panels: [{}, {}] as never }]
        const layout = rows([{ size: 1, cells: [1, 1, 1] }])
        const [ok, ng] = normalizeDraft(
            { pages: [{ layout, template: '自作A', panels: blank(2) }, { layout, template: '自作A', panels: blank(3) }] },
            templates
        )
        expect(ok.template).toBe('自作A')
        expect(ng.template).toBeUndefined()
        expect(ng.rects).toHaveLength(3)
    })

    it('知らない種別は通常に、ナレーションは話者なしに、空のセリフは捨てる', () => {
        const [p] = normalizeDraft({
            pages: [
                {
                    layout: rows([{ size: 1, cells: [1] }]),
                    panels: [
                        {
                            scene: 's',
                            lines: [
                                { speaker: '太郎', kind: '???', text: 'やあ' },
                                { speaker: '太郎', kind: 'narration', text: '朝' },
                                { speaker: '太郎', kind: 'speech', text: '  ' }
                            ]
                        }
                    ]
                }
            ]
        })
        expect(p.panels[0].lines).toEqual([
            { speaker: '太郎', kind: 'speech', text: 'やあ' },
            { speaker: '', kind: 'narration', text: '朝' }
        ])
    })

    it('コマが無いページは 1 コマにする', () => {
        const [p] = normalizeDraft({ pages: [{ layout: rows([]), panels: [] }] })
        expect(p.panels).toEqual([{ scene: '', lines: [] }])
        expect(p.rects).toEqual([{ x: 0, y: 0, w: 1, h: 1 }])
    })
})

describe('ラフ案: ページへの展開', () => {
    const draft = normalizeDraft({
        pages: [
            {
                layout: rows([{ size: 1, cells: [1] }, { size: 1, cells: [1, 1] }]),
                panels: [
                    { scene: '教室の全景', lines: [{ speaker: '', kind: 'narration', text: '放課後' }] },
                    { scene: '花子のアップ', lines: [{ speaker: '花子', kind: 'thought', text: 'まだ\nいるかな' }] },
                    { scene: '太郎が振り向く', lines: [] }
                ]
            },
            { layout: rows([{ size: 1, cells: [1] }]), panels: [{ scene: '見開きの決め', lines: [] }] }
        ]
    })

    it('レイアウトどおりのコマ・絵のメモ・コマに紐づいたセリフを作る', () => {
        const pages = buildPagesFromDraft(draft, { referenceCharacters: [], existingPageCount: 4 })
        expect(pages.map((p) => p.name)).toEqual(['005', '006'])
        const p = pages[0]
        expect(p.layoutName).toBeUndefined()
        // 上段の大ゴマは横いっぱい、下段は右→左
        expect(p.panels[0].width).toBeGreaterThan(p.panels[1].width * 1.8)
        expect(p.panels[1].x).toBeGreaterThan(p.panels[2].x)
        expect(p.panels.map((x) => x.sceneNote)).toEqual(['教室の全景', '花子のアップ', '太郎が振り向く'])
        expect(p.bubbles).toHaveLength(2)
        expect(p.bubbles[0].panelId).toBe(p.panels[0].id)
        expect(kindOfBubble(p.bubbles[0])).toBe('narration')
        expect(p.bubbles[1].scriptSpeaker).toBe('花子')
        expect(kindOfBubble(p.bubbles[1])).toBe('thought')
        // セリフは自分のコマの中に置かれる
        const panel = p.panels[1]
        expect(p.bubbles[1].x).toBeGreaterThanOrEqual(panel.x)
        expect(p.bubbles[1].y).toBeGreaterThanOrEqual(panel.y)
        // 同じコマの吹き出しは重ならない
        const multi = buildPagesFromDraft(
            normalizeDraft({
                pages: [
                    {
                        layout: rows([{ size: 1, cells: [1] }]),
                        panels: [
                            {
                                scene: '',
                                lines: ['一つめの\nセリフです', '二つめ', '三つめの\n長めの\nセリフ'].map((text) => ({
                                    speaker: '花子',
                                    kind: 'speech',
                                    text
                                }))
                            }
                        ]
                    }
                ]
            }),
            { referenceCharacters: [], existingPageCount: 0 }
        )[0].bubbles
        for (let a = 0; a < multi.length; a++) {
            for (let b = a + 1; b < multi.length; b++) {
                const A = multi[a]
                const B = multi[b]
                const apart = A.x + A.width <= B.x || B.x + B.width <= A.x || A.y + A.height <= B.y || B.y + B.height <= A.y
                expect(apart).toBe(true)
            }
        }
        // 読む順に右から左へ並ぶ
        expect(multi[0].x).toBeGreaterThan(multi[1].x)
        const ids = pages.flatMap((x) => [x.id, ...x.panels.map((y) => y.id), ...x.bubbles.map((y) => y.id)])
        expect(new Set(ids).size).toBe(ids.length)
    })

    describe('appendDraftPages', () => {
        beforeEach(() => {
            useMangaStore.setState({
                pages: [{ id: 'p1', name: '001', panels: [], bubbles: [], materials: [] }],
                archivedPages: [],
                currentPageId: 'p1',
                templates: [],
                referenceCharacters: [],
                past: [],
                future: []
            })
        })

        it('末尾に追加して先頭の新ページを表示し、元に戻せる', () => {
            const pages = buildPagesFromDraft(draft, { referenceCharacters: [], existingPageCount: 1 })
            useMangaStore.getState().appendDraftPages(pages)
            const s = useMangaStore.getState()
            expect(s.pages.map((p) => p.name)).toEqual(['001', '002', '003'])
            expect(s.currentPageId).toBe(pages[0].id)
            useMangaStore.getState().undo()
            expect(useMangaStore.getState().pages).toHaveLength(1)
        })
    })
})

describe('ラフ案: 斜めの境目とはみ出し', () => {
    /** コマの四隅（ページ座標）: 左上・右上・右下・左下 */
    const corners = (p: { type: string; x: number; y: number; width: number; height: number; slant: number; offsetB: number; offsetC: number; offsetD: number }): [number, number][] => {
        const { x, y, width: w, height: h } = p
        if (p.type === 'trapezoid-h') return [[x + p.slant, y], [x + w + p.offsetB, y], [x + w + p.offsetC, y + h], [x + p.offsetD, y + h]]
        if (p.type === 'trapezoid-v') return [[x, y + p.slant], [x + w, y + p.offsetD], [x + w, y + h + p.offsetC], [x, y + h + p.offsetB]]
        return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
    }
    const build = (layout: unknown, n: number, protrude: string[][] = []): ReturnType<typeof buildPagesFromDraft>[number] => {
        const draft = normalizeDraft({
            pages: [{ layout, panels: Array.from({ length: n }, (_, i) => ({ scene: '', protrude: protrude[i] ?? [], lines: [] })) }]
        })
        return buildPagesFromDraft(draft, { referenceCharacters: [] })[0]
    }

    it('tilt が 0 なら長方形のまま', () => {
        const p = build({ split: 'rows', bands: [{ size: 1, cells: [1, 1], tilt: 0, cellTilt: 0 }, { size: 1, cells: [1], tilt: 0, cellTilt: 0 }] }, 3)
        expect(p.panels.every((x) => x.type === 'rect')).toBe(true)
    })

    it('段の境目を斜めにすると、上下のコマが同じ傾きの線を共有する（すき間は一定）', () => {
        const p = build({ split: 'rows', bands: [{ size: 1, cells: [1, 1], tilt: 2, cellTilt: 3 }, { size: 1, cells: [1], tilt: 0, cellTilt: 0 }] }, 3)
        expect(p.panels.map((x) => x.type)).toEqual(['trapezoid-v', 'trapezoid-v', 'trapezoid-v'])
        const [right, left, bottom] = p.panels.map(corners)
        // 右上がり: 下のコマの上辺は右端が高い（y が小さい）
        expect(bottom[1][1]).toBeLessThan(bottom[0][1])
        // 上段のコマの上辺（ページの端）はまっすぐ
        expect(right[0][1]).toBe(right[1][1])
        // 上段のコマの下辺と下段の上辺のすき間が、左端・中央・右端でほぼ同じ
        const yOnTop = (px: number): number => bottom[0][1] + ((bottom[1][1] - bottom[0][1]) * (px - bottom[0][0])) / (bottom[1][0] - bottom[0][0])
        const gaps = [left[3], left[2], right[3], right[2]].map(([px, py]) => yOnTop(px) - py)
        expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(4)
        expect(Math.min(...gaps)).toBeGreaterThan(8)
    })

    it('段の中の境目を斜めにすると、隣り合うコマの辺が平行になる。ページの端はまっすぐ', () => {
        const p = build({ split: 'rows', bands: [{ size: 1, cells: [1, 1], tilt: 0, cellTilt: 2 }] }, 2)
        expect(p.panels.map((x) => x.type)).toEqual(['trapezoid-h', 'trapezoid-h'])
        const [right, left] = p.panels.map(corners)
        // 上が右へ倒れる: 右のコマの左辺は上の方が右
        expect(right[0][0]).toBeGreaterThan(right[3][0])
        // すき間は上下で同じ
        expect(right[0][0] - left[1][0]).toBe(right[3][0] - left[2][0])
        // ページの端（右のコマの右辺・左のコマの左辺）はまっすぐ
        expect(right[1][0]).toBe(right[2][0])
        expect(left[0][0]).toBe(left[3][0])
    })

    it('列の境目・列の中の境目も斜めにできる', () => {
        const p = build({ split: 'columns', bands: [{ size: 1, cells: [1], tilt: -2, cellTilt: 0 }, { size: 2, cells: [1, 1], tilt: 0, cellTilt: 0 }] }, 3)
        expect(p.panels.map((x) => x.type)).toEqual(['trapezoid-h', 'trapezoid-h', 'trapezoid-h'])
        const [col, upper, lower] = p.panels.map(corners)
        // 列の左辺と、左の列の 2 コマの右辺が同じ線に沿う（すき間が一定）
        const xOnCol = (py: number): number => col[0][0] + ((col[3][0] - col[0][0]) * (py - col[0][1])) / (col[3][1] - col[0][1])
        const gaps = [upper[1], upper[2], lower[1], lower[2]].map(([px, py]) => xOnCol(py) - px)
        expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(4)
        const q = build({ split: 'columns', bands: [{ size: 1, cells: [1, 1], tilt: 0, cellTilt: 1 }] }, 2)
        expect(q.panels.map((x) => x.type)).toEqual(['trapezoid-v', 'trapezoid-v'])
    })

    it('細い段を強く傾けても、段がつぶれない', () => {
        const p = build(
            { split: 'rows', bands: [{ size: 10, cells: [1], tilt: 3, cellTilt: 0 }, { size: 1, cells: [1], tilt: -3, cellTilt: 0 }, { size: 10, cells: [1], tilt: 0, cellTilt: 0 }] },
            3
        )
        const mid = corners(p.panels[1])
        expect(mid[3][1] - mid[0][1]).toBeGreaterThan(20)
        expect(mid[2][1] - mid[1][1]).toBeGreaterThan(20)
    })

    it('はみ出しは予定の印と、越えてよい辺として入る（自動で ON にはしない）', () => {
        const p = build({ split: 'rows', bands: [{ size: 1, cells: [1, 1], tilt: 0, cellTilt: 0 }] }, 2, [['top', 'left', 'x']])
        expect(p.panels[0].protrudePlan).toEqual(['top', 'left'])
        expect(p.panels[0].protrudeEdges).toEqual({ top: true, right: false, bottom: false, left: true })
        expect(p.panels[0].imageProtrude).toBeFalsy()
        expect(p.panels[1].protrudePlan).toBeUndefined()
    })
})
