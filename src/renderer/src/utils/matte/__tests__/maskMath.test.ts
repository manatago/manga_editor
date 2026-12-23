import { describe, expect, it } from 'vitest'
import { applyLevels, coverage, erode } from '../maskMath'

describe('maskMath', () => {
    it('薄いもやは消し、濃い所は不透明にする', () => {
        const out = applyLevels(new Uint8Array([0, 40, 64, 132, 200, 255]))
        expect(Array.from(out)).toEqual([0, 0, 0, 128, 255, 255])
    })

    it('縁を 1 ピクセル削る', () => {
        // 5×5 の中央 3×3 が人物 → 1 削ると中央 1 点だけ残る
        const w = 5
        const a = new Uint8Array(25)
        for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) a[y * w + x] = 255
        const out = erode(a, w, 5, 1)
        expect(out[2 * w + 2]).toBe(255)
        expect(out.reduce((s, v) => s + (v ? 1 : 0), 0)).toBe(1)
    })

    it('削る量 0 はそのまま', () => {
        const a = new Uint8Array([0, 255, 255, 0])
        expect(erode(a, 2, 2, 0)).toBe(a)
    })

    it('画像の端に接した人物は、端からは削らない', () => {
        // 全面が人物なら、削っても全面のまま（画面の端で切れた体を細らせない）
        const a = new Uint8Array(16).fill(255)
        expect(Array.from(erode(a, 4, 4, 2))).toEqual(Array.from(a))
    })

    it('人物の割合', () => {
        expect(coverage(new Uint8Array([0, 255, 255, 100]))).toBe(0.5)
    })
})
