import { create } from 'zustand'
import type { Panel } from '../../store/types'
import { useMangaStore } from '../../store/useMangaStore'
import { confirmMessage, showError } from '../dialogs'
import { loadImage } from '../manga/renderManga'
import { applyLevels, coverage, erode } from './maskMath'

/**
 * 人物と背景の自動切り分け（.ora 以外のコマ用）。
 * 1. コマの元画像を 1024×1024 に縮めて main の切り分けに渡し、人物の形（マスク）を受け取る
 * 2. マスクを元画像の大きさに戻し、もやを切って縁を少し削り、人物だけの PNG（背景透過）を作る
 * 3. マスクと切り抜きを作品フォルダ（assets/matte）に保存し、コマに記録する
 * 元画像（imagePath）は変えない。
 */

const SIZE = 1024
export const DEFAULT_MATTE_SHRINK = 1

interface MatteUiState {
    /** 切り分け中のコマ */
    busy: Record<string, boolean>
    /** モデルのダウンロードの進み具合（していなければ null） */
    download: { received: number; total: number } | null
}
export const useMatteUi = create<MatteUiState>(() => ({ busy: {}, download: null }))

const setBusy = (panelId: string, on: boolean): void =>
    useMatteUi.setState((s) => {
        const busy = { ...s.busy }
        if (on) busy[panelId] = true
        else delete busy[panelId]
        return { busy }
    })

function canvasOf(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('画像を扱えませんでした')
    return { canvas, ctx }
}

function assetUrl(projectPath: string, rel: string): string {
    return window.electron.pathToUrl(window.electron.resolveAssetPath(projectPath, rel))
}

/** 初回だけ: モデル（約 1GB）をダウンロードする。すでにあれば何もしない */
async function ensureModel(): Promise<boolean> {
    const st = await window.electron.matteStatus()
    if (st.ready) return true
    const gb = (st.bytes / 1e9).toFixed(1)
    const ok = await confirmMessage(
        `人物と背景を切り分けるためのデータ（約 ${gb}GB）を、最初の 1 回だけダウンロードします。\nこの Mac の中に保存され、作品のフォルダには入りません。\n\nダウンロードしますか？`,
        { title: '人物と背景の切り分け' }
    )
    if (!ok) return false
    useMatteUi.setState({ download: { received: 0, total: st.bytes } })
    const off = window.electron.onMatteDownloadProgress((p) => useMatteUi.setState({ download: p }))
    try {
        const res = await window.electron.matteDownload()
        if (res.ok) return true
        if (!res.cancelled) await showError(res.error || 'ダウンロードに失敗しました')
        return false
    } finally {
        off()
        useMatteUi.setState({ download: null })
    }
}

/** 元画像からマスク（1024×1024、255 = 人物）を作る */
async function inferMask(img: HTMLImageElement): Promise<Uint8Array> {
    const { ctx } = canvasOf(SIZE, SIZE)
    ctx.imageSmoothingQuality = 'high'
    // 透過画像は白地に置いてから渡す（透明部分が黒として扱われないように）
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, SIZE, SIZE)
    ctx.drawImage(img, 0, 0, SIZE, SIZE)
    const rgba = new Uint8Array(ctx.getImageData(0, 0, SIZE, SIZE).data.buffer)
    const res = await window.electron.matteRun(rgba)
    if (!res.ok) throw new Error(res.error)
    return res.mask
}

/** マスク（1024×1024 の値）→ 白黒の PNG（保存用） */
function maskToDataUrl(mask: Uint8Array): string {
    const { canvas, ctx } = canvasOf(SIZE, SIZE)
    const im = ctx.createImageData(SIZE, SIZE)
    for (let i = 0; i < mask.length; i++) {
        const o = i * 4
        im.data[o] = im.data[o + 1] = im.data[o + 2] = mask[i]
        im.data[o + 3] = 255
    }
    ctx.putImageData(im, 0, 0)
    return canvas.toDataURL('image/png')
}

/**
 * マスク画像（白 = 人物）と元画像から、人物だけの PNG（背景透過）を作る。
 * shrink は縁を内側へ削る量（元画像のピクセル）。
 */
export function buildCutout(
    img: HTMLImageElement | HTMLCanvasElement,
    maskImg: CanvasImageSource,
    shrink: number
): { dataUrl: string; coverage: number } {
    const w = img instanceof HTMLImageElement ? img.naturalWidth : img.width
    const h = img instanceof HTMLImageElement ? img.naturalHeight : img.height
    // マスクを元画像の大きさへ（なめらかに拡大）
    const m = canvasOf(w, h)
    m.ctx.imageSmoothingQuality = 'high'
    m.ctx.drawImage(maskImg, 0, 0, w, h)
    const md = m.ctx.getImageData(0, 0, w, h).data
    const raw = new Uint8Array(w * h)
    for (let i = 0; i < raw.length; i++) raw[i] = md[i * 4]
    const alpha = erode(applyLevels(raw), w, h, shrink)

    const out = canvasOf(w, h)
    out.ctx.drawImage(img, 0, 0, w, h)
    const od = out.ctx.getImageData(0, 0, w, h)
    for (let i = 0; i < alpha.length; i++) {
        const o = i * 4 + 3
        od.data[o] = Math.round((od.data[o] * alpha[i]) / 255)
    }
    out.ctx.putImageData(od, 0, 0)
    return { dataUrl: out.canvas.toDataURL('image/png'), coverage: coverage(alpha) }
}

const findPanel = (panelId: string): Panel | null => {
    for (const page of useMangaStore.getState().pages) {
        const p = page.panels.find((pp) => pp.id === panelId)
        if (p) return p
    }
    return null
}

const safeBase = (panel: Panel): string => panel.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(-40) || 'panel'

/**
 * コマの画像を人物と背景に切り分ける（初回または作り直し）。
 * 成功したら imageMatte を ON にして、切り抜き・マスクのパスをコマに入れる。
 * extra は同時に入れたい変更（例: はみ出し ON）。
 */
export async function separatePerson(panelId: string, extra: Partial<Panel> = {}): Promise<boolean> {
    const state = useMangaStore.getState()
    const projectPath = state.currentProjectPath
    const panel = findPanel(panelId)
    if (!panel?.imagePath || !projectPath || !window.electron?.matteRun) {
        await showError('切り分けできる画像がありません（保存済みの作品のコマ画像が必要です）')
        return false
    }
    if (panel.oraSourcePath) {
        await showError('gousei の .ora から読んだコマは、.ora の人物レイヤーをそのまま使います。')
        return false
    }
    if (useMatteUi.getState().busy[panelId]) return false
    setBusy(panelId, true)
    try {
        if (!(await ensureModel())) return false
        const sourcePath = panel.imagePath
        const img = await loadImage(assetUrl(projectPath, sourcePath))
        const mask = await inferMask(img)
        const maskUrl = maskToDataUrl(mask)
        const maskImg = await loadImage(maskUrl)
        const shrink = panel.matteShrink ?? DEFAULT_MATTE_SHRINK
        const cut = buildCutout(img, maskImg, shrink)
        if (cut.coverage < 0.005) {
            await showError('人物が見つかりませんでした。手動（ワンド）で切り抜いてください。')
            return false
        }
        const base = safeBase(panel)
        const maskRes = await window.electron.saveWandPng(projectPath, 'matte', `${base}_mask`, maskUrl)
        const cutRes = await window.electron.saveWandPng(projectPath, 'matte', `${base}_person`, cut.dataUrl)
        // 待っている間に画像が差し替えられていたら、古い画像の切り抜きを入れない
        if (findPanel(panelId)?.imagePath !== sourcePath) return false
        useMangaStore.getState().updatePanel(
            panelId,
            {
                imageMatte: true,
                matteMaskPath: maskRes.relativePath,
                matteShrink: shrink,
                protrudeImagePath: cutRes.relativePath,
                // 漫画化した人物は元の形から作り直しになるので、いったん外す（漫画化をもう一度押すと作られる）
                mangaProtrudePath: undefined,
                ...extra
            },
            true
        )
        await refreshMangaPerson(panelId)
        if (cut.coverage > 0.9) {
            await showError(
                '絵のほとんどが人物として拾われました。うまく切り分けられていないかもしれません。「形を手直し（ワンド）」で直すか、切り分けを解除してください。',
                '切り分けの結果'
            )
        }
        return true
    } catch (e) {
        console.error('matte: separatePerson', e)
        await showError('切り分けに失敗しました: ' + (e instanceof Error ? e.message : String(e)))
        return false
    } finally {
        setBusy(panelId, false)
    }
}

/** 切り分けのデータが入っているか（入っていなければ、仕上げは人物の形なしでかける。ここではダウンロードを促さない） */
export async function matteReady(): Promise<boolean> {
    try {
        return !!window.electron?.matteRun && (await window.electron.matteStatus()).ready
    } catch {
        return false
    }
}

/**
 * 仕上げ用に、人物の形（マスク）だけを作って保存する。コマの切り分けの設定（はみ出し・重ね順）には触らない。
 * 戻り値は保存したマスクの場所。
 */
export async function buildFinishMask(projectPath: string, panel: Panel, img: HTMLImageElement): Promise<string> {
    const maskUrl = maskToDataUrl(await inferMask(img))
    const res = await window.electron.saveWandPng(projectPath, 'matte', `${safeBase(panel)}_fmask`, maskUrl)
    return res.relativePath
}

/** 保存してあるマスクから、人物だけの絵（背景透過）を作る */
export async function cutoutFromMask(projectPath: string, img: HTMLImageElement, maskRelPath: string): Promise<HTMLImageElement> {
    const maskImg = await loadImage(assetUrl(projectPath, maskRelPath))
    return loadImage(buildCutout(img, maskImg, DEFAULT_MATTE_SHRINK).dataUrl)
}

/** 縁を削る量を変えて、保存してあるマスクから切り抜きを作り直す（ワンドでの手直しは消える） */
export async function rebuildCutout(panelId: string, shrink: number): Promise<boolean> {
    const projectPath = useMangaStore.getState().currentProjectPath
    const panel = findPanel(panelId)
    if (!panel?.imagePath || !panel.matteMaskPath || !projectPath) return false
    if (useMatteUi.getState().busy[panelId]) return false
    setBusy(panelId, true)
    try {
        const [img, maskImg] = await Promise.all([
            loadImage(assetUrl(projectPath, panel.imagePath)),
            loadImage(assetUrl(projectPath, panel.matteMaskPath))
        ])
        const cut = buildCutout(img, maskImg, shrink)
        const cutRes = await window.electron.saveWandPng(projectPath, 'matte', `${safeBase(panel)}_person`, cut.dataUrl)
        useMangaStore
            .getState()
            .updatePanel(panelId, { matteShrink: shrink, protrudeImagePath: cutRes.relativePath, mangaProtrudePath: undefined }, true)
        await refreshMangaPerson(panelId)
        return true
    } catch (e) {
        console.error('matte: rebuildCutout', e)
        await showError('切り抜きの作り直しに失敗しました: ' + (e instanceof Error ? e.message : String(e)))
        return false
    } finally {
        setBusy(panelId, false)
    }
}

/**
 * 漫画化した主画像に、人物の切り抜きと同じ形を当てて「漫画化した人物」を作る。
 * 主画像と同じ絵から切るので、コマの中で背景とぴったり重なる。
 */
export async function buildMangaPerson(
    projectPath: string,
    panelId: string,
    mangaMain: HTMLCanvasElement | HTMLImageElement,
    cutoutRelPath: string,
    unique?: boolean
): Promise<string> {
    const cut = await loadImage(assetUrl(projectPath, cutoutRelPath))
    const w = mangaMain instanceof HTMLImageElement ? mangaMain.naturalWidth : mangaMain.width
    const h = mangaMain instanceof HTMLImageElement ? mangaMain.naturalHeight : mangaMain.height
    const { canvas, ctx } = canvasOf(w, h)
    ctx.drawImage(mangaMain, 0, 0, w, h)
    ctx.globalCompositeOperation = 'destination-in'
    ctx.drawImage(cut, 0, 0, w, h)
    const res = await window.electron.saveMangaPng(projectPath, panelId, 'people', canvas.toDataURL('image/png'), unique)
    return res.relativePath
}

/** 漫画化 ON のコマで切り抜きが変わったとき、漫画化した人物も作り直す */
export async function refreshMangaPerson(panelId: string): Promise<void> {
    const projectPath = useMangaStore.getState().currentProjectPath
    const panel = findPanel(panelId)
    if (!projectPath || !panel?.isManga || !panel.mangaImagePath || !panel.protrudeImagePath || panel.oraSourcePath) return
    try {
        const main = await loadImage(assetUrl(projectPath, panel.mangaImagePath) + `?v=${panel.mangaStamp ?? 0}`)
        const rel = await buildMangaPerson(projectPath, panelId, main, panel.protrudeImagePath)
        useMangaStore.getState().updatePanel(panelId, { mangaProtrudePath: rel, mangaStamp: Date.now() })
    } catch (e) {
        console.error('matte: refreshMangaPerson', e)
    }
}

/** 切り分けをやめる（元画像はそのまま。切り抜きとマスクの記録だけ外す） */
export function clearMatte(panelId: string): void {
    useMangaStore.getState().updatePanel(
        panelId,
        {
            imageMatte: undefined,
            matteMaskPath: undefined,
            matteHideBg: undefined,
            protrudeImagePath: undefined,
            mangaProtrudePath: undefined,
            imageProtrude: undefined
        },
        true
    )
}
