/**
 * ラフ案生成（Claude Code のヘッドレス実行）の純粋ロジック。
 * プロセス起動は ipc/storyDraft.ts、ここは引数の組み立てと出力の解釈だけを持つ（テスト可能にするため）。
 */

export interface StoryDraftRequest {
    /** モデルへの役割・ルール説明 */
    system: string
    /** 今回の依頼本文（標準入力で渡す） */
    prompt: string
    /** 返してほしい JSON の型（JSON Schema） */
    schema: unknown
    /** モデル別名（既定 opus） */
    model?: string
}

export type StoryDraftResult = { ok: true; data: unknown } | { ok: false; error: string }

/** claude コマンドへ渡す引数。道具・設定・履歴はすべて切り、文章生成だけをさせる */
export function buildClaudeArgs(req: StoryDraftRequest): string[] {
    return [
        '-p',
        '--output-format', 'json',
        '--model', req.model?.trim() || 'opus',
        '--tools', '',
        '--no-session-persistence',
        '--disable-slash-commands',
        '--strict-mcp-config',
        '--setting-sources', '',
        '--system-prompt', req.system,
        '--json-schema', JSON.stringify(req.schema)
    ]
}

/**
 * 子プロセスの環境変数。API キーが入っていると従量課金の API に流れてしまうので取り除き、
 * 必ず Claude Code のログイン（プラン）で動かす。
 */
export function buildClaudeEnv(base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
    const env = { ...base }
    delete env.ANTHROPIC_API_KEY
    delete env.ANTHROPIC_AUTH_TOKEN
    return env
}

/** claude -p --output-format json の標準出力を解釈する */
export function parseClaudeOutput(stdout: string, stderr: string, exitCode: number | null): StoryDraftResult {
    let parsed: Record<string, unknown> | null = null
    try {
        const v = JSON.parse(stdout.trim())
        if (v && typeof v === 'object' && !Array.isArray(v)) parsed = v as Record<string, unknown>
    } catch {
        parsed = null
    }
    if (!parsed) {
        const detail = (stderr.trim() || stdout.trim()).slice(0, 500)
        return { ok: false, error: `Claude Code の応答を読み取れませんでした（終了コード ${exitCode ?? '不明'}）。${detail}` }
    }
    const resultText = typeof parsed.result === 'string' ? parsed.result : ''
    if (parsed.is_error === true) {
        return { ok: false, error: resultText || 'Claude Code がエラーを返しました。' }
    }
    if (parsed.structured_output && typeof parsed.structured_output === 'object') {
        return { ok: true, data: parsed.structured_output }
    }
    try {
        return { ok: true, data: JSON.parse(resultText) }
    } catch {
        // 型どおりの JSON にならなかった＝断られた・文章で返ってきた場合。その文面をそのまま見せる
        return { ok: false, error: resultText ? `ラフ案の形式で返ってきませんでした: ${resultText.slice(0, 500)}` : 'ラフ案が空で返ってきました。' }
    }
}
