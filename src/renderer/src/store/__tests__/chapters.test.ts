import { describe, it, expect, beforeEach } from 'vitest'
import { useMangaStore } from '../useMangaStore'
import type { Page } from '../types'
import { arrangePages, groupPagesByChapter, normalizeChapters, pageContent, countPagesWithArt } from '../../utils/chapters'
import { buildPagesFromDraft } from '../../utils/storyDraft/buildPages'
import { normalizeDraft, buildOutlinePrompt, buildDraftPrompt } from '../../utils/storyDraft/draft'

const page = (id: string, chapterId?: string): Page => ({
    id,
    name: '',
    panels: [],
    bubbles: [],
    materials: [],
    ...(chapterId ? { chapterId } : {})
})

const s = () => useMangaStore.getState()
const order = () => s().pages.map((p) => `${p.id}:${p.chapterId ?? '-'}`)

describe('章', () => {
    let a = ''
    let b = ''
    beforeEach(() => {
        useMangaStore.setState({
            pages: [],
            archivedPages: [],
            chapters: [],
            currentPageId: null,
            templates: [],
            referenceCharacters: [],
            past: [],
            future: []
        })
        a = s().addChapter({ name: 'A', writer: 'ai' })
        b = s().addChapter({ name: 'B' })
        useMangaStore.setState({
            pages: arrangePages([page('n1'), page('a1', a), page('a2', a), page('b1', b)], s().chapters),
            currentPageId: 'a1'
        })
    })

    it('並べ直し: 章なし → 章の順にまとまり、通し番号が振られる。消えた章のページは章なしに戻る', () => {
        const chapters = s().chapters
        const out = arrangePages([page('b1', b), page('x', 'gone'), page('a1', a), page('n1')], chapters)
        expect(out.map((p) => p.id)).toEqual(['x', 'n1', 'a1', 'b1'])
        expect(out.map((p) => p.name)).toEqual(['001', '002', '003', '004'])
        expect(out[0].chapterId).toBeUndefined()
        expect(groupPagesByChapter(out, chapters).map((g) => [g.chapter?.name ?? null, g.pages.length])).toEqual([
            [null, 2],
            ['A', 1],
            ['B', 1]
        ])
    })

    it('addPage は見ているページと同じ章の最後に入る', () => {
        s().addPage()
        expect(order().slice(0, 4)).toEqual(['n1:-', `a1:${a}`, `a2:${a}`, expect.stringMatching(new RegExp(`:${a}$`))])
        expect(s().pages[3].id).toBe(s().currentPageId)
        expect(s().pages[4].id).toBe('b1')
    })

    it('addPageToChapter は空の章にもページを足せる', () => {
        const c = s().addChapter({ name: 'C' })
        s().addPageToChapter(c)
        const last = s().pages[s().pages.length - 1]
        expect(last.chapterId).toBe(c)
        expect(last.name).toBe('005')
        expect(s().currentPageId).toBe(last.id)
    })

    it('movePage: 章の中では入れ替え、章の端では隣の章へ移る', () => {
        s().movePage('a1', 'down')
        expect(order()).toEqual(['n1:-', `a2:${a}`, `a1:${a}`, `b1:${b}`])
        // 章 A の最後 → 章 B の最初へ
        s().movePage('a1', 'down')
        expect(order()).toEqual(['n1:-', `a2:${a}`, `a1:${b}`, `b1:${b}`])
        // 章 B の最初 → 章 A の最後へ戻る
        s().movePage('a1', 'up')
        expect(order()).toEqual(['n1:-', `a2:${a}`, `a1:${a}`, `b1:${b}`])
        // 最後の章の最後からは動かない
        s().movePage('b1', 'down')
        expect(order()[3]).toBe(`b1:${b}`)
    })

    it('setPageChapter は移動先の章の最後に入れる', () => {
        s().setPageChapter('n1', b)
        expect(order()).toEqual([`a1:${a}`, `a2:${a}`, `b1:${b}`, `n1:${b}`])
        s().setPageChapter('n1', null)
        expect(order()[0]).toBe('n1:-')
    })

    it('adoptUnassignedPages: 章なしのページを先頭の新しい章にまとめる', () => {
        useMangaStore.setState({ pages: arrangePages([page('n1'), page('n2'), page('a1', a)], s().chapters) })
        const id = s().adoptUnassignedPages()
        expect(id).toBeTruthy()
        expect(s().chapters[0]).toMatchObject({ id, writer: 'ai', pageCount: 2, story: '' })
        expect(order()).toEqual([`n1:${id}`, `n2:${id}`, `a1:${a}`])
        // もう章なしが無ければ何もしない
        expect(s().adoptUnassignedPages()).toBeNull()
        expect(s().chapters).toHaveLength(3)
    })

    it('replacePage: 1 ページだけ入れ替える（位置・章・番号はそのまま、古いページは保管へ、元に戻せる）', () => {
        const before = s().pages.map((p) => p.name)
        s().replacePage('a1', { ...page('new'), name: '999', revisionNote: '大ゴマに' })
        expect(order()).toEqual(['n1:-', `new:${a}`, `a2:${a}`, `b1:${b}`])
        expect(s().pages.map((p) => p.name)).toEqual(before)
        expect(s().pages[1].revisionNote).toBe('大ゴマに')
        expect(s().currentPageId).toBe('new')
        expect(s().archivedPages[0].id).toBe('a1')
        // 章なしのページは章なしのまま
        s().replacePage('n1', { ...page('new2', a) })
        expect(order()[0]).toBe('new2:-')
        s().undo()
        s().undo()
        expect(order()).toEqual(['n1:-', `a1:${a}`, `a2:${a}`, `b1:${b}`])
    })

    it('moveChapter は章ごとページを並べ替える', () => {
        s().moveChapter(b, 'up')
        expect(s().chapters.map((c) => c.name)).toEqual(['B', 'A'])
        expect(order()).toEqual(['n1:-', `b1:${b}`, `a1:${a}`, `a2:${a}`])
    })

    it('removeChapter はページを消さず前の章（無ければ章なし）へ移す', () => {
        s().removeChapter(b)
        expect(order()).toEqual(['n1:-', `a1:${a}`, `a2:${a}`, `b1:${a}`])
        s().removeChapter(a)
        expect(order()).toEqual(['n1:-', 'a1:-', 'a2:-', 'b1:-'])
    })

    it('replaceChapterPages: その章だけ入れ替え、古いページは保管へ。元に戻せる', () => {
        const draft = normalizeDraft({
            pages: [1, 2, 3].map((n) => ({
                layout: { split: 'rows', bands: [{ size: 1, cells: [1] }] },
                panels: [{ scene: `新${n}`, lines: [] }]
            }))
        })
        const fresh = buildPagesFromDraft(draft, { referenceCharacters: [] })
        s().replaceChapterPages(a, fresh)
        expect(s().pages.map((p) => p.chapterId ?? '-')).toEqual(['-', a, a, a, b])
        expect(s().pages.map((p) => p.name)).toEqual(['001', '002', '003', '004', '005'])
        expect(s().pages[4].id).toBe('b1')
        expect(s().archivedPages.map((p) => p.id).sort()).toEqual(['a1', 'a2'])
        // 見ていたページ(a1)は入れ替わったので、新しい章の先頭を表示する
        expect(s().currentPageId).toBe(fresh[0].id)
        s().undo()
        expect(order()).toEqual(['n1:-', `a1:${a}`, `a2:${a}`, `b1:${b}`])
        expect(s().archivedPages).toHaveLength(0)
    })

    it('保存データの往復: 章とページの所属が残る', () => {
        s().updateChapter(a, { story: '内容', outline: [{ summary: 'p1' }], revisionNote: '短く', pageCount: 3 })
        const data = JSON.parse(JSON.stringify(s().getProjectData()))
        useMangaStore.setState({ pages: [], chapters: [] })
        s().setProjectData(data)
        expect(s().chapters.map((c) => c.name)).toEqual(['A', 'B'])
        expect(s().chapters[0]).toMatchObject({ writer: 'ai', story: '内容', revisionNote: '短く', pageCount: 3 })
        expect(order()).toEqual(['n1:-', `a1:${a}`, `a2:${a}`, `b1:${b}`])
    })

    it('normalizeChapters は壊れた項目を捨て、欠けた値を補う', () => {
        expect(normalizeChapters([{ id: 'x' }, { name: 'idなし' }, { id: 'x' }, null])).toEqual([
            { id: 'x', name: '', writer: 'self', story: '', pageCount: 8, outline: [], revisionNote: '' }
        ])
        expect(normalizeChapters(undefined)).toEqual([])
    })

    it('pageContent: いまのページの絵のメモとセリフを読む順で取り出す', () => {
        const [p] = buildPagesFromDraft(
            normalizeDraft({
                pages: [
                    {
                        layout: { split: 'rows', bands: [{ size: 1, cells: [1, 1] }] },
                        panels: [
                            { scene: '右のコマ', lines: [{ speaker: '花子', kind: 'speech', text: 'あ' }, { speaker: '', kind: 'narration', text: '朝' }] },
                            { scene: '左のコマ', lines: [] }
                        ]
                    }
                ]
            }),
            { referenceCharacters: [] }
        )
        expect(pageContent(p)).toMatchObject({
            panels: [
                { scene: '右のコマ', lines: [{ speaker: '花子', kind: 'speech', text: 'あ' }, { speaker: '', kind: 'narration', text: '朝' }] },
                { scene: '左のコマ', lines: [] }
            ]
        })
        expect(countPagesWithArt([p])).toBe(0)
        expect(countPagesWithArt([{ ...p, panels: [{ ...p.panels[0], imagePath: 'assets/x.png' }] }])).toBe(1)
    })

    it('依頼文: 章立て・いまの内容・修正の指示が入る', () => {
        const work = { chapters: [{ name: '出会い', story: '二人が会う', writer: 'ai' as const }, { name: '本番', story: '', writer: 'self' as const }], targetIndex: 0 }
        const o = buildOutlinePrompt('二人が会う', 5, [], { work, current: [{ summary: '駅前' }], revisionNote: '冒頭を長く' })
        expect(o).toContain('1. 出会い【今回作る章】')
        expect(o).toContain('2. 本番')
        expect(o).toContain('1ページ: 駅前')
        expect(o).toContain('冒頭を長く')
        expect(o).toContain('5 ページのページ割り')
        const first = buildOutlinePrompt('二人が会う', 5, [])
        expect(first).not.toContain('いまのページ割り')
        expect(first).not.toContain('章立て')
        const d = buildDraftPrompt({
            story: '二人が会う',
            outline: [{ summary: 'a' }],
            characters: [],
            start: 0,
            end: 1,
            current: [{ panels: [{ scene: '元の絵', lines: [] }] }],
            revisionNote: '会話を短く'
        })
        expect(d).toContain('元の絵')
        expect(d).toContain('会話を短く')
    })
})
