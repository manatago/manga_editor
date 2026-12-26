import React, { useMemo, useRef, useState } from 'react'
import { Loader2, Wand2, X } from 'lucide-react'
import { useMangaStore } from '../store/useMangaStore'
import { confirmMessage, showError } from '../utils/dialogs'
import { FINISH_GRADS, FINISH_LINES, FINISH_LOOKS, FINISH_PITCHES, type FinishSettings } from '../utils/manga/finishCore'
import {
    applyFinishToPanel,
    applyFinishToTargets,
    canFinish,
    finishTargets,
    isFinished,
    loadFinishSettings,
    removeFinish,
    saveFinishSettings,
    unlockFinish
} from '../utils/manga/applyFinish'

function Choice<T extends string | number>({
    label,
    value,
    options,
    onChange,
    disabled
}: {
    label: string
    value: T
    options: { value: T; label: string }[]
    onChange: (v: T) => void
    disabled: boolean
}): React.ReactElement {
    return (
        <div className="flex items-center gap-2">
            <span className="w-20 shrink-0 text-[11px] text-zinc-400">{label}</span>
            <div className="flex flex-1 gap-1">
                {options.map((o) => (
                    <button
                        key={String(o.value)}
                        type="button"
                        disabled={disabled}
                        onClick={() => onChange(o.value)}
                        className={`flex-1 rounded px-1 py-1 text-[11px] border disabled:opacity-50 ${
                            value === o.value
                                ? 'bg-indigo-600 border-indigo-500 text-white font-bold'
                                : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                        }`}
                    >
                        {o.label}
                    </button>
                ))}
            </div>
        </div>
    )
}

/**
 * 「仕上げをそろえる」: 作品のコマを、同じ設定で 白・トーン・黒ベタ＋網点 の絵にする。
 * 結果を見ながら調整できるよう、画面をふさがない小さな窓にしてある。
 */
export const FinishPanel: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
    const pages = useMangaStore((s) => s.pages)
    const currentPageId = useMangaStore((s) => s.currentPageId)
    const projectPath = useMangaStore((s) => s.currentProjectPath)
    const selectedPanelId = useMangaStore((s) => s.selectedPanelId)
    const [settings, setSettings] = useState<FinishSettings>(loadFinishSettings)
    const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
    const stopRef = useRef(false)

    const page = pages.find((p) => p.id === currentPageId)
    const counts = useMemo(() => {
        const all = pages.flatMap((p) => p.panels).filter(canFinish)
        return {
            all: all.length,
            done: all.filter((x) => isFinished(x, settings)).length,
            locked: all.filter((x) => x.finishLocked).length
        }
    }, [pages, settings])

    if (!isOpen) return null
    const busy = !!progress
    const selected = page?.panels.find((x) => x.id === selectedPanelId && canFinish(x))

    /** 選んでいるコマにだけ、いまの設定でかけて固定する（まとめてかけるときに上書きされない） */
    const runSelected = async (): Promise<void> => {
        if (busy || !page || !selected) return
        if (!projectPath) {
            await showError('作品を保存してから使ってください（仕上げた絵を作品のフォルダに置くため）')
            return
        }
        setProgress({ done: 0, total: 1 })
        try {
            if (!(await applyFinishToPanel(page.id, selected.id, settings, true, true))) await showError('仕上げられませんでした')
        } catch (e) {
            await showError('仕上げに失敗しました: ' + (e instanceof Error ? e.message : String(e)))
        } finally {
            setProgress(null)
        }
    }

    const change = (patch: Partial<FinishSettings>): void => {
        const next = { ...settings, ...patch }
        setSettings(next)
        saveFinishSettings(next)
    }

    const run = async (scope: 'page' | 'all'): Promise<void> => {
        if (busy) return
        if (!projectPath) {
            await showError('作品を保存してから使ってください（仕上げた絵を作品のフォルダに置くため）')
            return
        }
        const scopePages = scope === 'page' ? (page ? [page] : []) : pages
        // ページ単位は必ずかけ直す（設定を変えて見比べるため）。作品全体は、もう仕上がっているコマを飛ばす
        const targets = finishTargets(scopePages, settings, scope === 'all')
        if (targets.length === 0) {
            await showError(scope === 'all' ? 'すべてのコマが、いまの設定で仕上がっています' : 'このページに、画像の入ったコマがありません', 'お知らせ')
            return
        }
        if (scope === 'all' && !(await confirmMessage(`${targets.length} コマに仕上げをかけます。元の画像は残るので、あとで外せます。`))) return
        stopRef.current = false
        setProgress({ done: 0, total: targets.length })
        try {
            const res = await applyFinishToTargets(
                targets,
                settings,
                (done, total) => setProgress({ done, total }),
                () => stopRef.current
            )
            if (res.failed > 0) await showError(`${res.failed} コマは仕上げられませんでした（作品のフォルダの外にある画像など）`)
        } finally {
            setProgress(null)
        }
    }

    const remove = async (scope: 'page' | 'all'): Promise<void> => {
        if (busy) return
        if (scope === 'all' && !(await confirmMessage('作品全体の仕上げを外して、元の絵に戻します。'))) return
        removeFinish(scope === 'page' ? (page ? [page] : []) : pages)
    }

    return (
        <div className="fixed left-[19rem] bottom-4 z-[60] w-[21rem] rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl">
            <div className="flex items-center justify-between px-3 py-2 border-b border-zinc-800">
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                    <Wand2 size={15} className="text-indigo-400" /> 仕上げをそろえる
                </div>
                <button type="button" onClick={onClose} disabled={busy} className="p-1 rounded text-zinc-400 hover:text-white disabled:opacity-40" title="閉じる">
                    <X size={15} />
                </button>
            </div>
            <div className="p-3 space-y-2.5">
                <p className="text-[11px] leading-relaxed text-zinc-400">
                    コマの絵を、白・トーン・黒ベタと網点にそろえます。網点の大きさは作品全体で同じになります。元の画像は残ります。
                </p>
                <Choice label="網点" value={settings.pitch} options={FINISH_PITCHES} onChange={(v) => change({ pitch: v })} disabled={busy} />
                <Choice
                    label="濃さ"
                    value={settings.look}
                    options={FINISH_LOOKS.map((l) => ({ value: l.key, label: l.label }))}
                    onChange={(v) => change({ look: v })}
                    disabled={busy}
                />
                <Choice
                    label="階調"
                    value={settings.grad}
                    options={FINISH_GRADS.map((l) => ({ value: l.key, label: l.label }))}
                    onChange={(v) => change({ grad: v })}
                    disabled={busy}
                />
                <Choice
                    label="線"
                    value={settings.lines}
                    options={FINISH_LINES.map((l) => ({ value: l.key, label: l.label }))}
                    onChange={(v) => change({ lines: v })}
                    disabled={busy}
                />
                <div className="flex items-center gap-2">
                    <span className="w-20 shrink-0 text-[11px] text-zinc-400">背景を薄く</span>
                    <input
                        type="range"
                        min={0}
                        max={70}
                        step={5}
                        value={Math.round(settings.bgLighten * 100)}
                        disabled={busy}
                        onChange={(e) => change({ bgLighten: parseInt(e.target.value) / 100 })}
                        className="flex-1 h-1 accent-indigo-500"
                    />
                    <span className="w-8 text-right text-[11px] text-zinc-300">{Math.round(settings.bgLighten * 100)}%</span>
                </div>
                <p className="text-[10px] leading-relaxed text-zinc-500">
                    人物と背景は自動で見分けます。人物が大きいコマほど背景を薄くし、風景のコマはそのまま見せます。
                </p>

                {busy ? (
                    <div className="flex items-center gap-2 rounded bg-zinc-800 px-2 py-2 text-[11px] text-zinc-200">
                        <Loader2 size={14} className="animate-spin" />
                        <span className="flex-1">
                            仕上げ中… {progress!.done} / {progress!.total} コマ
                        </span>
                        <button type="button" onClick={() => (stopRef.current = true)} className="rounded border border-zinc-600 px-2 py-0.5 hover:bg-zinc-700">
                            やめる
                        </button>
                    </div>
                ) : (
                    <>
                        <div className="flex gap-2">
                            <button type="button" onClick={() => run('page')} className="flex-1 rounded bg-indigo-600 px-2 py-1.5 text-xs font-bold text-white hover:bg-indigo-500">
                                このページにかける
                            </button>
                            <button type="button" onClick={() => run('all')} className="flex-1 rounded border border-indigo-500 px-2 py-1.5 text-xs font-bold text-indigo-200 hover:bg-indigo-950">
                                作品全体にかける
                            </button>
                        </div>
                        <div className="rounded border border-zinc-800 p-2 space-y-1.5">
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={runSelected}
                                    disabled={!selected}
                                    className="flex-1 rounded border border-zinc-600 px-2 py-1 text-[11px] font-bold text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                                >
                                    選んだコマにだけかける
                                </button>
                                {selected?.finishLocked && page && (
                                    <button
                                        type="button"
                                        onClick={() => unlockFinish(page.id, selected.id)}
                                        className="rounded border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                                    >
                                        固定を外す
                                    </button>
                                )}
                            </div>
                            <p className="text-[10px] leading-relaxed text-zinc-500">
                                {selected
                                    ? selected.finishLocked
                                        ? 'このコマは個別に決めてあります。上の「このページ／作品全体」では変わりません。'
                                        : 'いまの設定でこのコマだけ仕上げて固定します。あとで全体にかけても、このコマは変わりません。'
                                    : 'コマを選ぶと、そのコマだけ別の設定で仕上げられます（顔のアップは「なめらか」など）。'}
                                {counts.locked > 0 ? `　個別に決めたコマ: ${counts.locked}` : ''}
                            </p>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-zinc-500">
                            <span>
                                いまの設定で仕上がっているコマ: {counts.done} / {counts.all}
                            </span>
                            <span className="flex gap-2">
                                <button type="button" onClick={() => remove('page')} className="hover:text-zinc-200 underline">
                                    このページを外す
                                </button>
                                <button type="button" onClick={() => remove('all')} className="hover:text-zinc-200 underline">
                                    全部外す
                                </button>
                            </span>
                        </div>
                    </>
                )}
            </div>
        </div>
    )
}

export default FinishPanel
