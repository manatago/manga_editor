import { describe, it, expect } from 'vitest'
import { buildClaudeArgs, buildClaudeEnv, parseClaudeOutput } from './storyDraftCore'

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
