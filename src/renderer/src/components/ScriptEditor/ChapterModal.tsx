import React, { useEffect, useRef, useState } from 'react'
import { Sparkles, X, Plus, Trash2, Loader2, PenLine } from 'lucide-react'
import { useMangaStore } from '../../store/useMangaStore'
import type { ChapterWriter } from '../../store/types'
import {
    DRAFT_CHUNK_SIZE,
    MAX_DRAFT_PAGES,
    OUTLINE_SCHEMA,
    buildOutlineSystem,
    promptOptionsForBackend,
    buildDraftPrompt,
    buildDraftSchema,
    buildDraftSystem,
    buildOutlinePrompt,
    buildReviewPrompt,
    normalizeDraft,
    normalizeOutline,
    type DraftPage,
    type WorkContext
} from '../../utils/storyDraft/draft'
import { buildPagesFromDraft } from '../../utils/storyDraft/buildPages'
import { chapterIndexOf, countPagesWithArt, pageContent } from '../../utils/chapters'

type Busy = null | { label: string; startedAt: number }

/**
 * 章の設定と AIラフ案。
 * 章ごとに「自分で書く／AI に任せる」を選び、AI に任せる章は
 * 内容 → ページ割り（人が直す）→ コマ割りとセリフ、の順で作る。
 * 内容・ページ割り・修正の指示は章に保存されるので、同じ依頼を少しずつ直して何度でも作り直せる。
 * 生成はこの Mac の Claude Code（利用中のプラン）で行う。
 */
export const ChapterModal: React.FC<{ chapterId: string | null; onClose: () => void }> = ({ chapterId, onClose }) => {
    const chapters = useMangaStore((s) => s.chapters)
    const pages = useMangaStore((s) => s.pages)
    const referenceCharacters = useMangaStore((s) => s.referenceCharacters)
    const templates = useMangaStore((s) => s.templates)
    const updateChapter = useMangaStore((s) => s.updateChapter)
    const replaceChapterPages = useMangaStore((s) => s.replaceChapterPages)

    const [busy, setBusy] = useState<Busy>(null)
    const [elapsed, setElapsed] = useState(0)
    const [error, setError] = useState('')
    const cancelledRef = useRef(false)

    useEffect(() => {
        if (!busy) return
        setElapsed(0)
        const t = setInterval(() => setElapsed(Math.floor((Date.now() - busy.startedAt) / 1000)), 1000)
        return () => clearInterval(t)
    }, [busy])

    useEffect(() => setError(''), [chapterId])

    const chapterIndex = chapters.findIndex((c) => c.id === chapterId)
    const chapter = chapterIndex >= 0 ? chapters[chapterIndex] : undefined
    if (!chapter) return null

    const chapterPages = pages.filter((p) => p.chapterId === chapter.id)
    const characters = referenceCharacters.map((c) => ({ name: c.name, gender: c.gender }))
    const work: WorkContext = {
        chapters: chapters.map((c) => ({ name: c.name, story: c.story, writer: c.writer })),
        targetIndex: chapterIndex
    }
    const outline = chapter.outline
    const filledOutline = outline.filter((p) => p.summary.trim())
    const patch = (p: Parameters<typeof updateChapter>[1]): void => updateChapter(chapter.id, p)
    const setWriter = (writer: ChapterWriter): void => patch({ writer })

    const cancel = (): void => {
        cancelledRef.current = true
        void window.electron.storyDraftCancel()
    }

    const makeOutline = async (): Promise<void> => {
        setError('')
        cancelledRef.current = false
        setBusy({ label: 'ページ割りを作っています', startedAt: Date.now() })
        try {
            const count = Math.max(1, Math.min(MAX_DRAFT_PAGES, Math.floor(chapter.pageCount) || 1))
            const res = await window.electron.storyDraftGenerate({
                system: buildOutlineSystem(await promptOptionsForBackend()),
                prompt: buildOutlinePrompt(chapter.story, count, characters, {
                    work,
                    current: filledOutline,
                    revisionNote: chapter.revisionNote
                }),
                schema: OUTLINE_SCHEMA
            })
            if (!res.ok) return setError(res.error)
            const next = normalizeOutline(res.data)
            if (next.length === 0) return setError('ページ割りが空で返ってきました。章の内容を少し詳しくして試してください。')
            patch({ outline: next })
        } finally {
            setBusy(null)
        }
    }

    const makeDraft = async (): Promise<void> => {
        setError('')
        cancelledRef.current = false
        if (filledOutline.length === 0) return
        const withArt = countPagesWithArt(chapterPages)
        if (withArt > 0) {
            const ok = await window.electron.confirmMessage({
                title: '章を作り直す',
                message: `この章には画像や素材の入ったページが ${withArt} ページあります。\n作り直すと、いまのページは保管へ移り、新しいページに入れ替わります（保管から復元できます）。\n作り直しますか？`
            })
            if (!ok) return
        }
        // 作り先（成人向けの場面を書かせるか）と、作品の設定（NovelAI 用のプロンプトも作るか）で依頼を作り分ける
        const opts = { ...(await promptOptionsForBackend()), novelai: useMangaStore.getState().novelaiPrompts }
        const system = buildDraftSystem(templates, opts)
        const schema = buildDraftSchema(templates.map((t) => t.name), opts)
        // 作り直しの土台（いまの章の中身）と、前の章の最後のページ（話をつなぐための参考）
        const current = chapterPages.map(pageContent)
        const before = pages.filter((p) => chapterIndexOf(p, chapters) < chapterIndex)
        const previousChapterLast = before.length > 0 ? pageContent(before[before.length - 1]) : undefined
        const done: DraftPage[] = []
        /** AI が返したままのページ（見直しと、次の回の「直前のページ」に使う） */
        let lastRaw: unknown
        let failure = ''
        try {
            for (let start = 0; start < filledOutline.length; start += DRAFT_CHUNK_SIZE) {
                const end = Math.min(filledOutline.length, start + DRAFT_CHUNK_SIZE)
                setBusy({
                    label: `コマ割りとセリフを作っています（${start + 1}〜${end} / ${filledOutline.length} ページ）`,
                    startedAt: Date.now()
                })
                const res = await window.electron.storyDraftGenerate({
                    system,
                    prompt: buildDraftPrompt({
                        story: chapter.story,
                        outline: filledOutline,
                        characters,
                        start,
                        end,
                        previous: done.length > 0 ? { panels: done[done.length - 1].panels } : previousChapterLast,
                        work,
                        current,
                        revisionNote: chapter.revisionNote
                    }),
                    schema
                })
                if (!res.ok) {
                    failure = res.error
                    break
                }
                // 頼んだページ数より多く返ってきたぶんは捨てる（次の回と重なるため）
                let chunk = normalizeDraft(res.data, templates).slice(0, end - start)
                const rawPages = ((res.data as { pages?: unknown[] } | null)?.pages ?? []).slice(0, end - start)
                let chunkLast = rawPages[rawPages.length - 1]
                // 見直し: AI 自身に点検させて、直した版に差し替える。失敗したりページ数が合わなければ元のまま使う
                if (!chapter.skipReview && chunk.length > 0 && !cancelledRef.current) {
                    setBusy({
                        label: `見直しています（${start + 1}〜${end} / ${filledOutline.length} ページ）`,
                        startedAt: Date.now()
                    })
                    const rev = await window.electron.storyDraftGenerate({
                        system,
                        prompt: buildReviewPrompt({
                            story: chapter.story,
                            outline: filledOutline,
                            characters,
                            start,
                            end,
                            pages: rawPages,
                            previous: lastRaw
                        }),
                        schema
                    })
                    if (rev.ok) {
                        const fixed = normalizeDraft(rev.data, templates)
                        if (fixed.length === chunk.length) {
                            chunk = fixed
                            chunkLast = (rev.data as { pages?: unknown[] }).pages?.[fixed.length - 1]
                        }
                    }
                }
                lastRaw = chunkLast
                if (chunk.length === 0) {
                    failure = 'コマ割りが空で返ってきました。'
                    break
                }
                done.push(...chunk)
                if (cancelledRef.current) {
                    if (done.length < filledOutline.length) failure = 'キャンセルしました。'
                    break
                }
            }
        } finally {
            setBusy(null)
        }
        // 途中で止まったとき: まだページの無い章なら出来たぶんだけ入れる。すでにページがある章は入れ替えない。
        const complete = !failure && done.length === filledOutline.length
        if (complete || (done.length > 0 && chapterPages.length === 0)) {
            const state = useMangaStore.getState()
            replaceChapterPages(
                chapter.id,
                buildPagesFromDraft(done, { referenceCharacters: state.referenceCharacters, templates: state.templates })
            )
        }
        if (failure) {
            setError(
                chapterPages.length > 0
                    ? `途中で止まったため、章は元のままにしてあります: ${failure}`
                    : done.length > 0
                      ? `${done.length} ページぶんを入れたところで止まりました: ${failure}`
                      : failure
            )
            return
        }
        onClose()
    }

    const disabled = !!busy
    const field = 'w-full bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5 text-sm text-zinc-50 disabled:opacity-60'
    const seg = (active: boolean): string =>
        `flex items-center gap-1.5 px-3 py-1 rounded-md text-xs ${active ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-white'}`

    return (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-6">
            <div className="w-full max-w-3xl max-h-full flex flex-col rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 shadow-2xl">
                <div className="h-12 shrink-0 flex items-center justify-between gap-3 px-4 border-b border-zinc-800">
                    <input
                        type="text"
                        value={chapter.name}
                        onChange={(e) => patch({ name: e.target.value })}
                        disabled={disabled}
                        placeholder="章の名前"
                        className="flex-1 min-w-0 bg-transparent border border-transparent hover:border-zinc-700 focus:border-zinc-600 rounded px-2 py-1 text-sm font-medium text-zinc-50"
                    />
                    <div className="flex bg-zinc-800/60 p-0.5 rounded-lg border border-zinc-800 shrink-0">
                        <button type="button" disabled={disabled} onClick={() => setWriter('self')} className={seg(chapter.writer === 'self')}>
                            <PenLine size={13} /> 自分で書く
                        </button>
                        <button type="button" disabled={disabled} onClick={() => setWriter('ai')} className={seg(chapter.writer === 'ai')}>
                            <Sparkles size={13} /> AIに任せる
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={disabled}
                        className="p-1 rounded text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-30"
                        title="閉じる"
                    >
                        <X size={16} />
                    </button>
                </div>

                <div className="flex-1 min-h-0 overflow-auto manga-scrollbar p-4 space-y-4">
                    <section className="space-y-2">
                        <h3 className="text-xs font-medium text-zinc-300">
                            {chapter.writer === 'ai' ? '1. この章の内容' : 'この章のあらすじ（任意）'}
                        </h3>
                        <textarea
                            value={chapter.story}
                            onChange={(e) => patch({ story: e.target.value })}
                            rows={chapter.writer === 'ai' ? 8 : 5}
                            disabled={disabled}
                            placeholder={
                                chapter.writer === 'ai'
                                    ? 'この章で起きる出来事を、始まりから終わりまで書きます。箇条書きでも構いません。書いていないことは足されません。'
                                    : '自分で書く章です。あらすじを書いておくと、前後の章を AI に作らせるときに話がつながります。'
                            }
                            className={`${field} resize-y`}
                        />
                        {chapter.writer === 'self' && (
                            <p className="text-[11px] text-zinc-500">
                                この章のページは自分で作ります（いま {chapterPages.length} ページ）。台本モードの「＋ ページ」で、表示中のページと同じ章に追加されます。
                            </p>
                        )}
                    </section>

                    {chapter.writer === 'ai' && (
                        <>
                            <section className="space-y-2">
                                <div className="flex flex-wrap items-center gap-3">
                                    <label className="flex items-center gap-2 text-xs text-zinc-400">
                                        ページ数
                                        <input
                                            type="number"
                                            min={1}
                                            max={MAX_DRAFT_PAGES}
                                            value={chapter.pageCount}
                                            onChange={(e) => patch({ pageCount: Math.max(1, Math.floor(Number(e.target.value)) || 1) })}
                                            disabled={disabled}
                                            className="w-16 bg-zinc-950 border border-zinc-700 rounded px-1.5 py-1 text-sm text-zinc-50"
                                        />
                                    </label>
                                    <button
                                        type="button"
                                        onClick={makeOutline}
                                        disabled={disabled || !chapter.story.trim()}
                                        className="text-xs px-3 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-40"
                                    >
                                        {filledOutline.length > 0 ? 'ページ割りを直す' : 'ページ割りを作る'}
                                    </button>
                                    <span className="text-[11px] text-zinc-500">
                                        いまの章: {chapterPages.length} ページ／ページ割り: {filledOutline.length} ページ
                                    </span>
                                </div>
                                {(filledOutline.length > 0 || chapterPages.length > 0) && (
                                    <div className="space-y-1">
                                        <h3 className="text-xs font-medium text-zinc-300">修正の指示（任意）</h3>
                                        <textarea
                                            value={chapter.revisionNote}
                                            onChange={(e) => patch({ revisionNote: e.target.value })}
                                            rows={2}
                                            disabled={disabled}
                                            placeholder="例: 3ページ目の会話を短く。最後の見せ場を1ページ使って大きく。"
                                            className={`${field} resize-y`}
                                        />
                                        <p className="text-[11px] text-zinc-500">
                                            作り直すときは、いまの内容を土台にして、ここに書いた点とページ数の変更だけを直します。
                                        </p>
                                    </div>
                                )}
                            </section>

                            {outline.length > 0 && (
                                <section className="space-y-2">
                                    <h3 className="text-xs font-medium text-zinc-300">
                                        2. ページ割り（{outline.length} ページ）— 直接書き直せます
                                    </h3>
                                    <div className="space-y-1.5">
                                        {outline.map((p, i) => (
                                            <div key={i} className="flex items-start gap-2">
                                                <span className="w-8 shrink-0 pt-1.5 text-right text-xs text-zinc-500 tabular-nums">{i + 1}</span>
                                                <textarea
                                                    value={p.summary}
                                                    onChange={(e) =>
                                                        patch({ outline: outline.map((o, idx) => (idx === i ? { summary: e.target.value } : o)) })
                                                    }
                                                    rows={2}
                                                    disabled={disabled}
                                                    className={`flex-1 min-w-0 ${field} resize-y`}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => patch({ outline: outline.filter((_, idx) => idx !== i) })}
                                                    disabled={disabled}
                                                    className="p-1 mt-1 rounded text-zinc-500 hover:text-red-400 hover:bg-red-950/30 disabled:opacity-30"
                                                    title="このページを削除"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => patch({ outline: [...outline, { summary: '' }] })}
                                        disabled={disabled || outline.length >= MAX_DRAFT_PAGES}
                                        className="flex items-center gap-1 text-xs px-2 py-1 rounded hover:bg-zinc-800 text-zinc-400 disabled:opacity-30"
                                    >
                                        <Plus size={14} /> ページを追加
                                    </button>
                                </section>
                            )}
                        </>
                    )}

                    {error && (
                        <div className="rounded border border-red-900 bg-red-950/40 px-3 py-2 text-xs text-red-200 whitespace-pre-wrap">
                            {error}
                        </div>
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
                        ) : chapter.writer === 'ai' ? (
                            'この Mac の Claude Code で生成します（利用中のプランの枠を使います）。'
                        ) : (
                            '入力した内容はそのまま保存されます。'
                        )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        {busy && (
                            <button
                                type="button"
                                onClick={cancel}
                                className="text-xs px-3 py-1.5 rounded border border-zinc-700 hover:bg-zinc-800 text-zinc-200"
                            >
                                中断
                            </button>
                        )}
                        {chapter.writer === 'ai' && (
                            <label
                                className="flex items-center gap-1.5 text-xs text-zinc-300"
                                title="作ったあと、AI 自身にめくり・見せ場・視線の流れなどを点検させて直します。時間はおよそ 2 倍かかります"
                            >
                                <input
                                    type="checkbox"
                                    checked={!chapter.skipReview}
                                    onChange={(e) => patch({ skipReview: e.target.checked ? undefined : true })}
                                    disabled={disabled}
                                />
                                見直しもする
                            </label>
                        )}
                        {chapter.writer === 'ai' && (
                            <button
                                type="button"
                                onClick={makeDraft}
                                disabled={disabled || filledOutline.length === 0}
                                className="text-xs px-3 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-40"
                            >
                                {chapterPages.length > 0 ? 'この章を作り直す' : 'コマ割りとセリフを作る'}
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    )
}

export default ChapterModal
