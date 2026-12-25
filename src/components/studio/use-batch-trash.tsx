"use client";

import { useState } from "react";
import { ListChecks, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export function useBatchTrash(kind: "article" | "share", ids: string[],
  onDeleted: (deleted: Set<string>) => void, disabled = false) {
  const [active, setActive] = useState(false);
  const [selection, setSelection] = useState(new Set<string>());
  const [pending, setPending] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selected = ids.filter(id => selection.has(id));
  const all = ids.length > 0 && selected.length === ids.length;
  const locked = disabled || busy;
  const noun = kind === "article" ? "篇文章" : "条分享";
  const unit = kind === "article" ? "篇" : "条";

  function reset() {
    setActive(false);
    setSelection(new Set());
    setError("");
  }

  function checkbox(id: string, title: string, editing: boolean) {
    return <input type="checkbox" className="batch-check size-4 shrink-0 cursor-pointer accent-[var(--color-primary)]"
      aria-label={"选择 " + title} disabled={editing || locked} checked={!editing && selection.has(id)}
      onChange={() => setSelection(prev => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      })} />;
  }

  async function confirm() {
    setPending(null);
    if (!pending || locked) return;
    const eligible = new Set(ids);
    if (pending.some(id => !eligible.has(id))) {
      setError("列表已变化，请重新选择");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/studio/trash", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, ids: pending }),
      });
      const data = await response.json();
      if (!response.ok || data.count !== pending.length) throw new Error(data.error || "删除失败，请刷新列表");
      reset();
      onDeleted(new Set(pending));
    } catch (e) {
      setError(e instanceof Error ? e.message : "请刷新列表确认删除结果");
    } finally {
      setBusy(false);
    }
  }

  const trigger = (
    <button disabled={locked || !ids.length} className="studio-action" onClick={() => setActive(true)}>
      {kind === "article" ? <><ListChecks size={18}/>批量管理</> : <><Trash2 size={15}/>批量删除</>}
    </button>
  );

  const toolbar = active ? (
    <div className="batch-bar">
      <button type="button" className="studio-action" disabled={locked || !ids.length}
        onClick={() => setSelection(new Set(all ? [] : ids))}>
        {all ? "取消全选" : "全选"}
      </button>
      <span className="batch-count">已选 <b key={selected.length} className="batch-number">{selected.length}</b> {unit}</span>
      <button type="button" className="studio-action studio-action-danger"
        disabled={locked || !selected.length} onClick={() => setPending(selected)}>
        <Trash2 size={15} />{busy ? "移入中…" : "删除所选"}
      </button>
      <button type="button" className="studio-action" disabled={locked} onClick={reset}>退出</button>
      {error && <p role="alert" className="w-full text-danger">{error}</p>}
      {pending && <ConfirmDialog open title={"删除 " + pending.length + " " + noun + "？"}
        description="所选内容及相关评论将一起隐藏，可在回收站恢复。"
        confirmText="移入回收站" onCancel={() => setPending(null)} onConfirm={confirm} />}
    </div>
  ) : null;

  return { active, busy, checkbox, trigger, toolbar, selected, reset };
}
