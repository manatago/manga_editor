import React, { useEffect, useState } from 'react'
import { Scissors } from 'lucide-react'
import type { Panel } from '../../store/types'
import { useMangaStore } from '../../store/useMangaStore'
import { DERIVED_IMAGE_RESET } from '../../store/panelImage'
import { confirmMessage } from '../../utils/dialogs'
import { isMatteOn } from '../PanelProtrudeImage'
import { SliderField } from './SliderField'
import {
    DEFAULT_MATTE_SHRINK,
    clearMatte,
    rebuildCutout,
    separatePerson,
    useMatteUi
} from '../../utils/matte/personCutout'

const BTN =
    'w-full py-2 px-3 rounded-lg border text-[11px] font-bold transition-all bg-zinc-800 border-zinc-700 text-zinc-300 hover:text-zinc-50 hover:bg-zinc-700 disabled:opacity-50'
const TOGGLE = (on: boolean): string =>
    `w-full py-2 px-3 rounded-lg border text-[11px] font-bold transition-all flex items-center justify-between ${on ? 'bg-blue-600/10 border-blue-600/50 text-blue-400' : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200'}`
const HINT = 'text-[10px] text-zinc-500 leading-relaxed'

/**
 * 「人物と背景を分ける」設定（.ora 以外のコマ用）。
 * 自動で人物を切り分け、背景だけ薄める／ぼかす／隠す（トーンに置き換える）、コマからのはみ出し、切り抜きを扱う。
 */
export const PanelMatteSection: React.FC<{ panel: Panel }> = ({ panel }) => {
    const updatePanel = useMangaStore((s) => s.updatePanel)
    const openPanelWandEditor = useMangaStore((s) => s.openPanelWandEditor)
    const projectPath = useMangaStore((s) => s.currentProjectPath)
    const busy = useMatteUi((s) => !!s.busy[panel.id])
    const download = useMatteUi((s) => s.download)
    const on = isMatteOn(panel)
    const savedShrink = panel.matteShrink ?? DEFAULT_MATTE_SHRINK
    const [shrink, setShrink] = useState(savedShrink)
    useEffect(() => setShrink(savedShrink), [savedShrink, panel.id])

    const commitShrink = (): void => {
        if (shrink !== savedShrink && !busy) void rebuildCutout(panel.id, shrink)
    }

    const makeCutoutImage = async (): Promise<void> => {
        if (!panel.protrudeImagePath) return
        const ok = await confirmMessage(
            'コマの画像を「背景を消した人物だけの画像」に入れ替えます。\n元の画像のファイルは作品フォルダに残り、「元に戻す」でも戻せます。',
            { title: '背景を消す' }
        )
        if (!ok) return
        // 位置・大きさはそのまま、画像だけ切り抜きに入れ替える（切り分けの記録は外す）
        updatePanel(panel.id, { ...DERIVED_IMAGE_RESET, matteHideBg: undefined, imagePath: panel.protrudeImagePath }, true)
    }

    return (
        <div className="mt-4 p-3 bg-zinc-800/50 rounded-lg border border-zinc-800 space-y-3">
            <h4 className="text-[11px] font-bold text-blue-400 tracking-wide flex items-center gap-1.5">
                <Scissors size={12} />
                人物と背景を分ける
            </h4>

            {download && (
                <div className="space-y-1.5">
                    <div className="flex justify-between text-[10px] text-zinc-400">
                        <span>切り分け用のデータをダウンロード中（最初の 1 回だけ）</span>
                        <span className="font-mono">{Math.round((download.received / Math.max(1, download.total)) * 100)}%</span>
                    </div>
                    <div className="h-1.5 bg-zinc-800 rounded overflow-hidden">
                        <div className="h-full bg-blue-600" style={{ width: `${(download.received / Math.max(1, download.total)) * 100}%` }} />
                    </div>
                    <button className={BTN} onClick={() => void window.electron.matteDownloadCancel()}>
                        ダウンロードをやめる
                    </button>
                </div>
            )}

            {!on ? (
                <>
                    <button className={BTN} disabled={busy || !projectPath} onClick={() => void separatePerson(panel.id)}>
                        {busy ? (download ? 'ダウンロード中…' : '切り分け中…（10〜20 秒）') : '人物を自動で切り分ける'}
                    </button>
                    <p className={HINT}>
                        人物の形を自動で作ります。背景だけ薄める・ぼかす・トーンに置き換える、コマからはみ出す、背景を消す、が使えるようになります。元の画像は変わりません。
                    </p>
                </>
            ) : (
                <>
                    <button className={TOGGLE(!!panel.imageProtrude)} onClick={() => updatePanel(panel.id, { imageProtrude: !panel.imageProtrude })}>
                        <span>コマからはみ出す</span>
                        <div className={`w-2 h-2 rounded-full ${panel.imageProtrude ? 'bg-blue-400' : 'bg-zinc-700'}`} />
                    </button>

                    <div className="space-y-2 pt-1">
                        <h5 className="text-[10px] font-bold text-zinc-300">元の絵の背景</h5>
                        <button
                            className={TOGGLE(!!panel.matteHideBg)}
                            onClick={() => updatePanel(panel.id, { matteHideBg: !panel.matteHideBg })}
                            title="元の背景を隠し、人物の後ろにはコマの背景色と背景トーンだけを出します"
                        >
                            <span>元の背景を隠す（トーンに置き換える）</span>
                            <div className={`w-2 h-2 rounded-full ${panel.matteHideBg ? 'bg-blue-400' : 'bg-zinc-700'}`} />
                        </button>
                        {!panel.matteHideBg && (
                            <>
                                <div>
                                    <SliderField
                                        label="背景の濃さ"
                                        display={`${Math.round((panel.protrudeBgOpacity ?? 1) * 100)}%`}
                                        value={panel.protrudeBgOpacity ?? 1}
                                        min={0}
                                        max={1}
                                        step={0.05}
                                        onChange={(v) => updatePanel(panel.id, { protrudeBgOpacity: v })}
                                    />
                                </div>
                                <div>
                                    <SliderField
                                        label="背景のぼかし"
                                        display={`${panel.protrudeBgBlur ?? 0}px`}
                                        value={panel.protrudeBgBlur ?? 0}
                                        min={0}
                                        max={40}
                                        onChange={(v) => updatePanel(panel.id, { protrudeBgBlur: v })}
                                    />
                                </div>
                            </>
                        )}
                        <p className={HINT}>
                            トーンは「背景ライブラリ」で選びます。適用先を「コマ・背景」にすると人物の後ろ全体に、「コマ・間」にすると元の背景の上・人物の下に入ります。雨や砂嵐などのエフェクトは、下の「エフェクトを人物の背面に」を ON にすると背景と人物の間に入ります。
                        </p>
                    </div>

                    <div className="space-y-2 pt-1">
                        <h5 className="text-[10px] font-bold text-zinc-300">人物の形</h5>
                        <div onPointerUp={commitShrink} onKeyUp={commitShrink}>
                            <SliderField
                                label="縁を削る"
                                display={`${shrink}px`}
                                value={shrink}
                                min={0}
                                max={6}
                                step={1}
                                onChange={setShrink}
                                disabled={busy || !panel.matteMaskPath}
                            />
                        </div>
                        <p className={HINT}>人物の縁に背景のもやが残るときに増やします。変えると形を作り直すので、ワンドでの手直しは消えます。</p>
                        <button className={BTN} disabled={busy} onClick={() => openPanelWandEditor(panel.id)}>
                            形を手直しする（ワンド）
                        </button>
                        <button className={BTN} disabled={busy} onClick={() => void separatePerson(panel.id)}>
                            {busy ? '作り直し中…' : '切り分けをやり直す'}
                        </button>
                    </div>

                    <div className="space-y-2 pt-1">
                        <button className={BTN} disabled={busy} onClick={() => void makeCutoutImage()}>
                            背景を消した画像にする（切り抜き）
                        </button>
                        <button className={BTN} disabled={busy} onClick={() => clearMatte(panel.id)}>
                            切り分けをやめる
                        </button>
                    </div>
                </>
            )}
        </div>
    )
}
