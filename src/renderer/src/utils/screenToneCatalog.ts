/**
 * 内蔵スクリーントーン（SVG を data URL 化）。ページ背景は `builtin://${id}` で参照。
 */
export interface ScreenToneEntry {
    id: string
    name: string
    dataUrl: string
}

function toDataUrl(svg: string): string {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

const P = 48

function dotsGrid(step: number, r: number, color = '#202020'): string {
    const parts: string[] = []
    for (let y = step / 2; y < P; y += step) {
        for (let x = step / 2; x < P; x += step) {
            parts.push(`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r}" fill="${color}"/>`)
        }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}" viewBox="0 0 ${P} ${P}">${parts.join('')}</svg>`
}

function lineH(spacing: number, w: number, color = '#202020'): string {
    const lines: string[] = []
    for (let y = 0; y <= P; y += spacing) {
        lines.push(`<line x1="0" y1="${y}" x2="${P}" y2="${y}" stroke="${color}" stroke-width="${w}"/>`)
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}" viewBox="0 0 ${P} ${P}">${lines.join('')}</svg>`
}

function lineV(spacing: number, w: number, color = '#202020'): string {
    const lines: string[] = []
    for (let x = 0; x <= P; x += spacing) {
        lines.push(`<line x1="${x}" y1="0" x2="${x}" y2="${P}" stroke="${color}" stroke-width="${w}"/>`)
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}" viewBox="0 0 ${P} ${P}">${lines.join('')}</svg>`
}

function crossGrid(step: number, w: number, color = '#202020'): string {
    const h: string[] = []
    const v: string[] = []
    for (let y = 0; y <= P; y += step) {
        h.push(`<line x1="0" y1="${y}" x2="${P}" y2="${y}" stroke="${color}" stroke-width="${w}"/>`)
    }
    for (let x = 0; x <= P; x += step) {
        v.push(`<line x1="${x}" y1="0" x2="${x}" y2="${P}" stroke="${color}" stroke-width="${w}"/>`)
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}" viewBox="0 0 ${P} ${P}">${h.join('')}${v.join('')}</svg>`
}

function diagonalLines(angleDeg: number, spacing: number, w: number, color = '#202020'): string {
    const rad = (angleDeg * Math.PI) / 180
    const len = P * 2
    const cx = P / 2
    const cy = P / 2
    const lines: string[] = []
    for (let i = -6; i <= 6; i++) {
        const off = i * spacing
        const x1 = cx + Math.cos(rad) * -len + Math.sin(rad) * off
        const y1 = cy + Math.sin(rad) * -len - Math.cos(rad) * off
        const x2 = cx + Math.cos(rad) * len + Math.sin(rad) * off
        const y2 = cy + Math.sin(rad) * len - Math.cos(rad) * off
        lines.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${w}"/>`)
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}" viewBox="0 0 ${P} ${P}">${lines.join('')}</svg>`
}

function noiseDots(count: number, seed: number, color = '#1a1a1a'): string {
    let s = seed % 2147483647
    const rnd = () => {
        s = (s * 16807) % 2147483647
        return (s - 1) / 2147483646
    }
    const parts: string[] = []
    for (let i = 0; i < count; i++) {
        const x = rnd() * P
        const y = rnd() * P
        const r = 0.4 + rnd() * 1.2
        parts.push(`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r.toFixed(2)}" fill="${color}"/>`)
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}" viewBox="0 0 ${P} ${P}">${parts.join('')}</svg>`
}

/** タイル境界で途切れないよう、近い辺にラップした円も描く（少女漫画系ランダム点描用） */
function pushSeamlessDot(parts: string[], x: number, y: number, r: number, fill: string) {
    const xs: number[] = [x]
    const ys: number[] = [y]
    if (x - r < 0) xs.push(x + P)
    if (x + r > P) xs.push(x - P)
    if (y - r < 0) ys.push(y + P)
    if (y + r > P) ys.push(y - P)
    for (const px of xs) {
        for (const py of ys) {
            if (px + r < 0 || px - r > P || py + r < 0 || py - r > P) continue
            parts.push(`<circle cx="${px.toFixed(2)}" cy="${py.toFixed(2)}" r="${r.toFixed(2)}" fill="${fill}"/>`)
        }
    }
}

/**
 * 少女漫画向け：パステル〜モーヴのランダム点描（サイズばらつき・シームレスタイル）
 */
function shoujoStipple(
    seed: number,
    opts: {
        count: number
        /** 0=ピンク寄り, 1=ラベンダー寄り, 2=ミックス */
        palette: 0 | 1 | 2
        rMin: number
        rMax: number
        /** true なら一部を半透明でふんわり */
        softLayer: boolean
    }
): string {
    let s = seed % 2147483647
    const rnd = () => {
        s = (s * 16807) % 2147483647
        return (s - 1) / 2147483646
    }
    const pinkish = ['#d9a8b8', '#c9a7c4', '#e8b4bc', '#b893a8', '#ddb4c3']
    const lavenderish = ['#b4a7d6', '#a898c8', '#c4b5e0', '#9b86bd', '#b8a5d4']
    const mix = [...pinkish, ...lavenderish, '#c8b8c0', '#d4c4d0']
    const pickColor = () => {
        if (opts.palette === 0) return pinkish[Math.floor(rnd() * pinkish.length)]
        if (opts.palette === 1) return lavenderish[Math.floor(rnd() * lavenderish.length)]
        return mix[Math.floor(rnd() * mix.length)]
    }
    const parts: string[] = []
    const { count, rMin, rMax, softLayer } = opts
    for (let i = 0; i < count; i++) {
        const x = rnd() * P
        const y = rnd() * P
        const t = rnd()
        const r = rMin + t * t * (rMax - rMin)
        const useSoft = softLayer && rnd() > 0.62
        const fill = useSoft ? 'rgba(160,130,168,0.35)' : pickColor()
        pushSeamlessDot(parts, x, y, r, fill)
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}" viewBox="0 0 ${P} ${P}">${parts.join('')}</svg>`
}

/** きらめき寄り：細かい粒＋たまに大きめのドット */
function shoujoSparkleField(seed: number): string {
    let s = seed % 2147483647
    const rnd = () => {
        s = (s * 16807) % 2147483647
        return (s - 1) / 2147483646
    }
    const parts: string[] = []
    const nFine = 95
    for (let i = 0; i < nFine; i++) {
        const x = rnd() * P
        const y = rnd() * P
        const r = 0.22 + rnd() * 0.55
        const fills = ['#c4b0c8', '#d8c0d0', '#b8a0b8', '#a898b0']
        pushSeamlessDot(parts, x, y, r, fills[Math.floor(rnd() * fills.length)])
    }
    const nBold = 14
    for (let i = 0; i < nBold; i++) {
        const x = rnd() * P
        const y = rnd() * P
        const r = 0.9 + rnd() * 1.15
        pushSeamlessDot(parts, x, y, r, 'rgba(200,160,188,0.55)')
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}" viewBox="0 0 ${P} ${P}">${parts.join('')}</svg>`
}

/** 粒状が少し塊になったような有機的ランダム（クラスタ中心＋オフセット） */
function shoujoOrganicClusters(seed: number): string {
    let s = seed % 2147483647
    const rnd = () => {
        s = (s * 16807) % 2147483647
        return (s - 1) / 2147483646
    }
    const parts: string[] = []
    const nClusters = 11
    for (let c = 0; c < nClusters; c++) {
        const cx = rnd() * P
        const cy = rnd() * P
        const nDots = 5 + Math.floor(rnd() * 8)
        for (let i = 0; i < nDots; i++) {
            const ox = (rnd() - 0.5) * 5.5
            const oy = (rnd() - 0.5) * 5.5
            let x = cx + ox
            let y = cy + oy
            while (x < 0) x += P
            while (x >= P) x -= P
            while (y < 0) y += P
            while (y >= P) y -= P
            const r = 0.28 + rnd() * 0.95
            const fill = rnd() > 0.5 ? '#c9a8b8' : '#ada0c8'
            pushSeamlessDot(parts, x, y, r, fill)
        }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}" viewBox="0 0 ${P} ${P}">${parts.join('')}</svg>`
}

function waveH(amplitude: number, wavelength: number, w: number, color = '#202020'): string {
    const paths: string[] = []
    const steps = 32
    for (let row = 0; row < 7; row++) {
        const yBase = (row * P) / 5.5
        let d = ''
        for (let i = 0; i <= steps; i++) {
            const t = (i / steps) * P
            const y = yBase + amplitude * Math.sin((t / wavelength) * Math.PI * 2 + row * 0.4)
            d += `${i === 0 ? 'M' : 'L'} ${t.toFixed(1)} ${y.toFixed(1)} `
        }
        paths.push(`<path d="${d.trim()}" fill="none" stroke="${color}" stroke-width="${w}"/>`)
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}" viewBox="0 0 ${P} ${P}">${paths.join('')}</svg>`
}

function brick(stepX: number, stepY: number, w: number, color = '#202020'): string {
    const rects: string[] = []
    for (let row = 0; row < 4; row++) {
        const oy = row * stepY
        const shift = row % 2 ? stepX / 2 : 0
        for (let col = -1; col < 4; col++) {
            const ox = col * stepX + shift
            rects.push(
                `<rect x="${ox}" y="${oy}" width="${stepX - w * 2}" height="${stepY - w * 2}" fill="none" stroke="${color}" stroke-width="${w}"/>`
            )
        }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}" viewBox="0 0 ${P} ${P}">${rects.join('')}</svg>`
}

function concentricRings(step: number, color = '#202020'): string {
    const parts: string[] = []
    let r = step / 2
    while (r < P * 0.9) {
        parts.push(
            `<circle cx="${P / 2}" cy="${P / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="0.8"/>`
        )
        r += step
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}" viewBox="0 0 ${P} ${P}">${parts.join('')}</svg>`
}

function zigzag(spacing: number, w: number, color = '#202020'): string {
    const h = spacing * 0.4
    const parts: string[] = []
    for (let y = 0; y < P + spacing; y += spacing) {
        let d = `M 0 ${y}`
        for (let i = 0; i <= 24; i++) {
            const x = (i / 24) * P
            const dy = i % 2 === 0 ? 0 : h
            d += ` L ${x.toFixed(1)} ${(y + dy).toFixed(1)}`
        }
        parts.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}"/>`)
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}" viewBox="0 0 ${P} ${P}">${parts.join('')}</svg>`
}

// ─────────────────────────────────────────────────────────────────────────────
// ここから下は「一般の漫画でよく使うトーン」を増やすための生成関数。
// すべて自前のコードで描いた SVG（外部素材なし）。タイルの継ぎ目が出ないように、
// 端をまたぐ図形は反対側にも描く。乱数は種つきなので毎回同じ絵になる。
// タイルの大きさは P(48) に限らず、トーンごとに決めている（利用側は画像の実寸で敷き詰める）。
// ─────────────────────────────────────────────────────────────────────────────

const INK = '#111111'

const n1 = (v: number): string => String(Math.round(v * 10) / 10)
const n2 = (v: number): string => String(Math.round(v * 100) / 100)

function svgDoc(w: number, h: number, body: string): string {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`
}

/** 種つき乱数（mulberry32）。続けて引いた値を x,y に使っても縞やかたよりが出にくい */
function mkRnd(seed: number): () => number {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6d2b79f5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

/** 輪になったタイル上での距離（端をまたいだ近いほう） */
function torDist(d: number, size: number): number {
    const a = Math.abs(d) % size
    return a > size / 2 ? size - a : a
}

/** 輪になったタイル上での符号つきの差（-size/2〜size/2） */
function torDelta(d: number, size: number): number {
    let a = d % size
    if (a > size / 2) a -= size
    if (a < -size / 2) a += size
    return a
}

/** (x,y) を中心に半径 ext の図形を描くべき位置（端をまたぐなら反対側の分も返す） */
function wrapPositions(x: number, y: number, ext: number, w: number, h: number): [number, number][] {
    const xs = [x]
    const ys = [y]
    if (x - ext < 0) xs.push(x + w)
    if (x + ext > w) xs.push(x - w)
    if (y - ext < 0) ys.push(y + h)
    if (y + ext > h) ys.push(y - h)
    const out: [number, number][] = []
    for (const px of xs) for (const py of ys) out.push([px, py])
    return out
}

interface ToneDot {
    x: number
    y: number
    r: number
}

/**
 * たくさんの丸を小さいデータで描く。長さ 0 の線に丸い端をつけると丸になるので、
 * 同じ半径の丸を 1 本のパスにまとめる（丸 1 個あたり十数文字で済む）。
 */
function dotsBody(dots: ToneDot[], w: number, h: number, color = INK): string {
    const groups = new Map<number, string[]>()
    for (const d of dots) {
        if (d.r < 0.08) continue
        const key = Math.max(2, Math.round(d.r * 20))
        const r = key / 20
        let segs = groups.get(key)
        if (!segs) {
            segs = []
            groups.set(key, segs)
        }
        for (const [px, py] of wrapPositions(d.x, d.y, r, w, h)) {
            segs.push(`M${n1(px)} ${n1(py)}h0`)
        }
    }
    let out = ''
    for (const [key, segs] of groups) {
        out += `<path d="${segs.join('')}" stroke="${color}" stroke-width="${n2(key / 10)}" stroke-linecap="round" fill="none"/>`
    }
    return out
}

/** content のうち holes（黒で描いた形）の部分をくり抜いて透明にする */
function withHoles(w: number, h: number, content: string, holes: string): string {
    return (
        `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}">` +
        `<rect width="${w}" height="${h}" fill="#fff"/>${holes}</mask><g mask="url(#m)">${content}</g>`
    )
}

function solidRect(w: number, h: number, color = INK): string {
    return `<rect width="${w}" height="${h}" fill="${color}"/>`
}

/** 45°の網点の並び（a は縦横の半ピッチ。w,h は 2a の倍数にすること） */
function latticeDots(a: number, w: number, h: number, radiusAt: (x: number, y: number) => number, shiftX = 0): ToneDot[] {
    const dots: ToneDot[] = []
    const cols = Math.round(w / a)
    const rows = Math.round(h / a)
    for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
            if ((i + j) % 2 !== 0) continue
            const x = i * a + shiftX
            const y = j * a
            const r = radiusAt(x, y)
            if (r > 0) dots.push({ x, y, r })
        }
    }
    return dots
}

/** 濃度（0〜1）から網点の半径を求める */
function amiRadius(a: number, density: number): number {
    return a * Math.sqrt((2 * Math.max(0, density)) / Math.PI)
}

/**
 * 網点（45°）。density が 50% を超えるものは、実物のトーンと同じく「黒地に白い丸」にする。
 */
function amiten(a: number, tile: number, density: number): string {
    if (density <= 0.5) {
        const r = amiRadius(a, density)
        return svgDoc(tile, tile, dotsBody(latticeDots(a, tile, tile, () => r), tile, tile))
    }
    const r = amiRadius(a, 1 - density)
    const holes = dotsBody(latticeDots(a, tile, tile, () => r, a), tile, tile, '#000')
    return svgDoc(tile, tile, withHoles(tile, tile, solidRect(tile, tile), holes))
}

/** 場所ごとに濃さが変わる網点（もや・雲・木漏れ日など） */
function fieldTone(a: number, tile: number, densityAt: (x: number, y: number) => number): string {
    const dots = latticeDots(a, tile, tile, (x, y) => amiRadius(a, Math.min(0.72, densityAt(x, y))))
    return svgDoc(tile, tile, dotsBody(dots, tile, tile))
}

/**
 * 縦に濃さが変わる網点グラデーション。1 行を「点線」1 本で描くのでデータが小さい。
 * densityAt(t) の t は 0（上端）〜1（下端）。
 */
function gradAmiten(a: number, tile: number, densityAt: (t: number) => number): string {
    const rows = Math.round(tile / a)
    let rowsSvg = ''
    for (let j = 0; j <= rows; j++) {
        const y = j * a
        const r = amiRadius(a, Math.min(0.72, densityAt(y / tile)))
        if (r < 0.1) continue
        const x0 = j % 2 ? -a : 0
        rowsSvg += `<path stroke-width="${n2(r * 2)}" d="M${n1(x0)} ${n1(y)}h${n1(tile + 2 * a)}"/>`
    }
    return svgDoc(
        tile,
        tile,
        `<g fill="none" stroke="${INK}" stroke-linecap="round" stroke-dasharray="0 ${n1(2 * a)}">${rowsSvg}</g>`
    )
}

/** 縦に太さが変わる万線グラデーション */
function gradLines(pitch: number, tile: number, densityAt: (t: number) => number): string {
    let rowsSvg = ''
    for (let y = pitch / 2; y < tile; y += pitch) {
        const w = pitch * Math.min(0.9, densityAt(y / tile))
        if (w < 0.08) continue
        rowsSvg += `<path stroke-width="${n2(w)}" d="M0 ${n1(y)}h${tile}"/>`
    }
    return svgDoc(tile, tile, `<g fill="none" stroke="${INK}">${rowsSvg}</g>`)
}

/**
 * 砂目（不規則な細かい粒）。density は紙が埋まる割合の目安。
 * densityAt を渡すと縦方向のグラデーションになる（t は 0=上〜1=下、戻り値は 0〜density）。
 */
function sandTone(
    seed: number,
    tile: number,
    density: number,
    rMin: number,
    rMax: number,
    densityAt?: (t: number) => number
): string {
    const rnd = mkRnd(seed)
    const meanR2 = (rMin * rMin + rMin * rMax + rMax * rMax) / 3
    const cover = (d: number) => -Math.log(1 - Math.min(0.9, d))
    const count = Math.round((cover(density) * tile * tile) / (Math.PI * meanR2))
    const dots: ToneDot[] = []
    for (let i = 0; i < count; i++) {
        const x = rnd() * tile
        const y = rnd() * tile
        const r = rMin + rnd() * (rMax - rMin)
        const keep = rnd()
        if (densityAt && keep > cover(densityAt(y / tile)) / cover(density)) continue
        dots.push({ x, y, r })
    }
    return svgDoc(tile, tile, dotsBody(dots, tile, tile))
}

interface TonePt {
    x: number
    y: number
}

/** 互いに minDist 以上離れた点をばらまく（端をまたいだ距離で測るので継ぎ目が出ない） */
function scatterPoints(rnd: () => number, w: number, h: number, minDist: number, tries?: number): TonePt[] {
    const gw = Math.max(1, Math.floor(w / minDist))
    const gh = Math.max(1, Math.floor(h / minDist))
    const grid: TonePt[][] = Array.from({ length: gw * gh }, () => [])
    const pts: TonePt[] = []
    const total = tries ?? Math.round((30 * w * h) / (minDist * minDist))
    const min2 = minDist * minDist
    for (let t = 0; t < total; t++) {
        const x = rnd() * w
        const y = rnd() * h
        const gx = Math.min(gw - 1, Math.floor((x / w) * gw))
        const gy = Math.min(gh - 1, Math.floor((y / h) * gh))
        let ok = true
        for (let dy = -1; dy <= 1 && ok; dy++) {
            for (let dx = -1; dx <= 1 && ok; dx++) {
                const cell = grid[((gy + dy + gh) % gh) * gw + ((gx + dx + gw) % gw)]
                for (const q of cell) {
                    const ddx = torDist(q.x - x, w)
                    const ddy = torDist(q.y - y, h)
                    if (ddx * ddx + ddy * ddy < min2) {
                        ok = false
                        break
                    }
                }
            }
        }
        if (!ok) continue
        const p = { x, y }
        pts.push(p)
        grid[gy * gw + gx].push(p)
    }
    return pts
}

/** 点描（同じ大きさの点を、ほぼ等間隔で不規則に打ったもの） */
function stipple(seed: number, tile: number, minDist: number, r: number): string {
    const rnd = mkRnd(seed)
    const dots = scatterPoints(rnd, tile, tile, minDist).map((p) => ({ x: p.x, y: p.y, r }))
    return svgDoc(tile, tile, dotsBody(dots, tile, tile))
}

/** カケアミの 1 かたまり（原点中心）。layers 方向の平行線を重ねる */
function hatchPatchPath(rnd: () => number, layers: number, half: number, gap: number, lines: number): string {
    let d = ''
    for (let l = 0; l < layers; l++) {
        const ang = (l * Math.PI) / layers
        const cs = Math.cos(ang)
        const sn = Math.sin(ang)
        for (let k = 0; k < lines; k++) {
            const off = (k - (lines - 1) / 2) * gap
            const a = -half + (rnd() - 0.5) * 1.2
            const b = half + (rnd() - 0.5) * 1.2
            d += `M${n1(a * cs - off * sn)} ${n1(a * sn + off * cs)}L${n1(b * cs - off * sn)} ${n1(b * sn + off * cs)}`
        }
    }
    return d
}

/** カケアミ（短い平行線のかたまりを、向きを変えながら敷き詰める）。layers = 重ねる方向の数 */
function kakeami(seed: number, layers: number): string {
    const T = 120
    const cell = 12
    const rnd = mkRnd(seed)
    const def = `<defs><path id="k" d="${hatchPatchPath(rnd, layers, 5.6, layers >= 3 ? 2.9 : 2.3, layers >= 3 ? 4 : 5)}" fill="none" stroke="${INK}" stroke-width="${layers >= 3 ? 0.45 : 0.6}" stroke-linecap="round"/></defs>`
    let uses = ''
    const nCells = T / cell
    for (let gy = 0; gy < nCells; gy++) {
        for (let gx = 0; gx < nCells; gx++) {
            const x = (gx + 0.5 + (rnd() - 0.5) * 0.45) * cell
            const y = (gy + 0.5 + (rnd() - 0.5) * 0.45) * cell
            const ang = Math.round(rnd() * 180)
            for (const [px, py] of wrapPositions(x, y, 9, T, T)) {
                uses += `<use href="#k" transform="translate(${n1(px)} ${n1(py)}) rotate(${ang})"/>`
            }
        }
    }
    return svgDoc(T, T, def + uses)
}

/** 縄カケ（カケアミのかたまりを、向きを交互に変えながら縄のようにつなげる） */
function nawaKake(seed: number): string {
    const T = 120
    const rnd = mkRnd(seed)
    const def = `<defs><path id="k" d="${hatchPatchPath(rnd, 1, 4.6, 2.1, 5)}" fill="none" stroke="${INK}" stroke-width="0.6" stroke-linecap="round"/></defs>`
    let uses = ''
    const ropes = 8
    const perRope = 12
    for (let r = 0; r < ropes; r++) {
        const y0 = (r + 0.5) * (T / ropes)
        for (let k = 0; k < perRope; k++) {
            const x = (k + 0.5) * (T / perRope)
            const ph = (2 * Math.PI * 2 * x) / T
            const y = y0 + 3.5 * Math.sin(ph)
            const slope = 3.5 * Math.cos(ph) * ((2 * Math.PI * 2) / T)
            const ang = Math.round((Math.atan(slope) * 180) / Math.PI + ((k + r) % 2 ? 90 : 0))
            for (const [px, py] of wrapPositions(x, y, 8, T, T)) {
                uses += `<use href="#k" transform="translate(${n1(px)} ${n1(py)}) rotate(${ang})"/>`
            }
        }
    }
    return svgDoc(T, T, def + uses)
}

/**
 * 万線（平行線のトーン）。density = 線の太さ ÷ 線の間隔。
 * dir: h=横, v=縦, d45=右上がりの斜め, d135=右下がりの斜め, x=斜め格子
 * period は横・縦では線の間隔、斜めでは「横方向に測った間隔」（48 を割り切る数にする）。
 */
function mansen(dir: 'h' | 'v' | 'd45' | 'd135' | 'x', period: number, density: number): string {
    const T = 48
    let d = ''
    let width = period * density
    if (dir === 'h') {
        for (let y = period / 2; y < T; y += period) d += `M0 ${n1(y)}h${T}`
    } else if (dir === 'v') {
        for (let x = period / 2; x < T; x += period) d += `M${n1(x)} 0v${T}`
    } else {
        width = (period / Math.SQRT2) * density
        const e = 3
        if (dir === 'd45' || dir === 'x') {
            for (let c = 0; c <= 2 * T; c += period) d += `M${c + e} ${-e}L${-e} ${c + e}`
        }
        if (dir === 'd135' || dir === 'x') {
            for (let c = -T; c <= T; c += period) d += `M${c - e} ${-e}L${c + T + e} ${T + e}`
        }
    }
    return svgDoc(T, T, `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${n2(width)}"/>`)
}

/** 布目（キャンバス地。縦糸と横糸が交互に見える織り目） */
function canvasWeave(): string {
    const T = 48
    const c = 6
    let d = ''
    for (let j = 0; j < T / c; j++) {
        for (let i = 0; i < T / c; i++) {
            const x = i * c
            const y = j * c
            for (const o of [1, 3, 5]) {
                d += (i + j) % 2 === 0 ? `M${x + 0.6} ${y + o}h${c - 1.2}` : `M${x + o} ${y + 0.6}v${c - 1.2}`
            }
        }
    }
    return svgDoc(T, T, `<path d="${d}" fill="none" stroke="${INK}" stroke-width="0.7" stroke-linecap="round"/>`)
}

/** 麻布（太さと切れ目が不ぞろいな縦糸・横糸） */
function linen(seed: number): string {
    const T = 96
    const rnd = mkRnd(seed)
    let out = ''
    const dash = () => {
        const a = 20 + rnd() * 40
        const b = 1.5 + rnd() * 4
        const d = 1.5 + rnd() * 4
        const c = T - a - b - d
        return `${n1(a)} ${n1(b)} ${n1(c)} ${n1(d)}`
    }
    for (let i = 0; i < T / 2; i++) {
        const p = i * 2 + 1 + (rnd() - 0.5) * 0.7
        const w = 0.3 + rnd() * 0.4
        out += `<path d="M0 ${n1(p)}h${T}" stroke-width="${n2(w)}" stroke-dasharray="${dash()}" stroke-dashoffset="${Math.round(rnd() * T)}"/>`
        const q = i * 2 + 1 + (rnd() - 0.5) * 0.7
        const w2 = 0.3 + rnd() * 0.4
        out += `<path d="M${n1(q)} 0v${T}" stroke-width="${n2(w2)}" stroke-dasharray="${dash()}" stroke-dashoffset="${Math.round(rnd() * T)}"/>`
    }
    return svgDoc(T, T, `<g fill="none" stroke="#2a2a2a">${out}</g>`)
}

/** ニット（V 字の編み目が並ぶ） */
function knit(): string {
    const T = 48
    const cw = 8
    const ch = 6
    let d = ''
    for (let y = -ch; y < T + ch; y += ch) {
        for (let x = 0; x < T; x += cw) {
            d += `M${x + 0.9} ${y}L${x + cw / 2} ${y + ch + 1.5}L${x + cw - 0.9} ${y}`
        }
    }
    return svgDoc(T, T, `<path d="${d}" fill="none" stroke="${INK}" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>`)
}

/** 木目（ゆるく波打つ年輪の線と、節） */
function woodGrain(seed: number): string {
    const T = 192
    const rnd = mkRnd(seed)
    const knots = [
        { x: 40 + rnd() * 30, y: 35 + rnd() * 30 },
        { x: 125 + rnd() * 30, y: 125 + rnd() * 30 }
    ]
    const TAU = Math.PI * 2
    const disp = (x: number, by: number): number => {
        let d =
            3.2 * Math.sin(TAU * (x / T) + 1.3 * Math.sin((TAU * by) / T)) +
            1.6 * Math.sin(TAU * ((2 * x) / T + by / T) + 1)
        for (const k of knots) {
            const dx = torDelta(x - k.x, T)
            const dy = torDelta(by - k.y, T)
            const g = Math.exp(-((dx * dx) / (26 * 26) + (dy * dy) / (11 * 11)))
            d += (dy >= 0 ? 1 : -1) * 8 * g
        }
        return d
    }
    let out = ''
    const step = 6
    for (let i = 0; i < T / step; i++) {
        const by = i * step + 3 + (rnd() - 0.5) * 2.4
        const w = 0.5 + rnd() * 0.6
        const ys: number[] = []
        for (let x = 0; x <= T; x += step) ys.push(by + disp(x, by))
        const offs = [0]
        if (by < 16) offs.push(T)
        if (by > T - 16) offs.push(-T)
        for (const oy of offs) {
            let d = ''
            ys.forEach((y, idx) => {
                d += `${idx === 0 ? 'M' : 'L'}${idx * step} ${n1(y + oy)}`
            })
            out += `<path d="${d}" stroke-width="${n2(w)}"/>`
        }
    }
    for (const k of knots) {
        for (const [rx, ry] of [
            [13, 5.6],
            [8.5, 3.4],
            [4, 1.5]
        ]) {
            out += `<ellipse cx="${n1(k.x)}" cy="${n1(k.y)}" rx="${rx}" ry="${ry}" stroke-width="0.7"/>`
        }
    }
    return svgDoc(T, T, `<g fill="none" stroke="${INK}" stroke-linejoin="round">${out}</g>`)
}

/** レンガ（半分ずつずらして積んだ目地の線）。rough=true で表面にざらつきを足す */
function brickWall(rough: boolean): string {
    const T = 48
    const bw = 24
    const bh = 12
    let d = ''
    for (let r = 0; r <= T / bh; r++) d += `M0 ${r * bh}h${T}`
    for (let r = 0; r < T / bh; r++) {
        for (let x = r % 2 ? bw / 2 : 0; x <= T; x += bw) d += `M${x} ${r * bh}v${bh}`
    }
    let body = `<path d="${d}" fill="none" stroke="${INK}" stroke-width="1.2"/>`
    if (rough) {
        const rnd = mkRnd(4471)
        const dots: ToneDot[] = []
        for (let i = 0; i < 90; i++) dots.push({ x: rnd() * T, y: rnd() * T, r: 0.25 + rnd() * 0.35 })
        body += dotsBody(dots, T, T)
    }
    return svgDoc(T, T, body)
}

/** 多角形を「点 m を通り向き (dx,dy) に垂直な線」で切り、手前側だけ残す */
function clipPoly(poly: [number, number][], mx: number, my: number, dx: number, dy: number): [number, number][] {
    const out: [number, number][] = []
    const side = (p: [number, number]) => (p[0] - mx) * dx + (p[1] - my) * dy
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i]
        const b = poly[(i + 1) % poly.length]
        const sa = side(a)
        const sb = side(b)
        if (sa <= 0) out.push(a)
        if (sa <= 0 !== sb <= 0) {
            const t = sa / (sa - sb)
            out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
        }
    }
    return out
}

/**
 * 不規則な多角形の敷き詰め（石畳・ひび割れ）。gap は隣との間のすき間。
 * 端をまたぐ石は反対側にも描くので継ぎ目が出ない。
 */
function voronoiTone(seed: number, T: number, n: number, gap: number, strokeW: number, speckle: number): string {
    const rnd = mkRnd(seed)
    const cell = T / n
    const sites: TonePt[] = []
    for (let gy = 0; gy < n; gy++) {
        for (let gx = 0; gx < n; gx++) {
            sites.push({ x: (gx + 0.5 + (rnd() - 0.5) * 0.75) * cell, y: (gy + 0.5 + (rnd() - 0.5) * 0.75) * cell })
        }
    }
    let d = ''
    for (const s of sites) {
        const R = cell * 2
        let poly: [number, number][] = [
            [s.x - R, s.y - R],
            [s.x + R, s.y - R],
            [s.x + R, s.y + R],
            [s.x - R, s.y + R]
        ]
        for (const t of sites) {
            for (const ox of [-T, 0, T]) {
                for (const oy of [-T, 0, T]) {
                    if (t === s && ox === 0 && oy === 0) continue
                    const dx = t.x + ox - s.x
                    const dy = t.y + oy - s.y
                    const len = Math.hypot(dx, dy)
                    if (len > cell * 3 || len < 1e-6) continue
                    const back = gap / 2 / len
                    poly = clipPoly(poly, s.x + dx * (0.5 - back), s.y + dy * (0.5 - back), dx, dy)
                }
            }
        }
        if (poly.length < 3) continue
        const minX = Math.min(...poly.map((p) => p[0]))
        const maxX = Math.max(...poly.map((p) => p[0]))
        const minY = Math.min(...poly.map((p) => p[1]))
        const maxY = Math.max(...poly.map((p) => p[1]))
        const oxs = [0]
        const oys = [0]
        if (minX < 1) oxs.push(T)
        if (maxX > T - 1) oxs.push(-T)
        if (minY < 1) oys.push(T)
        if (maxY > T - 1) oys.push(-T)
        for (const ox of oxs) {
            for (const oy of oys) {
                d += poly.map((p, i) => `${i === 0 ? 'M' : 'L'}${n1(p[0] + ox)} ${n1(p[1] + oy)}`).join('') + 'Z'
            }
        }
    }
    let body = `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${strokeW}" stroke-linejoin="round"/>`
    if (speckle > 0) {
        const dots: ToneDot[] = []
        for (let i = 0; i < speckle; i++) dots.push({ x: rnd() * T, y: rnd() * T, r: 0.3 + rnd() * 0.4 })
        body += dotsBody(dots, T, T)
    }
    return svgDoc(T, T, body)
}

/** タイル（角の丸い正方形を目地つきで並べる） */
function squareTiles(): string {
    const T = 48
    const c = 16
    let out = ''
    for (let y = 0; y < T; y += c) {
        for (let x = 0; x < T; x += c) {
            out += `<rect x="${x + 1}" y="${y + 1}" width="${c - 2}" height="${c - 2}" rx="1.5"/>`
        }
    }
    return svgDoc(T, T, `<g fill="none" stroke="${INK}" stroke-width="0.9">${out}</g>`)
}

/** 亀甲（六角形の敷き詰め。内側にもう一つ六角形を入れる） */
function kikko(): string {
    const W = 48
    const H = 42
    const hex = (cx: number, cy: number, k: number) =>
        `M${n1(cx - 8 * k)} ${n1(cy)}L${n1(cx - 4 * k)} ${n1(cy - 7 * k)}L${n1(cx + 4 * k)} ${n1(cy - 7 * k)}L${n1(cx + 8 * k)} ${n1(cy)}L${n1(cx + 4 * k)} ${n1(cy + 7 * k)}L${n1(cx - 4 * k)} ${n1(cy + 7 * k)}Z`
    let d = ''
    for (let j = 0; j <= H / 7; j++) {
        for (let i = 0; i <= W / 12; i++) {
            if ((i + j) % 2 !== 0) continue
            d += hex(i * 12, j * 7, 1) + hex(i * 12, j * 7, 0.5)
        }
    }
    return svgDoc(W, H, `<path d="${d}" fill="none" stroke="${INK}" stroke-width="0.8" stroke-linejoin="round"/>`)
}

/** 太い縞＋細い線のストライプ */
function stripeMix(): string {
    const T = 48
    let out = ''
    for (let x = 0; x < T; x += 12) {
        out += `<rect x="${x + 1}" y="0" width="5" height="${T}" fill="${INK}"/><rect x="${x + 8.6}" y="0" width="0.8" height="${T}" fill="${INK}"/>`
    }
    return svgDoc(T, T, out)
}

/** ギンガムチェック（帯は網点、帯が重なるところはベタ） */
function gingham(): string {
    const T = 48
    const band = 12
    const dots: ToneDot[] = []
    for (let j = 0; j < T / 2; j++) {
        for (let i = 0; i < T / 2; i++) {
            if ((i + j) % 2 !== 0) continue
            const x = i * 2 + 1
            const y = j * 2 + 1
            const inV = x % (band * 2) < band
            const inH = y % (band * 2) < band
            if (inV !== inH) dots.push({ x, y, r: 0.8 })
        }
    }
    let rects = ''
    for (let y = 0; y < T; y += band * 2) {
        for (let x = 0; x < T; x += band * 2) rects += `<rect x="${x}" y="${y}" width="${band}" height="${band}" fill="${INK}"/>`
    }
    return svgDoc(T, T, rects + dotsBody(dots, T, T))
}

/** チェック（太い帯と細い線を重ねた格子。重なりが濃くなる） */
function plaid(): string {
    const T = 48
    let out = ''
    for (const [pos, w, op] of [
        [0, 12, 0.32],
        [18, 1.2, 0.75],
        [22, 1.2, 0.75],
        [32, 5, 0.32]
    ]) {
        out += `<rect x="0" y="${pos}" width="${T}" height="${w}" fill-opacity="${op}"/><rect x="${pos}" y="0" width="${w}" height="${T}" fill-opacity="${op}"/>`
    }
    return svgDoc(T, T, `<g fill="${INK}">${out}</g>`)
}

/** 千鳥格子（濃淡 4 本ずつの糸を綾織りにしたときの模様） */
function houndstooth(): string {
    const u = 3
    const N = 16
    const T = u * N
    const dark = (i: number, j: number): boolean => {
        const weftOnTop = (((i - j) % 4) + 4) % 4 < 2
        return weftOnTop ? j % 8 < 4 : i % 8 < 4
    }
    let out = ''
    for (let j = 0; j < N; j++) {
        let i = 0
        while (i < N) {
            if (!dark(i, j)) {
                i++
                continue
            }
            let k = i
            while (k < N && dark(k, j)) k++
            out += `<rect x="${i * u}" y="${j * u}" width="${(k - i) * u}" height="${u}"/>`
            i = k
        }
    }
    return svgDoc(T, T, `<g fill="${INK}" shape-rendering="crispEdges">${out}</g>`)
}

/** アーガイル（濃淡のひし形＋中心を通る細い線） */
function argyle(): string {
    const T = 48
    const dia = (cx: number, cy: number) => `M${cx} ${cy - 24}L${cx + 12} ${cy}L${cx} ${cy + 24}L${cx - 12} ${cy}Z`
    let darkD = ''
    let lightD = ''
    for (const cx of [0, 24, 48]) for (const cy of [0, 48]) darkD += dia(cx, cy)
    for (const cx of [12, 36]) lightD += dia(cx, 24)
    return svgDoc(
        T,
        T,
        `<path d="${darkD}" fill="${INK}" fill-opacity="0.5"/><path d="${lightD}" fill="${INK}" fill-opacity="0.2"/>` +
            `<path d="M0 0L24 48M24 0L48 48M24 0L0 48M48 0L24 48" fill="none" stroke="${INK}" stroke-width="0.7"/>`
    )
}

/** 市松模様 */
function ichimatsu(): string {
    const T = 48
    const c = 12
    let out = ''
    for (let j = 0; j < T / c; j++) {
        for (let i = 0; i < T / c; i++) {
            if ((i + j) % 2 === 0) out += `<rect x="${i * c}" y="${j * c}" width="${c}" height="${c}"/>`
        }
    }
    return svgDoc(T, T, `<g fill="${INK}" shape-rendering="crispEdges">${out}</g>`)
}

/** 七宝（円を 1/4 ずつ重ねた和柄） */
function shippo(): string {
    const T = 48
    const R = 12
    let out = ''
    for (let j = 0; j <= T / R; j++) {
        for (let i = 0; i <= T / R; i++) {
            if ((i + j) % 2 === 0) out += `<circle cx="${i * R}" cy="${j * R}" r="${R}"/>`
        }
    }
    return svgDoc(T, T, `<g fill="none" stroke="${INK}" stroke-width="0.8">${out}</g>`)
}

/** 青海波（扇形の波を重ねた和柄。下の段に隠れる部分はくり抜いて透明のままにする） */
function seigaiha(): string {
    const T = 48
    const R = 12
    const def =
        `<defs><mask id="m"><rect x="-13" y="-13" width="26" height="26" fill="#fff"/>` +
        `<circle cx="${-R}" cy="${R / 2}" r="${R}" fill="#000"/><circle cx="${R}" cy="${R / 2}" r="${R}" fill="#000"/><circle cx="0" cy="${R}" r="${R}" fill="#000"/></mask>` +
        `<g id="s" mask="url(#m)" fill="none" stroke="${INK}" stroke-width="0.8"><circle r="11.6"/><circle r="8.6"/><circle r="5.6"/><circle r="2.6"/></g></defs>`
    let uses = ''
    for (let j = -1; j <= T / (R / 2) + 2; j++) {
        for (let x = j % 2 ? R : 0; x <= T + R; x += 2 * R) {
            uses += `<use href="#s" transform="translate(${x} ${(j * R) / 2})"/>`
        }
    }
    return svgDoc(T, T, def + uses)
}

/** 三角格子の頂点から、上向き三角形（頂点が上）の 3 点を列挙する */
function triLattice(L: number, h: number, W: number, H: number): [number, number][][] {
    const tris: [number, number][][] = []
    for (let r = -1; r <= H / h + 1; r++) {
        for (let x = (r % 2 ? L / 2 : 0) - L; x <= W + L; x += L) {
            const y = r * h
            tris.push([
                [x, y],
                [x + L, y],
                [x + L / 2, y - h]
            ])
        }
    }
    return tris
}

/** 麻の葉（三角格子＋各三角形の中心から頂点への線） */
function asanoha(): string {
    const L = 24
    const h = 21
    const W = 48
    const H = 42
    const segs = new Set<string>()
    const seg = (a: [number, number], b: [number, number]) => {
        const [p, q] = a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]) ? [a, b] : [b, a]
        segs.add(`M${n1(p[0])} ${n1(p[1])}L${n1(q[0])} ${n1(q[1])}`)
    }
    for (const up of triLattice(L, h, W, H)) {
        // 上向きの三角形と、その下に接する下向きの三角形
        const down: [number, number][] = [up[0], up[1], [up[2][0], up[2][1] + 2 * h]]
        for (const t of [up, down]) {
            const c: [number, number] = [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3]
            for (let i = 0; i < 3; i++) {
                seg(t[i], t[(i + 1) % 3])
                seg(c, t[i])
            }
        }
    }
    return svgDoc(W, H, `<path d="${[...segs].join('')}" fill="none" stroke="${INK}" stroke-width="0.7" stroke-linecap="round"/>`)
}

/** 鱗（うろこ）模様（三角形を互い違いに塗る） */
function uroko(): string {
    const W = 48
    const H = 28
    let d = ''
    for (const t of triLattice(16, 14, W, H)) {
        d += `M${t[0][0]} ${t[0][1]}L${t[1][0]} ${t[1][1]}L${t[2][0]} ${t[2][1]}Z`
    }
    return svgDoc(W, H, `<path d="${d}" fill="${INK}"/>`)
}

type ScatterShape = 'star' | 'heart' | 'flower' | 'sparkle' | 'petal' | 'grass' | 'ripple'

/** ばらまく図形の定義（原点中心・半径およそ 5）。filled=false なら線だけ */
function shapeDef(id: string, kind: ScatterShape, filled: boolean, color = INK): string {
    const style = filled
        ? `fill="${color}"`
        : `fill="none" stroke="${color}" stroke-width="0.8" stroke-linejoin="round" stroke-linecap="round"`
    if (kind === 'star') {
        let d = ''
        for (let i = 0; i < 10; i++) {
            const r = i % 2 === 0 ? 5 : 2.1
            const a = (i * Math.PI) / 5 - Math.PI / 2
            d += `${i === 0 ? 'M' : 'L'}${n2(r * Math.cos(a))} ${n2(r * Math.sin(a))}`
        }
        return `<path id="${id}" d="${d}Z" ${style}/>`
    }
    if (kind === 'heart') {
        return `<path id="${id}" d="M0 4.6C-2.5 2.6 -5 0.6 -5 -1.8C-5 -3.6 -3.7 -4.6 -2.4 -4.6C-1.3 -4.6 -0.5 -4 0 -3C0.5 -4 1.3 -4.6 2.4 -4.6C3.7 -4.6 5 -3.6 5 -1.8C5 0.6 2.5 2.6 0 4.6Z" ${style}/>`
    }
    if (kind === 'flower') {
        let petals = ''
        for (let i = 0; i < 5; i++) petals += `<ellipse cx="0" cy="-3.2" rx="1.7" ry="2.2" transform="rotate(${i * 72})"/>`
        return `<g id="${id}" ${style}>${petals}<circle r="0.8"/></g>`
    }
    if (kind === 'sparkle') {
        return `<path id="${id}" d="M0 -5Q0.5 -0.5 5 0Q0.5 0.5 0 5Q-0.5 0.5 -5 0Q-0.5 -0.5 0 -5Z" ${style}/>`
    }
    if (kind === 'petal') {
        return `<path id="${id}" d="M0 4.5C-3.5 2 -3.5 -2.5 -1.2 -4.5L0 -3.2L1.2 -4.5C3.5 -2.5 3.5 2 0 4.5Z" ${style}/>`
    }
    if (kind === 'grass') {
        return `<path id="${id}" d="M0 2L-2.4 -3.4M0 2L0 -5M0 2L2.6 -3" ${style}/>`
    }
    return `<path id="${id}" d="M-6 0Q-3 -2.4 0 0T6 0" ${style}/>`
}

/** 定義済みの図形 #id を、重ならない程度に離してばらまく */
function scatterUses(
    rnd: () => number,
    tile: number,
    id: string,
    opts: { minDist: number; sMin: number; sMax: number; rot: number; ext?: number }
): string {
    let out = ''
    for (const p of scatterPoints(rnd, tile, tile, opts.minDist)) {
        const t = rnd()
        const s = opts.sMin + t * t * (opts.sMax - opts.sMin)
        const a = Math.round((rnd() - 0.5) * 2 * opts.rot)
        for (const [px, py] of wrapPositions(p.x, p.y, (opts.ext ?? 6.5) * s, tile, tile)) {
            out += `<use href="#${id}" transform="translate(${n1(px)} ${n1(py)}) rotate(${a}) scale(${n2(s)})"/>`
        }
    }
    return out
}

/** 柄もの・効果のばらまきトーン */
function scatterTone(
    seed: number,
    tile: number,
    kind: ScatterShape,
    filled: boolean,
    opts: { minDist: number; sMin: number; sMax: number; rot: number; ext?: number }
): string {
    const rnd = mkRnd(seed)
    return svgDoc(tile, tile, `<defs>${shapeDef('s', kind, filled)}</defs>${scatterUses(rnd, tile, 's', opts)}`)
}

/** きらきら（十字のきらめき＋細かい点）。inverse=true は網点の地に白抜き */
function sparkleTone(seed: number, inverse: boolean): string {
    const T = 144
    const rnd = mkRnd(seed)
    const color = inverse ? '#000' : INK
    const stars = scatterUses(rnd, T, 's', { minDist: inverse ? 24 : 16, sMin: inverse ? 1 : 0.45, sMax: inverse ? 3.4 : 1.9, rot: 0 })
    const dots: ToneDot[] = []
    for (let i = 0; i < 46; i++) dots.push({ x: rnd() * T, y: rnd() * T, r: inverse ? 1 + rnd() * 1.4 : 0.35 + rnd() * 0.6 })
    const shapes = `<defs>${shapeDef('s', 'sparkle', true, color)}</defs>${stars}${dotsBody(dots, T, T, color)}`
    if (!inverse) return svgDoc(T, T, shapes)
    const r = amiRadius(3, 0.5)
    return svgDoc(T, T, withHoles(T, T, dotsBody(latticeDots(3, T, T, () => r), T, T), shapes))
}

/** 光の筋（細長い十字＋短い斜めの筋）。原点中心・縦横の筋の長さ 5 */
function glintDef(id: string, color: string): string {
    const ray = 'M0 -5C0.12 -0.7 0.7 -0.12 5 0C0.7 0.12 0.12 0.7 0 5C-0.12 0.7 -0.7 0.12 -5 0C-0.7 -0.12 -0.12 -0.7 0 -5Z'
    return `<g id="${id}" fill="${color}"><path d="${ray}"/><path d="${ray}" transform="rotate(45) scale(0.45)"/></g>`
}

/**
 * キラキラ（光の玉）。網点の地に、ふわっと白く抜ける光の玉を大小ちらし、大きい玉には十字の光の筋を入れる。
 * 少女漫画でよく使う「輝いている空気」のトーン。density は地の濃さ。
 */
function kiraGlow(seed: number, density: number): string {
    const T = 168
    const a = 3
    const rnd = mkRnd(seed)
    const glows: { x: number; y: number; r: number }[] = []
    for (const p of scatterPoints(rnd, T, T, 42)) {
        const u = rnd()
        glows.push({ x: p.x, y: p.y, r: 8 + u * 13 })
    }
    // 光の玉の中心ほど網点を小さくして白く抜く（外側へなだらかに地の濃さへ戻る）
    const densityAt = (x: number, y: number): number => {
        let k = 1
        for (const g of glows) {
            const d = Math.hypot(torDist(x - g.x, T), torDist(y - g.y, T))
            k = Math.min(k, smoothstep(g.r * 0.2, g.r * 1.25, d))
        }
        return density * k
    }
    const ground = dotsBody(latticeDots(a, T, T, (x, y) => amiRadius(a, densityAt(x, y))), T, T)
    // 光の筋（白抜き）。大きい玉は長い筋、小さい玉は筋なし。地の上にも小さなきらめきを足す
    let holes = `<defs>${glintDef('g', '#000')}</defs>`
    for (const g of glows) {
        if (g.r < 12) continue
        const s = (g.r * 1.9) / 5
        for (const [px, py] of wrapPositions(g.x, g.y, 5 * s, T, T)) {
            holes += `<use href="#g" transform="translate(${n1(px)} ${n1(py)}) scale(${n2(s)})"/>`
        }
    }
    for (const p of scatterPoints(rnd, T, T, 20)) {
        if (glows.some((g) => Math.hypot(torDist(p.x - g.x, T), torDist(p.y - g.y, T)) < g.r * 1.3)) continue
        const s = 0.5 + rnd() * 0.9
        for (const [px, py] of wrapPositions(p.x, p.y, 5 * s, T, T)) {
            holes += `<use href="#g" transform="translate(${n1(px)} ${n1(py)}) scale(${n2(s)})"/>`
        }
    }
    return svgDoc(T, T, withHoles(T, T, ground, holes))
}

/** キラキラ（大小の光）。白地に、大きな光の筋・小さなきらめき・輪・点をちらす。重ねる絵を隠しにくい */
function kiraBurst(seed: number): string {
    const T = 192
    const rnd = mkRnd(seed)
    let out = `<defs>${glintDef('g', INK)}</defs>`
    const big: TonePt[] = scatterPoints(rnd, T, T, 62)
    for (const p of big) {
        const s = 2.6 + rnd() * 2.2
        for (const [px, py] of wrapPositions(p.x, p.y, 5 * s, T, T)) {
            out += `<use href="#g" transform="translate(${n1(px)} ${n1(py)}) scale(${n2(s)})"/>`
        }
    }
    const dots: ToneDot[] = []
    let rings = ''
    for (const p of scatterPoints(rnd, T, T, 17)) {
        if (big.some((b) => Math.hypot(torDist(p.x - b.x, T), torDist(p.y - b.y, T)) < 16)) continue
        const u = rnd()
        if (u < 0.5) {
            const s = 0.5 + rnd() * 1.1
            for (const [px, py] of wrapPositions(p.x, p.y, 5 * s, T, T)) {
                out += `<use href="#g" transform="translate(${n1(px)} ${n1(py)}) scale(${n2(s)})"/>`
            }
        } else if (u < 0.68) {
            const r = 1.6 + rnd() * 2.6
            for (const [px, py] of wrapPositions(p.x, p.y, r + 1, T, T)) rings += `<circle cx="${n1(px)}" cy="${n1(py)}" r="${n1(r)}"/>`
        } else {
            dots.push({ x: p.x, y: p.y, r: 0.4 + rnd() * 0.9 })
        }
    }
    return svgDoc(T, T, `${out}<g fill="none" stroke="${INK}" stroke-width="0.6">${rings}</g>${dotsBody(dots, T, T)}`)
}

/** シャボン玉・泡（大小の輪っか＋ハイライト） */
function bubbles(seed: number): string {
    const T = 144
    const rnd = mkRnd(seed)
    const placed: { x: number; y: number; r: number }[] = []
    for (let t = 0; t < 600; t++) {
        const x = rnd() * T
        const y = rnd() * T
        const u = rnd()
        const r = 2.5 + u * u * 12
        if (placed.every((q) => Math.hypot(torDist(q.x - x, T), torDist(q.y - y, T)) > q.r + r + 1.5)) {
            placed.push({ x, y, r })
        }
    }
    let out = ''
    for (const b of placed) {
        for (const [px, py] of wrapPositions(b.x, b.y, b.r + 1, T, T)) {
            out += `<circle cx="${n1(px)}" cy="${n1(py)}" r="${n1(b.r)}"/>`
            if (b.r > 4.5) {
                const k = b.r * 0.62
                const a1 = (200 * Math.PI) / 180
                const a2 = (250 * Math.PI) / 180
                out += `<path d="M${n1(px + k * Math.cos(a1))} ${n1(py + k * Math.sin(a1))}A${n1(k)} ${n1(k)} 0 0 1 ${n1(px + k * Math.cos(a2))} ${n1(py + k * Math.sin(a2))}"/>`
            }
        }
    }
    return svgDoc(T, T, `<g fill="none" stroke="${INK}" stroke-width="0.8" stroke-linecap="round">${out}</g>`)
}

/** 雪（地の上に白い丸をくり抜く）。night=true は黒地、false は網点の地 */
function snow(seed: number, night: boolean): string {
    const T = 144
    const rnd = mkRnd(seed)
    const holes: ToneDot[] = []
    for (const p of scatterPoints(rnd, T, T, 9)) {
        const u = rnd()
        holes.push({ x: p.x, y: p.y, r: 1.3 + u * u * u * 3.4 })
    }
    const r = amiRadius(3, 0.4)
    const ground = night ? solidRect(T, T) : dotsBody(latticeDots(3, T, T, () => r), T, T)
    return svgDoc(T, T, withHoles(T, T, ground, dotsBody(holes, T, T, '#000')))
}

/** 星空（黒地に大小の星をくり抜く） */
function starrySky(seed: number): string {
    const T = 192
    const rnd = mkRnd(seed)
    const holes: ToneDot[] = []
    for (let i = 0; i < 300; i++) {
        const u = rnd()
        holes.push({ x: rnd() * T, y: rnd() * T, r: 0.3 + u * u * u * 1.1 })
    }
    const stars = scatterUses(rnd, T, 's', { minDist: 52, sMin: 0.7, sMax: 1.6, rot: 0 })
    return svgDoc(
        T,
        T,
        withHoles(T, T, solidRect(T, T), `<defs>${shapeDef('s', 'sparkle', true, '#000')}</defs>${dotsBody(holes, T, T, '#000')}${stars}`)
    )
}

/** 継ぎ目なくつながる、なだらかなムラ（0〜1）。もや・雲の濃淡に使う */
function periodicNoise(seed: number, T: number, maxK: number): (x: number, y: number) => number {
    const rnd = mkRnd(seed)
    const waves: { kx: number; ky: number; amp: number; ph: number }[] = []
    for (let kx = -maxK; kx <= maxK; kx++) {
        for (let ky = 0; ky <= maxK; ky++) {
            if (ky === 0 && kx <= 0) continue
            const k2 = kx * kx + ky * ky
            if (k2 > maxK * maxK) continue
            waves.push({ kx, ky, amp: (0.4 + rnd() * 0.6) / Math.pow(k2, 0.8), ph: rnd() * Math.PI * 2 })
        }
    }
    const raw = (x: number, y: number) => {
        let v = 0
        for (const w of waves) v += w.amp * Math.cos(((w.kx * x + w.ky * y) * Math.PI * 2) / T + w.ph)
        return v
    }
    let lo = Infinity
    let hi = -Infinity
    for (let j = 0; j < 24; j++) {
        for (let i = 0; i < 24; i++) {
            const v = raw((i * T) / 24, (j * T) / 24)
            lo = Math.min(lo, v)
            hi = Math.max(hi, v)
        }
    }
    return (x, y) => Math.max(0, Math.min(1, (raw(x, y) - lo) / (hi - lo)))
}

function smoothstep(e0: number, e1: number, v: number): number {
    const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)
}

/** もや（網点の大きさがなだらかに変わる） */
function hazeTone(seed: number): string {
    const T = 192
    const f = periodicNoise(seed, T, 3)
    return fieldTone(3, T, (x, y) => 0.03 + 0.55 * Math.pow(f(x, y), 1.4))
}

/** 雲（網点の空に白い雲を抜く） */
function cloudTone(seed: number): string {
    const T = 192
    const f = periodicNoise(seed, T, 4)
    return fieldTone(3, T, (x, y) => 0.36 * (1 - smoothstep(0.42, 0.62, f(x, y))))
}

/** 木漏れ日（網点の影の中に、ぼんやりした光の丸が落ちる） */
function komorebi(seed: number): string {
    const T = 192
    const rnd = mkRnd(seed)
    const blobs: { x: number; y: number; r: number }[] = []
    for (let i = 0; i < 26; i++) blobs.push({ x: rnd() * T, y: rnd() * T, r: 7 + rnd() * 15 })
    return fieldTone(3, T, (x, y) => {
        let light = 0
        for (const b of blobs) {
            const d = Math.hypot(torDist(b.x - x, T), torDist(b.y - y, T))
            light = Math.max(light, 1 - smoothstep(b.r * 0.55, b.r, d))
        }
        return 0.42 * (1 - light)
    })
}

/** 玉ボケ（網点の地に、重なると明るくなる丸い光） */
function bokeh(seed: number): string {
    const T = 192
    const rnd = mkRnd(seed)
    const circles: { x: number; y: number; r: number }[] = []
    for (let i = 0; i < 13; i++) circles.push({ x: rnd() * T, y: rnd() * T, r: 11 + rnd() * 17 })
    return fieldTone(3, T, (x, y) => {
        let n = 0
        for (const c of circles) {
            if (Math.hypot(torDist(c.x - x, T), torDist(c.y - y, T)) < c.r) n++
        }
        return Math.max(0.04, 0.5 - 0.2 * n)
    })
}

/** 稲妻（上下につながるギザギザの線＋枝）。night=true は黒地に白抜き */
function lightning(seed: number, night: boolean): string {
    const T = 192
    const rnd = mkRnd(seed)
    const color = night ? '#000' : INK
    let out = ''
    const draw = (pts: [number, number][], w: number, wrapY: boolean) => {
        for (const ox of [-T, 0, T]) {
            for (const oy of wrapY ? [-T, 0, T] : [0]) {
                out += `<path d="${pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${n1(p[0] + ox)} ${n1(p[1] + oy)}`).join('')}" stroke-width="${w}"/>`
            }
        }
    }
    const segs = 16
    const cum: number[] = [0]
    for (let i = 1; i <= segs; i++) cum.push(cum[i - 1] + (rnd() - 0.5) * 40)
    const x0 = 70 + rnd() * 50
    const main: [number, number][] = cum.map((c, i) => [x0 + c - (i / segs) * cum[segs], (i * T) / segs])
    draw(main, 2.6, true)
    for (const start of [3, 7, 11]) {
        const dir = rnd() > 0.5 ? 1 : -1
        let [bx, by] = main[start]
        const pts: [number, number][] = [[bx, by]]
        const len = 4 + Math.floor(rnd() * 3)
        for (let i = 0; i < len; i++) {
            bx += dir * (5 + rnd() * 16)
            by += 7 + rnd() * 9
            pts.push([bx, by])
        }
        draw(pts.slice(0, Math.ceil(pts.length / 2) + 1), 1.5, false)
        draw(pts.slice(Math.ceil(pts.length / 2)), 0.9, false)
    }
    const bolts = `<g fill="none" stroke="${color}" stroke-linejoin="miter" stroke-linecap="round">${out}</g>`
    return svgDoc(T, T, night ? withHoles(T, T, solidRect(T, T), bolts) : bolts)
}

/** スピード線（太さ・間隔が不ぞろいな平行線）。vertical=true で縦 */
function speedLines(seed: number, vertical: boolean): string {
    const T = 96
    const rnd = mkRnd(seed)
    let out = ''
    for (let i = 0; i < 34; i++) {
        const p = rnd() * T
        const u = rnd()
        const w = 0.3 + u * u * 1.6
        const ps = [p]
        if (p - w < 0) ps.push(p + T)
        if (p + w > T) ps.push(p - T)
        for (const q of ps) {
            out += `<path d="${vertical ? `M${n1(q)} 0v${T}` : `M0 ${n1(q)}h${T}`}" stroke-width="${n2(w)}"/>`
        }
    }
    return svgDoc(T, T, `<g fill="none" stroke="${INK}">${out}</g>`)
}

/** 雨（斜めの短い線をばらまく） */
function rain(seed: number): string {
    const T = 96
    const rnd = mkRnd(seed)
    const ang = (72 * Math.PI) / 180
    const cs = Math.cos(ang)
    const sn = Math.sin(ang)
    let d = ''
    for (const p of scatterPoints(rnd, T, T, 7)) {
        const half = 3 + rnd() * 7
        for (const [px, py] of wrapPositions(p.x, p.y, half, T, T)) {
            d += `M${n1(px + cs * half)} ${n1(py - sn * half)}L${n1(px - cs * half)} ${n1(py + sn * half)}`
        }
    }
    return svgDoc(T, T, `<path d="${d}" fill="none" stroke="${INK}" stroke-width="0.6" stroke-linecap="round"/>`)
}

/** 砂利（小さな丸石の輪郭をばらまく） */
function gravel(seed: number): string {
    const T = 96
    const rnd = mkRnd(seed)
    let out = ''
    for (const p of scatterPoints(rnd, T, T, 8.5)) {
        const rx = 2 + rnd() * 2.2
        const ry = rx * (0.55 + rnd() * 0.35)
        const a = Math.round(rnd() * 180)
        for (const [px, py] of wrapPositions(p.x, p.y, rx + 1, T, T)) {
            out += `<ellipse rx="${n1(rx)}" ry="${n1(ry)}" transform="translate(${n1(px)} ${n1(py)}) rotate(${a})"/>`
        }
    }
    return svgDoc(T, T, `<g fill="none" stroke="${INK}" stroke-width="0.7">${out}</g>`)
}

/** 全内蔵トーン（昔からある分＋一般の漫画でよく使う追加分） */
export const SCREEN_TONE_CATALOG: ScreenToneEntry[] = []

function add(id: string, name: string, svg: string) {
    SCREEN_TONE_CATALOG.push({ id, name, dataUrl: toDataUrl(svg) })
}

// 少女漫画向け・ランダム点描（一覧の先頭に並べる）
add('st-shoujo-sprinkle-pink', '♡ ランダム点描（ピンク）', shoujoStipple(90210, { count: 72, palette: 0, rMin: 0.2, rMax: 1.65, softLayer: true }))
add('st-shoujo-sprinkle-lav', '♡ ランダム点描（ラベンダー）', shoujoStipple(48116, { count: 70, palette: 1, rMin: 0.22, rMax: 1.55, softLayer: true }))
add('st-shoujo-sprinkle-mix', '♡ ランダム点描（ミックス）', shoujoStipple(7734, { count: 88, palette: 2, rMin: 0.18, rMax: 1.75, softLayer: true }))
add('st-shoujo-sprinkle-light', '♡ ランダム点描（淡い）', shoujoStipple(22001, { count: 48, palette: 2, rMin: 0.25, rMax: 1.2, softLayer: true }))
add('st-shoujo-sparkle', '♡ きらめき粒', shoujoSparkleField(55621))
add('st-shoujo-organic', '♡ ふわ塊点描', shoujoOrganicClusters(33445))
add('st-shoujo-dense', '♡ しっとり密点描', shoujoStipple(66102, { count: 118, palette: 2, rMin: 0.15, rMax: 1.05, softLayer: true }))

// ドット系（整列グリッド）
;[3, 4, 5, 6, 7, 8, 9, 10, 12, 14].forEach((step, i) => {
    const r = Math.min(1.4, step * 0.11)
    add(`st-dot-${i + 1}`, `ドット（密〜粗 ${i + 1}）`, dotsGrid(step, r))
})
add('st-dot-light', 'ドット（薄）', dotsGrid(8, 0.55, '#9ca3af'))
add('st-dot-heavy', 'ドット（濃）', dotsGrid(5, 1.35, '#0a0a0a'))

// 平行線
;[2, 3, 4, 5, 6, 8].forEach((sp, i) => {
    add(`st-line-h-${i + 1}`, `横線 ${i + 1}`, lineH(sp, 0.7))
})
;[2, 3, 4, 5, 6, 8].forEach((sp, i) => {
    add(`st-line-v-${i + 1}`, `縦線 ${i + 1}`, lineV(sp, 0.7))
})

// 格子
;[4, 6, 8, 10, 12].forEach((sp, i) => {
    add(`st-grid-${i + 1}`, `方眼 ${i + 1}`, crossGrid(sp, 0.65))
})

// 斜線
add('st-diag-45', '斜線 45°', diagonalLines(45, 4, 0.65))
add('st-diag-45-wide', '斜線 45°（広）', diagonalLines(45, 7, 0.8))
add('st-diag-135', '斜線 135°', diagonalLines(-45, 4, 0.65))
add('st-grid-fine', '細方眼', crossGrid(6, 0.5))

// ノイズ・砂目
;[1, 2, 3].forEach((n) => {
    add(`st-noise-${n}`, `砂目ノイズ ${n}`, noiseDots(55 + n * 25, 1000 + n * 333))
})

// 波・装飾
add('st-wave-1', '波線 1', waveH(2.2, 7, 0.55))
add('st-wave-2', '波線 2', waveH(3.5, 10, 0.7))
add('st-brick', 'レンガ枠', brick(12, 8, 0.55))
add('st-zigzag', 'ジグザグ', zigzag(5, 0.55))
add('st-rings', '同心円', concentricRings(4))

// 追加バリエーション（濃淡）
add('st-dot-gray', 'ドット灰', dotsGrid(6, 1, '#6b7280'))
add('st-line-h-soft', '横線（淡）', lineH(4, 0.45, '#9ca3af'))
add('st-screentone-50', '50% 網点風', dotsGrid(3.2, 0.85, '#404040'))

// ─────────────────────────────────────────────────────────────────────────────
// ここから下は、一般の漫画でよく使うトーンの追加分（上の並び・id は変えない）
// ─────────────────────────────────────────────────────────────────────────────

// 網点（45°）。線数は「60線 = 点の間隔 約4.2px」を基準にした相対的な目安。
// 細かく／粗く見せたいときは、貼ったあとに拡大率で調整する。
const AMI_LINES: { lines: number; a: number; tile: number }[] = [
    { lines: 30, a: 6, tile: 48 },
    { lines: 40, a: 4.5, tile: 45 },
    { lines: 50, a: 3.5, tile: 49 },
    { lines: 60, a: 3, tile: 48 },
    { lines: 70, a: 2.5, tile: 50 }
]
AMI_LINES.forEach(({ lines, a, tile }) => {
    const percents = lines === 60 ? [5, 10, 20, 30, 40, 50, 60, 70, 80] : [10, 20, 30, 40, 50]
    percents.forEach((pc) => {
        add(`st-ami-${lines}-${pc}`, `網点 ${pc}%（${lines}線）`, amiten(a, tile, pc / 100))
    })
})

// グラデーション（縦に濃さが変わる。1 枚が 480px 前後で、帯以外は上下の端で切り替わる）
add('st-grad-ami-60-down', '網点グラデ（60線・上が濃い）', gradAmiten(3, 480, (t) => 0.7 * (1 - t)))
add('st-grad-ami-60-up', '網点グラデ（60線・下が濃い）', gradAmiten(3, 480, (t) => 0.7 * t))
add('st-grad-ami-40-down', '網点グラデ（40線・上が濃い）', gradAmiten(4.5, 486, (t) => 0.7 * (1 - t)))
add('st-grad-ami-40-up', '網点グラデ（40線・下が濃い）', gradAmiten(4.5, 486, (t) => 0.7 * t))
add('st-grad-ami-60-band', '網点グラデ（60線・帯）', gradAmiten(3, 480, (t) => 0.6 * (0.5 - 0.5 * Math.cos(t * Math.PI * 2))))
add('st-grad-line-down', '万線グラデ（上が濃い）', gradLines(4, 480, (t) => 0.85 * (1 - t)))
add('st-grad-line-up', '万線グラデ（下が濃い）', gradLines(4, 480, (t) => 0.85 * t))
add('st-grad-sand-down', '砂目グラデ（上が濃い）', sandTone(8101, 192, 0.42, 0.9, 1.4, (t) => 0.42 * (1 - t)))
add('st-grad-sand-up', '砂目グラデ（下が濃い）', sandTone(8102, 192, 0.42, 0.9, 1.4, (t) => 0.42 * t))

// 砂目（サンドトーン）
;[10, 20, 30, 40, 50].forEach((pc, i) => {
    const big = pc >= 40
    add(`st-sand-${pc}`, `砂目 ${pc}%`, sandTone(5200 + i * 77, 80, pc / 100, big ? 0.6 : 0.45, big ? 1.05 : 0.9))
})
add('st-sand-coarse-20', '砂目・粗 20%', sandTone(5711, 96, 0.2, 0.8, 1.7))
add('st-sand-coarse-40', '砂目・粗 40%', sandTone(5712, 96, 0.4, 0.8, 1.7))

// 点描
add('st-stipple-1', '点描（薄）', stipple(6101, 96, 6.5, 0.7))
add('st-stipple-2', '点描（中）', stipple(6102, 96, 4.6, 0.7))
add('st-stipple-3', '点描（濃）', stipple(6103, 96, 3.3, 0.7))

// カケアミ・縄カケ
;[1, 2, 3, 4].forEach((layers) => {
    add(`st-kake-${layers}`, `カケアミ ${layers}重`, kakeami(7000 + layers * 131, layers))
})
add('st-nawakake', '縄カケ', nawaKake(7801))

// 万線
;[10, 30, 50].forEach((pc) => add(`st-mansen-h-${pc}`, `万線 ${pc}%（横）`, mansen('h', 4, pc / 100)))
;[10, 30, 50].forEach((pc) => add(`st-mansen-v-${pc}`, `万線 ${pc}%（縦）`, mansen('v', 4, pc / 100)))
;[10, 20, 30, 50].forEach((pc) => add(`st-mansen-d45-${pc}`, `万線 ${pc}%（斜め）`, mansen('d45', 6, pc / 100)))
;[20, 30].forEach((pc) => add(`st-mansen-d135-${pc}`, `万線 ${pc}%（逆斜め）`, mansen('d135', 6, pc / 100)))
;[10, 20].forEach((pc) => add(`st-mansen-x-${pc}`, `斜め格子 ${pc}%`, mansen('x', 6, pc / 100)))

// 素材・質感
add('st-tex-canvas', '布目（キャンバス）', canvasWeave())
add('st-tex-linen', '麻布', linen(8301))
add('st-tex-knit', 'ニット', knit())
add('st-tex-wood', '木目', woodGrain(8402))
add('st-tex-brick', 'レンガ', brickWall(false))
add('st-tex-brick-rough', 'レンガ（ざらざら）', brickWall(true))
add('st-tex-stone', '石畳', voronoiTone(8511, 144, 6, 3.2, 1, 60))
add('st-tex-crack', 'ひび割れ', voronoiTone(8522, 144, 5, 0, 0.7, 0))
add('st-tex-tile', 'タイル', squareTiles())
add('st-tex-gravel', '砂利', gravel(8533))
add('st-tex-grass', '芝', scatterTone(8544, 96, 'grass', false, { minDist: 9, sMin: 0.7, sMax: 1.2, rot: 14 }))

// 柄もの
add('st-pat-polka-s', '水玉（小）', svgDoc(48, 48, dotsBody(latticeDots(8, 48, 48, () => 2.6), 48, 48)))
add('st-pat-polka-l', '水玉（大）', svgDoc(48, 48, dotsBody(latticeDots(12, 48, 48, () => 5), 48, 48)))
add(
    'st-pat-polka-inv',
    '水玉（白抜き）',
    svgDoc(48, 48, withHoles(48, 48, solidRect(48, 48), dotsBody(latticeDots(12, 48, 48, () => 4.5), 48, 48, '#000')))
)
add('st-pat-stripe', 'ストライプ（太）', mansen('v', 12, 0.5))
add('st-pat-border', 'ボーダー（太）', mansen('h', 12, 0.5))
add('st-pat-stripe-mix', 'ストライプ（太細）', stripeMix())
add('st-pat-gingham', 'ギンガムチェック', gingham())
add('st-pat-check', 'チェック', plaid())
add('st-pat-houndstooth', '千鳥格子', houndstooth())
add('st-pat-argyle', 'アーガイル', argyle())
add('st-pat-flower', '小花柄', scatterTone(9101, 96, 'flower', true, { minDist: 15, sMin: 0.8, sMax: 1.3, rot: 180 }))
add('st-pat-flower-line', '小花柄（線）', scatterTone(9102, 96, 'flower', false, { minDist: 16, sMin: 0.9, sMax: 1.4, rot: 180 }))
add('st-pat-star', '星柄', scatterTone(9201, 96, 'star', true, { minDist: 14, sMin: 0.5, sMax: 1.3, rot: 36 }))
add('st-pat-star-line', '星柄（線）', scatterTone(9202, 96, 'star', false, { minDist: 16, sMin: 0.8, sMax: 1.4, rot: 36 }))
add('st-pat-heart', 'ハート柄', scatterTone(9301, 96, 'heart', true, { minDist: 14, sMin: 0.6, sMax: 1.2, rot: 25 }))
add('st-pat-heart-line', 'ハート柄（線）', scatterTone(9302, 96, 'heart', false, { minDist: 16, sMin: 0.8, sMax: 1.3, rot: 25 }))
add('st-pat-ichimatsu', '市松', ichimatsu())
add('st-pat-shippo', '七宝', shippo())
add('st-pat-seigaiha', '青海波', seigaiha())
add('st-pat-asanoha', '麻の葉', asanoha())
add('st-pat-kikko', '亀甲', kikko())
add('st-pat-uroko', '鱗（うろこ）', uroko())

// 効果
add('st-fx-sparkle', 'きらきら', sparkleTone(9501, false))
add('st-fx-sparkle-inv', 'きらきら（白抜き）', sparkleTone(9502, true))
add('st-fx-bubble', 'シャボン玉・泡', bubbles(9511))
add('st-fx-snow', '雪', snow(9521, false))
add('st-fx-snow-night', '雪（黒地）', snow(9522, true))
add('st-fx-starry', '星空', starrySky(9531))
add('st-fx-haze', 'もや', hazeTone(9541))
add('st-fx-cloud', '雲', cloudTone(9551))
add('st-fx-komorebi', '木漏れ日', komorebi(9561))
add('st-fx-bokeh', '玉ボケ', bokeh(9571))
add('st-fx-lightning', '稲妻', lightning(9581, false))
add('st-fx-lightning-night', '稲妻（黒地）', lightning(9582, true))
add('st-fx-speed-h', 'スピード線（横）', speedLines(9591, false))
add('st-fx-speed-v', 'スピード線（縦）', speedLines(9592, true))
add('st-fx-rain', '雨', rain(9601))
add('st-fx-petal', '花びら', scatterTone(9611, 96, 'petal', false, { minDist: 15, sMin: 0.7, sMax: 1.4, rot: 180 }))
add('st-fx-water', '水面', scatterTone(9621, 96, 'ripple', false, { minDist: 12, sMin: 0.6, sMax: 1.4, rot: 0 }))
add('st-fx-kira-glow', 'キラキラ（光の玉）', kiraGlow(9701, 0.3))
add('st-fx-kira-glow-deep', 'キラキラ（光の玉・濃いめ）', kiraGlow(9702, 0.5))
add('st-fx-kira-burst', 'キラキラ（大小の光）', kiraBurst(9703))

const catalogById = new Map(SCREEN_TONE_CATALOG.map((e) => [e.id, e]))

export function getScreenToneDataUrl(id: string): string | undefined {
    return catalogById.get(id)?.dataUrl
}

export function isBuiltinBackgroundPath(path: string | undefined): boolean {
    return !!path && path.startsWith('builtin://')
}

export function isCustomTonePath(path: string | undefined): boolean {
    return !!path && path.startsWith('custom-tone://')
}

export function getCustomToneId(path: string): string {
    return path.slice('custom-tone://'.length)
}

export function parseBuiltinToneId(path: string): string | null {
    if (!path.startsWith('builtin://')) return null
    return path.slice('builtin://'.length) || null
}
