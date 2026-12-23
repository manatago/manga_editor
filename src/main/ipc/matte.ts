import { app, ipcMain, utilityProcess, type UtilityProcess, type WebContents } from 'electron'
import { createHash } from 'crypto'
import * as fs from 'fs'
import * as pathModule from 'path'
import { MATTE_MODEL, MATTE_SIZE } from '../matteCore'

/**
 * 人物と背景の切り分け（BiRefNet）。
 * - モデル（約 1GB）はアプリにも作品にも入れず、初回に 1 度だけ userData/models へダウンロードする
 * - 推論は別プロセス（matteWorker）で動かす。しばらく使わなければ止めてメモリを返す
 */

const IDLE_KILL_MS = 3 * 60 * 1000
const RUN_TIMEOUT_MS = 5 * 60 * 1000

function modelPath(): string {
    return pathModule.join(app.getPath('userData'), 'models', MATTE_MODEL.fileName)
}

function modelReady(): boolean {
    try {
        return fs.statSync(modelPath()).size === MATTE_MODEL.bytes
    } catch {
        return false
    }
}

// ── ダウンロード ───────────────────────────────────────────

let downloading: AbortController | null = null

async function download(sender: WebContents): Promise<{ ok: boolean; error?: string; cancelled?: boolean }> {
    if (modelReady()) return { ok: true }
    if (downloading) return { ok: false, error: 'すでにダウンロード中です。' }
    const dest = modelPath()
    const tmp = dest + '.part'
    const ac = new AbortController()
    downloading = ac
    try {
        await fs.promises.mkdir(pathModule.dirname(dest), { recursive: true })
        const res = await fetch(MATTE_MODEL.url, { signal: ac.signal, redirect: 'follow' })
        if (!res.ok || !res.body) return { ok: false, error: `ダウンロードできませんでした（${res.status}）` }
        const total = Number(res.headers.get('content-length')) || MATTE_MODEL.bytes
        const hash = createHash('sha256')
        const out = fs.createWriteStream(tmp)
        let received = 0
        let lastSent = 0
        const reader = res.body.getReader()
        try {
            for (;;) {
                const { done, value } = await reader.read()
                if (done) break
                hash.update(value)
                received += value.length
                if (!out.write(value)) await new Promise<void>((r) => out.once('drain', () => r()))
                const now = Date.now()
                if (now - lastSent > 200) {
                    lastSent = now
                    if (!sender.isDestroyed()) sender.send('matte:download-progress', { received, total })
                }
            }
        } finally {
            await new Promise<void>((r) => out.end(() => r()))
        }
        if (hash.digest('hex') !== MATTE_MODEL.sha256) {
            await fs.promises.rm(tmp, { force: true })
            return { ok: false, error: 'ダウンロードしたファイルが壊れています。もう一度試してください。' }
        }
        await fs.promises.rename(tmp, dest)
        if (!sender.isDestroyed()) sender.send('matte:download-progress', { received: total, total })
        return { ok: true }
    } catch (e) {
        await fs.promises.rm(tmp, { force: true }).catch(() => {})
        if (ac.signal.aborted) return { ok: false, cancelled: true }
        return { ok: false, error: 'ダウンロードに失敗しました: ' + (e instanceof Error ? e.message : String(e)) }
    } finally {
        downloading = null
    }
}

// ── 推論プロセス ───────────────────────────────────────────

let worker: UtilityProcess | null = null
let idleTimer: NodeJS.Timeout | null = null
let nextId = 1
const pending = new Map<number, { resolve: (m: Uint8Array) => void; reject: (e: Error) => void }>()

function failAll(message: string): void {
    for (const p of pending.values()) p.reject(new Error(message))
    pending.clear()
}

function stopWorker(): void {
    if (idleTimer) clearTimeout(idleTimer)
    idleTimer = null
    worker?.kill()
    worker = null
}

function getWorker(): UtilityProcess {
    if (worker) return worker
    const w = utilityProcess.fork(pathModule.join(__dirname, 'matteWorker.js'), [], {
        serviceName: 'manga-matte',
        stdio: 'pipe'
    })
    w.stdout?.on('data', (d) => console.log('matte worker:', String(d).trim()))
    w.stderr?.on('data', (d) => console.error('matte worker:', String(d).trim()))
    w.on('message', (msg: { id: number; mask?: Uint8Array; error?: string }) => {
        const p = pending.get(msg.id)
        if (!p) return
        pending.delete(msg.id)
        if (msg.mask) p.resolve(msg.mask)
        else p.reject(new Error(msg.error || '切り分けに失敗しました'))
    })
    w.on('exit', (code) => {
        console.log('matte worker: exit', code)
        if (worker === w) worker = null
        failAll('切り分けの処理が途中で止まりました')
    })
    worker = w
    return w
}

function run(rgba: Uint8Array): Promise<Uint8Array> {
    const w = getWorker()
    if (idleTimer) clearTimeout(idleTimer)
    idleTimer = null
    const id = nextId++
    return new Promise<Uint8Array>((resolve, reject) => {
        const timer = setTimeout(() => {
            pending.delete(id)
            stopWorker()
            reject(new Error('切り分けに時間がかかりすぎたため中止しました'))
        }, RUN_TIMEOUT_MS)
        const done = (): void => {
            clearTimeout(timer)
            if (pending.size === 0) idleTimer = setTimeout(stopWorker, IDLE_KILL_MS)
        }
        pending.set(id, {
            resolve: (m) => {
                done()
                resolve(m)
            },
            reject: (e) => {
                done()
                reject(e)
            }
        })
        w.postMessage({ id, modelPath: modelPath(), rgba })
    })
}

export function registerMatteHandlers(): void {
    ipcMain.handle('matte:status', () => ({ ready: modelReady(), bytes: MATTE_MODEL.bytes, downloading: !!downloading }))
    ipcMain.handle('matte:download', (event) => download(event.sender))
    ipcMain.handle('matte:download-cancel', () => {
        downloading?.abort()
        return { cancelled: true }
    })
    ipcMain.handle('matte:run', async (_event, payload: unknown) => {
        const rgba = (payload as { rgba?: unknown } | null)?.rgba
        if (!(rgba instanceof Uint8Array) || rgba.length !== MATTE_SIZE * MATTE_SIZE * 4) {
            return { ok: false, error: '画像の受け渡しに失敗しました' }
        }
        if (!modelReady()) return { ok: false, error: '切り分け用のデータがまだありません' }
        try {
            const mask = await run(rgba)
            return { ok: true, mask, size: MATTE_SIZE }
        } catch (e) {
            return { ok: false, error: e instanceof Error ? e.message : String(e) }
        }
    })
    app.on('before-quit', stopWorker)
}
