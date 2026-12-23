/**
 * 人物マスク（0〜255、255 = 人物）の調整。画面に依存しない計算だけを置く。
 */

/** 薄いもや（人物の周りに残る半透明の背景）を切り、縁をしめる。lo 以下は 0、hi 以上は 255 */
export const MATTE_LEVEL_LO = 64
export const MATTE_LEVEL_HI = 200

export function applyLevels(alpha: Uint8Array | Uint8ClampedArray, lo = MATTE_LEVEL_LO, hi = MATTE_LEVEL_HI): Uint8Array {
    const out = new Uint8Array(alpha.length)
    const range = Math.max(1, hi - lo)
    for (let i = 0; i < alpha.length; i++) {
        const v = ((alpha[i] - lo) * 255) / range
        out[i] = v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v)
    }
    return out
}

/** 人物の形を radius ピクセルぶん内側へ削る（縦横に分けた最小値フィルタ） */
export function erode(alpha: Uint8Array, width: number, height: number, radius: number): Uint8Array {
    const r = Math.max(0, Math.round(radius))
    if (r === 0) return alpha
    const tmp = new Uint8Array(alpha.length)
    for (let y = 0; y < height; y++) {
        const row = y * width
        for (let x = 0; x < width; x++) {
            let m = 255
            const x0 = Math.max(0, x - r)
            const x1 = Math.min(width - 1, x + r)
            for (let k = x0; k <= x1; k++) {
                const v = alpha[row + k]
                if (v < m) m = v
            }
            tmp[row + x] = m
        }
    }
    const out = new Uint8Array(alpha.length)
    for (let x = 0; x < width; x++) {
        for (let y = 0; y < height; y++) {
            let m = 255
            const y0 = Math.max(0, y - r)
            const y1 = Math.min(height - 1, y + r)
            for (let k = y0; k <= y1; k++) {
                const v = tmp[k * width + x]
                if (v < m) m = v
            }
            out[y * width + x] = m
        }
    }
    return out
}

/** 人物として拾えた割合（0〜1）。ほぼ 0 や ほぼ 1 は切り分けに失敗している目印 */
export function coverage(alpha: Uint8Array): number {
    let n = 0
    for (let i = 0; i < alpha.length; i++) if (alpha[i] > 127) n++
    return alpha.length ? n / alpha.length : 0
}
