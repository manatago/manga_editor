import React, { useEffect, useMemo, useRef } from 'react'
import Konva from 'konva'
import { Group, Image as KonvaImage } from 'react-konva'
import useImage from 'use-image'
import type { Panel } from '../store/types'
import { getPanelPoints } from './utils/drawPaths'
import { ALL_EDGES, boundsOf, clockwise, imageQuad, protrudeInset, protrudeRegions } from '../utils/ora/protrudeClip'
import { PanelForegroundToneLayer } from './PanelForegroundToneLayer'

/**
 * コマ枠からはみ出させた人物画像。
 *
 * 通常のコマ画像はパネル形状の Line に fillPattern として敷かれ、コマ形状でクリップされる。
 * こちらはクリップされないレイヤー（コマ枠の上）へ、同じ変換で画像を「素の Konva.Image」として
 * 描き直す。Konva の fillPattern 変換は translate(x,y)∘rotate∘scale∘translate(-offset) で、
 * Konva.Image ノードの変換と同一構造なので、下記の指定でクリップ版とピクセル一致する。
 *
 * 枠内の背景は「元画像(imagePath)をコマ形状でクリップした下地」（PanelItem の content パス）が
 * 担保する。こちらは切り抜き(protrudeImagePath, 背景透過)を、コマ枠線の上に一切クリップせず重ねる。
 * これにより人物が枠線を突き破って前面に出る（はみ出し演出）。両者は同一ソース・同一変換なので、
 * 枠内では人物部分が下地とピタリ重なり、切り抜きの透明部からは下地の背景がそのまま見える。
 *
 * ・コマ内の背景は下地が出す＝背景がコマ範囲内で復活・非破壊・コマ変形に連動
 * ・ワンド補正でコマ内側の切り抜きを消しても、下地が出るので結果に影響しない
 * ・人物は枠線の手前（枠の上）に描かれる＝枠を突き破ったように見える
 * 切り抜き未生成の間は imagePath で代用する。
 */
/** 自動切り分けで作った人物の切り抜きを使うコマか（.ora のコマは従来どおりの経路） */
export const isMatteOn = (panel: Panel): boolean => !!panel.imageMatte && !!panel.protrudeImagePath && !!panel.imagePath

/**
 * 人物の切り抜きを、コマの主画像と同じ位置・同じ見た目（グレー・明るさ・コントラスト・彩度・ぼかし）で描く画像ノード。
 * 置き場所（コマの中／枠の外）とクリップは呼ぶ側が決める。
 */
const PersonImage: React.FC<{ panel: Panel; projectPath: string | null }> = ({ panel, projectPath }) => {
    // 漫画化 ON のときは人物漫画版を優先。なければ切り抜き、それも無ければ元画像で代用
    const useManga = !!panel.isManga && !!panel.mangaProtrudePath
    const sourcePath = useManga ? panel.mangaProtrudePath! : panel.protrudeImagePath || panel.imagePath
    const imageUrl = useMemo(() => {
        if (!sourcePath) return ''
        // 焼き直しは同じファイル名に上書きするため、URL にスタンプを足してキャッシュを破棄させる
        const bust = useManga && panel.mangaStamp ? `?v=${panel.mangaStamp}` : ''
        if (window.electron?.resolveAssetPath && projectPath) {
            return window.electron.pathToUrl(window.electron.resolveAssetPath(projectPath, sourcePath)) + bust
        }
        return (window.electron ? window.electron.pathToUrl(sourcePath) : sourcePath) + bust
    }, [sourcePath, projectPath, useManga, panel.mangaStamp])

    const [image] = useImage(imageUrl)
    const imgRef = useRef<Konva.Image>(null)

    // コマ本体（PanelItem の主画像）と同じ調整をかける。背景用のぼかし（protrudeBgBlur）は人物にはかけない
    const blur = panel.blurRadius ?? 0
    // 「仕上げをそろえる」の絵には明るさ・コントラストを重ねない（黒ベタが灰色になるため。PanelItem と同じ）
    const finishOn = useManga && panel.mangaLevel === 'finish'
    const brightness = finishOn ? 0 : (panel.imageBrightness ?? 0) + (panel.isGrayscale ? (panel.grayscaleBrightness ?? 0) : 0)
    const contrast = finishOn ? 0 : (panel.imageContrast ?? 0)
    const saturation = panel.isGrayscale ? 0 : (panel.imageSaturation ?? 0)
    const hasAdjust = !!panel.isGrayscale || blur > 0 || brightness !== 0 || contrast !== 0 || saturation !== 0

    // フィルタ適用には cache が必要
    useEffect(() => {
        const node = imgRef.current
        if (!node) return
        node.clearCache()
        if (image && hasAdjust) node.cache()
    }, [
        image,
        hasAdjust,
        panel.isGrayscale,
        brightness,
        contrast,
        saturation,
        blur,
        panel.imageFlipX,
        panel.imageScale,
        panel.imageRotation,
        panel.imageX,
        panel.imageY,
        panel.imagePath,
        panel.protrudeImagePath,
        panel.isManga,
        panel.mangaLevel,
        panel.mangaStamp,
        panel.mangaProtrudePath
    ])

    if (!image) return null
    const sign = panel.imageFlipX ? -1 : 1
    // 焼いた漫画の絵は元の画像と大きさが違うことがある（mangaScale）。そのぶん縮めて同じ位置に描く
    const scale = (panel.imageScale ?? 1) / (useManga ? (panel.mangaScale ?? 1) : 1)
    return (
        <KonvaImage
            ref={imgRef}
            image={image}
            x={panel.imageX ?? 0}
            y={panel.imageY ?? 0}
            offsetX={image.width / 2}
            offsetY={image.height / 2}
            scaleX={sign * scale}
            scaleY={scale}
            rotation={panel.imageRotation ?? 0}
            filters={[
                ...(panel.isGrayscale ? [Konva.Filters.Grayscale] : []),
                ...(brightness !== 0 ? [Konva.Filters.Brighten] : []),
                ...(contrast !== 0 ? [Konva.Filters.Contrast] : []),
                ...(saturation !== 0 ? [Konva.Filters.HSV] : []),
                ...(blur > 0 ? [Konva.Filters.Blur] : [])
            ]}
            brightness={brightness}
            contrast={contrast}
            saturation={saturation}
            blurRadius={blur}
            listening={false}
        />
    )
}

/**
 * コマの中の人物（自動切り分けのコマ用）。PanelItem のクリップ済みグループの中、
 * 「背景 → 間のトーン・エフェクト」の上、前面トーンの下に置く。
 */
export const PanelPersonLayer: React.FC<{ panel: Panel; projectPath: string | null }> = ({ panel, projectPath }) => {
    if (!isMatteOn(panel)) return null
    // 漫画化 ON なのに漫画化した人物がまだ無い間は描かない（漫画化前の絵が上に乗ってしまうため）
    if (panel.isManga && !panel.mangaProtrudePath) return null
    return <PersonImage panel={panel} projectPath={projectPath} />
}

export const PanelProtrudeImage: React.FC<{
    panel: Panel
    projectPath: string | null
}> = ({ panel, projectPath }) => {
    if (!panel.imageProtrude || !panel.imagePath) return null
    const matte = isMatteOn(panel)
    if (matte && panel.isManga && !panel.mangaProtrudePath) return null

    // はみ出してよい範囲（コマのローカル座標）。辺を絞ったとき、または「外だけに描く」コマでクリップする。
    // 外だけに描くのは、gousei の .ora のコマと、自動切り分けのコマ（コマの中の人物は PanelPersonLayer が描く）。
    // それ以外は、コマの中も含める（これまでどおり、枠の内側でも切り抜きを上に重ねる）
    const outsideOnly = !!panel.protrudeOutsideOnly || matte
    const edges = panel.protrudeEdges ?? ALL_EDGES
    const allEdges = (['top', 'right', 'bottom', 'left'] as const).every(k => edges[k])
    const needClip = !allEdges || outsideOnly
    const clipFunc = needClip
        ? (ctx: Konva.Context) => {
            const pts = getPanelPoints(panel)
            ctx.beginPath()
            const poly = (p: number[]) => {
                ctx.moveTo(p[0], p[1])
                for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1])
                ctx.closePath()
            }
            // 向きをそろえて足す（逆向きが重なると nonzero で打ち消され、枠線の内側半分が人物の上に透けていた）
            for (const r of protrudeRegions(pts, edges, protrudeInset(panel.strokeWidth))) poly(r)
            if (!outsideOnly) poly(clockwise(pts))
        }
        : undefined

    return (
        <Group
            x={panel.x + panel.width / 2}
            y={panel.y + panel.height / 2}
            offsetX={panel.width / 2}
            offsetY={panel.height / 2}
            rotation={panel.rotation ?? 0}
            listening={false}
            clipFunc={clipFunc}
        >
            <PersonImage panel={panel} projectPath={projectPath} />
        </Group>
    )
}

/** このコマで、トーンをコマの外へ出すか（layer: 'mid' = 人物の後ろのトーン、'fg' = 前面のトーン） */
export const isToneProtrudeOn = (panel: Panel, layer: 'fg' | 'mid'): boolean =>
    !!panel.imageProtrude && !!panel.imagePath && (layer === 'mid' ? !!panel.midTonePath && !!panel.midToneProtrude : !!panel.fgTonePath && !!panel.fgToneProtrude)

/**
 * コマの外へ出すトーン。コマの中のトーン（PanelItem が描く）と同じ柄・同じ位置で、コマの外側に続きを描く。
 * 出す範囲は「はみ出してよい辺の外」かつ「絵のある範囲」。枠線の上には重ねない（枠線の外の縁から始める）。
 * Canvas 側で、'mid' は はみ出し人物の下、'fg' は はみ出し人物の上に置く。
 */
export const PanelToneProtrude: React.FC<{ panel: Panel; projectPath: string | null; layer: 'fg' | 'mid' }> = ({ panel, projectPath, layer }) => {
    const on = isToneProtrudeOn(panel, layer)
    // 絵の大きさを知るために読む（コマ本体と同じ URL なので、読み込み済みのものが使われる）
    const imageUrl = useMemo(() => {
        if (!on || !panel.imagePath) return ''
        if (window.electron?.resolveAssetPath && projectPath) {
            return window.electron.pathToUrl(window.electron.resolveAssetPath(projectPath, panel.imagePath))
        }
        return window.electron ? window.electron.pathToUrl(panel.imagePath) : panel.imagePath
    }, [on, panel.imagePath, projectPath])
    const [image] = useImage(imageUrl)
    if (!on || !image) return null

    const quad = imageQuad(panel.imageX ?? 0, panel.imageY ?? 0, image.width, image.height, panel.imageScale ?? 1, panel.imageRotation ?? 0)
    const edges = panel.protrudeEdges ?? ALL_EDGES
    const poly = (ctx: Konva.Context, p: number[]) => {
        ctx.moveTo(p[0], p[1])
        for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1])
        ctx.closePath()
    }
    return (
        <Group
            x={panel.x + panel.width / 2}
            y={panel.y + panel.height / 2}
            offsetX={panel.width / 2}
            offsetY={panel.height / 2}
            rotation={panel.rotation ?? 0}
            listening={false}
            clipFunc={(ctx: Konva.Context) => {
                ctx.beginPath()
                // 枠線の外の縁から外側だけ（inset を負にして、辺を線の太さの半分だけ外へずらす）
                for (const r of protrudeRegions(getPanelPoints(panel), edges, -(panel.strokeWidth ?? 1) / 2)) poly(ctx, r)
            }}
        >
            <Group
                clipFunc={(ctx: Konva.Context) => {
                    ctx.beginPath()
                    poly(ctx, quad)
                }}
            >
                <PanelForegroundToneLayer panel={panel} projectPath={projectPath} layer={layer} area={boundsOf(quad)} />
            </Group>
        </Group>
    )
}
