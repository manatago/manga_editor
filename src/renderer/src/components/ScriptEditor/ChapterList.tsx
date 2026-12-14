import React from 'react'
import { Plus, Sparkles, PenLine, Settings2, ChevronUp, ChevronDown, Trash2, FileJson } from 'lucide-react'
import { buildChapterExport, chapterExportFileName } from '../../utils/storyDraft/exportChapter'
import type { Chapter, Page } from '../../store/types'
import { useMangaStore } from '../../store/useMangaStore'
import { groupPagesByChapter } from '../../utils/chapters'

/**
 * 台本モード左端の章の一覧。章 → その章のページ、の順に並ぶ。
 * 章の行から設定（内容・AIラフ案）を開き、ページ番号を押すとそのページへ移る。
 */
export const ChapterList: React.FC<{ onEdit: (chapterId: string) => void }> = ({ onEdit }) => {
    const chapters = useMangaStore((s) => s.chapters)
    const pages = useMangaStore((s) => s.pages)
    const currentPageId = useMangaStore((s) => s.currentPageId)
    const selectPage = useMangaStore((s) => s.selectPage)
    const addChapter = useMangaStore((s) => s.addChapter)
    const moveChapter = useMangaStore((s) => s.moveChapter)
    const removeChapter = useMangaStore((s) => s.removeChapter)
    const addPageToChapter = useMangaStore((s) => s.addPageToChapter)
    const adoptUnassignedPages = useMangaStore((s) => s.adoptUnassignedPages)

    const groups = groupPagesByChapter(pages, chapters)
    const currentChapterId = pages.find((p) => p.id === currentPageId)?.chapterId

    const create = (writer: 'self' | 'ai'): void => onEdit(addChapter({ writer }))
    /** 章のラフ（コマ割り・絵のメモ・セリフ）を、画像生成 AI などへ渡す JSON に書き出す */
    const exportJson = async (chapter: Chapter | null, chapterPages: Page[]): Promise<void> => {
        try {
            const data = buildChapterExport(chapter, chapterPages, useMangaStore.getState().referenceCharacters)
            const saved = await window.electron.exportTranslationSheet(
                chapterExportFileName(chapter?.name ?? ''),
                JSON.stringify(data, null, 2),
                '章の JSON の保存先'
            )
            if (saved) await window.electron.showMessage({ title: 'JSON 書き出し', message: `${chapterPages.length} ページぶんを書き出しました:\n${saved}` })
        } catch (e) {
            await window.electron.showMessage({ type: 'error', message: 'JSON の書き出しに失敗しました:\n' + (e instanceof Error ? e.message : String(e)) })
        }
    }

    const remove = async (id: string, name: string, count: number): Promise<void> => {
        const index = chapters.findIndex((c) => c.id === id)
        const dest = index > 0 ? `前の章「${chapters[index - 1].name}」` : '「章なし」'
        const ok = await window.electron.confirmMessage({
            title: '章を削除',
            message:
                count > 0
                    ? `章「${name}」を削除しますか？\nこの章の ${count} ページは消えず、${dest}へ移ります。`
                    : `章「${name}」を削除しますか？`
        })
        if (ok) removeChapter(id)
    }

    return (
        <div className="w-56 shrink-0 flex flex-col border-r border-zinc-800 bg-zinc-900/40">
            <div className="h-8 shrink-0 flex items-center px-3 border-b border-zinc-800 text-[11px] text-zinc-500">章</div>
            <div className="flex-1 min-h-0 overflow-auto manga-scrollbar p-2 space-y-2">
                {groups.length === 0 && (
                    <p className="px-1 text-[11px] leading-relaxed text-zinc-500">
                        章を作ると、章ごとに「自分で書く／AIに任せる」を分けられます。
                    </p>
                )}
                {groups.map((g, gi) => {
                    const c = g.chapter
                    const chapterPos = c ? chapters.findIndex((x) => x.id === c.id) : -1
                    const active = c ? c.id === currentChapterId : !currentChapterId && g.pages.some((p) => p.id === currentPageId)
                    return (
                        <div
                            key={c?.id ?? `none-${gi}`}
                            className={`rounded-md border ${active ? 'border-indigo-500/60 bg-zinc-800/50' : 'border-zinc-800 bg-zinc-900/40'}`}
                        >
                            <div className="group flex items-center gap-1 px-2 py-1.5">
                                {c ? (
                                    c.writer === 'ai' ? (
                                        <Sparkles size={13} className="shrink-0 text-indigo-400" />
                                    ) : (
                                        <PenLine size={13} className="shrink-0 text-zinc-400" />
                                    )
                                ) : null}
                                <button
                                    type="button"
                                    onClick={() => (c ? onEdit(c.id) : undefined)}
                                    disabled={!c}
                                    className="flex-1 min-w-0 text-left text-xs font-medium text-zinc-200 truncate disabled:text-zinc-500"
                                    title={c ? '章の設定を開く' : undefined}
                                >
                                    {c ? c.name || '（名前なし）' : '章なし'}
                                </button>
                                {c && (
                                    <div className="flex items-center opacity-0 group-hover:opacity-100 transition-opacity">
                                        <button
                                            type="button"
                                            onClick={() => moveChapter(c.id, 'up')}
                                            disabled={chapterPos <= 0}
                                            className="p-0.5 text-zinc-500 hover:text-zinc-50 disabled:opacity-20"
                                            title="章を前へ"
                                        >
                                            <ChevronUp size={13} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => moveChapter(c.id, 'down')}
                                            disabled={chapterPos >= chapters.length - 1}
                                            className="p-0.5 text-zinc-500 hover:text-zinc-50 disabled:opacity-20"
                                            title="章を後ろへ"
                                        >
                                            <ChevronDown size={13} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => void remove(c.id, c.name, g.pages.length)}
                                            className="p-0.5 text-zinc-500 hover:text-red-400"
                                            title="章を削除（ページは残ります）"
                                        >
                                            <Trash2 size={13} />
                                        </button>
                                    </div>
                                )}
                                {c && (
                                    <button
                                        type="button"
                                        onClick={() => onEdit(c.id)}
                                        className="p-0.5 text-zinc-400 hover:text-zinc-50"
                                        title="章の設定（内容・AIラフ案）"
                                    >
                                        <Settings2 size={13} />
                                    </button>
                                )}
                            </div>
                            <div className="flex flex-wrap gap-1 px-2 pb-2">
                                {g.pages.length === 0 ? (
                                    <span className="text-[11px] text-zinc-600">ページなし</span>
                                ) : (
                                    g.pages.map((p) => (
                                        <button
                                            key={p.id}
                                            type="button"
                                            onClick={() => selectPage(p.id, { skipAutosave: true })}
                                            className={`px-1.5 py-0.5 rounded text-[11px] font-mono tabular-nums ${
                                                p.id === currentPageId
                                                    ? 'bg-indigo-600 text-white'
                                                    : 'bg-zinc-800 text-zinc-400 hover:text-zinc-50'
                                            }`}
                                        >
                                            {p.name}
                                        </button>
                                    ))
                                )}
                                {c && (
                                    <button
                                        type="button"
                                        onClick={() => addPageToChapter(c.id)}
                                        className="px-1 py-0.5 rounded text-zinc-500 hover:text-zinc-50 hover:bg-zinc-800"
                                        title="この章の最後に白紙のページを足す"
                                    >
                                        <Plus size={12} />
                                    </button>
                                )}
                            </div>
                            <div className="px-2 pb-2 space-y-1">
                                {g.pages.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => void exportJson(c, g.pages)}
                                        className="w-full flex items-center gap-1 text-left text-[11px] px-1.5 py-1 rounded border border-zinc-700 hover:bg-zinc-800 text-zinc-300"
                                        title="この章のコマ割り・絵のメモ・セリフを JSON に書き出します（画像生成 AI に渡す用）"
                                    >
                                        <FileJson size={12} /> JSON 書き出し
                                    </button>
                                )}
                                {c ? (
                                    <button
                                        type="button"
                                        onClick={() => onEdit(c.id)}
                                        className="w-full text-left text-[11px] px-1.5 py-1 rounded border border-zinc-700 hover:bg-zinc-800 text-zinc-300"
                                    >
                                        {c.writer === 'ai'
                                            ? g.pages.length > 0
                                                ? '内容を見る・作り直す'
                                                : '内容を書いて作る'
                                            : 'あらすじを書く'}
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const id = adoptUnassignedPages()
                                            if (id) onEdit(id)
                                        }}
                                        className="w-full text-left text-[11px] px-1.5 py-1 rounded border border-zinc-700 hover:bg-zinc-800 text-zinc-300"
                                        title="章なしのページをまとめて 1 つの章にします。内容を書けば、ページ数を変えて作り直せます"
                                    >
                                        章にまとめる（作り直せるようにする）
                                    </button>
                                )}
                            </div>
                        </div>
                    )
                })}
            </div>
            <div className="shrink-0 grid grid-cols-2 gap-1.5 p-2 border-t border-zinc-800">
                <button
                    type="button"
                    onClick={() => create('ai')}
                    className="flex items-center justify-center gap-1 text-[11px] py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white"
                    title="AI にラフ案を作らせる章を追加"
                >
                    <Plus size={12} /> AIの章
                </button>
                <button
                    type="button"
                    onClick={() => create('self')}
                    className="flex items-center justify-center gap-1 text-[11px] py-1.5 rounded border border-zinc-700 hover:bg-zinc-800 text-zinc-200"
                    title="自分で書く章を追加"
                >
                    <Plus size={12} /> 自分の章
                </button>
            </div>
        </div>
    )
}

export default ChapterList
