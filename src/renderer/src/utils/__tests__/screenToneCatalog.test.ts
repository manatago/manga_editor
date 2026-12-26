import { describe, expect, it } from 'vitest'
import { SCREEN_TONE_CATALOG, getScreenToneDataUrl } from '../screenToneCatalog'

/** トーンを増やす前からあった id。保存済みの作品が参照しているので、消したり変えたりしてはいけない */
const LEGACY_IDS = [
    'st-shoujo-sprinkle-pink',
    'st-shoujo-sprinkle-lav',
    'st-shoujo-sprinkle-mix',
    'st-shoujo-sprinkle-light',
    'st-shoujo-sparkle',
    'st-shoujo-organic',
    'st-shoujo-dense',
    'st-dot-1',
    'st-dot-2',
    'st-dot-3',
    'st-dot-4',
    'st-dot-5',
    'st-dot-6',
    'st-dot-7',
    'st-dot-8',
    'st-dot-9',
    'st-dot-10',
    'st-dot-light',
    'st-dot-heavy',
    'st-line-h-1',
    'st-line-h-2',
    'st-line-h-3',
    'st-line-h-4',
    'st-line-h-5',
    'st-line-h-6',
    'st-line-v-1',
    'st-line-v-2',
    'st-line-v-3',
    'st-line-v-4',
    'st-line-v-5',
    'st-line-v-6',
    'st-grid-1',
    'st-grid-2',
    'st-grid-3',
    'st-grid-4',
    'st-grid-5',
    'st-diag-45',
    'st-diag-45-wide',
    'st-diag-135',
    'st-grid-fine',
    'st-noise-1',
    'st-noise-2',
    'st-noise-3',
    'st-wave-1',
    'st-wave-2',
    'st-brick',
    'st-zigzag',
    'st-rings',
    'st-dot-gray',
    'st-line-h-soft',
    'st-screentone-50'
]

const PREFIX = 'data:image/svg+xml;charset=utf-8,'
/** 1 トーンあたりの data URL の上限（文字数） */
const MAX_DATA_URL_LENGTH = 40 * 1024

function decodeSvg(dataUrl: string): string {
    expect(dataUrl.startsWith(PREFIX)).toBe(true)
    return decodeURIComponent(dataUrl.slice(PREFIX.length))
}

/** タグの開き・閉じが対応しているか、属性が引用符で囲まれているかを調べる。問題があれば理由を返す */
function findSvgProblem(svg: string): string | null {
    const stack: string[] = []
    const tagRe = /<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/g
    let last = 0
    let m: RegExpExecArray | null
    while ((m = tagRe.exec(svg))) {
        const between = svg.slice(last, m.index)
        if (between.includes('<') || between.includes('>')) return `タグとして読めない部分: ${between.slice(0, 60)}`
        last = tagRe.lastIndex
        const [, closing, name, , selfClosing] = m
        if (closing) {
            const open = stack.pop()
            if (open !== name) return `閉じタグが合わない: </${name}>（開いているのは <${open}>）`
        } else if (!selfClosing) {
            stack.push(name)
        }
    }
    const tail = svg.slice(last)
    if (tail.includes('<') || tail.includes('>')) return `タグとして読めない部分: ${tail.slice(0, 60)}`
    if (stack.length > 0) return `閉じていないタグ: <${stack.join('>, <')}>`
    return null
}

describe('内蔵スクリーントーンの一覧', () => {
    it('id が重複していない', () => {
        const ids = SCREEN_TONE_CATALOG.map((e) => e.id)
        expect(new Set(ids).size).toBe(ids.length)
    })

    it('昔からある id が全部残っていて、並び順も変わっていない', () => {
        const ids = SCREEN_TONE_CATALOG.map((e) => e.id)
        expect(ids.slice(0, LEGACY_IDS.length)).toEqual(LEGACY_IDS)
        for (const id of LEGACY_IDS) expect(getScreenToneDataUrl(id)).toBeTruthy()
    })

    it('追加分のトーンが入っている', () => {
        expect(SCREEN_TONE_CATALOG.length).toBeGreaterThan(LEGACY_IDS.length + 100)
        for (const id of ['st-ami-60-10', 'st-grad-ami-60-down', 'st-sand-30', 'st-kake-2', 'st-mansen-d45-20', 'st-tex-wood', 'st-pat-houndstooth', 'st-fx-starry', 'st-fx-kira-glow', 'st-fx-kira-glow-deep', 'st-fx-kira-burst']) {
            expect(getScreenToneDataUrl(id)).toBeTruthy()
        }
    })

    it('名前が空でなく、重複していない', () => {
        const names = SCREEN_TONE_CATALOG.map((e) => e.name)
        for (const n of names) expect(n.trim().length).toBeGreaterThan(0)
        expect(new Set(names).size).toBe(names.length)
    })

    it('どの data URL も、正しい形の SVG に戻せる', () => {
        for (const e of SCREEN_TONE_CATALOG) {
            const svg = decodeSvg(e.dataUrl)
            expect(svg.startsWith('<svg'), e.id).toBe(true)
            expect(svg.endsWith('</svg>'), e.id).toBe(true)
            expect(findSvgProblem(svg), e.id).toBeNull()
            expect(svg.includes('NaN'), e.id).toBe(false)
            expect(svg.includes('undefined'), e.id).toBe(false)
            expect(svg.includes('Infinity'), e.id).toBe(false)
        }
    })

    it('タイルの幅・高さが正の整数（端数があると敷き詰めたとき継ぎ目が出る）', () => {
        for (const e of SCREEN_TONE_CATALOG) {
            const m = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="([\d.]+)" height="([\d.]+)" viewBox="0 0 ([\d.]+) ([\d.]+)">/.exec(decodeSvg(e.dataUrl))
            expect(m, e.id).not.toBeNull()
            const [w, h, vw, vh] = m!.slice(1).map(Number)
            expect(Number.isInteger(w) && w > 0, e.id).toBe(true)
            expect(Number.isInteger(h) && h > 0, e.id).toBe(true)
            expect([vw, vh], e.id).toEqual([w, h])
        }
    })

    it('1 トーンの data URL が大きすぎない', () => {
        for (const e of SCREEN_TONE_CATALOG) {
            expect(e.dataUrl.length, e.id).toBeLessThan(MAX_DATA_URL_LENGTH)
        }
    })

    it('外部の画像やファイルを参照していない（すべて自前で描いた図形）', () => {
        for (const e of SCREEN_TONE_CATALOG) {
            const svg = decodeSvg(e.dataUrl)
            expect(/<image\b/.test(svg), e.id).toBe(false)
            expect(/href="(?!#)/.test(svg), e.id).toBe(false)
        }
    })
})
