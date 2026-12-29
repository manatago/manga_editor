import React from 'react'
import { X } from 'lucide-react'
import type { ProjectKind } from '../store/types'

/** 作品の種類ごとの説明。新規作成の窓と、設定の切り替えで共通に使う */
export const PROJECT_KINDS: { kind: ProjectKind; title: string; lines: string[] }[] = [
    {
        kind: 'mono',
        title: '白黒漫画',
        lines: ['仕上げをそろえる・漫画化・トーンを使う', '絵は自分で用意して入れる']
    },
    {
        kind: 'color',
        title: 'カラー作品',
        lines: ['仕上げ・漫画化・トーンは隠す', '絵はカラーのまま使う（NovelAI 向け）']
    }
]

/** 新規作成のとき、作品の種類を選ぶ窓。選んだら保存先のフォルダ選びへ進む */
export const ProjectKindModal: React.FC<{ isOpen: boolean; onClose: () => void; onPick: (kind: ProjectKind) => void }> = ({
    isOpen,
    onClose,
    onPick
}) => {
    if (!isOpen) return null
    return (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 backdrop-blur-sm p-6" onClick={onClose}>
            <div className="w-[520px] max-w-full rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
                    <h2 className="text-sm font-bold text-zinc-100">どちらの作品を作りますか</h2>
                    <button type="button" onClick={onClose} className="rounded-full p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-50" title="やめる">
                        <X size={16} />
                    </button>
                </div>
                <div className="p-4 grid grid-cols-2 gap-3">
                    {PROJECT_KINDS.map((k) => (
                        <button
                            key={k.kind}
                            type="button"
                            onClick={() => onPick(k.kind)}
                            className="text-left rounded-xl border border-zinc-700 bg-zinc-800/60 hover:bg-zinc-800 hover:border-blue-500 p-4 transition-colors"
                        >
                            <span className="block text-sm font-bold text-zinc-100 mb-2">{k.title}</span>
                            {k.lines.map((l) => (
                                <span key={l} className="block text-[11px] text-zinc-400 leading-relaxed">
                                    {l}
                                </span>
                            ))}
                        </button>
                    ))}
                </div>
                <p className="px-5 pb-4 text-[11px] text-zinc-500">あとから「設定」で変えられます。変えても絵やコマはそのままです。</p>
            </div>
        </div>
    )
}
