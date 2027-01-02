import { app, ipcMain } from 'electron'
import { spawn, execFile } from 'child_process'
import * as fs from 'fs'
import * as os from 'os'
import * as pathModule from 'path'
import {
    buildClaudeArgs,
    buildClaudeEnv,
    buildOpenAIRequest,
    parseClaudeOutput,
    parseOpenAIResponse,
    readOpenAICompatConfig,
    type OpenAICompatConfig,
    type StoryDraftRequest,
    type StoryDraftResult
} from '../storyDraftCore'

/** 1回の生成の上限時間。長いページ数でも 1 回ぶんは数分で終わる想定 */
const TIMEOUT_MS = 15 * 60 * 1000

/** 実行中の生成（Claude Code の子プロセス、または窓口への通信）を止める手段 */
let running: { stop: () => void } | null = null
/** 利用者がキャンセルを押した（シグナル終了をエラー扱いにしないための目印） */
let cancelRequested = false
let cachedBin: string | null = null

/**
 * claude コマンドの場所を探す。Finder から起動したアプリは PATH が最小限なので、
 * よくある設置場所 → ログインシェルに問い合わせ、の順で探す。
 */
async function findClaudeBin(): Promise<string | null> {
    if (cachedBin && fs.existsSync(cachedBin)) return cachedBin
    const home = os.homedir()
    const candidates = [
        pathModule.join(home, '.local', 'bin', 'claude'),
        pathModule.join(home, '.claude', 'local', 'claude'),
        '/opt/homebrew/bin/claude',
        '/usr/local/bin/claude'
    ]
    for (const c of candidates) {
        if (fs.existsSync(c)) return (cachedBin = c)
    }
    if (process.platform === 'win32') return null
    const shell = process.env.SHELL || '/bin/zsh'
    const found = await new Promise<string>((resolve) => {
        execFile(shell, ['-lic', 'command -v claude'], { timeout: 10000 }, (_err, stdout) => {
            const line = String(stdout ?? '').trim().split('\n').pop() ?? ''
            resolve(line.trim())
        })
    })
    if (found && pathModule.isAbsolute(found) && fs.existsSync(found)) return (cachedBin = found)
    return null
}

function toRequest(payload: unknown): StoryDraftRequest | null {
    const p = (payload ?? {}) as Record<string, unknown>
    if (typeof p.system !== 'string' || typeof p.prompt !== 'string' || !p.prompt.trim()) return null
    if (!p.schema || typeof p.schema !== 'object') return null
    return {
        system: p.system,
        prompt: p.prompt,
        schema: p.schema,
        model: typeof p.model === 'string' ? p.model : undefined
    }
}

/** OpenAI 互換の窓口（Ollama / vLLM など）へ依頼する */
async function generateOpenAICompat(req: StoryDraftRequest, cfg: OpenAICompatConfig): Promise<StoryDraftResult> {
    const { url, headers, body } = buildOpenAIRequest(req, cfg)
    const ctrl = new AbortController()
    const handle = { stop: () => ctrl.abort() }
    running = handle
    cancelRequested = false
    let timedOut = false
    const timer = setTimeout(() => {
        timedOut = true
        ctrl.abort()
    }, TIMEOUT_MS)
    console.log(`[story-draft] OpenAI 互換の窓口で生成: ${cfg.baseUrl} / ${cfg.model}`)
    try {
        const res = await fetch(url, { method: 'POST', headers, body, signal: ctrl.signal })
        return parseOpenAIResponse(res.status, await res.text())
    } catch (err) {
        if (timedOut) return { ok: false, error: '時間がかかりすぎたため中断しました。ページ数を減らして試してください。' }
        if (cancelRequested) return { ok: false, error: 'キャンセルしました。' }
        return { ok: false, error: `ローカル LLM の窓口（${cfg.baseUrl}）につながりませんでした: ${(err as Error).message}` }
    } finally {
        clearTimeout(timer)
        if (running === handle) running = null
    }
}

async function generate(req: StoryDraftRequest): Promise<StoryDraftResult> {
    if (running) return { ok: false, error: '別のラフ案を生成中です。' }
    const compat = readOpenAICompatConfig(process.env)
    if (compat && 'error' in compat) return { ok: false, error: compat.error }
    if (compat) return generateOpenAICompat(req, compat)
    const bin = await findClaudeBin()
    if (!bin) {
        return { ok: false, error: 'Claude Code（claude コマンド）が見つかりません。この Mac にインストールしてログインしてください。' }
    }
    return new Promise<StoryDraftResult>((resolve) => {
        // 作品フォルダの設定や指示書を読み込ませないよう、一時フォルダで実行する
        const child = spawn(bin, buildClaudeArgs(req), {
            cwd: app.getPath('temp'),
            env: buildClaudeEnv(process.env),
            stdio: ['pipe', 'pipe', 'pipe']
        })
        const handle = { stop: () => child.kill('SIGTERM') }
        running = handle
        cancelRequested = false
        let stdout = ''
        let stderr = ''
        let timedOut = false
        const timer = setTimeout(() => {
            timedOut = true
            child.kill('SIGTERM')
        }, TIMEOUT_MS)
        child.stdout?.on('data', (d) => (stdout += String(d)))
        child.stderr?.on('data', (d) => (stderr += String(d)))
        child.on('error', (err) => {
            clearTimeout(timer)
            if (running === handle) running = null
            resolve({ ok: false, error: `Claude Code を起動できませんでした: ${err.message}` })
        })
        child.on('close', (code, signal) => {
            clearTimeout(timer)
            if (running === handle) running = null
            if (timedOut) return resolve({ ok: false, error: '時間がかかりすぎたため中断しました。ページ数を減らして試してください。' })
            if (cancelRequested) return resolve({ ok: false, error: 'キャンセルしました。' })
            if (signal) return resolve({ ok: false, error: `Claude Code が途中で終了しました（${signal}）。` })
            resolve(parseClaudeOutput(stdout, stderr, code))
        })
        child.stdin?.on('error', () => {
            /* 起動直後に落ちた場合の EPIPE は close 側で扱う */
        })
        child.stdin?.end(req.prompt)
    })
}

export function registerStoryDraftHandlers(): void {
    ipcMain.handle('story-draft:generate', async (_e, payload: unknown): Promise<StoryDraftResult> => {
        const req = toRequest(payload)
        if (!req) return { ok: false, error: '依頼内容が不正です。' }
        return generate(req)
    })

    // どこで作るか（画面側が依頼文を作り分けるため）。制限のない自前のモデルなら成人向けの場面も書かせる
    ipcMain.handle('story-draft:backend', async () => {
        const compat = readOpenAICompatConfig(process.env)
        if (compat && !('error' in compat)) return { kind: 'openai-compat', model: compat.model }
        return { kind: 'claude' }
    })

    ipcMain.handle('story-draft:cancel', async () => {
        if (running) {
            cancelRequested = true
            running.stop()
        }
        return { cancelled: true }
    })
}

app.on('before-quit', () => {
    if (running) running.stop()
})
