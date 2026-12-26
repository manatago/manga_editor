import React from 'react'
import { Group, Circle, Path } from 'react-konva'
import { Panel } from '../../store/useMangaStore'
import Konva from 'konva'
import { hashStringSeed } from '../../utils/seededRandom'
import { getPanelPoints } from '../utils/drawPaths'
import { ALL_EDGES, protrudeInset, protrudeRegions } from '../../utils/ora/protrudeClip'

/** 白い光の縁取りの色 */
const EDGE = 'rgba(20,20,20,0.85)'

/** 光の筋（細長い十字）。原点中心・筋の長さ 5 */
const RAY = 'M0 -5C0.12 -0.7 0.7 -0.12 5 0C0.7 0.12 0.12 0.7 0 5C-0.12 0.7 -0.7 0.12 -5 0C-0.7 -0.12 -0.12 -0.7 0 -5Z'

/**
 * キラキラ エフェクト。十字の光を大小ちらし、細かい粒を添える。
 * 白（細い縁取りつき。トーンや絵の上で映える）と黒（白い地で映える）を選べる。
 * panel.id と sparkleSeed から決まった配置を作るので、再描画してもちらつかない。
 */
export const SparkleEffect: React.FC<{ panel: Panel; points: number[]; outside?: boolean }> = ({ panel, points, outside }) => {
    if (!panel.hasSparkleEffect) return null
    if (!points || points.length < 6) return null

    const width = panel.width || 1
    const height = panel.height || 1
    const opacity = panel.sparkleOpacity ?? 1
    const count = Math.min(Math.max(3, panel.sparkleCount ?? 24), 200)
    const sizeMul = panel.sparkleSize ?? 1
    const black = panel.sparkleColor === 'black'
    const base = Math.min(width, height)
    // 「コマの外へはみ出す」のときは、コマのまわりまで広げた範囲に散らす（数も広さに合わせて増やし、密度を保つ）。
    // コマの中（PanelItem）と外（SparkleProtrude）で同じ配置になるよう、どちらもこの広げた範囲で作る
    const margin = panel.sparkleProtrude ? base * 0.2 : 0
    const areaW = width + margin * 2
    const areaH = height + margin * 2
    const total = Math.min(400, Math.round((count * areaW * areaH) / (width * height)))
    const seed = hashStringSeed(panel.id) + (panel.sparkleSeed ?? 0) * 977
    // 番号ごとにばらけた 0〜1 を返す（続き番号でも位置がかたよらないよう、ビットをかき混ぜる）
    const rnd = (n: number): number => {
        let t = (Math.imul(n | 0, 0x9e3779b1) + 0x6d2b79f5) >>> 0
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }

    const fill = black ? '#111111' : '#ffffff'
    const shapes: React.ReactNode[] = []
    // 大きい光は少なめ（6 個に 1 個）。残りは小さなきらめき
    for (let i = 0; i < total; i++) {
        const x = rnd(seed + i) * areaW - margin
        const y = rnd(seed + i + 1000) * areaH - margin
        const big = i % 6 === 0
        const t = rnd(seed + i + 2000)
        const r = base * sizeMul * (big ? 0.07 + t * 0.07 : 0.015 + t * t * 0.035)
        if (isNaN(x) || isNaN(y) || isNaN(r) || r <= 0) continue
        const s = r / 5
        shapes.push(
            <Group key={`g${i}`} x={x} y={y} listening={false}>
                {/* 白のときは、まわりにふわっと白い光をにじませる */}
                {!black && (
                    <Circle
                        radius={r * 0.75}
                        fillRadialGradientStartPoint={{ x: 0, y: 0 }}
                        fillRadialGradientEndPoint={{ x: 0, y: 0 }}
                        fillRadialGradientStartRadius={0}
                        fillRadialGradientEndRadius={r * 0.75}
                        fillRadialGradientColorStops={[0, 'rgba(255,255,255,0.95)', 0.45, 'rgba(255,255,255,0.55)', 1, 'rgba(255,255,255,0)']}
                    />
                )}
                {/* 先に縁取りだけを全部描き、その上に塗りを重ねる（斜めの筋の縁取りが本体の上を横切らないように） */}
                {!black && <Path data={RAY} scaleX={s} scaleY={s} stroke={EDGE} strokeWidth={1.6} strokeScaleEnabled={false} lineJoin="round" />}
                {!black && big && <Path data={RAY} scaleX={s * 0.45} scaleY={s * 0.45} rotation={45} stroke={EDGE} strokeWidth={1.6} strokeScaleEnabled={false} lineJoin="round" />}
                <Path data={RAY} scaleX={s} scaleY={s} fill={fill} />
                {/* 大きい光には、短い斜めの筋を足す */}
                {big && <Path data={RAY} scaleX={s * 0.45} scaleY={s * 0.45} rotation={45} fill={fill} />}
            </Group>
        )
    }
    // 細かい粒
    const dots = Math.round(total * 0.8)
    for (let i = 0; i < dots; i++) {
        const x = rnd(seed + i + 3000) * areaW - margin
        const y = rnd(seed + i + 4000) * areaH - margin
        const r = Math.max(0.8, base * sizeMul * (0.003 + rnd(seed + i + 5000) * 0.006))
        if (isNaN(x) || isNaN(y)) continue
        shapes.push(
            <Circle key={`d${i}`} x={x} y={y} radius={r} fill={fill} stroke={black ? undefined : 'rgba(20,20,20,0.8)'} strokeWidth={black ? 0 : 0.6} listening={false} />
        )
    }

    return (
        <Group
            opacity={opacity}
            clipFunc={(ctx: Konva.Context) => {
                ctx.beginPath()
                const poly = (p: number[]) => {
                    ctx.moveTo(p[0], p[1])
                    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1])
                    ctx.closePath()
                }
                if (!outside) return poly(points)
                // コマの外側だけ。枠線の少し内側から始めて、枠線の上にも光が重なるようにする
                const edges = panel.imageProtrude ? (panel.protrudeEdges ?? ALL_EDGES) : ALL_EDGES
                for (const r of protrudeRegions(points, edges, protrudeInset(panel.strokeWidth))) poly(r)
            }}
            listening={false}
        >
            {shapes}
        </Group>
    )
}

/**
 * コマの外へはみ出したキラキラ。コマの中の分は PanelItem が描き、こちらは枠線の外（と枠線の上）の分を描く。
 * Canvas 側で、「エフェクトを人物の背面に」なら はみ出し人物の下、そうでなければ上に置く。
 */
export const SparkleProtrude: React.FC<{ panel: Panel }> = ({ panel }) => {
    if (!panel.hasSparkleEffect || !panel.sparkleProtrude) return null
    return (
        <Group
            x={panel.x + panel.width / 2}
            y={panel.y + panel.height / 2}
            offsetX={panel.width / 2}
            offsetY={panel.height / 2}
            rotation={panel.rotation ?? 0}
            listening={false}
        >
            <SparkleEffect panel={panel} points={getPanelPoints(panel)} outside />
        </Group>
    )
}
