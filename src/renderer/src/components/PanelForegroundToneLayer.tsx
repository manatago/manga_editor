import React from 'react'
import { Rect } from 'react-konva'
import type { Panel } from '../store/types'
import { useTonePattern } from '../hooks/useTonePattern'
import { ToneFadeOverlay } from './effects/ToneFadeOverlay'

interface PanelForegroundToneLayerProps {
    panel: Panel
    projectPath: string | null
    /** 'fg' = 人物の前面（既定）、'mid' = 背景と人物の間 */
    layer?: 'fg' | 'mid'
    /**
     * 描く範囲（コマの座標）。省くとコマの四角いっぱい。
     * コマの外まで出すときに使う。柄の位置はコマの中と同じ基準でそろえ、端のフェードはかけない。
     */
    area?: { x: number; y: number; width: number; height: number }
}

/**
 * コマの人物画像の前面（上）に重ねるトーン。常に tile モード。
 * layer='mid' のときは、背景と人物の間に重ねるトーン（midTone*）として同じ描き方をする。
 */
export const PanelForegroundToneLayer: React.FC<PanelForegroundToneLayerProps> = ({ panel, projectPath, layer = 'fg', area }) => {
    const mid = layer === 'mid'
    const blur = (mid ? panel.midToneBlur : panel.fgToneBlur) ?? 0
    const { patternCanvas, ready } = useTonePattern(mid ? panel.midTonePath : panel.fgTonePath, projectPath, blur)

    if (!ready || !patternCanvas) return null

    const w = panel.width
    const h = panel.height
    const scale = (mid ? panel.midToneScale : panel.fgToneScale) ?? 1
    const rotation = (mid ? panel.midToneRotation : panel.fgToneRotation) ?? 0
    const opacity = (mid ? panel.midToneOpacity : panel.fgToneOpacity) ?? 1
    const offsetX = (mid ? panel.midToneOffsetX : panel.fgToneOffsetX) ?? 0
    const offsetY = (mid ? panel.midToneOffsetY : panel.fgToneOffsetY) ?? 0
    const fadeDirections = (mid ? panel.midToneFadeDirections : panel.fgToneFadeDirections) ?? []
    const fadeStrength = (mid ? panel.midToneFadeStrength : panel.fgToneFadeStrength) ?? 0.4
    const bgColor = panel.backgroundColor || '#ffffff'

    return (
        <>
            <Rect
                x={area ? area.x : 0}
                y={area ? area.y : 0}
                width={area ? area.width : w}
                height={area ? area.height : h}
                fillPatternX={area ? -area.x : 0}
                fillPatternY={area ? -area.y : 0}
                fillPatternImage={patternCanvas as unknown as HTMLImageElement}
                fillPatternRepeat="repeat"
                fillPatternScaleX={scale}
                fillPatternScaleY={scale}
                fillPatternRotation={rotation}
                fillPatternOffsetX={offsetX}
                fillPatternOffsetY={offsetY}
                opacity={opacity}
                listening={false}
            />
            {!area && <ToneFadeOverlay width={w} height={h} fadeDirections={fadeDirections} fadeStrength={fadeStrength} backgroundColor={bgColor} />}
        </>
    )
}
