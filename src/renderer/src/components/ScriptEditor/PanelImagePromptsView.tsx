import React, { useState } from "react";
import { Check, Copy } from "lucide-react";
import type { Panel, PanelImagePrompts, PromptPair } from "../../store/types";

type Target = keyof PromptPair;
const TARGET_KEY = "manga.imagePromptTarget";

function loadTarget(): Target {
  try {
    return localStorage.getItem(TARGET_KEY) === "novelai"
      ? "novelai"
      : "imgcreate";
  } catch {
    return "imgcreate";
  }
}

const Row: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
}> = ({ label, value, onChange }) => {
  const [copied, setCopied] = useState(false);
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      /* クリップボードが使えないときは何もしない */
    }
  };
  return (
    <div className="flex items-start gap-1.5">
      <span
        className="w-16 shrink-0 pt-1 text-[11px] text-zinc-400 truncate"
        title={label}
      >
        {label}
      </span>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={2}
        spellCheck={false}
        className="flex-1 min-w-0 bg-zinc-950 border border-zinc-800 rounded px-1.5 py-1 text-[11px] font-mono text-zinc-200 resize-y"
      />
      <button
        type="button"
        onClick={copy}
        disabled={!value}
        className="p-1 mt-0.5 rounded text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-30"
        title="コピー"
      >
        {copied ? (
          <Check size={13} className="text-emerald-400" />
        ) : (
          <Copy size={13} />
        )}
      </button>
    </div>
  );
};

/**
 * コマの画像プロンプト（人物ごと・背景）を、imgcreate 用／NovelAI 用を切り替えて見せる。
 * その場で直せて、1 つずつコピーできる。
 */
export const PanelImagePromptsView: React.FC<{
  panel: Panel;
  onChange: (next: PanelImagePrompts | undefined) => void;
}> = ({ panel, onChange }) => {
  const [target, setTargetState] = useState<Target>(loadTarget);
  const prompts = panel.imagePrompts;
  if (!prompts) return null;
  const setTarget = (t: Target): void => {
    setTargetState(t);
    try {
      localStorage.setItem(TARGET_KEY, t);
    } catch {
      /* 保存できなくても切り替えはできる */
    }
  };
  const tab = (t: Target, label: string): React.ReactElement => (
    <button
      type="button"
      onClick={() => setTarget(t)}
      className={`px-2 py-0.5 rounded text-[11px] ${target === t ? "bg-indigo-600 text-white" : "text-zinc-400 hover:text-white"}`}
    >
      {label}
    </button>
  );
  return (
    <details className="rounded border border-zinc-800 bg-zinc-900/40" open>
      <summary className="flex items-center justify-between gap-2 px-2 py-1 cursor-pointer text-[11px] text-zinc-300 select-none">
        <span>画像プロンプト（人物 {prompts.characters.length}・背景）</span>
        <span
          className="flex items-center gap-1"
          onClick={(e) => e.preventDefault()}
        >
          {tab("imgcreate", "imgcreate")}
          {tab("novelai", "NovelAI")}
          <button
            type="button"
            onClick={() => onChange(undefined)}
            className="ml-1 px-1 text-[11px] text-zinc-500 hover:text-red-400"
            title="このコマの画像プロンプトを消す"
          >
            消す
          </button>
        </span>
      </summary>
      <div className="p-2 space-y-1.5">
        {prompts.characters.map((c, i) => (
          <Row
            key={i}
            label={
              (c.name || `人物${i + 1}`) +
              (prompts.characters.length === 1 ? "＋背景" : "")
            }
            value={c[target]}
            onChange={(v) =>
              onChange({
                ...prompts,
                characters: prompts.characters.map((x, idx) =>
                  idx === i ? { ...x, [target]: v } : x,
                ),
              })
            }
          />
        ))}
        <Row
          label={prompts.characters.length === 1 ? "背景のみ" : "背景"}
          value={prompts.background[target]}
          onChange={(v) =>
            onChange({
              ...prompts,
              background: { ...prompts.background, [target]: v },
            })
          }
        />
      </div>
    </details>
  );
};

export default PanelImagePromptsView;
