// 「仕上げをそろえる」をコマにかける（1 コマ・ページ・作品全体）。元の画像は壊さず、仕上げた絵を
// 「漫画の絵にする」と同じ置き場（mangaImagePath / mangaProtrudePath）に焼く。
import type { Page, Panel } from '../../store/types'
import { useMangaStore } from '../../store/useMangaStore'
import { saveHistory } from '../../store/helpers'
import { buildFinishMask, buildMangaPerson, cutoutFromMask, matteReady } from '../matte/personCutout'
import { DEFAULT_FINISH, normalizeFinish, type FinishSettings } from './finishCore'
import { finishImage, keepPersonOver, loadImage } from './renderManga'

const KEY = 'manga.finishSettings'
/** 書き出しは画面の 2 倍の大きさ（useExport の pixelRatio） */
const EXPORT_RATIO = 2

export function loadFinishSettings(): FinishSettings {
    try {
        const raw = localStorage.getItem(KEY)
        return raw ? normalizeFinish(JSON.parse(raw)) : { ...DEFAULT_FINISH }
    } catch {
        return { ...DEFAULT_FINISH }
    }
}

export function saveFinishSettings(s: FinishSettings): void {
    try {
        localStorage.setItem(KEY, JSON.stringify(s))
    } catch {
        /* 保存できなくても、その場の設定では使える */
    }
}

/** 仕上げをかけられるコマか（プロジェクト内の画像が入っている） */
export const canFinish = (panel: Panel): boolean => !!panel.imagePath

/**
 * そのコマに、どの設定で仕上げをかけたかの目印。設定・画像・拡大率・人物の形のどれかが変わると変わる
 * （拡大率が変わると網点の大きさがずれるので、かけ直しが要る）。
 */
export function finishKeyOf(panel: Panel, s: FinishSettings): string {
    const scale = Math.round((panel.imageScale ?? 1) * 100) / 100
    // 先頭は焼き方の版。焼き方を変えたら上げる（古い焼き方のコマを、かけ直しの対象にする）
    return ['v14', s.pitch, s.look, s.lines, s.grad, s.bgLighten, scale, panel.imagePath ?? '', panel.protrudeImagePath ?? panel.finishMaskPath ?? ''].join('|') + (panel.mangaBgOnly ? '|bg' : '')
}

/** いまの設定で仕上がっているか */
export const isFinished = (panel: Panel, s: FinishSettings): boolean =>
    !!panel.isManga && panel.mangaLevel === 'finish' && !!panel.mangaImagePath && panel.finishKey === finishKeyOf(panel, s)

const assetUrl = (projectPath: string, rel: string): string =>
    window.electron.pathToUrl(window.electron.resolveAssetPath(projectPath, rel))

function patchPanel(pageId: string, panelId: string, updates: Partial<Panel>): void {
    useMangaStore.setState((state) => ({
        pages: state.pages.map((p: Page) =>
            p.id === pageId ? { ...p, panels: p.panels.map((x) => (x.id === panelId ? { ...x, ...updates } : x)) } : p
        )
    }))
}

function findPanel(pageId: string, panelId: string): Panel | undefined {
    return useMangaStore
        .getState()
        .pages.find((p) => p.id === pageId)
        ?.panels.find((x) => x.id === panelId)
}

/** いまの状態を「元に戻す」の履歴に積む（このあとの仕上げ・外しを Cmd+Z で戻せるようにする） */
function pushHistory(): void {
    useMangaStore.setState((state) => ({ ...saveHistory(state) }))
}

/**
 * 人物の形を用意する。切り分けてあるコマはその切り抜き。無ければ自動で作る（1 回作ったら使い回す）。
 * 作れなかったら person は空（絵全体を同じ扱いにする）。
 */
export async function loadPersonShape(
    projectPath: string,
    panel: Panel,
    img: HTMLImageElement
): Promise<{ person?: HTMLImageElement; finishMaskPath?: string }> {
    if (panel.protrudeImagePath) return { person: await loadImage(assetUrl(projectPath, panel.protrudeImagePath)), finishMaskPath: panel.finishMaskPath }
    let finishMaskPath = panel.finishMaskPath
    try {
        if (!finishMaskPath && (await matteReady())) finishMaskPath = await buildFinishMask(projectPath, panel, img)
        if (finishMaskPath) return { person: await cutoutFromMask(projectPath, img, finishMaskPath), finishMaskPath }
    } catch (e) {
        console.error('finish: person mask', e)
    }
    return { finishMaskPath }
}

/**
 * 1 コマに仕上げをかける。かけられなかったら false。
 * `undoable` が真なら、かける直前の状態を履歴に積む（まとめてかけるときは、呼ぶ側が最初に 1 回だけ積む）。
 * 仕上げた絵は毎回別の名前で保存する（上書きすると、元に戻したときに前の絵が残っていない）。
 */
export async function applyFinishToPanel(
    pageId: string,
    panelId: string,
    settings: FinishSettings,
    undoable = true,
    /** 真なら、このコマを「個別に決めたコマ」として固定する（まとめてかけるときに上書きしない） */
    lock = false
): Promise<boolean> {
    const projectPath = useMangaStore.getState().currentProjectPath
    const panel = findPanel(pageId, panelId)
    if (!projectPath || !panel?.imagePath || !window.electron) return false
    if (!window.electron.resolveAssetPath(projectPath, panel.imagePath)) return false
    const scale = Math.max(0.05, panel.imageScale ?? 1)
    const img = await loadImage(assetUrl(projectPath, panel.imagePath))
    const { person, finishMaskPath } = await loadPersonShape(projectPath, panel, img)
    const key = finishKeyOf({ ...panel, finishMaskPath }, settings)
    const done = finishImage(img, settings, scale * EXPORT_RATIO, person)
    // 「背景だけにかける」コマは、仕上げた絵の上に元の人物を戻す
    if (panel.mangaBgOnly && person) done.dataUrl = await keepPersonOver(done.dataUrl, person)
    const mainRes = await window.electron.saveMangaPng(projectPath, panelId, 'main', done.dataUrl, true)
    // 人物を切り分けてあるコマは、仕上げた絵に同じ形を当てて「仕上げた人物」も作る（はみ出し・重ね順に使う）
    const peoplePath = panel.protrudeImagePath
        ? await buildMangaPerson(projectPath, panelId, await loadImage(done.dataUrl), panel.protrudeImagePath, true)
        : undefined
    // 待っているあいだに画像が差し替わっていたら捨てる
    const now = findPanel(pageId, panelId)
    if (!now || now.imagePath !== panel.imagePath) return false
    if (undoable) pushHistory()
    patchPanel(pageId, panelId, {
        isManga: true,
        mangaLevel: 'finish',
        mangaImagePath: mainRes.relativePath,
        mangaProtrudePath: peoplePath,
        mangaStamp: Date.now(),
        mangaScale: done.scale,
        finishKey: key,
        finishMaskPath,
        ...(lock ? { finishLocked: true } : {})
    })
    return true
}

export interface FinishTarget {
    pageId: string
    panelId: string
}

/** 仕上げをかける対象。`onlyStale` なら、いまの設定で仕上がっているコマは飛ばす */
export function finishTargets(pages: Page[], settings: FinishSettings, onlyStale: boolean): FinishTarget[] {
    const out: FinishTarget[] = []
    for (const page of pages)
        for (const panel of page.panels) {
            if (!canFinish(panel) || panel.finishLocked) continue
            if (onlyStale && isFinished(panel, settings)) continue
            out.push({ pageId: page.id, panelId: panel.id })
        }
    return out
}

/** まとめてかける。`shouldStop` が真を返したら、そのコマの手前でやめる。戻り値は できた数／できなかった数 */
export async function applyFinishToTargets(
    targets: FinishTarget[],
    settings: FinishSettings,
    onProgress: (done: number, total: number) => void,
    shouldStop: () => boolean
): Promise<{ ok: number; failed: number }> {
    let ok = 0,
        failed = 0
    // まとめてかけたぶんは、Cmd+Z 1 回で全部戻る
    if (targets.length > 0) pushHistory()
    for (let i = 0; i < targets.length; i++) {
        if (shouldStop()) break
        onProgress(i, targets.length)
        try {
            if (await applyFinishToPanel(targets[i].pageId, targets[i].panelId, settings, false)) ok++
            else failed++
        } catch (e) {
            console.error('finish: apply', e)
            failed++
        }
        // 画面が固まらないよう、1 コマごとに描画へ譲る
        await new Promise((r) => setTimeout(r, 0))
    }
    onProgress(targets.length, targets.length)
    return { ok, failed }
}

/** 仕上げを外す（元の絵に戻す。焼いたファイルは残る）。外した数を返す */
export function removeFinish(pages: Page[]): number {
    const ids = new Set(pages.map((p) => p.id))
    let n = 0
    useMangaStore.setState((state) => ({
        ...saveHistory(state),
        pages: state.pages.map((p: Page) =>
            ids.has(p.id)
                ? {
                      ...p,
                      panels: p.panels.map((x) => {
                          if (!(x.isManga && x.mangaLevel === 'finish') || x.finishLocked) return x
                          n++
                          return { ...x, isManga: false, finishKey: undefined }
                      })
                  }
                : p
        )
    }))
    return n
}

/** 個別に決めたコマの固定を外す（次にまとめてかけるとき、ほかのコマと同じ設定でかかる） */
export function unlockFinish(pageId: string, panelId: string): void {
    useMangaStore.setState((state) => ({ ...saveHistory(state) }))
    patchPanel(pageId, panelId, { finishLocked: undefined })
}
