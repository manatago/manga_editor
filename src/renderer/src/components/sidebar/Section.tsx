import React from 'react'
import { ChevronDown } from 'lucide-react'

const KEY = (id: string): string => `mangas.sidebar.section.${id}`

/** 見出しの開閉を覚えておく（コマを選び直しても、アプリを開き直しても同じ状態で出す） */
function useOpenState(id: string, defaultOpen: boolean): [boolean, () => void] {
    const [open, setOpen] = React.useState<boolean>(() => {
        try {
            const v = window.localStorage.getItem(KEY(id))
            return v == null ? defaultOpen : v === '1'
        } catch {
            return defaultOpen
        }
    })
    const toggle = (): void => {
        setOpen((prev) => {
            try {
                window.localStorage.setItem(KEY(id), prev ? '0' : '1')
            } catch {
                // 覚えられなくても、開閉そのものは動かす
            }
            return !prev
        })
    }
    return [open, toggle]
}

interface SectionProps {
    /** 開閉を覚えるための名前（メニューの中で重ならないこと） */
    id: string
    title: string
    defaultOpen?: boolean
    /** この見出しの中で何か設定が効いているとき true（閉じていても分かるよう、見出しに印を出す） */
    active?: boolean
    /** 見出しの右に置くボタン（閉じていても押せる） */
    action?: React.ReactNode
    /** 一番上の見出し（上の区切り線を出さない） */
    first?: boolean
    children: React.ReactNode
}

/** 右メニューの、折りたためる見出し */
export const Section: React.FC<SectionProps> = ({ id, title, defaultOpen = true, active, action, first, children }) => {
    const [open, toggle] = useOpenState(id, defaultOpen)
    return (
        <div className={first ? '' : 'pt-4 border-t border-zinc-800'}>
            <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={toggle} aria-expanded={open} className="flex-1 min-w-0 flex items-center gap-2 text-left group">
                    <ChevronDown size={14} className={`shrink-0 text-zinc-500 group-hover:text-zinc-300 transition-transform duration-200 ${open ? '' : '-rotate-90'}`} />
                    <span className="text-xs font-bold text-zinc-100 tracking-wide bg-zinc-800/70 border border-zinc-700 rounded-md px-2 py-1 truncate group-hover:border-zinc-500">
                        {title}
                    </span>
                    {active && <span title="この中の設定が効いています" className="w-2 h-2 rounded-full bg-blue-400 shrink-0" />}
                </button>
                {action}
            </div>
            {open && <div className="mt-4 space-y-4">{children}</div>}
        </div>
    )
}
