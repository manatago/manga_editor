import React, { useEffect, useMemo } from 'react'
import { Stage, Layer, Group, Rect, Line, Text, Transformer } from 'react-konva'
import Konva from 'konva'
import { useMangaStore } from '../store/useMangaStore'
import { useShallow } from 'zustand/react/shallow'
import { useCanvasView } from '../store/canvasView'
import { CANVAS_PAGE_ATTR } from './Canvas/CanvasViewport'
import { PanelItem } from './PanelItem'
import { PanelProtrudeImage, PanelToneProtrude, isToneProtrudeOn } from './PanelProtrudeImage'
import { SparkleProtrude } from './effects/SparkleEffect'
import { StippleProtrude } from './effects/StippleCircles'
import { BubbleItem, BubbleClusterGroup } from './BubbleItem'
import { MaterialItem } from './MaterialItem'
import { MosaicItem } from './effects/MosaicItem'
import { getClippedPoints } from './utils/geometry'
import { PageBackgroundImageLayer } from './PageBackgroundImageLayer'
import { snapToGrid } from '../utils/gridUtils'
import { getVisualClusters } from './Canvas/helpers'
import { useDropImage } from './Canvas/useDropImage'
import { useMosaicDrawing } from './Canvas/useMosaicDrawing'
import { useGridGuides } from './Canvas/useGridGuides'
import { useTransformers } from './Canvas/useTransformers'
import { PageBackground } from './Canvas/PageBackground'
import { CanvasTransformers } from './Canvas/CanvasTransformers'
import { PanelSelectionHandles } from './PanelSelectionHandles'
import { protrudePlanLabel } from '../utils/chapters'

const Canvas: React.FC<{ stageRef: React.RefObject<Konva.Stage | null> }> = ({ stageRef }) => {
    const {
        pages,
        currentPageId,
        currentProjectPath,
        updatePanel,
        selectedPanelId,
        setSelectedPanel,
        selectedBubbleId,
        setSelectedBubble,
        updateBubble,
        selectedMaterialId,
        setSelectedMaterial,
        addMaterial,
        updateMaterial,
        isExporting,
        mosaicType,
        mosaicVisible,
        isMosaicMode,
        selectedMosaicId,
        addMosaic,
        updateMosaic,
        setSelectedMosaicId
    } = useMangaStore(
        useShallow((s) => ({
            pages: s.pages,
            currentPageId: s.currentPageId,
            currentProjectPath: s.currentProjectPath,
            updatePanel: s.updatePanel,
            selectedPanelId: s.selectedPanelId,
            setSelectedPanel: s.setSelectedPanel,
            selectedBubbleId: s.selectedBubbleId,
            setSelectedBubble: s.setSelectedBubble,
            updateBubble: s.updateBubble,
            selectedMaterialId: s.selectedMaterialId,
            setSelectedMaterial: s.setSelectedMaterial,
            addMaterial: s.addMaterial,
            updateMaterial: s.updateMaterial,
            isExporting: s.isExporting,
            mosaicType: s.mosaicType,
            mosaicVisible: s.mosaicVisible,
            isMosaicMode: s.isMosaicMode,
            selectedMosaicId: s.selectedMosaicId,
            addMosaic: s.addMosaic,
            updateMosaic: s.updateMosaic,
            setSelectedMosaicId: s.setSelectedMosaicId
        }))
    )

    const zoom = useCanvasView((s) => s.zoom)

    // 拡大表示でぼやけないよう、描画解像度を倍率に合わせて上げる（メモリ節約のため上限 4 倍）
    useEffect(() => {
        const stage = stageRef.current
        if (!stage) return
        const ratio = Math.min(4, (window.devicePixelRatio || 1) * Math.max(1, zoom))
        for (const layer of stage.getLayers()) {
            if (layer.getCanvas().getPixelRatio() !== ratio) {
                layer.getCanvas().setPixelRatio(ratio)
                layer.batchDraw()
            }
        }
    })

    const currentPage = pages.find((p) => p.id === currentPageId)
    const canvasWidth = currentPage?.pageWidth ?? 840
    const canvasHeight = currentPage?.pageHeight ?? 1188
    const panels = currentPage?.panels || []
    const bubbles = currentPage?.bubbles || []
    const materials = currentPage?.materials || []
    const [isShiftPressed, setIsShiftPressed] = React.useState(false)
    const selectedPanel = panels.find((p) => p.id === selectedPanelId)
    const selectedBubble = bubbles.find((b) => b.id === selectedBubbleId)
    const selectedMaterial = materials.find((m) => m.id === selectedMaterialId)
    // Shift はパネル背景画像の編集にも使うが、吹き出し選択中の Shift 操作は許可したい
    const isBubbleInteractionLocked = !!(isShiftPressed && selectedPanel?.imagePath && !selectedBubbleId)

    useEffect(() => {
        const onKeyDown = (evt: KeyboardEvent): void => {
            if (evt.key === 'Shift') setIsShiftPressed(true)
            if (evt.key === 'Backspace' || evt.key === 'Delete') {
                const { isMosaicMode: mode, selectedMosaicId: mid } = useMangaStore.getState()
                if (mode && mid) {
                    evt.preventDefault()
                    useMangaStore.getState().removeMosaic(mid)
                    useMangaStore.getState().setSelectedMosaicId(null)
                }
            }
        }
        const onKeyUp = (evt: KeyboardEvent): void => {
            if (evt.key === 'Shift') setIsShiftPressed(false)
        }
        const onBlur = (): void => setIsShiftPressed(false)
        window.addEventListener('keydown', onKeyDown)
        window.addEventListener('keyup', onKeyUp)
        window.addEventListener('blur', onBlur)
        return () => {
            window.removeEventListener('keydown', onKeyDown)
            window.removeEventListener('keyup', onKeyUp)
            window.removeEventListener('blur', onBlur)
        }
    }, [])

    const handleStageClick = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>): void => {
        if (isMosaicMode) return
        if (e.target === e.target.getStage()) {
            setSelectedPanel(null)
            setSelectedBubble(null)
            setSelectedMaterial(null)
            return
        }
    }

    const {
        mosaicDrawing,
        mosaicStart,
        mosaicCurrent,
        handleMouseDown: handleMosaicMouseDown,
        handleMouseMove: handleMosaicMouseMove,
        handleMouseUp: handleMosaicMouseUp
    } = useMosaicDrawing({
        stageRef,
        isMosaicMode,
        mosaicType,
        addMosaic,
        setSelectedMosaicId
    })

    const handleDrop = useDropImage({
        stageRef,
        currentProjectPath,
        panels,
        selectedPanelId,
        updatePanel,
        addMaterial,
        // .ora のドロップ: 読み込めたら絵が出るので黙る。読めなかったときだけ知らせる
        onNotice: (message) => {
            if (message.startsWith('読み込みました')) return
            void window.electron?.showMessage?.({ title: 'gousei のシーン（.ora）', message, type: 'warning' })
        }
    })

    const { transformerRef, bubbleTransformerRef, materialTransformerRef, mosaicTransformerRef } = useTransformers({
        selectedPanelId,
        selectedBubbleId,
        selectedMaterialId,
        selectedMosaicId,
        isMosaicMode,
        panels,
        bubbles,
        materials,
        mosaics: currentPage?.mosaics ?? []
    })

    const showGrid = !!currentPage?.gridEnabled
    const snap = (value: number): number => snapToGrid(value, currentPage)
    const activeAlignmentGuides = useMangaStore((s) => s.activeAlignmentGuides)
    const activeParallelGuides = useMangaStore((s) => s.activeParallelGuides)

    const { gridLines, snapGuides } = useGridGuides({
        currentPage,
        canvasWidth,
        canvasHeight,
        selectedPanel,
        selectedBubble,
        selectedMaterial
    })

    const underFrameClusters = useMemo(() => getVisualClusters(bubbles.filter((b) => b.isClipped), panels), [bubbles, panels])
    const overFrameClusters = useMemo(() => getVisualClusters(bubbles.filter((b) => !b.isClipped), panels), [bubbles, panels])

    /** 選択中パネルを最後に描画し、Shift 画像編集タブが他コマより手前に来るようにする */
    const interactionPanelsOrdered = useMemo(() => {
        if (!selectedPanelId) return panels
        const rest = panels.filter((p) => p.id !== selectedPanelId)
        const sel = panels.find((p) => p.id === selectedPanelId)
        return sel ? [...rest, sel] : panels
    }, [panels, selectedPanelId])

    return (
        // min-w-full + w-max: 小さいときは中央寄せ、拡大して画面より大きくなったら左上からスクロールできる
        <div
            className="flex items-center justify-center min-h-full min-w-full w-max p-12"
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
        >
            {/* 外枠は拡大後のサイズでレイアウトを確保し、内側を CSS で拡大する。
                Konva はポインタ座標を CSS の拡大率で補正するため、各要素の座標処理はそのままでよい */}
            <div
                {...{ [CANVAS_PAGE_ATTR]: '' }}
                className="shrink-0 bg-white shadow-2xl"
                style={{ width: canvasWidth * zoom, height: canvasHeight * zoom }}
            >
            <div style={{ width: canvasWidth, height: canvasHeight, transform: `scale(${zoom})`, transformOrigin: '0 0' }}>
                <Stage
                    ref={stageRef}
                    width={canvasWidth}
                    height={canvasHeight}
                    onClick={handleStageClick}
                    onTap={handleStageClick}
                    onMouseDown={isMosaicMode ? handleMosaicMouseDown : undefined}
                    onMouseMove={isMosaicMode ? handleMosaicMouseMove : undefined}
                    onMouseUp={isMosaicMode ? handleMosaicMouseUp : undefined}
                    style={{ cursor: isMosaicMode ? 'crosshair' : undefined }}
                >
                    <Layer>
                        {/* 1. Background Layer */}
                        <Group>
                            <PageBackground currentPage={currentPage} canvasWidth={canvasWidth} canvasHeight={canvasHeight} />
                            <PageBackgroundImageLayer
                                page={currentPage}
                                canvasWidth={canvasWidth}
                                canvasHeight={canvasHeight}
                                projectPath={currentProjectPath}
                            />
                            {showGrid && !isExporting && <Group>{gridLines}</Group>}
                        </Group>

                        {/* 2. Panels and their clipped contents */}
                        {panels.map((panel) => {
                            const panelBubbles = bubbles.filter((b) => b.isClipped && b.panelId === panel.id)
                            const panelMaterials = materials.filter((m) => m.isClipped && m.panelId === panel.id)
                            const panelUnderFrameClusters = getVisualClusters(panelBubbles, panels)

                            const underFrameBubbleNodes = panelUnderFrameClusters.map((cluster) => (
                                <BubbleClusterGroup key={`cluster-under-${panel.id}-${cluster.id}`} members={cluster.members} />
                            ))
                            const underFrameMaterialNodes = panelMaterials.map((m) => (
                                <MaterialItem
                                    key={`material-under-${panel.id}-${m.id}`}
                                    material={m}
                                    isSelected={false}
                                    onSelect={() => { }}
                                    onUpdate={() => { }}
                                    renderPass="content"
                                    clipPoints={getClippedPoints(m, panels)}
                                />
                            ))
                            // はみ出し人物。ループ内に置くことで z 順（配列順）を尊重し、
                            // 後(前面)のコマの裏に回る。吹き出し等は下でこれより前面に描く。
                            const protrudeNode = panel.imageProtrude && panel.imagePath ? (
                                <PanelProtrudeImage panel={panel} projectPath={currentProjectPath} />
                            ) : null

                            return (
                                <Group key={`panel-stack-${panel.id}`}>
                                    {/* Content layer for this panel */}
                                    <PanelItem
                                        panel={panel}
                                        page={currentPage!}
                                        isSelected={false}
                                        onSelect={() => { }}
                                        onUpdate={() => { }}
                                        renderPass="content"
                                    />
                                    {/* Effects layer for this panel */}
                                    <PanelItem
                                        panel={panel}
                                        page={currentPage!}
                                        isSelected={false}
                                        onSelect={() => { }}
                                        onUpdate={() => { }}
                                        renderPass="effects"
                                    />
                                    {/* 通常時: クリップ吹き出し／素材は枠線の下に描く */}
                                    {!protrudeNode && underFrameBubbleNodes}
                                    {!protrudeNode && underFrameMaterialNodes}
                                    {/* Stroke layer for this panel */}
                                    <PanelItem
                                        panel={panel}
                                        page={currentPage!}
                                        isSelected={false}
                                        onSelect={() => { }}
                                        onUpdate={() => { }}
                                        renderPass="strokes"
                                    />
                                    {/* トーンもコマの外へ出す設定のとき: 人物の後ろのトーン → はみ出し人物 → 前面のトーン */}
                                    {isToneProtrudeOn(panel, 'mid') && <PanelToneProtrude panel={panel} projectPath={currentProjectPath} layer="mid" />}
                                    {panel.effectsBehindImage && <SparkleProtrude panel={panel} />}
                                    {panel.effectsBehindImage && <StippleProtrude panel={panel} />}
                                    {protrudeNode}
                                    {!panel.effectsBehindImage && <SparkleProtrude panel={panel} />}
                                    {!panel.effectsBehindImage && <StippleProtrude panel={panel} />}
                                    {isToneProtrudeOn(panel, 'fg') && <PanelToneProtrude panel={panel} projectPath={currentProjectPath} layer="fg" />}
                                    {/* はみ出し時: クリップ吹き出し／素材ははみ出し人物より前面に描く
                                        （吹き出しが人物の裏に隠れないように） */}
                                    {protrudeNode && underFrameBubbleNodes}
                                    {protrudeNode && underFrameMaterialNodes}
                                </Group>
                            )
                        })}

                        {/* 3. Handle any clipped items that might not have a panelId (fallback/safety) */}
                        <Group>
                            {(() => {
                                const orphanedBubbles = bubbles.filter((b) => b.isClipped && (!b.panelId || !panels.find((p) => p.id === b.panelId)))
                                const orphanedClusters = getVisualClusters(orphanedBubbles, panels)
                                return orphanedClusters.map((cluster) => (
                                    <BubbleClusterGroup key={`cluster-orphaned-${cluster.id}`} members={cluster.members} />
                                ))
                            })()}
                            {materials.filter((m) => m.isClipped && (!m.panelId || !panels.find((p) => p.id === m.panelId))).map((m) => (
                                <MaterialItem
                                    key={`material-orphaned-${m.id}`}
                                    material={m}
                                    isSelected={false}
                                    onSelect={() => { }}
                                    onUpdate={() => { }}
                                    renderPass="content"
                                    clipPoints={getClippedPoints(m, panels)}
                                />
                            ))}
                        </Group>

                        {/* 4. Over-Frame Bubbles Layer (Normal bubbles overlap frames) */}
                        <Group>
                            {overFrameClusters.map((cluster) => (
                                <BubbleClusterGroup key={`cluster-over-${cluster.id}`} members={cluster.members} />
                            ))}
                        </Group>

                        {/* 5. Over-Frame Materials Layer (Normal materials overlap frames) */}
                        <Group>
                            {materials.filter((m) => !m.isClipped).map((m) => (
                                <MaterialItem key={`material-over-${m.id}`} material={m} isSelected={false} onSelect={() => { }} onUpdate={() => { }} renderPass="content" />
                            ))}
                        </Group>

                        {showGrid && !isExporting && snapGuides.length > 0 && (
                            <Group listening={false}>{snapGuides}</Group>
                        )}

                        {/* 6. Interaction Layer (Hidden during export and in mosaic mode) */}
                        {!isExporting && !isMosaicMode && (
                            <Group>
                                {/* 8.1 Base Interaction Nodes */}
                                <Group>
                                    {interactionPanelsOrdered.map((p) => (
                                        <PanelItem
                                            key={`interaction-${p.id}`}
                                            id={`interaction-${p.id}`}
                                            panel={p}
                                            page={currentPage!}
                                            isSelected={selectedPanelId === p.id}
                                            onSelect={setSelectedPanel}
                                            onUpdate={updatePanel}
                                            renderPass="interaction"
                                        />
                                    ))}
                                </Group>
                                {/* 絵のメモ: まだ画像の無いコマに、描く内容を薄く表示する（作業用。書き出しには出ない） */}
                                <Group listening={false}>
                                    {panels
                                        .filter((p) => (p.sceneNote || p.protrudePlan?.length) && !p.imagePath)
                                        .map((p) => (
                                            <Text
                                                key={`scene-note-${p.id}`}
                                                x={p.x + 12}
                                                y={p.y + 12}
                                                width={Math.max(20, p.width - 24)}
                                                height={Math.max(20, p.height - 24)}
                                                text={[p.sceneNote, protrudePlanLabel(p.protrudePlan)].filter(Boolean).join('\n')}
                                                fontSize={13}
                                                lineHeight={1.4}
                                                fill="#64748b"
                                                verticalAlign={p.backdrop && p.backdrop !== 'bottom' ? 'top' : 'bottom'}
                                                wrap="char"
                                                ellipsis
                                            />
                                        ))}
                                </Group>
                                <Group>
                                    {bubbles.map((b) => {
                                        let clipPoints: number[] | undefined = undefined
                                        if (b.isClipped && b.panelId) {
                                            const panel = panels.find((p) => p.id === b.panelId)
                                            if (panel) {
                                                clipPoints = getClippedPoints(
                                                    { isClipped: true, panelId: b.panelId, x: b.x, y: b.y, rotation: b.rotation },
                                                    panels
                                                )
                                            }
                                        }
                                        return <BubbleItem key={`interaction-${b.id}`} id={`interaction-${b.id}`} bubble={b} isSelected={selectedBubbleId === b.id} onSelect={setSelectedBubble} onUpdate={updateBubble} renderPass="interaction" clipPoints={clipPoints} panels={panels} interactionLocked={isBubbleInteractionLocked} isShiftPressed={isShiftPressed} />
                                    })}
                                </Group>
                                <Group>
                                    {materials.map((m) => (
                                        <MaterialItem
                                            key={`interaction-material-${m.id}`}
                                            id={`interaction-material-${m.id}`}
                                            material={m}
                                            isSelected={selectedMaterialId === m.id}
                                            onSelect={setSelectedMaterial}
                                            onUpdate={updateMaterial}
                                            renderPass="interaction"
                                            clipPoints={getClippedPoints(m, panels)}
                                            panels={panels}
                                        />
                                    ))}
                                </Group>

                                {/* 選択中コマの角ハンドル（吹き出しより手前に来るよう interaction 末尾で描画） */}
                                {selectedPanel && currentPage && (
                                    <PanelSelectionHandles
                                        panel={selectedPanel}
                                        page={currentPage}
                                        onUpdate={updatePanel}
                                    />
                                )}

                                {/* 8.2 Transformer Handles (Always on top) */}
                                <CanvasTransformers
                                    transformerRef={transformerRef}
                                    bubbleTransformerRef={bubbleTransformerRef}
                                    materialTransformerRef={materialTransformerRef}
                                    showGrid={showGrid}
                                    snap={snap}
                                    selectedBubbleId={selectedBubbleId}
                                    selectedMaterialId={selectedMaterialId}
                                />
                            </Group>
                        )}

                        {/* コマ整列ガイド線（ドラッグ・リサイズ中のみ表示） */}
                        {!isExporting && !isMosaicMode && activeAlignmentGuides.length > 0 && (
                            <Group listening={false}>
                                {activeAlignmentGuides.map((g, i) => {
                                    const stroke = g.matched ? '#22d3ee' : '#9ca3af'
                                    const strokeWidth = g.matched ? 1.5 : 1
                                    const dash = g.matched ? undefined : [4, 4]
                                    const points = g.orientation === 'vertical'
                                        ? [g.position, g.rangeStart, g.position, g.rangeEnd]
                                        : [g.rangeStart, g.position, g.rangeEnd, g.position]
                                    return (
                                        <Line
                                            key={`align-${i}`}
                                            points={points}
                                            stroke={stroke}
                                            strokeWidth={strokeWidth}
                                            dash={dash}
                                            listening={false}
                                            perfectDrawEnabled={false}
                                        />
                                    )
                                })}
                            </Group>
                        )}
                        {/* 平行ガイド（台形コマの角ハンドル操作中） */}
                        {!isExporting && !isMosaicMode && activeParallelGuides.length > 0 && (
                            <Group listening={false}>
                                {activeParallelGuides.map((g, i) => (
                                    <Line
                                        key={`parallel-${i}`}
                                        points={[g.x1, g.y1, g.x2, g.y2]}
                                        stroke={g.matched ? '#22d3ee' : '#9ca3af'}
                                        strokeWidth={g.matched ? 2 : 1}
                                        dash={g.matched ? undefined : [4, 4]}
                                        listening={false}
                                        perfectDrawEnabled={false}
                                    />
                                ))}
                            </Group>
                        )}

                        {/* 7. Mosaic Layer (最上位に描画。sceneFunc の getImageData は panels を正しく読む) */}
                        {mosaicVisible && (currentPage?.mosaics || []).length > 0 && (
                            <Group>
                                {(currentPage?.mosaics || []).map((region) => (
                                    <MosaicItem
                                        key={region.id}
                                        region={region}
                                        isSelected={selectedMosaicId === region.id}
                                        isMosaicMode={isMosaicMode}
                                        onSelect={(id) => {
                                            if (isMosaicMode) setSelectedMosaicId(id)
                                        }}
                                        onUpdate={updateMosaic}
                                        isExporting={isExporting}
                                    />
                                ))}
                                {/* つまみ（リサイズ＋矩形回転）。モザイクモードで領域選択時のみ */}
                                {isMosaicMode && !isExporting && selectedMosaicId && (
                                    <Transformer
                                        ref={mosaicTransformerRef}
                                        rotateEnabled
                                        keepRatio={false}
                                        flipEnabled={false}
                                        rotateAnchorOffset={24}
                                        enabledAnchors={['top-left', 'top-right', 'bottom-left', 'bottom-right', 'top-center', 'bottom-center', 'middle-left', 'middle-right']}
                                        boundBoxFunc={(oldBox, newBox) =>
                                            newBox.width < 8 || newBox.height < 8 ? oldBox : newBox
                                        }
                                    />
                                )}
                            </Group>
                        )}

                        {/* 7.5 モザイクより前面の素材（D&D で追加した素材など）。
                            モザイクは getImageData で下地をサンプルするため、モザイクの後に
                            描いた素材はピクセル化されず前面に出る。編集・書き出し両方で描画。 */}
                        {materials.some((m) => m.aboveMosaic) && (
                            <Group>
                                {materials.filter((m) => m.aboveMosaic).map((m) => (
                                    <MaterialItem
                                        key={`material-above-mosaic-${m.id}`}
                                        material={m}
                                        isSelected={false}
                                        onSelect={() => { }}
                                        onUpdate={() => { }}
                                        renderPass="content"
                                        clipPoints={m.isClipped ? getClippedPoints(m, panels) : undefined}
                                    />
                                ))}
                            </Group>
                        )}

                        {/* 8. Mosaic rubber-band preview */}
                        {mosaicDrawing && mosaicStart && mosaicCurrent && (
                            <Rect
                                x={Math.min(mosaicStart.x, mosaicCurrent.x)}
                                y={Math.min(mosaicStart.y, mosaicCurrent.y)}
                                width={Math.abs(mosaicCurrent.x - mosaicStart.x)}
                                height={Math.abs(mosaicCurrent.y - mosaicStart.y)}
                                stroke="#3b82f6"
                                strokeWidth={2}
                                dash={[6, 4]}
                                fill="rgba(59,130,246,0.08)"
                                listening={false}
                            />
                        )}
                    </Layer>
                </Stage>
            </div>
            </div>
        </div>
    )
}

export default Canvas
