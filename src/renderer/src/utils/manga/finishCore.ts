// 「仕上げをそろえる」の核: 灰色を 白・薄いトーン・濃いトーン・黒ベタ の 4 つに切り分けて網点にする。DOM に触らない。
// 「漫画 弱/中/強」（mangaCore の mangaPixels）は元の濃淡を残す軽い処理。こちらは作品全体を同じ見た目にそろえるための
// はっきりした処理で、網点の細かさをページ上の大きさで固定する（コマごとに点の大きさが変わらない）。

import { dotInk } from './mangaCore'

export type FinishLook = 'light' | 'normal' | 'heavy'
export type FinishLines = 'weak' | 'normal' | 'strong'
export type FinishGrad = 'flat' | 'smooth'

export interface FinishSettings {
    /** 網点の間隔（書き出した画像の px） */
    pitch: number
    /** 全体の濃さ */
    look: FinishLook
    /** 線の強さ */
    lines: FinishLines
    /**
     * 階調。'flat' は 白・トーン 2 段・黒 にくっきり分ける。'smooth' は白と黒のあいだを、明るさに合わせて
     * 網点の大きさを少しずつ変える（グラデーショントーン。顔のアップなど、くっきりだときつい絵に向く）
     */
    grad: FinishGrad
    /** 背景を白へ寄せる量 0〜0.7（人物を切り分けてあるコマだけに効く） */
    bgLighten: number
}

export const DEFAULT_FINISH: FinishSettings = { pitch: 7, look: 'normal', lines: 'normal', grad: 'flat', bgLighten: 0.35 }

export const FINISH_PITCHES: { value: number; label: string }[] = [
    { value: 5, label: '細かい' },
    { value: 7, label: '標準' },
    { value: 9, label: '粗い' }
]
export const FINISH_LOOKS: { key: FinishLook; label: string }[] = [
    { key: 'light', label: '明るめ' },
    { key: 'normal', label: '標準' },
    { key: 'heavy', label: '重め' }
]
export const FINISH_GRADS: { key: FinishGrad; label: string }[] = [
    { key: 'flat', label: 'くっきり' },
    { key: 'smooth', label: 'なめらか' }
]
export const FINISH_LINES: { key: FinishLines; label: string }[] = [
    { key: 'weak', label: '弱' },
    { key: 'normal', label: '標準' },
    { key: 'strong', label: '強' }
]

/** 切り分けの境目（これより明るければ 白／薄いトーン／濃いトーン、暗ければ黒） */
const THRESHOLDS: Record<FinishLook, { white: number; light: number; black: number }> = {
    light: { white: 160, light: 112, black: 58 },
    normal: { white: 176, light: 128, black: 70 },
    heavy: { white: 190, light: 142, black: 84 }
}
/** トーンの濃さ（網点の黒の割合） */
const TONE_LIGHT = 0.14
const TONE_MID = 0.38
const LINE_GAIN: Record<FinishLines, number> = { weak: 0.6, normal: 1, strong: 1.5 }

export function normalizeFinish(raw: unknown): FinishSettings {
    const r = (raw ?? {}) as Partial<FinishSettings>
    return {
        pitch: FINISH_PITCHES.some((p) => p.value === r.pitch) ? r.pitch! : DEFAULT_FINISH.pitch,
        look: FINISH_LOOKS.some((l) => l.key === r.look) ? r.look! : DEFAULT_FINISH.look,
        lines: FINISH_LINES.some((l) => l.key === r.lines) ? r.lines! : DEFAULT_FINISH.lines,
        grad: r.grad === 'smooth' ? 'smooth' : 'flat',
        bgLighten: typeof r.bgLighten === 'number' && isFinite(r.bgLighten) ? Math.min(0.7, Math.max(0, r.bgLighten)) : DEFAULT_FINISH.bgLighten
    }
}

/**
 * 絵のいちばん暗い所・明るい所（下から 1%・上から 1%）。ここを黒・白に引き伸ばしてから切り分ける。
 * くすんだ絵でも白と黒が出るようにするため。もともと十分な幅がある絵は変えすぎない（40 / 215 で止める）
 */
export function levelRange(gray: Uint8ClampedArray, step = 4): { lo: number; hi: number } {
    const hist = new Uint32Array(256)
    let n = 0
    for (let i = 0; i < gray.length; i += 4 * step) {
        if (gray[i + 3] < 128) continue
        hist[gray[i]]++
        n++
    }
    if (n === 0) return { lo: 0, hi: 255 }
    const at = (frac: number): number => {
        let acc = 0
        for (let v = 0; v < 256; v++) {
            acc += hist[v]
            if (acc >= n * frac) return v
        }
        return 255
    }
    const lo = Math.min(at(0.01), 40)
    const hi = Math.max(at(0.99), 215)
    return { lo, hi: Math.max(hi, lo + 1) }
}

interface Thresholds {
    white: number
    light: number
    black: number
}

const toneAt = (v: number, t: Thresholds): number => (v >= t.white ? 0 : v >= t.light ? TONE_LIGHT : v >= t.black ? TONE_MID : 1)

/** なめらかな階調のいちばん薄い・濃いトーン（網点の黒の割合） */
const SMOOTH_MIN = 0.08
const SMOOTH_MAX = 0.6
/** 黒ベタの手前で、網点を詰めて黒へつなぐ幅（明るさ） */
const SMOOTH_RAMP = 18
/** 白と黒のあいだを、明るさに比例した濃さの網点にする */
const smoothToneAt = (v: number, t: Thresholds): number => {
    if (v >= t.white) return 0
    if (v <= t.black) return 1
    const tone = SMOOTH_MIN + ((t.white - v) / (t.white - t.black)) * (SMOOTH_MAX - SMOOTH_MIN)
    // 黒ベタの手前は、網点を詰めて黒へつなぐ。ここで急に黒へ切り替えると、濃い灰色の服（ズボンなど）の
    // 陰影が、黒い塊と網点にくっきり割れてしまう
    const k = (t.black + SMOOTH_RAMP - v) / SMOOTH_RAMP
    return k > 0 ? tone + (1 - tone) * k : tone
}

/** 明るさ（0〜255）を、塗る濃さ（0 = 白、1 = 黒ベタ）にする */
export function toneOf(v: number, look: FinishLook): number {
    return toneAt(v, THRESHOLDS[look])
}

/** 境目を動かしてよい幅（±）。動かしすぎるとコマごとに濃さがばらつく */
const SNAP = 22
/** 黒の境目を明るい方へ動かすとき、新しく黒ベタに入ってよい面積（絵全体に対する割合） */
const BLACK_UP_MASS = 0.01

/**
 * 切り分けの境目を、その絵で画素が少ない明るさ（色と色のあいだ）へ寄せる。
 * アニメ塗りの絵は「服の色」「影の色」のように明るさが固まっている。境目がその固まりの真ん中に来ると、
 * 同じ服がまだらに 2 つへ割れてしまう。固まりのあいだに境目を置けば、面ごとにきれいに分かれる。
 * `hist` は明るさごとの画素数（256 個）。`from` を渡すと、そこから下げてある境目（`base` の方が低い）は
 * 明るい方へほとんど戻さない（黒ベタの面積を抑えるために下げた分が、寄せで帳消しにならないように）
 */
export function snapThresholds(hist: ArrayLike<number>, base: Thresholds, from: Thresholds = base): Thresholds {
    // でこぼこをならす（±3）
    const sm = new Float64Array(256)
    let total = 0
    for (let v = 0; v < 256; v++) {
        let a = 0
        for (let d = -3; d <= 3; d++) a += hist[Math.min(255, Math.max(0, v + d))]
        sm[v] = a / 7
        total += hist[v]
    }
    if (total === 0) return base
    const snap = (t: number, lo: number, hi: number, up: number, down = SNAP): number => {
        let best = t,
            bestCost = Infinity
        for (let v = Math.max(lo, t - down); v <= Math.min(hi, t + up); v++) {
            // 同じくらい少ないなら、もとの境目に近い方
            const cost = sm[v] / total + Math.abs(v - t) * 1e-6
            if (cost < bestCost) {
                bestCost = cost
                best = v
            }
        }
        return best
    }
    const up = (k: keyof Thresholds): number => (base[k] < from[k] ? 4 : SNAP)
    // 黒の境目は、暗い方へは広めに探す（濃い灰色の服の固まりを黒ベタと網点に割らず、固まりごと網点にする）
    // 明るい方へは、固まりを飛び越えない所までしか動かさない。飛び越えると、境目のすぐ上にある濃い灰色の服が
    // 丸ごと黒ベタになり、髪・服・かばんが 1 つの黒い塊になる（境目の上が空いていると、そこへ吸い寄せられていた）
    let blackUp = 0
    for (let acc = 0; blackUp < up('black'); blackUp++) {
        acc += hist[Math.min(255, base.black + blackUp + 1)]
        if (acc > total * BLACK_UP_MASS) break
    }
    const black = snap(base.black, Math.min(20, base.black), 235, blackUp, 36)
    const light = snap(base.light, black + 12, 240, up('light'))
    const white = snap(base.white, light + 12, 250, up('white'))
    return { white, light, black }
}

/** 黒ベタの面積の上限、白の面積の下限、濃い側（黒ベタ＋濃いトーン）の面積の上限（絵全体に対する割合） */
const MAX_BLACK = 0.25
const MIN_WHITE = 0.28
const MAX_DARK = 0.6

/**
 * 切り分けの境目を、その絵の明るさの偏りに合わせる。
 * 決まった境目のままだと、暗い場面はほとんど黒ベタに、灰色の多い絵は一面トーンになって読めなくなる。
 * そこで「黒ベタは多くても 25%」「白は少なくとも 28%」「濃い側は多くても 60%」に収まるよう、境目を暗い方へずらす
 * （明るい方へはずらさない。もともと白っぽい絵はそのまま）。コマの「明るさ」の設定は使わず、ここで絵ごとに決める
 * （手で明るさを合わせなくても、どのコマも同じ基準の濃さになる）。`hist` は明るさごとの画素数（256 個）
 */
export function balanceThresholds(hist: ArrayLike<number>, base: Thresholds): Thresholds {
    let total = 0
    for (let v = 0; v < 256; v++) total += hist[v]
    if (total === 0) return base
    /** 下から数えて割合 frac に当たる明るさ */
    const at = (frac: number): number => {
        let acc = 0
        for (let v = 0; v < 256; v++) {
            acc += hist[v]
            if (acc > total * frac) return v
        }
        return 255
    }
    // 境目ちょうどの明るさは、明るい側（白）へは入れない。一面が同じ灰色の絵を真っ白にしないため
    const black = Math.min(base.black, Math.max(16, at(MAX_BLACK)))
    const white = Math.min(base.white, Math.max(black + 40, at(1 - MIN_WHITE) + 1))
    const mid = black + ((white - black) * (base.light - base.black)) / (base.white - base.black)
    const light = Math.round(Math.min(white - 14, Math.max(black + 14, Math.min(mid, at(MAX_DARK) + 1))))
    return { white, light, black }
}

export interface FinishInput {
    /** 白黒にした元の絵（RGBA。R を使う） */
    sharp: Uint8ClampedArray
    /** 少しぼかした絵（切り分けの境目をなめらかにする） */
    smooth: Uint8ClampedArray
    /** 線を拾うための、細かく／粗くぼかした絵 */
    near: Uint8ClampedArray
    far: Uint8ClampedArray
    /** 人物の形（画素ごとの 0〜255。無ければ全体を同じ扱い） */
    person?: Uint8ClampedArray
}

/**
 * 仕上げ。`pitchSrc` は網点の間隔（この絵の px）。結果は白黒、α は元のまま。
 */
export function finishPixels(inp: FinishInput, out: Uint8ClampedArray, w: number, s: FinishSettings, pitchSrc: number): void {
    const { sharp, smooth, near, far, person } = inp
    const { lo, hi } = levelRange(sharp)
    const k = 255 / (hi - lo)
    const stretch = (v: number): number => Math.min(255, Math.max(0, (v - lo) * k))
    // 境目は、この絵の色の固まりのあいだへ寄せる
    const hist = new Uint32Array(256)
    // 背景を白へ寄せたあとの明るさで数える（寄せる前の暗さで境目を下げてしまうと、寄せた背景が全部白に飛ぶ）
    for (let i = 0; i < smooth.length; i += 4 * 2) {
        if (sharp[i + 3] < 128) continue
        let v = stretch(smooth[i])
        if (person) v += (255 - v) * s.bgLighten * (1 - person[i >> 2] / 255)
        hist[Math.round(v)]++
    }
    const t = snapThresholds(hist, balanceThresholds(hist, THRESHOLDS[s.look]), THRESHOLDS[s.look])
    const gain = LINE_GAIN[s.lines]
    for (let i = 0, j = 0; i < sharp.length; i += 4, j++) {
        // 背景は白へ寄せる（人物の縁はなめらかにつなぐ）
        const lift = person ? s.bgLighten * (1 - person[j] / 255) : 0
        let sm = stretch(smooth[i])
        let sh = stretch(sharp[i])
        if (lift > 0) {
            sm += (255 - sm) * lift
            sh += (255 - sh) * lift
        }
        let dark = s.grad === 'smooth' ? smoothToneAt(sm, t) : toneAt(sm, t)
        // 細い主線はぼかすと消えるので、元の鋭さでも黒を拾う
        if (sh < t.black * 0.75) dark = 1
        const ink = dotInk(j % w, Math.floor(j / w), dark, pitchSrc)
        // 輪郭（周りより暗い細い所）を線にする。灰色の線にならないよう、はっきり黒か無しかに寄せる
        const d = (far[i] - near[i]) * k
        const raw = d > 4 ? Math.tanh((d - 4) * 0.12) * gain : 0
        const line = Math.min(1, Math.max(0, (raw - 0.25) / 0.3))
        const v = 255 * (1 - ink) * (1 - line)
        out[i] = out[i + 1] = out[i + 2] = v
        out[i + 3] = sharp[i + 3]
    }
}

/**
 * 背景をどれだけ白へ寄せるかを、人物が絵に占める割合から決める（0〜0.9）。
 * プロの原稿は、人物が大きいコマ（会話・顔のアップ）ほど背景を描かず、人物が小さいコマ（場所を見せる絵）は
 * 背景をしっかり見せる。それに合わせて、人物が大きいほど背景を薄くする。
 * `base` は窓の「背景を薄く」（強さ）。`coverage` は人物の面積の割合 0〜1
 */
export function autoBgLighten(base: number, coverage: number): number {
    // 人物が 12% 以下 → 半分だけ効かせる。45% 以上 → 1.5 倍効かせる。
    // 効かせすぎると背景の濃淡が全部白に飛ぶ（暗い教室の「暗さ」や、背景の人影まで消える）ので、上げ幅は控えめ
    const w = Math.min(1, Math.max(0, (coverage - 0.12) / (0.45 - 0.12)))
    return Math.min(0.9, Math.max(0, base * (0.5 + w)))
}

/** 人物として扱う面積の範囲。これより小さい・大きいときは「人物なし」として絵全体を同じ扱いにする */
export const PERSON_MIN = 0.02
export const PERSON_MAX = 0.9
