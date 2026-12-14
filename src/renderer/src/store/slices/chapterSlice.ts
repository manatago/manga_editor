import { StateCreator } from 'zustand'
import type { MangaState } from '../useMangaStore'
import type { Chapter, Page, PanelImagePrompts } from '../types'
import { newId, saveHistory } from '../helpers'
import { arrangePages } from '../../utils/chapters'

export interface ChapterSlice {
    /** 章の一覧（並び順どおり。manga.json に保存） */
    chapters: Chapter[]
    /** 章を末尾に追加して、その id を返す */
    addChapter: (init?: Partial<Omit<Chapter, 'id'>>) => string
    updateChapter: (id: string, patch: Partial<Omit<Chapter, 'id'>>) => void
    /** 章を消す。ページは消さず、前の章（無ければ章なし）へ移す */
    removeChapter: (id: string) => void
    moveChapter: (id: string, direction: 'up' | 'down') => void
    /**
     * 章なしのページをまとめて 1 つの章にする（章の機能が入る前に作ったページを、後から作り直せるようにする）。
     * 章なしは先頭に並ぶので、新しい章も先頭に置く。作った章の id を返す（章なしが無ければ null）。
     */
    adoptUnassignedPages: (init?: Partial<Omit<Chapter, 'id'>>) => string | null
    /** 章の最後に白紙のページを足して、そのページを表示する */
    addPageToChapter: (chapterId: string) => void
    /** ページを別の章（null=章なし）の末尾へ移す */
    setPageChapter: (pageId: string, chapterId: string | null) => void
    /**
     * 章のページをまるごと入れ替える（AIラフ案の作り直し）。
     * それまでのページは消さずに保管へ移すので、あとで復元できる。
     */
    replaceChapterPages: (chapterId: string, newPages: Page[]) => void
    /** 複数のコマに、画像プロンプトをまとめて入れる（どのページのコマでもよい。元に戻すは 1 回ぶん） */
    setPanelImagePrompts: (byPanelId: Map<string, PanelImagePrompts>) => void
    /** 1 ページだけを新しいページに入れ替える（位置・章・番号はそのまま。古いページは保管へ移す） */
    replacePage: (pageId: string, newPage: Page) => void
}

export const createChapterSlice: StateCreator<MangaState, [], [], ChapterSlice> = (set, get) => ({
    chapters: [],

    addChapter: (init) => {
        const id = newId('chapter')
        set((state) => ({
            chapters: [
                ...state.chapters,
                {
                    name: `第${state.chapters.length + 1}章`,
                    writer: 'self',
                    story: '',
                    pageCount: 8,
                    outline: [],
                    revisionNote: '',
                    ...init,
                    id
                }
            ]
        }))
        return id
    },

    updateChapter: (id, patch) =>
        set((state) => ({ chapters: state.chapters.map((c) => (c.id === id ? { ...c, ...patch, id } : c)) })),

    removeChapter: (id) =>
        set((state) => {
            const index = state.chapters.findIndex((c) => c.id === id)
            if (index === -1) return state
            const fallback = index > 0 ? state.chapters[index - 1].id : undefined
            const chapters = state.chapters.filter((c) => c.id !== id)
            const moved = state.pages.map((p) => {
                if (p.chapterId !== id) return p
                const { chapterId: _chapterId, ...rest } = p
                return (fallback ? { ...rest, chapterId: fallback } : rest) as Page
            })
            return { ...state, ...saveHistory(state), chapters, pages: arrangePages(moved, chapters) }
        }),

    moveChapter: (id, direction) =>
        set((state) => {
            const index = state.chapters.findIndex((c) => c.id === id)
            const target = direction === 'up' ? index - 1 : index + 1
            if (index === -1 || target < 0 || target >= state.chapters.length) return state
            const chapters = [...state.chapters]
            const [moved] = chapters.splice(index, 1)
            chapters.splice(target, 0, moved)
            return { ...state, ...saveHistory(state), chapters, pages: arrangePages(state.pages, chapters) }
        }),

    adoptUnassignedPages: (init) => {
        const state = get()
        const isUnassigned = (p: Page): boolean => !p.chapterId || !state.chapters.some((c) => c.id === p.chapterId)
        const count = state.pages.filter(isUnassigned).length
        if (count === 0) return null
        const id = newId('chapter')
        const chapter: Chapter = {
            name: `第${state.chapters.length + 1}章`,
            writer: 'ai',
            story: '',
            pageCount: count,
            outline: [],
            revisionNote: '',
            ...init,
            id
        }
        const chapters = [chapter, ...state.chapters]
        const pages = state.pages.map((p) => (isUnassigned(p) ? { ...p, chapterId: id } : p))
        set({ ...saveHistory(state), chapters, pages: arrangePages(pages, chapters) })
        return id
    },

    addPageToChapter: (chapterId) =>
        set((state) => {
            if (!state.chapters.some((c) => c.id === chapterId)) return state
            const page: Page = {
                id: newId('page'),
                name: '',
                pageWidth: 840,
                pageHeight: 1188,
                gridEnabled: false,
                gridSize: 24,
                panels: [],
                bubbles: [],
                materials: [],
                backgroundColor: '#ffffff',
                backgroundOpacity: 1,
                chapterId
            }
            return {
                ...state,
                ...saveHistory(state),
                pages: arrangePages([...state.pages, page], state.chapters),
                currentPageId: page.id,
                selectedPanelId: null,
                selectedBubbleId: null,
                selectedMaterialId: null
            }
        }),

    setPageChapter: (pageId, chapterId) =>
        set((state) => {
            const page = state.pages.find((p) => p.id === pageId)
            if (!page) return state
            if (chapterId && !state.chapters.some((c) => c.id === chapterId)) return state
            if ((page.chapterId ?? null) === chapterId) return state
            const { chapterId: _chapterId, ...rest } = page
            const updated = (chapterId ? { ...rest, chapterId } : rest) as Page
            // いったん末尾へ回してから並べ直す＝移動先の章の最後に入る
            const pages = arrangePages([...state.pages.filter((p) => p.id !== pageId), updated], state.chapters)
            return { ...state, ...saveHistory(state), pages }
        }),

    replaceChapterPages: (chapterId, newPages) =>
        set((state) => {
            if (!state.chapters.some((c) => c.id === chapterId)) return state
            const now = Date.now()
            const old = state.pages.filter((p) => p.chapterId === chapterId)
            const kept = state.pages.filter((p) => p.chapterId !== chapterId)
            const incoming = newPages.map((p) => ({ ...p, chapterId }))
            const pages = arrangePages([...kept, ...incoming], state.chapters)
            const stillShown = state.currentPageId && kept.some((p) => p.id === state.currentPageId)
            return {
                ...state,
                ...saveHistory(state),
                pages,
                archivedPages: [...old.map((p) => ({ ...p, archivedAt: now })), ...state.archivedPages],
                currentPageId: stillShown ? state.currentPageId : (incoming[0]?.id ?? pages[0]?.id ?? null),
                selectedPanelId: null,
                selectedBubbleId: null,
                selectedMaterialId: null
            }
        }),

    setPanelImagePrompts: (byPanelId) =>
        set((state) => {
            if (byPanelId.size === 0) return state
            return {
                ...state,
                ...saveHistory(state),
                pages: state.pages.map((page) =>
                    page.panels.some((p) => byPanelId.has(p.id))
                        ? { ...page, panels: page.panels.map((p) => (byPanelId.has(p.id) ? { ...p, imagePrompts: byPanelId.get(p.id) } : p)) }
                        : page
                )
            }
        }),

    replacePage: (pageId, newPage) =>
        set((state) => {
            const old = state.pages.find((p) => p.id === pageId)
            if (!old) return state
            const incoming: Page = { ...newPage, name: old.name, chapterId: old.chapterId }
            if (!old.chapterId) delete incoming.chapterId
            return {
                ...state,
                ...saveHistory(state),
                pages: state.pages.map((p) => (p.id === pageId ? incoming : p)),
                archivedPages: [{ ...old, archivedAt: Date.now() }, ...state.archivedPages],
                currentPageId: state.currentPageId === pageId ? incoming.id : state.currentPageId,
                selectedPanelId: null,
                selectedBubbleId: null,
                selectedMaterialId: null
            }
        })
})

/** 型だけ使う呼び出し側のための再輸出 */
export type { Chapter }
