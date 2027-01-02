import { describe, it, expect } from 'vitest'
import {
    buildClaudeArgs,
    buildClaudeEnv,
    buildOpenAIRequest,
    extractJsonText,
    parseClaudeOutput,
    parseOpenAIResponse,
    readOpenAICompatConfig
} from './storyDraftCore'

describe('storyDraftCore', () => {
    it('引数: 道具なし・既定モデル opus・型を JSON 文字列で渡す', () => {
        const args = buildClaudeArgs({ system: 'sys', prompt: 'p', schema: { type: 'object' } })
        expect(args[args.indexOf('--model') + 1]).toBe('opus')
        expect(args[args.indexOf('--tools') + 1]).toBe('')
        expect(args[args.indexOf('--json-schema') + 1]).toBe('{"type":"object"}')
        expect(args).not.toContain('p')
    })

    it('環境変数: API キーを外してプランのログインで動かす', () => {
        const env = buildClaudeEnv({ ANTHROPIC_API_KEY: 'k', ANTHROPIC_AUTH_TOKEN: 't', PATH: '/bin' })
        expect(env.ANTHROPIC_API_KEY).toBeUndefined()
        expect(env.ANTHROPIC_AUTH_TOKEN).toBeUndefined()
        expect(env.PATH).toBe('/bin')
    })

    it('structured_output を優先して返す', () => {
        const out = JSON.stringify({ is_error: false, result: 'x', structured_output: { pages: [] } })
        expect(parseClaudeOutput(out, '', 0)).toEqual({ ok: true, data: { pages: [] } })
    })

    it('structured_output が無ければ result の JSON を読む', () => {
        const out = JSON.stringify({ is_error: false, result: '{"pages":[1]}' })
        expect(parseClaudeOutput(out, '', 0)).toEqual({ ok: true, data: { pages: [1] } })
    })

    it('is_error はエラー文面を返す', () => {
        const out = JSON.stringify({ is_error: true, result: '利用枠の上限です' })
        expect(parseClaudeOutput(out, '', 1)).toEqual({ ok: false, error: '利用枠の上限です' })
    })

    it('文章で返ってきたら失敗として文面を見せる', () => {
        const r = parseClaudeOutput(JSON.stringify({ is_error: false, result: 'お手伝いできません' }), '', 0)
        expect(r.ok).toBe(false)
        if (!r.ok) expect(r.error).toContain('お手伝いできません')
    })

    it('JSON でない出力は stderr を添えて失敗', () => {
        const r = parseClaudeOutput('', 'command not found', 127)
        expect(r.ok).toBe(false)
        if (!r.ok) expect(r.error).toContain('command not found')
    })
})

describe('OpenAI 互換の窓口', () => {
    const ok = (content: string, finish = 'stop'): string =>
        JSON.stringify({ choices: [{ message: { content }, finish_reason: finish }] })

    it('STORY_DRAFT_BASE_URL が無ければ従来どおり（null）', () => {
        expect(readOpenAICompatConfig({})).toBeNull()
    })

    it('モデル名が無ければエラー、末尾の / は外す', () => {
        expect(readOpenAICompatConfig({ STORY_DRAFT_BASE_URL: 'http://x/v1' })).toHaveProperty('error')
        expect(readOpenAICompatConfig({ STORY_DRAFT_BASE_URL: 'http://x/v1/', STORY_DRAFT_MODEL: 'm' })).toEqual({
            baseUrl: 'http://x/v1',
            model: 'm',
            apiKey: undefined
        })
    })

    it('依頼: system と依頼本文、型を response_format で渡し、合言葉は Bearer で付ける', () => {
        const r = buildOpenAIRequest(
            { system: 'sys', prompt: 'p', schema: { type: 'object' } },
            { baseUrl: 'http://x/v1', model: 'm', apiKey: 'k' }
        )
        expect(r.url).toBe('http://x/v1/chat/completions')
        expect(r.headers.Authorization).toBe('Bearer k')
        const body = JSON.parse(r.body)
        expect(body.messages).toEqual([
            { role: 'system', content: 'sys' },
            { role: 'user', content: 'p' }
        ])
        expect(body.response_format.json_schema.schema).toEqual({ type: 'object' })
    })

    it('STORY_DRAFT_REASONING を reasoning_effort として送る（無ければ送らない）', () => {
        const cfg = readOpenAICompatConfig({ STORY_DRAFT_BASE_URL: 'http://x/v1', STORY_DRAFT_MODEL: 'm', STORY_DRAFT_REASONING: 'none' })
        expect(cfg).toHaveProperty('reasoning', 'none')
        const on = JSON.parse(buildOpenAIRequest({ system: 's', prompt: 'p', schema: {} }, cfg as never).body)
        expect(on.reasoning_effort).toBe('none')
        const off = JSON.parse(buildOpenAIRequest({ system: 's', prompt: 'p', schema: {} }, { baseUrl: 'http://x/v1', model: 'm' }).body)
        expect(off).not.toHaveProperty('reasoning_effort')
    })

    it('合言葉が無ければ Authorization を付けない', () => {
        const r = buildOpenAIRequest({ system: 's', prompt: 'p', schema: {} }, { baseUrl: 'http://x/v1', model: 'm' })
        expect(r.headers.Authorization).toBeUndefined()
    })

    it('<think> とコードの囲みを外して読む', () => {
        expect(extractJsonText('<think>考え中</think>\n```json\n{"a":1}\n```')).toBe('{"a":1}')
        expect(parseOpenAIResponse(200, ok('{"pages":[]}'))).toEqual({ ok: true, data: { pages: [] } })
    })

    it('途中で切れたら文脈長の案内を出す', () => {
        const r = parseOpenAIResponse(200, ok('{"pages":[', 'length'))
        expect(r.ok).toBe(false)
        if (!r.ok) expect(r.error).toContain('途中で切れました')
    })

    it('HTTP エラーは窓口の文面を見せる', () => {
        const r = parseOpenAIResponse(404, JSON.stringify({ error: { message: 'model not found' } }))
        expect(r.ok).toBe(false)
        if (!r.ok) expect(r.error).toContain('model not found')
    })
})
