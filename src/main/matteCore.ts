/**
 * 人物と背景の切り分けモデル（BiRefNet general）の前処理・後処理。
 * rembg の birefnet-general と同じ手順: 最大値で正規化 → ImageNet の平均・分散 → 出力は sigmoid して最小〜最大を 0〜255 に伸ばす。
 */
export const MATTE_SIZE = 1024

/** モデルの配布元（rembg のリリース）。sha256 で中身を確かめてから使う */
export const MATTE_MODEL = {
    fileName: 'birefnet-general.onnx',
    url: 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-epoch_244.onnx',
    sha256: '58f621f00f5d756097615970a88a791584600dcf7c45b18a0a6267535a1ebd3c',
    bytes: 972666916
}

const MEAN = [0.485, 0.456, 0.406]
const STD = [0.229, 0.224, 0.225]

/** 1024×1024 の RGBA → モデル入力（1×3×1024×1024 を平らにしたもの） */
export function rgbaToInput(rgba: Uint8Array): Float32Array {
    const n = MATTE_SIZE * MATTE_SIZE
    if (rgba.length !== n * 4) throw new Error(`画像の大きさが違います（${rgba.length}）`)
    let max = 1e-6
    for (let i = 0; i < n; i++) {
        const o = i * 4
        if (rgba[o] > max) max = rgba[o]
        if (rgba[o + 1] > max) max = rgba[o + 1]
        if (rgba[o + 2] > max) max = rgba[o + 2]
    }
    const x = new Float32Array(3 * n)
    for (let c = 0; c < 3; c++) {
        const base = c * n
        const m = MEAN[c]
        const s = STD[c]
        for (let i = 0; i < n; i++) x[base + i] = (rgba[i * 4 + c] / max - m) / s
    }
    return x
}

/** モデル出力（ロジット）→ 0〜255 のマスク（255 = 人物） */
export function outputToMask(logits: Float32Array): Uint8Array {
    const n = logits.length
    const sig = new Float32Array(n)
    let min = Infinity
    let max = -Infinity
    for (let i = 0; i < n; i++) {
        const v = 1 / (1 + Math.exp(-logits[i]))
        sig[i] = v
        if (v < min) min = v
        if (v > max) max = v
    }
    const range = max - min || 1
    const mask = new Uint8Array(n)
    for (let i = 0; i < n; i++) mask[i] = Math.round(((sig[i] - min) / range) * 255)
    return mask
}
