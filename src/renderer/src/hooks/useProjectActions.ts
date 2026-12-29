import { useMangaStore } from '../store/useMangaStore'
import { showError } from '../utils/dialogs'
import type { ProjectKind } from '../store/types'

export const useProjectActions = () => {
    // アクション関数は安定参照なので個別に取り出す（状態は購読しない＝編集のたびに再描画しない）
    const setCurrentProject = useMangaStore((s) => s.setCurrentProject)
    const setProjectData = useMangaStore((s) => s.setProjectData)

    const handleCreateNew = async (kind: ProjectKind = 'mono') => {
        if (!window.electron) return
        try {
            const folderPath = await window.electron.selectFolder()
            if (!folderPath) return null
            const projectName = `manga_${new Date().getTime()}`
            const projectPath = await window.electron.createProject(folderPath, projectName)
            setCurrentProject(projectPath)
            const projectData = await window.electron.loadProject(projectPath)
            setProjectData(projectData)
            if (kind !== 'mono') {
                // 種類は作った直後に書き込む（ページを足す前に閉じても残るように）
                useMangaStore.getState().setProjectKind(kind)
                await useMangaStore.getState().saveProject()
            }
            return projectPath
        } catch (error) {
            console.error('useProjectActions: handleCreateNew error:', error)
            await showError('プロジェクトの作成に失敗しました')
            return null
        }
    }

    const handleOpenProject = async () => {
        if (!window.electron) return
        try {
            const folderPath = await window.electron.selectFolder()
            if (!folderPath) return null
            const projectData = await window.electron.loadProject(folderPath)
            setCurrentProject(folderPath)
            setProjectData(projectData)
            return folderPath
        } catch (error) {
            console.error('useProjectActions: handleOpenProject error:', error)
            await showError('プロジェクトの読み込みに失敗しました')
            return null
        }
    }

    /** パス指定でプロジェクトを開く（翻訳版の生成直後に開くなど、ダイアログを介さない用途） */
    const openProjectByPath = async (folderPath: string) => {
        if (!window.electron || !folderPath) return null
        try {
            const projectData = await window.electron.loadProject(folderPath)
            setCurrentProject(folderPath)
            setProjectData(projectData)
            return folderPath
        } catch (error) {
            console.error('useProjectActions: openProjectByPath error:', error)
            await showError('プロジェクトの読み込みに失敗しました')
            return null
        }
    }

    const handleUseTemplate = async (templateId: string) => {
        const { currentProjectPath, templates } = useMangaStore.getState()
        if (!currentProjectPath || !window.electron) return
        const template = templates.find(t => t.id === templateId)
        if (template) {
            const { addPage } = useMangaStore.getState()
            addPage(template.panels)
            return true
        }
        return false
    }

    const handleSaveAsTemplate = async (name: string): Promise<boolean> => {
        if (!name.trim()) return false
        const { saveAsTemplate } = useMangaStore.getState()
        try {
            await saveAsTemplate(name)
            return true
        } catch (error) {
            console.error('useProjectActions: saveAsTemplate error:', error)
            return false
        }
    }

    return {
        handleCreateNew,
        handleOpenProject,
        openProjectByPath,
        handleUseTemplate,
        handleSaveAsTemplate
    }
}
