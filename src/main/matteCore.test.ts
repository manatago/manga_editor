import { describe, expect, it } from 'vitest'
import { MATTE_SIZE, outputToMask, rgbaToInput } from './matteCore'

describe('matteCore', () => {
    it('RGBA を最大値で正規化し、色ごとに並べ替える', () => {
        const n = MATTE_SIZE * MATTE_SIZE
        const rgba = new Uint8Array(n * 4)
        // 先頭の画素だけ (200, 100, 0)。最大値 200 で割られる
        rgba[0] = 200
        rgba[1] = 100
        const x = rgbaToInput(rgba)
        expect(x.length).toBe(n * 3)
        expect(x[0]).toBeCloseTo((1 - 0.485) / 0.229, 5)
        expect(x[n]).toBeCloseTo((0.5 - 0.456) / 0.224, 5)
        expect(x[2 * n]).toBeCloseTo((0 - 0.406) / 0.225, 5)
        // ほかの画素は 0
        expect(x[1]).toBeCloseTo((0 - 0.485) / 0.229, 5)
    })

    it('大きさが違う入力は弾く', () => {
        expect(() => rgbaToInput(new Uint8Array(16))).toThrow()
    })

    it('出力を 0〜255 に伸ばす（最小が 0、最大が 255）', () => {
        const mask = outputToMask(new Float32Array([-10, 0, 10]))
        expect(mask[0]).toBe(0)
        expect(mask[2]).toBe(255)
        expect(mask[1]).toBeGreaterThan(120)
        expect(mask[1]).toBeLessThan(135)
    })

    it('全部同じ値でも落ちない', () => {
        expect(Array.from(outputToMask(new Float32Array([1, 1])))).toEqual([0, 0])
    })
})
