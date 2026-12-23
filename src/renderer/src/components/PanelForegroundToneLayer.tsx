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
}

/**
 * コマの人物画像の前面（上）に重ねるトーン。常に tile モード。
 * layer='mid' のときは、背景と人物の間に重ねるトーン（midTone*）として同じ描き方をする。
 */
export const PanelForegroundToneLayer: React.FC<PanelForegroundToneLayerProps> = ({ panel, projectPath, layer = 'fg' }) => {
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
                x={0}
                y={0}
                width={w}
                height={h}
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
            <ToneFadeOverlay width={w} height={h} fadeDirections={fadeDirections} fadeStrength={fadeStrength} backgroundColor={bgColor} />
        </>
    )
}
