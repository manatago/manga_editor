import { pageContent } from '../../chapters'
import { buildImagePromptRequest, collectPanels, normalizeImagePrompts } from '../imagePrompts'
import { buildChapterExport, chapterExportFileName } from '../exportChapter'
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

describe('ラフ案: 吹き出しの置き場所', () => {
    const one = (lines: { text: string; pos?: string }[]): ReturnType<typeof buildPagesFromDraft>[number] => {
        const draft = normalizeDraft({
            pages: [
                {
                    layout: { split: 'rows', bands: [{ size: 1, cells: [1], tilt: 0, cellTilt: 0 }] },
                    panels: [{ scene: '', protrude: [], lines: lines.map((l) => ({ speaker: 'A', kind: 'speech', ...l })) }]
                }
            ]
        })
        return buildPagesFromDraft(draft, { referenceCharacters: [] })[0]
    }
    const overlaps = (a: { x: number; y: number; width: number; height: number }, b: typeof a): boolean =>
        a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

    it('指定した場所に置く（右上・左下・中央下）', () => {
        const p = one([
            { text: 'あ', pos: 'top-right' },
            { text: 'い', pos: 'bottom-left' },
            { text: 'う', pos: 'bottom-center' }
        ])
        const panel = p.panels[0]
        const cx = (b: { x: number; width: number }): number => (b.x + b.width / 2 - panel.x) / panel.width
        const cy = (b: { y: number; height: number }): number => (b.y + b.height / 2 - panel.y) / panel.height
        const [a, b, c] = p.bubbles
        expect(cx(a)).toBeGreaterThan(0.8)
        expect(cy(a)).toBeLessThan(0.2)
        expect(cx(b)).toBeLessThan(0.2)
        expect(cy(b)).toBeGreaterThan(0.8)
        expect(cx(c)).toBeGreaterThan(0.4)
        expect(cx(c)).toBeLessThan(0.6)
        expect(cy(c)).toBeGreaterThan(0.8)
    })

    it('同じ場所が重なったら、重ならないようにずらす（コマの中に収める）', () => {
        const lines = ['top-right', 'top-right', 'bottom-left', 'bottom-left', 'bottom-right', 'unknown'].map((pos) => ({ text: 'せりふ\nです', pos }))
        const p = one(lines)
        const panel = p.panels[0]
        p.bubbles.forEach((a, i) => {
            expect(a.x).toBeGreaterThanOrEqual(panel.x)
            expect(a.x + a.width).toBeLessThanOrEqual(panel.x + panel.width)
            expect(a.y).toBeGreaterThanOrEqual(panel.y)
            p.bubbles.slice(i + 1).forEach((b) => expect(overlaps(a, b)).toBe(false))
        })
        // 知らない場所の指定は右上扱い
        expect(normalizeDraft({ pages: [{ layout: {}, panels: [{ scene: '', lines: [{ speaker: '', kind: 'speech', text: 'a', pos: 'x' }] }] }] })[0].panels[0].lines[0].pos).toBeUndefined()
    })

    it('置いた場所は、作り直しのときに AI へ引き継がれる', () => {
        const p = one([
            { text: 'あ', pos: 'top-right' },
            { text: 'い', pos: 'bottom-left' }
        ])
        expect(pageContent(p).panels[0].lines.map((l) => l.pos)).toEqual(['top-right', 'bottom-left'])
    })
})

describe('ラフ案: 背景のコマ（時間の経過・場面転換）', () => {
    const make = (area: string, tilt = 0): ReturnType<typeof buildPagesFromDraft>[number] =>
        buildPagesFromDraft(
            normalizeDraft({
                pages: [
                    {
                        layout: { split: 'rows', bands: [{ size: 1, cells: [1, 1], tilt, cellTilt: 0 }, { size: 1, cells: [1], tilt: 0, cellTilt: 0 }] },
                        backdrop: { area, scene: '背景: 夕焼けの校舎' },
                        panels: [1, 2, 3].map((n) => ({ scene: `コマ${n}`, protrude: [], lines: [] }))
                    }
                ]
            }),
            { referenceCharacters: [] }
        )[0]

    it('none なら背景のコマは無い', () => {
        const p = make('none')
        expect(p.panels).toHaveLength(3)
        expect(p.panels.some((x) => x.backdrop)).toBe(false)
    })

    it('top: いちばん後ろに風景のコマを敷き、ふつうのコマは下へ寄せて重ねる', () => {
        const base = make('none')
        const p = make('top')
        expect(p.panels).toHaveLength(4)
        const [back, ...front] = p.panels
        expect(back).toMatchObject({ backdrop: 'top', sceneNote: '背景: 夕焼けの校舎' })
        expect(back.width).toBeGreaterThan((p.pageWidth ?? 840) * 0.9)
        // ふつうのコマは下へ寄り、上端が背景のコマに重なる
        const frontTop = Math.min(...front.map((x) => x.y))
        expect(frontTop).toBeGreaterThan(Math.min(...base.panels.map((x) => x.y)) + 200)
        expect(frontTop).toBeLessThan(back.y + back.height)
        expect(front.map((x) => x.sceneNote)).toEqual(['コマ1', 'コマ2', 'コマ3'])
        // 作り直しのときは、背景のコマをコマに数えずに引き継ぐ
        const c = pageContent(p)
        expect(c.backdrop).toEqual({ area: 'top', scene: '背景: 夕焼けの校舎' })
        expect(c.panels.map((x) => x.scene)).toEqual(['コマ1', 'コマ2', 'コマ3'])
    })

    it('full: ページ全体に敷き、ふつうのコマは内側へ縮める。斜めの境目も一緒に縮む', () => {
        const p = make('full', 2)
        const [back, ...front] = p.panels
        expect(back.backdrop).toBe('full')
        front.forEach((x) => {
            expect(x.x).toBeGreaterThan(back.x + 30)
            expect(x.x + x.width).toBeLessThan(back.x + back.width - 30)
            expect(x.y).toBeGreaterThan(back.y + 150)
        })
        expect(front[0].type).toBe('trapezoid-v')
    })
})

describe('章の JSON 書き出し', () => {
    it('コマの位置（％）・読む順・絵のメモ・セリフ・背景のコマ・台形の頂点を書き出す', () => {
        const [page] = buildPagesFromDraft(
            normalizeDraft({
                pages: [
                    {
                        layout: { split: 'rows', bands: [{ size: 1, cells: [1, 1], tilt: 2, cellTilt: 0 }, { size: 1, cells: [1], tilt: 0, cellTilt: 0 }] },
                        backdrop: { area: 'top', scene: '背景: 朝の街' },
                        panels: [
                            { scene: '右上', protrude: ['top'], lines: [{ speaker: '花子', kind: 'shout', text: 'おい', pos: 'bottom-left' }] },
                            { scene: '左上', protrude: [], lines: [] },
                            { scene: '下', protrude: [], lines: [] }
                        ]
                    }
                ]
            }),
            { referenceCharacters: [] }
        )
        const out = buildChapterExport({ name: '第1章', story: 'あらすじ' }, [page], [])
        expect(out.chapter).toEqual({ name: '第1章', story: 'あらすじ' })
        const panels = out.pages[0].panels
        expect(panels.map((p) => [p.order, p.scene])).toEqual([
            [0, '背景: 朝の街'],
            [1, '右上'],
            [2, '左上'],
            [3, '下']
        ])
        expect(panels[0].behind).toBe(true)
        expect(panels[1]).toMatchObject({ protrude: ['top'], lines: [{ speaker: '花子', kind: 'shout', text: 'おい', pos: 'bottom-left' }] })
        expect(panels[1].corners).toHaveLength(4)
        expect(panels[0].corners).toBeUndefined()
        panels.forEach((p) => {
            expect(p.x).toBeGreaterThanOrEqual(0)
            expect(p.x + p.w).toBeLessThanOrEqual(100)
            expect(p.y + p.h).toBeLessThanOrEqual(100)
        })
        // 右のコマは左のコマより右
        expect(panels[1].x).toBeGreaterThan(panels[2].x)
        expect(buildChapterExport(null, [page], []).chapter.name).toBe('章なし')
        expect(chapterExportFileName('第1章: 出会い/前編')).toBe('第1章_出会い_前編_rough.json')
        expect(chapterExportFileName('')).toBe('章なし_rough.json')
    })
})

describe('画像プロンプト', () => {
    const [page] = buildPagesFromDraft(
        normalizeDraft({
            pages: [
                {
                    layout: { split: 'rows', bands: [{ size: 1, cells: [1, 1], tilt: 0, cellTilt: 0 }] },
                    backdrop: { area: 'top', scene: '背景: 朝の街' },
                    panels: [
                        { scene: '構図: アップ\n人物: 花子が怒る\n背景: 教室', protrude: [], lines: [{ speaker: '花子', kind: 'shout', text: 'おい', pos: 'top-right' }] },
                        { scene: '', protrude: [], lines: [] }
                    ]
                }
            ]
        }),
        { referenceCharacters: [] }
    )

    it('絵のメモのあるコマだけを、背景のコマ → 読む順で集める', () => {
        const [c] = collectPanels([page])
        expect(c.refs.map((r) => r.key)).toEqual(['1-1', '1-2'])
        expect(c.refs[0].panelId).toBe(page.panels[0].id)
        expect(c.items[0]).toMatchObject({ key: '1-1', scene: '背景: 朝の街' })
        expect(c.items[1]).toMatchObject({ key: '1-2', lines: ['花子「おい」'] })
        const req = buildImagePromptRequest(c.items, [{ id: 'c', name: '花子', positivePrompt: '', negativePrompt: '', images: [], gender: 'female' }])
        expect(req).toContain('- 花子（女）: 登録あり')
        expect(req).toContain('上の 2 コマぶん')
        // 作ってあるコマを飛ばす
        const done = { ...page, panels: page.panels.map((p, i) => (i === 0 ? { ...p, imagePrompts: { background: { imgcreate: 'a', novelai: 'b' }, characters: [] } } : p)) }
        expect(collectPanels([done], { onlyMissing: true })[0].refs.map((r) => r.key)).toEqual(['1-2'])
    })

    it('返答を整える（空のものは捨て、改行は詰める）', () => {
        const m = normalizeImagePrompts({
            panels: [
                { key: '1-1', background: { imgcreate: 'no humans,\n scenery', novelai: 'no humans' }, characters: [{ name: '花子', imgcreate: 'upper body', novelai: '1girl, solo' }, { name: '', imgcreate: '', novelai: '' }] },
                { key: '1-2', background: {}, characters: [] },
                { background: { imgcreate: 'x', novelai: 'y' }, characters: [] }
            ]
        })
        expect([...m.keys()]).toEqual(['1-1'])
        expect(m.get('1-1')).toEqual({ background: { imgcreate: 'no humans, scenery', novelai: 'no humans' }, characters: [{ name: '花子', imgcreate: 'upper body', novelai: '1girl, solo' }] })
        expect(normalizeImagePrompts(null).size).toBe(0)
    })
})
