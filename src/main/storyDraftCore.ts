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

// ---------------------------------------------------------------------------
// OpenAI 互換の窓口（Ollama / vLLM / LM Studio など）で生成する試験用の経路。
// 環境変数 STORY_DRAFT_BASE_URL があるときだけ、claude -p の代わりにこちらを使う。
// ---------------------------------------------------------------------------

export interface OpenAICompatConfig {
    /** 例: http://localhost:11434/v1 （末尾の / は無くてよい） */
    baseUrl: string
    /** 窓口側のモデル名（Ollama なら `ollama list` に出る名前） */
    model: string
    /** 合言葉（vLLM の --api-key など）。無ければ送らない */
    apiKey?: string
    /** 考える量（reasoning_effort）。"none" で考えるモードを切る。無ければ窓口・モデルの既定 */
    reasoning?: string
}

/** 環境変数から接続先を読む。STORY_DRAFT_BASE_URL が無ければ null（＝従来どおり Claude Code） */
export function readOpenAICompatConfig(env: NodeJS.ProcessEnv): OpenAICompatConfig | { error: string } | null {
    const baseUrl = env.STORY_DRAFT_BASE_URL?.trim()
    if (!baseUrl) return null
    const model = env.STORY_DRAFT_MODEL?.trim()
    if (!model) return { error: 'STORY_DRAFT_BASE_URL があるのに STORY_DRAFT_MODEL（モデル名）がありません。' }
    const apiKey = env.STORY_DRAFT_API_KEY?.trim() || undefined
    const reasoning = env.STORY_DRAFT_REASONING?.trim() || undefined
    return { baseUrl: baseUrl.replace(/\/+$/, ''), model, apiKey, ...(reasoning ? { reasoning } : {}) }
}

export function buildOpenAIRequest(
    req: StoryDraftRequest,
    cfg: OpenAICompatConfig
): { url: string; headers: Record<string, string>; body: string } {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`
    const body: Record<string, unknown> = {
        model: cfg.model,
        stream: false,
        messages: [
            { role: 'system', content: req.system },
            { role: 'user', content: req.prompt }
        ],
        // 返答を型どおりの JSON に縛る（Ollama・vLLM とも対応）
        response_format: {
            type: 'json_schema',
            json_schema: { name: 'story_draft', schema: req.schema }
        }
    }
    // 考えた文章は時間と文脈長を食う。Ollama は "none" で考えるモードを切れる
    if (cfg.reasoning) body.reasoning_effort = cfg.reasoning
    return { url: `${cfg.baseUrl}/chat/completions`, headers, body: JSON.stringify(body) }
}

/** 考えている途中の文（<think>…</think>）やコードの囲みを外して JSON 部分だけにする */
export function extractJsonText(content: string): string {
    let s = content.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
    const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i)
    if (fence) s = fence[1].trim()
    return s
}

/** /chat/completions の応答を解釈する */
export function parseOpenAIResponse(status: number, text: string): StoryDraftResult {
    let parsed: Record<string, unknown> | null = null
    try {
        const v = JSON.parse(text)
        if (v && typeof v === 'object' && !Array.isArray(v)) parsed = v as Record<string, unknown>
    } catch {
        parsed = null
    }
    if (status < 200 || status >= 300 || !parsed) {
        const err = parsed?.error
        const msg =
            typeof err === 'string' ? err : err && typeof err === 'object' && typeof (err as { message?: unknown }).message === 'string'
                ? (err as { message: string }).message
                : text.trim().slice(0, 500)
        return { ok: false, error: `ローカル LLM の窓口がエラーを返しました（HTTP ${status}）。${msg}` }
    }
    const choice = Array.isArray(parsed.choices) ? (parsed.choices[0] as Record<string, unknown> | undefined) : undefined
    const message = choice?.message as Record<string, unknown> | undefined
    const content = typeof message?.content === 'string' ? message.content : ''
    if (!content.trim()) return { ok: false, error: 'ローカル LLM の返答が空でした。' }
    try {
        return { ok: true, data: JSON.parse(extractJsonText(content)) }
    } catch {
        if (choice?.finish_reason === 'length') {
            return {
                ok: false,
                error: 'ローカル LLM の返答が途中で切れました。窓口側の文脈長（Ollama なら OLLAMA_CONTEXT_LENGTH）を増やすか、ページ数を減らしてください。'
            }
        }
        return { ok: false, error: `ラフ案の形式で返ってきませんでした: ${content.slice(0, 500)}` }
    }
}
