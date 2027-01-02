import { StateCreator } from 'zustand'
import type { MangaState } from '../useMangaStore'
import type { PageTemplate, MangaProjectData, Page, ProjectKind } from '../types'
import { physicalFileToRelative, isAssetTrashRelativePath } from '../../utils/projectAssets'
import { normalizeReferenceCharacters } from '../../utils/referenceCharacters'
import { arrangePages, normalizeChapters } from '../../utils/chapters'
import { normalizeBackgroundLibrary } from '../../utils/backgroundLibrary'
import { confirmMessage, showError, showInfo } from '../../utils/dialogs'
import { sanitizePage, relativizePageAssets } from './project/sanitize'
import { collectReferencedAssetPaths, isProtectedAssetDir } from './project/assetRefs'
import { resetHistoryCoalesce } from '../helpers'

/** 「最後に見ていたページ」を端末ローカルに保持するための localStorage キー（プロジェクト単位） */
export const lastPageKey = (projectPath: string): string => `mango:lastPage:${projectPath}`

/** 保存するときの作品の種類。白黒は書かない（既存の manga.json に差分を出さない） */
const kindOf = (kind: ProjectKind): { projectKind?: ProjectKind } => (kind === 'color' ? { projectKind: 'color' } : {})

export interface ProjectSlice {
    currentProjectPath: string | null
    /** 作品の種類（白黒／カラー）。画面に出す道具の切り替えに使う */
    projectKind: ProjectKind
    setProjectKind: (kind: ProjectKind) => void
    /** AI ラフ案でコマごとの NovelAI 用プロンプトも作るか（二次創作向け） */
    novelaiPrompts: boolean
    setNovelaiPrompts: (on: boolean) => void
    templates: PageTemplate[]
    isSaving: boolean
    lastSavedAt: number | null
    saveError: string | null
    isExporting: boolean
    setCurrentProject: (path: string) => void
    setProjectData: (data: {
        pages: Page[]
        archivedPages?: Page[]
        lastPageId?: string | null
        referenceCharacters?: MangaProjectData['referenceCharacters']
        backgroundLibrary?: MangaProjectData['backgroundLibrary']
        manuscript?: string
        chapters?: MangaProjectData['chapters']
        projectKind?: MangaProjectData['projectKind']
        novelaiPrompts?: MangaProjectData['novelaiPrompts']
    }) => void
    getProjectData: () => MangaProjectData
    saveProject: () => Promise<void>
    loadTemplates: () => Promise<void>
    saveAsTemplate: (name: string) => Promise<void>
    removeTemplate: (id: string) => Promise<void>
    setExporting: (val: boolean) => void
    cleanupAssets: () => Promise<void>
}

export const createProjectSlice: StateCreator<MangaState, [], [], ProjectSlice> = (set, get) => ({
    currentProjectPath: null,
    projectKind: 'mono',
    setProjectKind: (kind) => set({ projectKind: kind }),
    novelaiPrompts: false,
    setNovelaiPrompts: (on) => set({ novelaiPrompts: on }),
    templates: [],
    isSaving: false,
    lastSavedAt: null,
    saveError: null,
    isExporting: false,

    setCurrentProject: (path) => set({ currentProjectPath: path }),

    setProjectData: (data) => {
        console.log('Store: setProjectData called with:', data)
        const projectPathForAssets = get().currentProjectPath
        const sanitizedPages = (data.pages || []).map((page) => sanitizePage(page, projectPathForAssets))
        const chapters = normalizeChapters(data.chapters)
        // 章の並び順にまとめ直し、通し番号を振る（章が無ければ並びはそのまま）
        const normalizedPages = arrangePages(sanitizedPages, chapters)
        // 保管ページも同じ sanitize でアセットパスを解決（ページ番号は付け替えない）
        const sanitizedArchived = (data.archivedPages || []).map((page) =>
            sanitizePage(page, projectPathForAssets)
        )

        // 「最後に見ていたページ」は端末ローカル(localStorage)から復元。無ければ旧データの
        // lastPageId（後方互換）→ 先頭ページ の順。存在しないIDは無視。
        let restoredPageId: string | null = null
        try {
            const stored = projectPathForAssets
                ? localStorage.getItem(lastPageKey(projectPathForAssets))
                : null
            if (stored && normalizedPages.some((p) => p.id === stored)) restoredPageId = stored
        } catch {
            /* localStorage 不可なら無視 */
        }
        const legacyPageId =
            data.lastPageId && normalizedPages.some((p) => p.id === data.lastPageId)
                ? data.lastPageId
                : null

        set({
            pages: normalizedPages,
            archivedPages: sanitizedArchived,
            currentPageId: restoredPageId || legacyPageId || normalizedPages[0]?.id || null,
            selectedPanelId: null,
            selectedBubbleId: null,
            currentProjectPath: get().currentProjectPath,
            referenceCharacters: normalizeReferenceCharacters(data.referenceCharacters),
            backgroundLibrary: normalizeBackgroundLibrary(data.backgroundLibrary),
            manuscript: typeof data.manuscript === 'string' ? data.manuscript : '',
            manuscriptSelection: null,
            chapters,
            projectKind: data.projectKind === 'color' ? 'color' : 'mono',
            novelaiPrompts: data.novelaiPrompts === true,
            // 別プロジェクト（またはプル後の再読込）に前の状態の履歴を持ち越さない。
            // 持ち越すと undo で前プロジェクトのページが復元され、自動保存で上書きされる。
            selectedMaterialId: null,
            past: [],
            future: [],
            ...resetHistoryCoalesce
        })
        console.log('Store: setProjectData done. normalized count:', normalizedPages.length)
    },

    getProjectData: () => {
        const state = get()
        const pp = state.currentProjectPath
        if (!pp) {
            return {
                pages: state.pages,
                archivedPages: state.archivedPages,
                referenceCharacters: state.referenceCharacters,
                backgroundLibrary: state.backgroundLibrary,
                manuscript: state.manuscript,
                chapters: state.chapters,
                ...kindOf(state.projectKind),
                ...(state.novelaiPrompts ? { novelaiPrompts: true } : {})
            }
        }
        const pages = state.pages.map((page) => relativizePageAssets(page, pp))
        const archivedPages = state.archivedPages.map((page) => relativizePageAssets(page, pp))
        return {
            pages,
            archivedPages,
            referenceCharacters: state.referenceCharacters,
            backgroundLibrary: state.backgroundLibrary,
            manuscript: state.manuscript,
            chapters: state.chapters,
            ...kindOf(state.projectKind),
            ...(state.novelaiPrompts ? { novelaiPrompts: true } : {})
        }
    },

    saveProject: async () => {
        const state = get()
        if (!state.currentProjectPath || !window.electron) {
            console.warn('Store: cannot save project - no path or electron not found')
            return
        }
        try {
            set({ isSaving: true, saveError: null })
            const projectData = state.getProjectData()
            await window.electron.saveProject(state.currentProjectPath, projectData)
            console.log('Store: project saved successfully to', state.currentProjectPath)
            set({ isSaving: false, saveError: null, lastSavedAt: Date.now() })
        } catch (error) {
            console.error('Store: failed to save project', error)
            set({ isSaving: false, saveError: 'プロジェクトの保存に失敗しました' })
            await showError('プロジェクトの保存に失敗しました')
        }
    },

    loadTemplates: async () => {
        if (!window.electron) return
        const templates = await window.electron.getTemplates()
        set({ templates })
    },

    saveAsTemplate: async (name) => {
        const state = get()
        const page = state.pages.find((p) => p.id === state.currentPageId)
        console.log('Store: saving as template', { name, pageId: state.currentPageId })
        if (!page || !window.electron) {
            console.error('Store: cannot save template - page or electron not found')
            return
        }
        try {
            const template = {
                name,
                panels: page.panels.map(({
                    id: _id,
                    imagePath: _imagePath,
                    imageX: _imageX,
                    imageY: _imageY,
                    imageScale: _imageScale,
                    imageRotation: _imageRotation,
                    imageFlipX: _imageFlipX,
                    isGrayscale: _isGrayscale,
                    grayscaleBrightness: _grayscaleBrightness,
                    ...rest
                }) => ({ ...rest }))
            }
            console.log('Store: sending template to main', template)
            const templates = await window.electron.saveTemplate(template)
            console.log('Store: templates updated', templates)
            set({ templates })
            await showInfo(`テンプレート "${name}" を保存しました`)
        } catch (error) {
            console.error('Store: failed to save template', error)
            await showError('テンプレートの保存に失敗しました')
        }
    },

    removeTemplate: async (id) => {
        if (!window.electron) return
        try {
            const ok = await confirmMessage('このテンプレートを削除してもよろしいですか？')
            if (ok) {
                const templates = await window.electron.deleteTemplate(id)
                set({ templates })
            }
        } catch (error) {
            console.error('Store: failed to delete template', error)
            await showError('テンプレートの削除に失敗しました')
        }
    },

    setExporting: (val) => set({ isExporting: val }),

    cleanupAssets: async () => {
        const state = get()
        if (!state.currentProjectPath || !window.electron) {
            console.warn('Store: cannot cleanup assets - no project path or electron not found')
            return
        }
        try {
            const pp = state.currentProjectPath
            const referencedPaths = collectReferencedAssetPaths(pp, state)

            const physicalAssets = await window.electron.getAssets(state.currentProjectPath)
            const unusedAssets = physicalAssets.filter((fullPath) => {
                const rel = physicalFileToRelative(pp, fullPath)
                if (isAssetTrashRelativePath(rel) || isProtectedAssetDir(rel)) return false
                return !referencedPaths.has(rel)
            })

            if (unusedAssets.length === 0) {
                await showInfo('未使用のアセットは見つかりませんでした。')
                return
            }

            const ok = await confirmMessage(
                `${unusedAssets.length} 件の未使用ファイルを assets/dust/ に移動しますか？\n（漫画データから参照されていない画像のみ。完全削除ではありません）`
            )
            if (ok) {
                let moved = 0
                for (const absPath of unusedAssets) {
                    const r = await window.electron.moveAssetToTrash(pp, absPath)
                    if (r.moved) moved += 1
                }
                await showInfo(`${moved} 件を assets/dust/ に移動しました。`)
            }
        } catch (error) {
            console.error('Store: failed to cleanup assets', error)
            await showError('アセットの整理に失敗しました。')
        }
    }
})
