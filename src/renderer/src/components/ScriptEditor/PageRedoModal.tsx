import React, { useEffect, useState } from 'react'
import { Loader2, RefreshCw, X } from 'lucide-react'
import { useMangaStore } from '../../store/useMangaStore'
import { buildDraftSchema, buildDraftSystem, buildPageRedoPrompt, normalizeDraft, promptOptionsForBackend } from '../../utils/storyDraft/draft'
import { buildPagesFromDraft } from '../../utils/storyDraft/buildPages'
import { countPagesWithArt, pageContent } from '../../utils/chapters'

/**
 * 1 ページだけを AI に作り直させる。
 * いまのページの中身を土台に、このページ用の「修正の指示」だけを直す。前後のページは変えない。
 * 指示はページに保存されるので、同じ指示を少しずつ直して何度でも作り直せる。
 */
export const PageRedoModal: React.FC<{ pageId: string | null; onClose: () => void }> = ({ pageId, onClose }) => {
    const pages = useMangaStore((s) => s.pages)
    const chapters = useMangaStore((s) => s.chapters)
    const referenceCharacters = useMangaStore((s) => s.referenceCharacters)
    const templates = useMangaStore((s) => s.templates)
    const updatePage = useMangaStore((s) => s.updatePage)
    const replacePage = useMangaStore((s) => s.replacePage)

    const [startedAt, setStartedAt] = useState<number | null>(null)
    const [elapsed, setElapsed] = useState(0)
    const [error, setError] = useState('')
    const [keepLines, setKeepLines] = useState(false)

    useEffect(() => {
        if (startedAt === null) return
        setElapsed(0)
        const t = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000)
        return () => clearInterval(t)
    }, [startedAt])

    const index = pages.findIndex((p) => p.id === pageId)
    const page = index >= 0 ? pages[index] : undefined
    if (!page) return null

    const chapter = chapters.find((c) => c.id === page.chapterId)
    // 章なしのページは、章なしのページ同士を 1 つのまとまりとして扱う
    const group = pages.filter((p) => (chapter ? p.chapterId === chapter.id : !chapters.some((c) => c.id === p.chapterId)))
    const inGroup = group.findIndex((p) => p.id === page.id)
    const busy = startedAt !== null
    const note = page.revisionNote ?? ''

    const run = async (): Promise<void> => {
        setError('')
        if (countPagesWithArt([page]) > 0) {
            const ok = await window.electron.confirmMessage({
                title: 'ページを作り直す',
                message:
                    'このページには画像や素材が入っています。\n作り直すと、いまのページは保管へ移り、新しいページに入れ替わります（保管から復元できます）。\n作り直しますか？'
            })
            if (!ok) return
        }
        setStartedAt(Date.now())
        try {
            // ページ割りは、章のページ数と数が合っているときだけ当てにする（ずれていると別のページの内容を渡してしまう）
            const summary = chapter && chapter.outline.length === group.length ? chapter.outline[inGroup]?.summary : undefined
            // 作り先（成人向けの場面を書かせるか）と、作品の設定（NovelAI 用のプロンプトも作るか）で依頼を作り分ける
            const opts = { ...(await promptOptionsForBackend()), novelai: useMangaStore.getState().novelaiPrompts }
            const res = await window.electron.storyDraftGenerate({
                system: buildDraftSystem(templates, opts),
                prompt: buildPageRedoPrompt({
                    story: chapter?.story ?? '',
                    characters: referenceCharacters.map((c) => ({ name: c.name, gender: c.gender })),
                    pageNumber: inGroup + 1,
                    pageTotal: group.length,
                    summary,
                    current: pageContent(page),
                    previous: index > 0 ? pageContent(pages[index - 1]) : undefined,
                    next: index < pages.length - 1 ? pageContent(pages[index + 1]) : undefined,
                    revisionNote: note,
                    keepLines
                }),
                schema: buildDraftSchema(templates.map((t) => t.name), opts)
            })
            if (!res.ok) return setError(res.error)
            const draft = normalizeDraft(res.data, templates).slice(0, 1)
            if (draft.length === 0) return setError('ページが空で返ってきました。')
            const state = useMangaStore.getState()
            const [built] = buildPagesFromDraft(draft, { referenceCharacters: state.referenceCharacters, templates: state.templates })
            replacePage(page.id, { ...built, ...(note.trim() ? { revisionNote: note } : {}) })
            onClose()
        } finally {
            setStartedAt(null)
        }
    }

    return (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-6">
            <div className="w-full max-w-xl flex flex-col rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 shadow-2xl">
                <div className="h-12 shrink-0 flex items-center justify-between gap-3 px-4 border-b border-zinc-800">
                    <div className="flex items-center gap-2 text-sm font-medium">
                        <RefreshCw size={15} className="text-indigo-400" /> {page.name} ページを作り直す
                        {chapter && <span className="text-xs text-zinc-500">（{chapter.name || '名前なしの章'}）</span>}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={busy}
                        className="p-1 rounded text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-30"
                        title="閉じる"
                    >
                        <X size={16} />
                    </button>
                </div>
                <div className="p-4 space-y-3">
                    <div className="space-y-1">
                        <h3 className="text-xs font-medium text-zinc-300">このページの修正の指示（任意）</h3>
                        <textarea
                            value={note}
                            onChange={(e) => updatePage(page.id, { revisionNote: e.target.value || undefined })}
                            rows={4}
                            disabled={busy}
                            autoFocus
                            placeholder="例: 右側を縦ぶち抜きにして花子の全身を見せる。最後のコマを大きく。コマを 5 つに減らす。境目を斜めにする。"
                            className="w-full bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5 text-sm text-zinc-50 disabled:opacity-60 resize-y"
                        />
                        <p className="text-[11px] text-zinc-500">
                            何も書かなければ、同じ内容のままコマ割りを別の形に組み直します。指示はこのページに残るので、少しずつ直して何度でも作り直せます。
                        </p>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-zinc-300">
                        <input type="checkbox" checked={keepLines} onChange={(e) => setKeepLines(e.target.checked)} disabled={busy} />
                        セリフは変えない（コマ割りと絵のメモだけ直す）
                    </label>
                    {error && (
                        <div className="rounded border border-red-900 bg-red-950/40 px-3 py-2 text-xs text-red-200 whitespace-pre-wrap">{error}</div>
                    )}
                </div>
                <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-t border-zinc-800">
                    <div className="min-w-0 text-xs text-zinc-400">
                        {busy ? (
                            <span className="flex items-center gap-2">
                                <Loader2 size={14} className="animate-spin shrink-0" /> このページを作り直しています… {elapsed}秒
                            </span>
                        ) : (
                            '前後のページは変わりません。いまのページは保管へ移ります（元に戻すでも戻せます）。'
                        )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        {busy && (
                            <button
                                type="button"
                                onClick={() => void window.electron.storyDraftCancel()}
                                className="text-xs px-3 py-1.5 rounded border border-zinc-700 hover:bg-zinc-800 text-zinc-200"
                            >
                                中断
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={run}
                            disabled={busy}
                            className="text-xs px-3 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-40"
                        >
                            このページを作り直す
                        </button>
                    </div>
                </div>
            </div>
        </div>
    )
}

export default PageRedoModal
