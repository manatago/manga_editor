import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH, autoBgLighten, balanceThresholds, finishPixels, levelRange, normalizeFinish, snapThresholds, toneOf } from './finishCore'

const flat = (v: number, n: number, a = 255): Uint8ClampedArray => {
    const d = new Uint8ClampedArray(n * 4)
    for (let i = 0; i < n; i++) d.set([v, v, v, a], i * 4)
    return d
}
const meanOf = (d: Uint8ClampedArray): number => {
    let s = 0
    for (let i = 0; i < d.length; i += 4) s += d[i]
    return s / (d.length / 4)
}

describe('finishCore', () => {
    it('明るさを 白・薄いトーン・濃いトーン・黒 に切り分ける', () => {
        expect(toneOf(230, 'normal')).toBe(0)
        expect(toneOf(150, 'normal')).toBeCloseTo(0.14)
        expect(toneOf(100, 'normal')).toBeCloseTo(0.38)
        expect(toneOf(30, 'normal')).toBe(1)
        // 重めは同じ明るさでも濃くなる
        expect(toneOf(180, 'heavy')).toBeGreaterThan(toneOf(180, 'normal'))
    })

    it('設定のおかしな値は既定に戻す', () => {
        expect(normalizeFinish(null)).toEqual(DEFAULT_FINISH)
        expect(normalizeFinish({ pitch: 123, look: 'x', lines: 'strong', bgLighten: 9 })).toEqual({ ...DEFAULT_FINISH, lines: 'strong', bgLighten: 0.7 })
    })

    it('くすんだ絵は白と黒まで引き伸ばす範囲を返す', () => {
        const d = new Uint8ClampedArray(400 * 4)
        for (let i = 0; i < 400; i++) d.set([i < 200 ? 90 : 180, 0, 0, 255], i * 4)
        expect(levelRange(d, 1)).toEqual({ lo: 40, hi: 215 })
        expect(levelRange(flat(128, 16, 0), 1)).toEqual({ lo: 0, hi: 255 })
    })

    it('灰色の面は網点（白と黒だけ）になり、濃さは元の明るさの順になる', () => {
        const w = 64,
            n = w * w
        const run = (v: number): Uint8ClampedArray => {
            // 白と黒の画素を 1 つずつ混ぜて、引き伸ばしで値が動かないようにする
            const g = flat(v, n)
            g.set([0, 0, 0, 255], 0)
            g.set([255, 255, 255, 255], 4)
            const out = new Uint8ClampedArray(n * 4)
            finishPixels({ sharp: g, smooth: g, near: g, far: g }, out, w, DEFAULT_FINISH, 7)
            return out
        }
        const light = meanOf(run(150)),
            mid = meanOf(run(100))
        expect(meanOf(run(240))).toBeGreaterThan(250)
        expect(meanOf(run(20))).toBeLessThan(5)
        expect(light).toBeGreaterThan(mid)
        expect(1 - light / 255).toBeCloseTo(0.14, 1)
        expect(1 - mid / 255).toBeCloseTo(0.38, 1)
    })

    it('境目は、画素の固まりを避けて色と色のあいだへ寄せる', () => {
        const hist = new Uint32Array(256)
        // 標準の黒の境目（70）のすぐそばに服の色の固まり、55 あたりは空き
        for (let v = 62; v <= 80; v++) hist[v] = 1000
        for (let v = 120; v <= 135; v++) hist[v] = 1000
        const t = snapThresholds(hist, { white: 176, light: 128, black: 70 })
        expect(t.black < 62 || t.black > 80).toBe(true)
        expect(t.light < 120 || t.light > 135).toBe(true)
        expect(t.white).toBe(176)
        expect(t.black).toBeLessThan(t.light)
        // 何も無ければ動かさない
        expect(snapThresholds(new Uint32Array(256), { white: 176, light: 128, black: 70 })).toEqual({ white: 176, light: 128, black: 70 })
    })

    it('なめらかな階調は、明るさに合わせて網点の濃さが少しずつ変わる', () => {
        const w = 64,
            n = w * w
        const run = (v: number): number => {
            const g = flat(v, n)
            g.set([0, 0, 0, 255], 0)
            g.set([255, 255, 255, 255], 4)
            const out = new Uint8ClampedArray(n * 4)
            finishPixels({ sharp: g, smooth: g, near: g, far: g }, out, w, { ...DEFAULT_FINISH, grad: 'smooth' }, 7)
            return 1 - meanOf(out) / 255
        }
        // くっきりなら同じ段になる 2 つの明るさ（140 と 165）が、なめらかでは違う濃さになる
        expect(run(140)).toBeGreaterThan(run(165) + 0.05)
        expect(run(100)).toBeGreaterThan(run(140) + 0.05)
        expect(run(240)).toBeLessThan(0.01)
        expect(run(20)).toBeGreaterThan(0.99)
    })

    it('暗い絵は、黒ベタが増えすぎないよう境目を暗い方へずらす', () => {
        const base = { white: 160, light: 112, black: 58 }
        // 7 割が明るさ 30〜50 の暗い絵
        const dark = new Uint32Array(256)
        for (let v = 30; v <= 50; v++) dark[v] = 700 / 21
        for (let v = 180; v <= 220; v++) dark[v] = 300 / 41
        const t = balanceThresholds(dark, base)
        expect(t.black).toBeLessThan(45)
        expect(t.black).toBeGreaterThanOrEqual(16)
        expect(t.white).toBeLessThanOrEqual(base.white)
        expect(t.light).toBeGreaterThan(t.black)
        expect(t.light).toBeLessThan(t.white)
        // 明るさが均等に散っている絵は変えない
        const even = new Uint32Array(256).fill(10)
        expect(balanceThresholds(even, base)).toEqual(base)
        // 白っぽい絵も変えない（明るい方へはずらさない）
        const bright = new Uint32Array(256)
        for (let v = 200; v < 256; v++) bright[v] = 10
        expect(balanceThresholds(bright, base)).toEqual(base)
    })

    it('背景（人物の外）だけ白へ寄せる。α は元のまま', () => {
        const w = 32,
            n = w * w
        const g = flat(100, n, 200)
        g.set([0, 0, 0, 200], 0)
        g.set([255, 255, 255, 200], 4)
        const person = new Uint8ClampedArray(n)
        for (let j = 0; j < n; j++) person[j] = j % w < w / 2 ? 255 : 0
        const out = new Uint8ClampedArray(n * 4)
        finishPixels({ sharp: g, smooth: g, near: g, far: g, person }, out, w, { ...DEFAULT_FINISH, bgLighten: 0.7 }, 7)
        let inP = 0,
            outP = 0
        for (let j = 0; j < n; j++) (j % w < w / 2 ? (inP += out[j * 4]) : (outP += out[j * 4]))
        expect(outP).toBeGreaterThan(inP)
        expect(out[3]).toBe(200)
    })

    it('人物が大きいコマほど、背景を薄くする', () => {
        const wide = autoBgLighten(0.35, 0.05),
            mid = autoBgLighten(0.35, 0.3),
            close = autoBgLighten(0.35, 0.6)
        expect(wide).toBeCloseTo(0.175, 3)
        expect(close).toBeCloseTo(0.525, 3)
        expect(mid).toBeGreaterThan(wide)
        expect(mid).toBeLessThan(close)
        expect(autoBgLighten(0.7, 0.9)).toBe(0.9)
        expect(autoBgLighten(0, 0.6)).toBe(0)
    })

    it('暗い絵で背景を薄くしても、背景の濃淡は白に飛ばず網点で残る', () => {
        const w = 64,
            n = w * w
        // 全体が暗い絵（明るさ 30）。左半分が人物、右半分が背景。白と黒を 1 画素ずつ混ぜて引き伸ばしを止める
        const g = flat(30, n)
        g.set([0, 0, 0, 255], 0)
        g.set([255, 255, 255, 255], 4)
        const person = new Uint8ClampedArray(n)
        for (let j = 0; j < n; j++) person[j] = j % w < w / 2 ? 255 : 0
        const out = new Uint8ClampedArray(n * 4)
        finishPixels({ sharp: g, smooth: g, near: g, far: g, person }, out, w, { ...DEFAULT_FINISH, bgLighten: 0.3 }, 7)
        let bg = 0,
            cnt = 0
        for (let j = 0; j < n; j++)
            if (j % w >= w / 2 + 4) {
                bg += out[j * 4]
                cnt++
            }
        // 背景は真っ白でも真っ黒でもなく、網点（濃さ 5%〜70%）
        const dark = 1 - bg / cnt / 255
        expect(dark).toBeGreaterThan(0.05)
        expect(dark).toBeLessThan(0.7)
    })

    it('黒の境目は、すぐ上にある濃い灰色の固まり（服）を飛び越えない', () => {
        // 髪（ほぼ黒）・濃い灰色の服（80 前後）・明るい背景。服のすぐ上はほとんど画素が無い
        const hist = new Uint32Array(256)
        for (let v = 0; v <= 4; v++) hist[v] = 300
        for (let v = 40; v <= 76; v++) hist[v] = 6
        for (let v = 77; v <= 86; v++) hist[v] = 200
        for (let v = 200; v <= 250; v++) hist[v] = 150
        const t = snapThresholds(hist, { white: 176, light: 128, black: 70 })
        expect(t.black).toBeLessThan(77)
    })
})
