import React from 'react'
import { Trash2, Layers, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, ArrowUpLeft, ArrowUpRight, ArrowDownLeft, ArrowDownRight, FolderOpen, ChevronsUp, ChevronsDown, CircleX } from 'lucide-react'
import { FadeDirection, Panel, useMangaStore } from '../../store/useMangaStore'
import type { GradientType } from '../../store/types'
import { PanelTypeIcon } from '../icons/PanelTypeIcon'
import { DOT_CIRCLE_COLORS } from '../effects/StippleCircles'
import { importOraToPanel } from '../../utils/ora/importOra'
import { ALL_EDGES, type ProtrudeEdge } from '../../utils/ora/protrudeClip'
import { SliderField } from './SliderField'
import { setPanelImage } from '../../store/panelImage'
import { protrudePlanLabel } from '../../utils/chapters'
import { PanelMatteSection } from './PanelMatteSection'
import { Section } from './Section'
import { PanelToneSlots } from './PanelToneSlots'
import { isMatteOn } from '../PanelProtrudeImage'
import { rebakeManga } from '../../utils/manga/applyManga'

const PANEL_TYPE_OPTIONS = [
    { type: 'rect', label: '矩形', shortLabel: '矩形' },
    { type: 'slanted', label: '斜め', shortLabel: '斜め' },
    { type: 'trapezoid-h', label: '台形（横）', shortLabel: '台形(横)' },
    { type: 'trapezoid-v', label: '台形（縦）', shortLabel: '台形(縦)' },
    { type: 'pentagon', label: '正五角形', shortLabel: '正五角形' },
    { type: 'hexagon', label: '正六角形', shortLabel: '正六角形' },
    { type: 'circle', label: '円', shortLabel: '円' }
] as const

interface DirectionButtonProps {
    dir: Exclude<FadeDirection, 'none'>
    icon: React.ReactNode
    active: boolean
    onToggle: () => void
}

const DIR_LABELS: Record<Exclude<FadeDirection, 'none'>, string> = {
    'top': '上', 'bottom': '下', 'left': '左', 'right': '右',
    'top-left': '左上', 'top-right': '右上', 'bottom-left': '左下', 'bottom-right': '右下'
}

const DirectionButton: React.FC<DirectionButtonProps> = ({ dir, icon, active, onToggle }) => (
    <button
        onClick={onToggle}
        title={DIR_LABELS[dir]}
        className={`w-6 h-6 flex items-center justify-center rounded border transition-all ${active ? 'bg-blue-600 border-blue-500 text-white' : 'bg-zinc-800 border-zinc-700 text-zinc-500 hover:text-zinc-300'}`}
    >
        {icon}
    </button>
)

interface PanelSettingsProps {
    panel: Panel
    updatePanel: (id: string, updates: Partial<Panel>) => void
    removePanel: (id: string) => void
    reorderPanel: (id: string, action: 'front' | 'back' | 'up' | 'down') => void
    currentProjectPath: string | null
}

const PanelSettings: React.FC<PanelSettingsProps> = ({ panel, updatePanel, removePanel, reorderPanel, currentProjectPath }) => {
    const handleImageUpload = async () => {
        if (!window.electron || !currentProjectPath) return
        const sourcePath = await window.electron.selectFile()
        if (sourcePath) {
            try {
                const projectLocalPath = await window.electron.copyFileToProject(currentProjectPath, sourcePath)
                updatePanel(panel.id, setPanelImage(panel, projectLocalPath))
            } catch (error) {
                console.error('PanelSettings: Failed to copy image to project:', error)
            }
        }
    }

    // gousei のシーン（.ora）を読む。全体の絵をコマの画像に、人物・前面物だけの絵をはみ出し用にする。
    // はみ出し用は gousei が分離した切り抜きそのものを使う（レイヤー分離は gousei 側で行う）。
    const [oraBusy, setOraBusy] = React.useState(false)
    const [oraMsg, setOraMsg] = React.useState('')
    const handleOra = async (reload: boolean) => {
        // 失敗したら必ず理由を出す（黙って何も起きないと、どこで止まったか分からない）
        if (!window.electron) { setOraMsg('読み込めません（デスクトップ版でだけ使えます）'); return }
        if (!currentProjectPath) { setOraMsg('先にプロジェクトを開くか保存してください'); return }
        if (typeof window.electron.selectOraFile !== 'function') { setOraMsg('アプリを再起動してください（ファイルを選ぶ機能が読み込まれていません）'); return }
        let src: string | null | undefined
        try {
            src = reload ? panel.oraSourcePath : await window.electron.selectOraFile()
        } catch (e) {
            setOraMsg(`ファイルを選べませんでした: ${(e as Error).message}`)
            return
        }
        if (!src) return
        setOraBusy(true)
        setOraMsg('読み込み中…')
        try {
            setOraMsg(await importOraToPanel(panel, src, currentProjectPath, updatePanel, reload))
        } catch (e) {
            console.error('PanelSettings: ora import', e)
            window.electron.log?.('error', 'ora import', String(e))
            setOraMsg(`読み込めませんでした: ${(e as Error).message}`)
        } finally {
            setOraBusy(false)
        }
    }
    const oraName = panel.oraSourcePath?.split(/[\\/]/).pop()
    const edges = panel.protrudeEdges ?? ALL_EDGES
    const toggleEdge = (k: ProtrudeEdge) => updatePanel(panel.id, { protrudeEdges: { ...edges, [k]: !edges[k] } })


    // 見出しを閉じていても分かるよう、中の設定が効いているかを見出しの印で出す
    // カラー作品では白黒向けの道具（トーン・漫画化）を隠す。ただし、すでに使っているコマでは外せるように出す
    const isColor = useMangaStore((s) => s.projectKind === 'color')
    const hasTone = !!panel.fgTonePath || !!panel.midTonePath || !!panel.backgroundImagePath
    const showTones = !isColor || hasTone
    const showMangaTools = !isColor || !!panel.isManga || !!panel.mangaBgOnly
    const adjustActive =
        (panel.blurRadius ?? 0) > 0 || (panel.imageBrightness ?? 0) !== 0 || (panel.imageContrast ?? 0) !== 0 || (panel.imageSaturation ?? 0) !== 0 || !!panel.isGrayscale || !!panel.mangaBgOnly
    const effectsActive =
        !!panel.hasFocusLines || !!panel.hasRainEffect || !!panel.hasSpeedLines || !!panel.hasBubbleEffect || !!panel.hasSparkleEffect ||
        !!panel.hasDotCircles || !!panel.hasSandStorm || !!panel.hasGloomLines
    const fadeActive = (panel.fadeDirections?.some((d) => d !== 'none') ?? false) || (!!panel.fadeDirection && panel.fadeDirection !== 'none')
    const fillActive = (!!panel.bgGradientType && panel.bgGradientType !== 'none') || (!!panel.backgroundColor && panel.backgroundColor.toLowerCase() !== '#ffffff')

    return (
        <div className="space-y-4 animate-in fade-in slide-in-from-right-4 duration-300">
            <Section id="panel-memo" title="絵のメモ" first>
                <textarea
                    value={panel.sceneNote ?? ''}
                    onChange={(e) => updatePanel(panel.id, { sceneNote: e.target.value || undefined })}
                    rows={4}
                    placeholder="このコマに描く内容（構図・人物・背景）。画像を入れるまでコマの中に薄く表示されます。"
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-md px-2 py-1.5 text-xs text-zinc-200 resize-y"
                />
                {panel.protrudePlan?.length ? (
                    <div className="mt-1 flex items-center justify-between text-[11px] text-indigo-300">
                        <span title="人物の切り抜きを入れて「コマからはみ出す」を ON にすると、この辺だけ枠を越えます">
                            {protrudePlanLabel(panel.protrudePlan)}
                        </span>
                        <button
                            type="button"
                            onClick={() => updatePanel(panel.id, { protrudePlan: undefined })}
                            className="text-zinc-500 hover:text-zinc-300"
                        >
                            予定を消す
                        </button>
                    </div>
                ) : null}
            </Section>

            <Section id="panel-image" title="画像">
                <button
                    onClick={handleImageUpload}
                    className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-zinc-50 border border-zinc-700 transition-all font-bold group"
                >
                    <FolderOpen size={16} className="group-hover:text-blue-500 transition-colors" />
                    <span className="text-xs">画像をアップロード/変更</span>
                </button>
                <button
                    onClick={() => void handleOra(false)}
                    disabled={oraBusy}
                    title="gousei で作ったシーン（背景・トーン・人物・前面物を重ねた .ora）を読み込みます。人物と前面物だけをコマからはみ出せます"
                    className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-zinc-50 border border-zinc-700 transition-all font-bold group disabled:opacity-50"
                >
                    <Layers size={16} className="group-hover:text-blue-500 transition-colors" />
                    <span className="text-xs">{oraBusy ? '読み込み中…' : 'gousei のシーン（.ora）を読み込む'}</span>
                </button>
                {panel.oraSourcePath && (
                    <div className="p-3 bg-zinc-800/50 rounded-lg border border-zinc-800 space-y-2">
                        <div className="text-[10px] text-zinc-400 truncate" title={panel.oraSourcePath}>gousei: {oraName}</div>
                        <button onClick={() => void handleOra(true)} disabled={oraBusy}
                            className="w-full py-1.5 rounded-lg bg-zinc-700 hover:bg-zinc-600 text-[11px] text-zinc-200 disabled:opacity-50"
                            title="gousei でシーンを直したあとに押すと、位置と大きさはそのままで絵だけ差し替えます">
                            読み直す（gousei で直したあと）
                        </button>
                    </div>
                )}
                {oraMsg && <p className="text-[10px] text-zinc-400 leading-relaxed">{oraMsg}</p>}
            </Section>

            {panel.imagePath && (
                <Section id="panel-adjust" title="画像の調整" active={adjustActive}>
                {panel.imagePath && showMangaTools && (
                    <button
                        onClick={() => {
                            updatePanel(panel.id, { mangaBgOnly: !panel.mangaBgOnly })
                            void rebakeManga(panel.id)
                        }}
                        title="「漫画の絵にする」や仕上げを背景だけにかけ、人物は元の絵（白黒）のまま残します。登場シーンなど人物を立たせたいコマに"
                        className={`w-full mb-4 py-1.5 px-3 rounded-lg text-[11px] border transition-all flex items-center justify-between ${panel.mangaBgOnly ? 'bg-blue-600/10 border-blue-600/50 text-blue-400' : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200'}`}>
                        <span>漫画化・仕上げは背景だけ</span>
                        <div className={`w-2 h-2 rounded-full ${panel.mangaBgOnly ? 'bg-blue-400' : 'bg-zinc-700'}`} />
                    </button>
                )}
                {panel.imagePath && (
                    <div className="animate-in fade-in zoom-in-95 duration-200">
                        <SliderField
                            label="ぼかし"
                            display={<>{panel.blurRadius ?? 0}px</>}
                            value={panel.blurRadius ?? 0}
                            min={0}
                            max={40}
                            onChange={(v) => updatePanel(panel.id, { blurRadius: v })}
                            headerClassName="mb-2"
                        />
                    </div>
                )}
                {panel.imagePath && (
                    <div className="mt-4 animate-in fade-in zoom-in-95 duration-200 space-y-4">
                        {/* 明るさ: 内部 -1..1、UIは -100..100 */}
                        <div>
                            <SliderField
                                label="明るさ"
                                display={Math.round((panel.imageBrightness ?? 0) * 100)}
                                value={Math.round((panel.imageBrightness ?? 0) * 100)}
                                min={-100}
                                max={100}
                                onChange={(v) => updatePanel(panel.id, { imageBrightness: v / 100 })}
                                headerClassName="mb-2"
                            />
                        </div>
                        {/* コントラスト: 内部 -100..100 と同値 */}
                        <div>
                            <SliderField
                                label="コントラスト"
                                display={panel.imageContrast ?? 0}
                                value={panel.imageContrast ?? 0}
                                min={-100}
                                max={100}
                                onChange={(v) => updatePanel(panel.id, { imageContrast: v })}
                                headerClassName="mb-2"
                            />
                        </div>
                        {/* 彩度: 内部 -2..2、UIは -100..100（グレースケール時は無効） */}
                        {!panel.isGrayscale && (
                            <div>
                                <SliderField
                                    label="彩度"
                                    display={Math.round(((panel.imageSaturation ?? 0) / 2) * 100)}
                                    value={Math.round(((panel.imageSaturation ?? 0) / 2) * 100)}
                                    min={-100}
                                    max={100}
                                    onChange={(v) => updatePanel(panel.id, { imageSaturation: (v / 100) * 2 })}
                                    headerClassName="mb-2"
                                />
                            </div>
                        )}
                        {((panel.imageBrightness ?? 0) !== 0 ||
                            (panel.imageContrast ?? 0) !== 0 ||
                            (panel.imageSaturation ?? 0) !== 0) && (
                            <button
                                type="button"
                                onClick={() =>
                                    updatePanel(panel.id, {
                                        imageBrightness: 0,
                                        imageContrast: 0,
                                        imageSaturation: 0
                                    })
                                }
                                className="text-[10px] text-zinc-400 hover:text-zinc-50 underline"
                            >
                                明るさ・コントラスト・彩度をリセット
                            </button>
                        )}
                    </div>
                )}
                {panel.imagePath && panel.isGrayscale && (
                    <div className="mt-4 animate-in fade-in zoom-in-95 duration-200">
                        <SliderField
                            label="グレーの明るさ"
                            display={Math.round((panel.grayscaleBrightness ?? 0) * 100)}
                            value={Math.round(Math.max(-50, Math.min(50, (panel.grayscaleBrightness ?? 0) * 100)))}
                            min={-50}
                            max={50}
                            onChange={(v) => updatePanel(panel.id, { grayscaleBrightness: v / 100 })}
                            headerClassName="mb-2"
                        />
                        <p className="text-[10px] text-zinc-500 mt-1.5 leading-relaxed">
                            左で濃く（暗く）、右で薄く（明るく）。グレースケールはコマ選択中に Shift＋画像上のツールからオンにできます。
                        </p>
                    </div>
                )}
                </Section>
            )}

            {panel.imagePath && (
                <Section id="panel-person" title="人物とはみ出し" active={!!panel.imageMatte || !!panel.imageProtrude}>
                    {panel.oraSourcePath && !panel.imageProtrude && (
                        <p className="text-[10px] text-zinc-500 leading-relaxed">コマを選んで Shift を押し、画像の上に出る「コマからはみ出す」を押すと、人物をコマの外へ出せます。</p>
                    )}
                {panel.imagePath && !panel.oraSourcePath && <PanelMatteSection panel={panel} />}
                {panel.imageProtrude && panel.imagePath && (
                    <div className="mt-4 p-3 bg-zinc-800/50 rounded-lg border border-zinc-800 animate-in fade-in slide-in-from-top-2 duration-200 space-y-4">
                        <h4 className="text-[10px] font-bold text-blue-400 tracking-wide">はみ出してよい辺</h4>
                        <div className="grid grid-cols-4 gap-1.5">
                            {([['top', '上'], ['right', '右'], ['bottom', '下'], ['left', '左']] as const).map(([k, label]) => (
                                <button key={k} onClick={() => toggleEdge(k)}
                                    className={`py-1.5 rounded-lg text-[11px] border transition-all ${edges[k] ? 'bg-blue-600 border-blue-500 text-white' : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200'}`}>
                                    {label}
                                </button>
                            ))}
                        </div>
                        <p className="text-[9px] text-zinc-500 leading-relaxed">選んだ辺の外だけに人物が出ます（例: 頭は上を突き破り、下で切れた胴体は枠で切る）。</p>
                        {/* 対象のトーン（コマ・間／コマ・前面）が入っているときだけ出す。入っていないトーンのボタンは出さない */}
                        {(panel.midTonePath || panel.fgTonePath) && (<>
                        <h4 className="text-[10px] font-bold text-blue-400 tracking-wide">トーンもコマの外へ出す</h4>
                        <div className="grid grid-cols-2 gap-1.5">
                            {([['midToneProtrude', '人物の後ろのトーン', panel.midTonePath], ['fgToneProtrude', '前面のトーン', panel.fgTonePath]] as const).filter(([, , tonePath]) => !!tonePath).map(([k, label]) => (
                                <button key={k} onClick={() => updatePanel(panel.id, { [k]: !panel[k] })}
                                    className={`py-1.5 rounded-lg text-[11px] border transition-all ${panel[k] ? 'bg-blue-600 border-blue-500 text-white' : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200'}`}>
                                    {label}
                                </button>
                            ))}
                        </div>
                        <p className="text-[9px] text-zinc-500 leading-relaxed">背景ライブラリで「コマ・間」「コマ・前面」に入れたトーンを、上で選んだ辺の外へ、絵のある範囲まで続けます。キラキラなどの画面効果は、それぞれの設定の中で切り替えます。</p>
                        </>)}
                        {!isMatteOn(panel) && (<>
                        <h4 className="text-[10px] font-bold text-blue-400 tracking-wide">はみ出し時のコマ内背景</h4>
                        <div>
                            <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">背景の濃さ</label><span className="text-[8px] text-blue-500 font-mono">{Math.round((panel.protrudeBgOpacity ?? 1) * 100)}%</span></div>
                            <input type="range" min="0" max="1" step="0.05" value={panel.protrudeBgOpacity ?? 1} onChange={(e) => updatePanel(panel.id, { protrudeBgOpacity: parseFloat(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                        </div>
                        <div>
                            <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">背景のぼかし</label><span className="text-[8px] text-blue-500 font-mono">{panel.protrudeBgBlur ?? 0}px</span></div>
                            <input type="range" min="0" max="40" value={panel.protrudeBgBlur ?? 0} onChange={(e) => updatePanel(panel.id, { protrudeBgBlur: parseInt(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                        </div>
                        <p className="text-[9px] text-zinc-500 leading-relaxed">人物（はみ出し）は鮮明なまま、コマ内に残る背景だけを薄く／ぼかします。</p>
                        </>)}
                    </div>
                )}
                </Section>
            )}

            {showTones && (
                <Section id="panel-tones" title="トーン" active={hasTone}>
                    <PanelToneSlots panel={panel} updatePanel={updatePanel} />
                </Section>
            )}

            <Section id="panel-effects" title="エフェクト" active={effectsActive}>
                    <div>
                        <button
                            onClick={() => updatePanel(panel.id, { effectsBehindImage: !panel.effectsBehindImage })}
                            className={`w-full py-2 px-3 rounded-lg border text-[10px] font-bold transition-all flex items-center justify-between ${panel.effectsBehindImage ? 'bg-blue-600/10 border-blue-600/50 text-blue-400' : 'bg-zinc-800 border-zinc-700 text-zinc-500 hover:text-zinc-300'} `}
                            title="集中線・雨・スピード線・シャボン玉を人物画像の背面（背景と人物の間）に描画します。人物が切り抜き（背景透過）の時に効果的。"
                        >
                            <span>エフェクトを人物の背面に</span>
                            <div className={`w-2 h-2 rounded-full ${panel.effectsBehindImage ? 'bg-blue-400' : 'bg-zinc-700'} `} />
                        </button>
                    </div>

                    <div>
                        <button
                            onClick={() => updatePanel(panel.id, { hasFocusLines: !panel.hasFocusLines })}
                            className={`w-full py-2 px-3 rounded-lg border text-[10px] font-bold transition-all flex items-center justify-between ${panel.hasFocusLines ? 'bg-blue-600/10 border-blue-600/50 text-blue-400' : 'bg-zinc-800 border-zinc-700 text-zinc-500 hover:text-zinc-300'} `}
                        >
                            <span>集中線</span>
                            <div className={`w-2 h-2 rounded-full ${panel.hasFocusLines ? 'bg-blue-400 animate-pulse' : 'bg-zinc-700'} `} />
                        </button>

                        {panel.hasFocusLines && (
                            <div className="mt-4 space-y-4 p-3 bg-zinc-800/50 rounded-lg border border-zinc-800 animate-in fade-in slide-in-from-top-2 duration-200" style={{ zIndex: 10 }}>
                                <button
                                    onClick={() => updatePanel(panel.id, { isAdjustingFocus: !panel.isAdjustingFocus })}
                                    className={`w-full py-1.5 rounded text-[10px] font-bold transition-all ${panel.isAdjustingFocus ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/40' : 'bg-zinc-700 text-zinc-400 hover:text-white'} `}
                                >
                                    {panel.isAdjustingFocus ? '中心位置を決定' : '中心位置を調整'}
                                </button>
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">密度</label><span className="text-[8px] text-blue-500 font-mono">{panel.focusDensity}</span></div>
                                    <input type="range" min="20" max="800" value={panel.focusDensity ?? 100} onChange={(e) => updatePanel(panel.id, { focusDensity: parseInt(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">太さ</label><span className="text-[8px] text-blue-500 font-mono">{panel.focusWidth}px</span></div>
                                    <input type="range" min="0.5" max="5" step="0.5" value={panel.focusWidth ?? 1} onChange={(e) => updatePanel(panel.id, { focusWidth: parseFloat(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">中心半径</label><span className="text-[8px] text-blue-500 font-mono">{panel.focusRadius}px</span></div>
                                    <input type="range" min="0" max="300" value={panel.focusRadius ?? 50} onChange={(e) => updatePanel(panel.id, { focusRadius: parseInt(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                            </div>
                        )}
                    </div>

                    <div>
                        <button
                            onClick={() => updatePanel(panel.id, { hasRainEffect: !panel.hasRainEffect })}
                            className={`w-full py-2 px-3 rounded-lg border text-[10px] font-bold transition-all flex items-center justify-between ${panel.hasRainEffect ? 'bg-blue-600/10 border-blue-600/50 text-blue-400' : 'bg-zinc-800 border-zinc-700 text-zinc-500 hover:text-zinc-300'} `}
                        >
                            <span>雨</span>
                            <div className={`w-2 h-2 rounded-full ${panel.hasRainEffect ? 'bg-blue-400 animate-pulse' : 'bg-zinc-700'} `} />
                        </button>

                        {panel.hasRainEffect && (
                            <div className="mt-4 space-y-4 p-3 bg-zinc-800/50 rounded-lg border border-zinc-800 animate-in fade-in slide-in-from-top-2 duration-200">
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">密度</label><span className="text-[8px] text-blue-500 font-mono">{panel.rainDensity}</span></div>
                                    <input type="range" min="20" max="500" value={panel.rainDensity ?? 100} onChange={(e) => updatePanel(panel.id, { rainDensity: parseInt(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">不透明度</label><span className="text-[8px] text-blue-500 font-mono">{Math.round((panel.rainOpacity ?? 0.3) * 100)}%</span></div>
                                    <input type="range" min="0" max="1" step="0.05" value={panel.rainOpacity ?? 0.3} onChange={(e) => updatePanel(panel.id, { rainOpacity: parseFloat(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                            </div>
                        )}
                    </div>

                    <div>
                        <button
                            onClick={() => updatePanel(panel.id, { hasSpeedLines: !panel.hasSpeedLines })}
                            className={`w-full py-2 px-3 rounded-lg border text-[10px] font-bold transition-all flex items-center justify-between ${panel.hasSpeedLines ? 'bg-blue-600/10 border-blue-600/50 text-blue-400' : 'bg-zinc-800 border-zinc-700 text-zinc-500 hover:text-zinc-300'} `}
                        >
                            <span>スピード線（流線）</span>
                            <div className={`w-2 h-2 rounded-full ${panel.hasSpeedLines ? 'bg-blue-400 animate-pulse' : 'bg-zinc-700'} `} />
                        </button>

                        {panel.hasSpeedLines && (
                            <div className="mt-4 space-y-4 p-3 bg-zinc-800/50 rounded-lg border border-zinc-800 animate-in fade-in slide-in-from-top-2 duration-200">
                                <div className="grid grid-cols-2 gap-1">
                                    <button
                                        onClick={() => updatePanel(panel.id, { speedLineDirection: 'horizontal' })}
                                        className={`py-1.5 rounded text-[10px] font-bold transition-all ${(panel.speedLineDirection ?? 'horizontal') === 'horizontal' ? 'bg-blue-600 text-white' : 'bg-zinc-700 text-zinc-400 hover:text-white'} `}
                                    >
                                        横
                                    </button>
                                    <button
                                        onClick={() => updatePanel(panel.id, { speedLineDirection: 'vertical' })}
                                        className={`py-1.5 rounded text-[10px] font-bold transition-all ${panel.speedLineDirection === 'vertical' ? 'bg-blue-600 text-white' : 'bg-zinc-700 text-zinc-400 hover:text-white'} `}
                                    >
                                        縦
                                    </button>
                                </div>
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">密度</label><span className="text-[8px] text-blue-500 font-mono">{panel.speedLineDensity ?? 120}</span></div>
                                    <input type="range" min="20" max="800" value={panel.speedLineDensity ?? 120} onChange={(e) => updatePanel(panel.id, { speedLineDensity: parseInt(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">不透明度</label><span className="text-[8px] text-blue-500 font-mono">{Math.round((panel.speedLineOpacity ?? 0.85) * 100)}%</span></div>
                                    <input type="range" min="0" max="1" step="0.05" value={panel.speedLineOpacity ?? 0.85} onChange={(e) => updatePanel(panel.id, { speedLineOpacity: parseFloat(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                            </div>
                        )}
                    </div>

                    <div>
                        <button
                            onClick={() => updatePanel(panel.id, { hasBubbleEffect: !panel.hasBubbleEffect })}
                            className={`w-full py-2 px-3 rounded-lg border text-[10px] font-bold transition-all flex items-center justify-between ${panel.hasBubbleEffect ? 'bg-blue-600/10 border-blue-600/50 text-blue-400' : 'bg-zinc-800 border-zinc-700 text-zinc-500 hover:text-zinc-300'} `}
                        >
                            <span>シャボン玉</span>
                            <div className={`w-2 h-2 rounded-full ${panel.hasBubbleEffect ? 'bg-blue-400 animate-pulse' : 'bg-zinc-700'} `} />
                        </button>

                        {panel.hasBubbleEffect && (
                            <div className="mt-4 space-y-4 p-3 bg-zinc-800/50 rounded-lg border border-zinc-800 animate-in fade-in slide-in-from-top-2 duration-200">
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">数</label><span className="text-[8px] text-blue-500 font-mono">{panel.bubbleEffectDensity ?? 20}</span></div>
                                    <input type="range" min="3" max="120" value={panel.bubbleEffectDensity ?? 20} onChange={(e) => updatePanel(panel.id, { bubbleEffectDensity: parseInt(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">不透明度</label><span className="text-[8px] text-blue-500 font-mono">{Math.round((panel.bubbleEffectOpacity ?? 0.5) * 100)}%</span></div>
                                    <input type="range" min="0.1" max="1" step="0.05" value={panel.bubbleEffectOpacity ?? 0.5} onChange={(e) => updatePanel(panel.id, { bubbleEffectOpacity: parseFloat(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                            </div>
                        )}
                    </div>

                    <div>
                        <button
                            onClick={() => updatePanel(panel.id, { hasSparkleEffect: !panel.hasSparkleEffect })}
                            className={`w-full py-2 px-3 rounded-lg border text-[10px] font-bold transition-all flex items-center justify-between ${panel.hasSparkleEffect ? 'bg-blue-600/10 border-blue-600/50 text-blue-400' : 'bg-zinc-800 border-zinc-700 text-zinc-500 hover:text-zinc-300'} `}
                        >
                            <span>キラキラ</span>
                            <div className={`w-2 h-2 rounded-full ${panel.hasSparkleEffect ? 'bg-blue-400 animate-pulse' : 'bg-zinc-700'} `} />
                        </button>

                        {panel.hasSparkleEffect && (
                            <div className="mt-4 space-y-4 p-3 bg-zinc-800/50 rounded-lg border border-zinc-800 animate-in fade-in slide-in-from-top-2 duration-200">
                                <div className="grid grid-cols-2 gap-1.5">
                                    {([['white', '白い光'], ['black', '黒い光']] as const).map(([c, label]) => (
                                        <button key={c} onClick={() => updatePanel(panel.id, { sparkleColor: c })}
                                            className={`py-1.5 rounded-lg text-[11px] border transition-all ${(panel.sparkleColor ?? 'white') === c ? 'bg-blue-600 border-blue-500 text-white' : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200'}`}>
                                            {label}
                                        </button>
                                    ))}
                                </div>
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">数</label><span className="text-[8px] text-blue-500 font-mono">{panel.sparkleCount ?? 24}</span></div>
                                    <input type="range" min="3" max="120" value={panel.sparkleCount ?? 24} onChange={(e) => updatePanel(panel.id, { sparkleCount: parseInt(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">大きさ</label><span className="text-[8px] text-blue-500 font-mono">{Math.round((panel.sparkleSize ?? 1) * 100)}%</span></div>
                                    <input type="range" min="0.3" max="3" step="0.05" value={panel.sparkleSize ?? 1} onChange={(e) => updatePanel(panel.id, { sparkleSize: parseFloat(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">不透明度</label><span className="text-[8px] text-blue-500 font-mono">{Math.round((panel.sparkleOpacity ?? 1) * 100)}%</span></div>
                                    <input type="range" min="0.1" max="1" step="0.05" value={panel.sparkleOpacity ?? 1} onChange={(e) => updatePanel(panel.id, { sparkleOpacity: parseFloat(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                                <button onClick={() => updatePanel(panel.id, { sparkleProtrude: !panel.sparkleProtrude })}
                                    title="コマのまわりまで光を散らします。「コマからはみ出す」で辺を選んでいれば、その辺の外だけに出ます"
                                    className={`w-full py-1.5 px-3 rounded-lg text-[11px] border transition-all flex items-center justify-between ${panel.sparkleProtrude ? 'bg-blue-600/10 border-blue-600/50 text-blue-400' : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200'}`}>
                                    <span>コマの外へはみ出す</span>
                                    <div className={`w-2 h-2 rounded-full ${panel.sparkleProtrude ? 'bg-blue-400' : 'bg-zinc-700'}`} />
                                </button>
                                <button onClick={() => updatePanel(panel.id, { sparkleSeed: (panel.sparkleSeed ?? 0) + 1 })}
                                    className="w-full py-1.5 rounded-lg text-[11px] border bg-zinc-800 border-zinc-700 text-zinc-300 hover:text-white transition-all">
                                    配置を変える
                                </button>
                                <p className="text-[9px] text-zinc-500 leading-relaxed">人物の後ろに入れたいときは「エフェクトを人物の背面に」を ON にします。</p>
                            </div>
                        )}
                    </div>

                    <div>
                        <button
                            onClick={() => updatePanel(panel.id, { hasDotCircles: !panel.hasDotCircles })}
                            className={`w-full py-2 px-3 rounded-lg border text-[10px] font-bold transition-all flex items-center justify-between ${panel.hasDotCircles ? 'bg-blue-600/10 border-blue-600/50 text-blue-400' : 'bg-zinc-800 border-zinc-700 text-zinc-500 hover:text-zinc-300'} `}
                        >
                            <span>点描サークル（砂目）</span>
                            <div className={`w-2 h-2 rounded-full ${panel.hasDotCircles ? 'bg-blue-400 animate-pulse' : 'bg-zinc-700'} `} />
                        </button>

                        {panel.hasDotCircles && (
                            <div className="mt-4 space-y-4 p-3 bg-zinc-800/50 rounded-lg border border-zinc-800 animate-in fade-in slide-in-from-top-2 duration-200">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[8px] text-zinc-500 uppercase">配置シード <span className="text-blue-500 font-mono normal-case">{panel.dotCircleSeed ?? 0}</span></span>
                                    <button
                                        onClick={() => updatePanel(panel.id, { dotCircleSeed: Math.floor(Math.random() * 100000) })}
                                        className="px-2 py-1 rounded text-[10px] font-bold bg-zinc-700 text-zinc-200 hover:bg-zinc-600"
                                        title="円の大きさ・位置をランダムに再配置します"
                                    >
                                        🎲 配置を変える
                                    </button>
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[8px] text-zinc-500 uppercase">点の色</span>
                                    <div className="flex items-center gap-1">
                                        {DOT_CIRCLE_COLORS.map((d) => {
                                            const active = (panel.dotCircleColor ?? 'black') === d.key
                                            return (
                                                <button
                                                    key={d.key}
                                                    onClick={() => updatePanel(panel.id, { dotCircleColor: d.key })}
                                                    title={d.label}
                                                    className={`w-5 h-5 rounded-full border transition-all ${active ? 'border-blue-500 ring-2 ring-blue-500/40 scale-110' : 'border-zinc-600 hover:border-zinc-400'}`}
                                                    style={{ backgroundColor: d.hex }}
                                                />
                                            )
                                        })}
                                    </div>
                                </div>
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">大きさ</label><span className="text-[8px] text-blue-500 font-mono">{Math.round((panel.dotCircleSize ?? 0.5) * 100)}%</span></div>
                                    <input type="range" min="0.1" max="1.5" step="0.05" value={panel.dotCircleSize ?? 0.5} onChange={(e) => updatePanel(panel.id, { dotCircleSize: parseFloat(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">きめ細かさ</label><span className="text-[8px] text-blue-500 font-mono">{Math.round((panel.dotCircleDensity ?? 1) * 100)}%</span></div>
                                    <input type="range" min="0.3" max="4" step="0.1" value={panel.dotCircleDensity ?? 1} onChange={(e) => updatePanel(panel.id, { dotCircleDensity: parseFloat(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">数</label><span className="text-[8px] text-blue-500 font-mono">{panel.dotCircleCount ?? 8}</span></div>
                                    <input type="range" min="1" max="40" value={panel.dotCircleCount ?? 8} onChange={(e) => updatePanel(panel.id, { dotCircleCount: parseInt(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">濃さ</label><span className="text-[8px] text-blue-500 font-mono">{Math.round((panel.dotCircleOpacity ?? 0.85) * 100)}%</span></div>
                                    <input type="range" min="0.1" max="1" step="0.05" value={panel.dotCircleOpacity ?? 0.85} onChange={(e) => updatePanel(panel.id, { dotCircleOpacity: parseFloat(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                                <button onClick={() => updatePanel(panel.id, { dotCircleProtrude: !panel.dotCircleProtrude })}
                                    title="コマの縁にかかった円を、コマの外まで続けて描きます。「コマからはみ出す」で辺を選んでいれば、その辺の外だけに出ます"
                                    className={`w-full py-1.5 px-3 rounded-lg text-[11px] border transition-all flex items-center justify-between ${panel.dotCircleProtrude ? 'bg-blue-600/10 border-blue-600/50 text-blue-400' : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200'}`}>
                                    <span>コマの外へはみ出す</span>
                                    <div className={`w-2 h-2 rounded-full ${panel.dotCircleProtrude ? 'bg-blue-400' : 'bg-zinc-700'}`} />
                                </button>
                            </div>
                        )}
                    </div>

                    <div>
                        <button
                            onClick={() => updatePanel(panel.id, { hasSandStorm: !panel.hasSandStorm })}
                            className={`w-full py-2 px-3 rounded-lg border text-[10px] font-bold transition-all flex items-center justify-between ${panel.hasSandStorm ? 'bg-blue-600/10 border-blue-600/50 text-blue-400' : 'bg-zinc-800 border-zinc-700 text-zinc-500 hover:text-zinc-300'} `}
                        >
                            <span>砂嵐（ノイズ）</span>
                            <div className={`w-2 h-2 rounded-full ${panel.hasSandStorm ? 'bg-blue-400 animate-pulse' : 'bg-zinc-700'} `} />
                        </button>

                        {panel.hasSandStorm && (
                            <div className="mt-4 space-y-4 p-3 bg-zinc-800/50 rounded-lg border border-zinc-800 animate-in fade-in slide-in-from-top-2 duration-200">
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">密度</label><span className="text-[8px] text-blue-500 font-mono">{Math.round((panel.sandStormDensity ?? 0.5) * 100)}%</span></div>
                                    <input type="range" min="0.05" max="1" step="0.05" value={panel.sandStormDensity ?? 0.5} onChange={(e) => updatePanel(panel.id, { sandStormDensity: parseFloat(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">濃さ</label><span className="text-[8px] text-blue-500 font-mono">{Math.round((panel.sandStormOpacity ?? 0.6) * 100)}%</span></div>
                                    <input type="range" min="0.1" max="1" step="0.05" value={panel.sandStormOpacity ?? 0.6} onChange={(e) => updatePanel(panel.id, { sandStormOpacity: parseFloat(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                            </div>
                        )}
                    </div>

                    <div>
                        <button
                            onClick={() => updatePanel(panel.id, { hasGloomLines: !panel.hasGloomLines })}
                            className={`w-full py-2 px-3 rounded-lg border text-[10px] font-bold transition-all flex items-center justify-between ${panel.hasGloomLines ? 'bg-blue-600/10 border-blue-600/50 text-blue-400' : 'bg-zinc-800 border-zinc-700 text-zinc-500 hover:text-zinc-300'} `}
                        >
                            <span>ドヨーン（縦線）</span>
                            <div className={`w-2 h-2 rounded-full ${panel.hasGloomLines ? 'bg-blue-400 animate-pulse' : 'bg-zinc-700'} `} />
                        </button>

                        {panel.hasGloomLines && (
                            <div className="mt-4 space-y-4 p-3 bg-zinc-800/50 rounded-lg border border-zinc-800 animate-in fade-in slide-in-from-top-2 duration-200">
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">本数</label><span className="text-[8px] text-blue-500 font-mono">{panel.gloomLineDensity ?? 60}</span></div>
                                    <input type="range" min="10" max="400" value={panel.gloomLineDensity ?? 60} onChange={(e) => updatePanel(panel.id, { gloomLineDensity: parseInt(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">長さ</label><span className="text-[8px] text-blue-500 font-mono">{Math.round((panel.gloomLineLength ?? 0.6) * 100)}%</span></div>
                                    <input type="range" min="0.1" max="1" step="0.05" value={panel.gloomLineLength ?? 0.6} onChange={(e) => updatePanel(panel.id, { gloomLineLength: parseFloat(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                                <div>
                                    <div className="flex justify-between mb-1"><label className="text-[8px] text-zinc-500 uppercase">濃さ</label><span className="text-[8px] text-blue-500 font-mono">{Math.round((panel.gloomLineOpacity ?? 0.6) * 100)}%</span></div>
                                    <input type="range" min="0.1" max="1" step="0.05" value={panel.gloomLineOpacity ?? 0.6} onChange={(e) => updatePanel(panel.id, { gloomLineOpacity: parseFloat(e.target.value) })} className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                </div>
                            </div>
                        )}
                    </div>
            </Section>

            <Section id="panel-fade" title="フェードアウト（複数選択可）" defaultOpen={false} active={fadeActive}>
                <div>
                    {(() => {
                        const activeDirs: FadeDirection[] = panel.fadeDirections && panel.fadeDirections.length > 0
                            ? panel.fadeDirections.filter(d => d !== 'none')
                            : panel.fadeDirection && panel.fadeDirection !== 'none'
                            ? [panel.fadeDirection]
                            : []
                        const toggle = (dir: Exclude<FadeDirection, 'none'>) => {
                            const next = activeDirs.includes(dir)
                                ? activeDirs.filter(d => d !== dir)
                                : [...activeDirs, dir]
                            updatePanel(panel.id, { fadeDirections: next, fadeDirection: next[0] ?? 'none' })
                        }
                        return (
                            <>
                                <div className="grid grid-cols-3 gap-1.5 w-fit mx-auto">
                                    <DirectionButton dir="top-left" icon={<ArrowUpLeft size={14} />} active={activeDirs.includes('top-left')} onToggle={() => toggle('top-left')} />
                                    <DirectionButton dir="top" icon={<ArrowUp size={14} />} active={activeDirs.includes('top')} onToggle={() => toggle('top')} />
                                    <DirectionButton dir="top-right" icon={<ArrowUpRight size={14} />} active={activeDirs.includes('top-right')} onToggle={() => toggle('top-right')} />
                                    <DirectionButton dir="left" icon={<ArrowLeft size={14} />} active={activeDirs.includes('left')} onToggle={() => toggle('left')} />
                                    <button
                                        onClick={() => updatePanel(panel.id, { fadeDirections: [], fadeDirection: 'none' })}
                                        title="クリア"
                                        className="w-6 h-6 flex items-center justify-center rounded border border-zinc-700 bg-zinc-800 text-zinc-500 hover:text-zinc-300 transition-all"
                                    >
                                        <CircleX size={14} />
                                    </button>
                                    <DirectionButton dir="right" icon={<ArrowRight size={14} />} active={activeDirs.includes('right')} onToggle={() => toggle('right')} />
                                    <DirectionButton dir="bottom-left" icon={<ArrowDownLeft size={14} />} active={activeDirs.includes('bottom-left')} onToggle={() => toggle('bottom-left')} />
                                    <DirectionButton dir="bottom" icon={<ArrowDown size={14} />} active={activeDirs.includes('bottom')} onToggle={() => toggle('bottom')} />
                                    <DirectionButton dir="bottom-right" icon={<ArrowDownRight size={14} />} active={activeDirs.includes('bottom-right')} onToggle={() => toggle('bottom-right')} />
                                </div>
                                {activeDirs.length > 0 && (
                                    <div className="animate-in fade-in zoom-in-95 duration-200 mt-3">
                                        <div className="flex justify-between mb-2">
                                            <label className="text-[10px] text-zinc-500 uppercase">フェードの強さ</label>
                                            <span className="text-[10px] text-blue-500 font-mono">{Math.round((panel.fadeStrength ?? 0.4) * 100)}%</span>
                                        </div>
                                        <input type="range" min="10" max="100" value={(panel.fadeStrength ?? 0.4) * 100} onChange={(e) => updatePanel(panel.id, { fadeStrength: parseInt(e.target.value) / 100 })} className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-blue-600" />
                                    </div>
                                )}
                            </>
                        )
                    })()}
                </div>
            </Section>

            <Section id="panel-fill" title="コマの地色" defaultOpen={false} active={fillActive}>
                <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="text-[10px] text-zinc-500 uppercase block mb-1">色</label>
                            <input
                                type="color"
                                value={panel.backgroundColor || '#ffffff'}
                                onChange={(e) => updatePanel(panel.id, { backgroundColor: e.target.value })}
                                className="w-full h-8 bg-zinc-900 border border-zinc-800 rounded p-1 cursor-pointer"
                            />
                        </div>
                        <div>
                            <label className="text-[10px] text-zinc-500 uppercase block mb-1">不透明度</label>
                            <div className="flex items-center gap-2">
                                <input
                                    type="range" min="0" max="1" step="0.05"
                                    value={panel.backgroundOpacity ?? 1}
                                    onChange={(e) => updatePanel(panel.id, { backgroundOpacity: parseFloat(e.target.value) })}
                                    className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-blue-600"
                                />
                            </div>
                        </div>
                    </div>

                    <div>
                        <label className="text-[10px] text-zinc-500 uppercase block mb-1">グラデーション</label>
                        <select
                            value={panel.bgGradientType || 'none'}
                            onChange={(e) => updatePanel(panel.id, { bgGradientType: e.target.value as GradientType })}
                            className="w-full bg-zinc-900 border border-zinc-800 rounded p-2 text-xs text-zinc-50 focus:outline-none focus:border-blue-500/50"
                        >
                            <option value="none">なし</option>
                            <option value="linear">線形</option>
                            <option value="radial">放射</option>
                        </select>
                    </div>

                    {(panel.bgGradientType && panel.bgGradientType !== 'none') && (
                        <div className="space-y-4 pt-2 animate-in fade-in slide-in-from-top-2 duration-200">
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="text-[10px] text-zinc-500 uppercase block mb-1">開始色</label>
                                    <input
                                        type="color"
                                        value={panel.bgGradientStartColor || panel.backgroundColor || '#ffffff'}
                                        onChange={(e) => updatePanel(panel.id, { bgGradientStartColor: e.target.value })}
                                        className="w-full h-8 bg-zinc-900 border border-zinc-800 rounded p-1 cursor-pointer"
                                    />
                                </div>
                                <div>
                                    <label className="text-[10px] text-zinc-500 uppercase block mb-1">終了色</label>
                                    <input
                                        type="color"
                                        value={panel.bgGradientEndColor || '#ffffff'}
                                        onChange={(e) => updatePanel(panel.id, { bgGradientEndColor: e.target.value })}
                                        className="w-full h-8 bg-zinc-900 border border-zinc-800 rounded p-1 cursor-pointer"
                                    />
                                </div>
                            </div>
                            {panel.bgGradientType === 'linear' && (
                                <div>
                                    <SliderField
                                        label="回転"
                                        display={<>{panel.bgGradientRotation ?? 0}°</>}
                                        value={panel.bgGradientRotation ?? 0}
                                        min={0}
                                        max={360}
                                        onChange={(v) => updatePanel(panel.id, { bgGradientRotation: v })}
                                    />
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </Section>

            <Section
                id="panel-shape"
                title="コマの形"
                defaultOpen={false}
                action={
                    <button onClick={() => removePanel(panel.id)} title="このコマを削除" className="p-1.5 text-zinc-600 hover:text-red-500 hover:bg-red-500/10 rounded-md transition-all">
                        <Trash2 size={14} />
                    </button>
                }
            >
                <div className="grid grid-cols-2 gap-2">
                    {PANEL_TYPE_OPTIONS.map(({ type, label, shortLabel }) => (
                        <button
                            key={type}
                            onClick={() => updatePanel(panel.id, { type })}
                            title={label}
                            className={`py-2 px-3 rounded-lg border text-[10px] font-bold transition-all flex items-center justify-center ${panel.type === type ? 'bg-blue-600 border-blue-500 text-white shadow-lg shadow-blue-900/40' : 'bg-zinc-800 border-zinc-700 text-zinc-500 hover:text-zinc-300'} `}
                        >
                            <span className="inline-flex items-center justify-center gap-2">
                                <PanelTypeIcon type={type} size={16} strokeWidth={2} />
                                <span className="text-[10px] font-medium">{shortLabel}</span>
                            </span>
                        </button>
                    ))}
                </div>
                <div className="pt-4">
                    <SliderField
                        label="回転"
                        display={<>{panel.rotation ?? 0}°</>}
                        value={panel.rotation ?? 0}
                        min={-180}
                        max={180}
                        onChange={(v) => updatePanel(panel.id, { rotation: v })}
                    />
                </div>
                {(panel.type === 'slanted' || panel.type === 'trapezoid-h' || panel.type === 'trapezoid-v') && (
                    <div className="space-y-4 pt-2">
                        <h4 className="text-[11px] font-bold text-zinc-300">形の調整</h4>
                    <div className="space-y-4">
                        {panel.type === 'slanted' && (
                            <div>
                                <SliderField
                                    label="傾き"
                                    display={<>{panel.slant}px</>}
                                    value={panel.slant}
                                    min={-200}
                                    max={200}
                                    onChange={(v) => updatePanel(panel.id, { slant: v })}
                                />
                            </div>
                        )}
                        {panel.type === 'trapezoid-h' && (
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <SliderField
                                        label="左上"
                                        display={<>{panel.slant}px</>}
                                        value={panel.slant}
                                        min={-200}
                                        max={200}
                                        onChange={(v) => updatePanel(panel.id, { slant: v })}
                                    />
                                </div>
                                <div>
                                    <SliderField
                                        label="右上"
                                        display={<>{panel.offsetB}px</>}
                                        value={panel.offsetB}
                                        min={-200}
                                        max={200}
                                        onChange={(v) => updatePanel(panel.id, { offsetB: v })}
                                    />
                                </div>
                                <div>
                                    <SliderField
                                        label="左下"
                                        display={<>{panel.offsetD}px</>}
                                        value={panel.offsetD}
                                        min={-200}
                                        max={200}
                                        onChange={(v) => updatePanel(panel.id, { offsetD: v })}
                                    />
                                </div>
                                <div>
                                    <SliderField
                                        label="右下"
                                        display={<>{panel.offsetC}px</>}
                                        value={panel.offsetC}
                                        min={-200}
                                        max={200}
                                        onChange={(v) => updatePanel(panel.id, { offsetC: v })}
                                    />
                                </div>
                            </div>
                        )}
                        {panel.type === 'trapezoid-v' && (
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <SliderField
                                        label="左上"
                                        display={<>{panel.slant}px</>}
                                        value={panel.slant}
                                        min={-200}
                                        max={200}
                                        onChange={(v) => updatePanel(panel.id, { slant: v })}
                                    />
                                </div>
                                <div>
                                    <SliderField
                                        label="左下"
                                        display={<>{panel.offsetB}px</>}
                                        value={panel.offsetB}
                                        min={-200}
                                        max={200}
                                        onChange={(v) => updatePanel(panel.id, { offsetB: v })}
                                    />
                                </div>
                                <div>
                                    <SliderField
                                        label="右下"
                                        display={<>{panel.offsetC}px</>}
                                        value={panel.offsetC}
                                        min={-200}
                                        max={200}
                                        onChange={(v) => updatePanel(panel.id, { offsetC: v })}
                                    />
                                </div>
                                <div>
                                    <SliderField
                                        label="右上"
                                        display={<>{panel.offsetD}px</>}
                                        value={panel.offsetD}
                                        min={-200}
                                        max={200}
                                        onChange={(v) => updatePanel(panel.id, { offsetD: v })}
                                    />
                                </div>
                            </div>
                        )}
                    </div>
                    </div>
                )}
                <h4 className="text-[11px] font-bold text-zinc-300 pt-2">大きさ</h4>
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className="text-[10px] text-zinc-500 uppercase block mb-1">幅</label>
                        <input
                            type="number"
                            value={panel.width}
                            onChange={(e) => updatePanel(panel.id, { width: parseInt(e.target.value) })}
                            className="w-full bg-zinc-900 border border-zinc-800 rounded p-2 text-xs text-zinc-50 focus:outline-none focus:border-blue-500/50"
                        />
                    </div>
                    <div>
                        <label className="text-[10px] text-zinc-500 uppercase block mb-1">高さ</label>
                        <input
                            type="number"
                            value={panel.height}
                            onChange={(e) => updatePanel(panel.id, { height: parseInt(e.target.value) })}
                            className="w-full bg-zinc-900 border border-zinc-800 rounded p-2 text-xs text-zinc-50 focus:outline-none focus:border-blue-500/50"
                        />
                    </div>
                </div>
            </Section>

            <Section id="panel-stroke" title="枠線" defaultOpen={false}>
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className="text-[10px] text-zinc-500 uppercase block mb-1">色</label>
                        <input
                            type="color"
                            value={panel.strokeColor || '#000000'}
                            onChange={(e) => updatePanel(panel.id, { strokeColor: e.target.value })}
                            className="w-full h-8 bg-zinc-900 border border-zinc-800 rounded p-1 cursor-pointer"
                        />
                    </div>
                    <div>
                        <SliderField
                            label="太さ"
                            display={<>{panel.strokeWidth}px</>}
                            value={panel.strokeWidth}
                            min={0}
                            max={20}
                            step={0.5}
                            onChange={(v) => updatePanel(panel.id, { strokeWidth: v })}
                        />
                    </div>
                </div>
            </Section>

            <Section id="panel-order" title="コマの重なり順" defaultOpen={false}>
                <div className="grid grid-cols-2 gap-2">
                    <button
                        onClick={() => reorderPanel(panel.id, 'front')}
                        className="py-2 px-3 rounded-lg border text-[10px] font-bold transition-all bg-zinc-800 border-zinc-700 text-zinc-300 hover:text-zinc-50 hover:bg-zinc-700 flex items-center justify-center"
                        title="最前面へ"
                    >
                        <ChevronsUp size={16} />
                    </button>
                    <button
                        onClick={() => reorderPanel(panel.id, 'back')}
                        className="py-2 px-3 rounded-lg border text-[10px] font-bold transition-all bg-zinc-800 border-zinc-700 text-zinc-300 hover:text-zinc-50 hover:bg-zinc-700 flex items-center justify-center"
                        title="最背面へ"
                    >
                        <ChevronsDown size={16} />
                    </button>
                    <button
                        onClick={() => reorderPanel(panel.id, 'up')}
                        className="py-2 px-3 rounded-lg border text-[10px] font-bold transition-all bg-zinc-800 border-zinc-700 text-zinc-300 hover:text-zinc-50 hover:bg-zinc-700 flex items-center justify-center"
                        title="1つ前へ"
                    >
                        <ArrowUp size={16} />
                    </button>
                    <button
                        onClick={() => reorderPanel(panel.id, 'down')}
                        className="py-2 px-3 rounded-lg border text-[10px] font-bold transition-all bg-zinc-800 border-zinc-700 text-zinc-300 hover:text-zinc-50 hover:bg-zinc-700 flex items-center justify-center"
                        title="1つ後ろへ"
                    >
                        <ArrowDown size={16} />
                    </button>
                </div>
            </Section>
        </div>
    )
}

export default PanelSettings
