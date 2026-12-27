// 「漫画の絵にする」（弱・中・強）を 1 コマに焼く。元の画像は壊さず、mangaImagePath / mangaProtrudePath に置く。
import type { Panel } from '../../store/types'
import { useMangaStore } from '../../store/useMangaStore'
import { buildMangaPerson } from '../matte/personCutout'
import { applyFinishToPanel, loadFinishSettings, loadPersonShape } from './applyFinish'
import { compositeOver, keepPersonOver, loadImage, mangaifyImage, type MangaLevel } from './renderManga'

function findPanel(panelId: string): { pageId: string; panel: Panel } | undefined {
    for (const page of useMangaStore.getState().pages) {
        const panel = page.panels.find((x) => x.id === panelId)
        if (panel) return { pageId: page.id, panel }
    }
    return undefined
}

/** 弱・中・強で焼く。焼けなかったら false（プロジェクト内の画像が無いなど） */
export async function bakeMangaLevel(panelId: string, level: Exclude<MangaLevel, 'finish'>): Promise<boolean> {
    const projectPath = useMangaStore.getState().currentProjectPath
    const panel = findPanel(panelId)?.panel
    if (!projectPath || !panel?.imagePath || !window.electron) return false
    if (!window.electron.resolveAssetPath(projectPath, panel.imagePath)) return false
    const url = (rel: string): string => window.electron.pathToUrl(window.electron.resolveAssetPath(projectPath, rel))
    const srcImg = await loadImage(url(panel.imagePath))
    const isOra = !!panel.oraSourcePath && !!panel.protrudeImagePath
    let main: string
    let peoplePath: string | undefined
    let finishMaskPath = panel.finishMaskPath
    if (panel.mangaBgOnly) {
        // 背景だけ: 絵全体を漫画化してから、元の人物を上に戻す
        const shape = await loadPersonShape(projectPath, panel, srcImg)
        finishMaskPath = shape.finishMaskPath
        main = mangaifyImage(srcImg, { level })
        if (shape.person) main = await keepPersonOver(main, shape.person)
        if (panel.protrudeImagePath) peoplePath = await buildMangaPerson(projectPath, panelId, await loadImage(main), panel.protrudeImagePath)
    } else if (isOra) {
        // .ora: 人物切り抜きだけ漫画化し、元の merged 背景に重ねて 1 枚にする
        const mangaPeople = mangaifyImage(await loadImage(url(panel.protrudeImagePath!)), { isCutout: true, level })
        main = await compositeOver(srcImg, mangaPeople)
        peoplePath = (await window.electron.saveMangaPng(projectPath, panelId, 'people', mangaPeople)).relativePath
    } else {
        main = mangaifyImage(srcImg, { level })
        // 自動切り分けのコマは、漫画化した絵に同じ人物の形を当てて「漫画化した人物」も作る
        if (panel.imageMatte && panel.protrudeImagePath)
            peoplePath = await buildMangaPerson(projectPath, panelId, await loadImage(main), panel.protrudeImagePath)
    }
    const mainRes = await window.electron.saveMangaPng(projectPath, panelId, 'main', main)
    // 待っているあいだに画像が差し替わっていたら捨てる
    if (findPanel(panelId)?.panel.imagePath !== panel.imagePath) return false
    useMangaStore.getState().updatePanel(
        panelId,
        {
            isManga: true,
            mangaLevel: level,
            mangaScale: undefined,
            finishKey: undefined,
            mangaImagePath: mainRes.relativePath,
            mangaProtrudePath: peoplePath,
            mangaStamp: Date.now(),
            finishMaskPath
        },
        true
    )
    return true
}

/** いま漫画化・仕上げが ON のコマを、同じ強さで焼き直す（「背景だけ」を切り替えたときなど）。OFF のコマは何もしない */
export async function rebakeManga(panelId: string): Promise<boolean> {
    const found = findPanel(panelId)
    if (!found?.panel.isManga) return true
    const level = found.panel.mangaLevel ?? 'mid'
    if (level === 'finish') return applyFinishToPanel(found.pageId, panelId, loadFinishSettings(), true, !!found.panel.finishLocked)
    return bakeMangaLevel(panelId, level)
}
