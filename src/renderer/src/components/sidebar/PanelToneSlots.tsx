import React from 'react'
import { Panel, useMangaStore } from '../../store/useMangaStore'
import { SCREEN_TONE_CATALOG, getCustomToneId, isCustomTonePath, parseBuiltinToneId } from '../../utils/screenToneCatalog'

/** 背景ライブラリを、適用先を選んだ状態で開く合図（SidebarLeft が受け取る） */
export const OPEN_TONE_LIBRARY_EVENT = 'mangas:open-tone-library'
export type ToneLibraryTarget = 'panel-bg' | 'panel-mid' | 'panel-fg'

const SLOTS: { target: ToneLibraryTarget; label: string; hint: string; path: (p: Panel) => string | undefined; clear: Partial<Panel> }[] = [
    { target: 'panel-fg', label: '前面', hint: '絵の上に重ねる', path: (p) => p.fgTonePath, clear: { fgTonePath: undefined } },
    { target: 'panel-mid', label: '間', hint: '元の背景の上・人物の下', path: (p) => p.midTonePath, clear: { midTonePath: undefined } },
    { target: 'panel-bg', label: '背景', hint: '絵の後ろ全体', path: (p) => p.backgroundImagePath, clear: { backgroundImagePath: undefined } }
]

/** コマに入っているトーン（前面・間・背景）を見せ、そこから背景ライブラリを開く */
export const PanelToneSlots: React.FC<{ panel: Panel; updatePanel: (id: string, updates: Partial<Panel>) => void }> = ({ panel, updatePanel }) => {
    const customTones = useMangaStore((s) => s.customTones)
    const nameOf = (path: string): string => {
        const builtin = parseBuiltinToneId(path)
        if (builtin) return SCREEN_TONE_CATALOG.find((e) => e.id === builtin)?.name ?? 'トーン'
        if (isCustomTonePath(path)) return customTones.find((t) => t.id === getCustomToneId(path))?.name ?? 'カスタムトーン'
        return path.split(/[\\/]/).pop() ?? '画像'
    }
    const open = (target: ToneLibraryTarget): void => {
        window.dispatchEvent(new CustomEvent<ToneLibraryTarget>(OPEN_TONE_LIBRARY_EVENT, { detail: target }))
    }
    return (
        <div className="space-y-1.5">
            {SLOTS.map((slot) => {
                const path = slot.path(panel)
                return (
                    <div key={slot.target} className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => open(slot.target)}
                            title={`${slot.hint}。押すと背景ライブラリが開きます`}
                            className={`flex-1 min-w-0 flex items-center gap-2 py-1.5 px-2 rounded-lg border text-[11px] text-left transition-all ${path ? 'bg-blue-600/10 border-blue-600/50 text-blue-300' : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200'}`}
                        >
                            <span className="shrink-0 w-8 font-bold">{slot.label}</span>
                            <span className="truncate">{path ? nameOf(path) : 'なし（選ぶ）'}</span>
                        </button>
                        {path && (
                            <button
                                type="button"
                                onClick={() => updatePanel(panel.id, slot.clear)}
                                title="このトーンを外す"
                                className="shrink-0 px-2 py-1.5 rounded-lg border border-zinc-700 bg-zinc-800 text-[11px] text-zinc-400 hover:text-red-400"
                            >
                                外す
                            </button>
                        )}
                    </div>
                )
            })}
            <p className="text-[9px] text-zinc-500 leading-relaxed">濃さ・大きさ・角度などは背景ライブラリの中で調整します。</p>
        </div>
    )
}
