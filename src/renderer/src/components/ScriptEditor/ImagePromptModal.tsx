import React, { useEffect, useRef, useState } from 'react'
import { ImageIcon, Loader2, X } from 'lucide-react'
import { useMangaStore } from '../../store/useMangaStore'
import type { PanelImagePrompts } from '../../store/types'
import {
    IMAGE_PROMPT_SCHEMA,
    IMAGE_PROMPT_SYSTEM,
    PROMPT_CHUNK_PAGES,
    buildImagePromptRequest,
    collectPanels,
    normalizeImagePrompts
} from '../../utils/storyDraft/imagePrompts'

type Scope = 'page' | 'chapter'

/**
 * コマごとの画像プロンプトを AI に作らせる。
 * 絵のメモ（構図・人物・背景）から、人物用と背景用を別々に、imgcreate 用と NovelAI 用の 2 つの書き方で作る。
 */
export const ImagePromptModal: React.FC<{ pageId: string | null; onClose: () => void }> = ({ pageId, onClose }) => {
    const pages = useMangaStore((s) => s.pages)
    const chapters = useMangaStore((s) => s.chapters)
    const referenceCharacters = useMangaStore((s) => s.referenceCharacters)
    const setPanelImagePrompts = useMangaStore((s) => s.setPanelImagePrompts)

    const [scope, setScope] = useState<Scope>('page')
    const [onlyMissing, setOnlyMissing] = useState(false)
    const [busy, setBusy] = useState<null | { label: string; startedAt: number }>(null)
    const [elapsed, setElapsed] = useState(0)
    const [message, setMessage] = useState('')
    const cancelledRef = useRef(false)

    useEffect(() => {
        if (!busy) return
        setElapsed(0)
        const t = setInterval(() => setElapsed(Math.floor((Date.now() - busy.startedAt) / 1000)), 1000)
        return () => clearInterval(t)
    }, [busy])
    useEffect(() => setMessage(''), [pageId])

    const page = pages.find((p) => p.id === pageId)
    if (!page) return null
    const chapter = chapters.find((c) => c.id === page.chapterId)
    // 章なしのページは、章なしのページ同士を 1 つのまとまりとして扱う
    const group = pages.filter((p) => (chapter ? p.chapterId === chapter.id : !chapters.some((c) => c.id === p.chapterId)))
    const targets = scope === 'page' ? [page] : group
    const count = collectPanels(targets, { onlyMissing }).reduce((n, x) => n + x.refs.length, 0)

    const run = async (): Promise<void> => {
        setMessage('')
        cancelledRef.current = false
        const collected = collectPanels(targets, { onlyMissing })
        let made = 0
        let failure = ''
        try {
            for (let start = 0; start < collected.length; start += PROMPT_CHUNK_PAGES) {
                const chunk = collected.slice(start, start + PROMPT_CHUNK_PAGES)
                const refs = chunk.flatMap((c) => c.refs)
                if (refs.length === 0) continue
                setBusy({
                    label: `画像プロンプトを作っています（${start + 1}〜${Math.min(collected.length, start + PROMPT_CHUNK_PAGES)} / ${collected.length} ページ）`,
                    startedAt: Date.now()
                })
                const res = await window.electron.storyDraftGenerate({
                    system: IMAGE_PROMPT_SYSTEM,
                    prompt: buildImagePromptRequest(
                        chunk.flatMap((c) => c.items),
                        referenceCharacters
                    ),
                    schema: IMAGE_PROMPT_SCHEMA
                })
                if (!res.ok) {
                    failure = res.error
                    break
                }
                const byKey = normalizeImagePrompts(res.data)
                const byPanelId = new Map<string, PanelImagePrompts>()
                for (const r of refs) {
                    const p = byKey.get(r.key)
                    if (p) byPanelId.set(r.panelId, p)
                }
                // できたぶんから入れていく（途中で止まっても、そこまでは残る）
                setPanelImagePrompts(byPanelId)
                made += byPanelId.size
                if (cancelledRef.current) {
                    failure = 'キャンセルしました。'
                    break
                }
            }
        } finally {
            setBusy(null)
        }
        if (failure) setMessage(`${made} コマぶんを作ったところで止まりました: ${failure}`)
        else if (made === 0) setMessage('作れるコマがありませんでした（絵のメモのあるコマが対象です）。')
        else onClose()
    }

    const radio = (value: Scope, label: string): React.ReactElement => (
        <label className="flex items-center gap-2 text-xs text-zinc-200">
            <input type="radio" checked={scope === value} onChange={() => setScope(value)} disabled={!!busy} />
            {label}
        </label>
    )

    return (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-6">
            <div className="w-full max-w-xl flex flex-col rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 shadow-2xl">
                <div className="h-12 shrink-0 flex items-center justify-between gap-3 px-4 border-b border-zinc-800">
                    <div className="flex items-center gap-2 text-sm font-medium">
                        <ImageIcon size={15} className="text-indigo-400" /> 画像プロンプトを作る
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={!!busy}
                        className="p-1 rounded text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-30"
                        title="閉じる"
                    >
                        <X size={16} />
                    </button>
                </div>
                <div className="p-4 space-y-3">
                    <p className="text-xs text-zinc-400">
                        各コマの「絵のメモ」から、画像を作るためのプロンプトを作ります。人物が 1 人のコマは背景込みで 1
                        つ、2 人以上のコマは人物ごとと背景を別々に、imgcreate 用と NovelAI 用の 2 つの書き方で出ます。できたプロンプトは各コマの絵のメモの下に出て、直したりコピーしたりできます。
                    </p>
                    <div className="space-y-1.5">
                        {radio('page', `このページ（${page.name}）`)}
                        {radio('chapter', `${chapter ? chapter.name || '名前なしの章' : '章なし'} の全ページ（${group.length} ページ）`)}
                    </div>
                    <label className="flex items-center gap-2 text-xs text-zinc-300">
                        <input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} disabled={!!busy} />
                        まだプロンプトの無いコマだけ作る（作ってあるコマはそのまま）
                    </label>
                    <p className="text-[11px] text-zinc-500">
                        対象: {count} コマ。キャラ登録にある人物は、見た目（髪・服など）を書かず、姿勢・表情・カメラだけを書きます（見た目は
                        imgcreate のキャラ登録や、漫画野郎のキャラ登録のプロンプトに任せます）。
                    </p>
                    {message && (
                        <div className="rounded border border-red-900 bg-red-950/40 px-3 py-2 text-xs text-red-200 whitespace-pre-wrap">{message}</div>
                    )}
                </div>
                <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-t border-zinc-800">
                    <div className="min-w-0 text-xs text-zinc-400">
                        {busy ? (
                            <span className="flex items-center gap-2">
                                <Loader2 size={14} className="animate-spin shrink-0" />
                                <span className="truncate">
                                    {busy.label}… {elapsed}秒
                                </span>
                            </span>
                        ) : (
                            'この Mac の Claude Code で作ります（利用中のプランの枠を使います）。'
                        )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        {busy && (
                            <button
                                type="button"
                                onClick={() => {
                                    cancelledRef.current = true
                                    void window.electron.storyDraftCancel()
                                }}
                                className="text-xs px-3 py-1.5 rounded border border-zinc-700 hover:bg-zinc-800 text-zinc-200"
                            >
                                中断
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={run}
                            disabled={!!busy || count === 0}
                            className="text-xs px-3 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-40"
                        >
                            作る
                        </button>
                    </div>
                </div>
            </div>
        </div>
    )
}

export default ImagePromptModal
