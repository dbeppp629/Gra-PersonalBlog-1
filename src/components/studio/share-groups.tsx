"use client";
import { useState } from "react";
import type { Share } from "@/lib/server/shares";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

const labels = { music: "歌单", link: "网络集分组", game: "游戏平台" };
type Kind = keyof typeof labels;

function groups(shares: Share[], kind: Kind) {
  const map = new Map<string, string[]>();
  for (const share of shares) {
    if (share.kind !== kind) continue;
    const name = share.attributes?.[kind === "game" ? "platform" : "category"]?.trim();
    if (!name) continue;
    const ids = map.get(name) ?? [];
    ids.push(share.id);
    map.set(name, ids);
  }
  return map;
}

export function GroupInput({shares, kind, value, onChange}: {
  shares: Share[]; kind: Kind; value: string; onChange: (name:string)=>void;
}) {
  const names = Array.from(groups(shares, kind).keys());
  return <div className="share-groups">
    <input className="share-input" aria-label={labels[kind]} maxLength={kind==="game"?30:28}
      placeholder={kind==="link"?"分组，如设计、工具":labels[kind]} value={value} onChange={e=>onChange(e.target.value)}/>
    {names.map(name=><button type="button" key={name} aria-pressed={value===name}
      onClick={()=>onChange(value===name?"":name)}>{name}</button>)}
  </div>;
}

export function ShareGroups({shares,onSaved}:{shares:Share[];onSaved:(kind:Kind,name:string,next:string)=>Promise<void>}) {
  const kinds = Object.keys(labels) as Kind[];
  const [tab,setTab] = useState<Kind>(()=>kinds.find(kind=>groups(shares,kind).size>0)??"music");
  const entries=Array.from(groups(shares,tab));
  const [selected,setSelected]=useState<{kind:Kind;name:string;ids:string[]}>();
  const [next,setNext]=useState("");
  const [pending,setPending]=useState<string>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  async function save() {
    if (!selected || pending === undefined || busy) return;
    setBusy(true);
    setPending(undefined);
    try {
      const res=await fetch("/api/shares",{method:"PATCH",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...selected,next:pending})});
      if(!res.ok) throw Error(res.status===409?"分组已变化，请刷新后重试":"操作失败，请重试");
      await onSaved(selected.kind,selected.name,pending);
      setSelected(undefined);
      setMessage(pending?"名称已更新":"已移除分组关联");
    } catch(error) {
      setMessage(error instanceof Error?error.message:"操作失败");
    } finally {setBusy(false)}
  }
  return <section className="group-manager" aria-label="分组管理">
    <fieldset disabled={busy} className="grid gap-4 min-w-0">
      <div className="group-tabs">
        {kinds.map(kind=><button type="button" key={kind} aria-pressed={tab===kind}
          onClick={()=>{setTab(kind);setSelected(undefined);setMessage("")}}>
          {labels[kind]} <span>{groups(shares,kind).size}</span>
        </button>)}
      </div>
      <div className="share-groups">
        {!entries.length && <p>暂无{labels[tab]}</p>}
        {entries.map(([name,ids])=><button type="button" key={name} aria-pressed={selected?.name===name}
          onClick={()=>{setSelected({kind:tab,name,ids});setNext(name);setMessage("")}}>
          {name} <b>{ids.length}</b>
        </button>)}
      </div>
      {selected && <div className="flex flex-wrap gap-3">
        <input className="share-input max-w-xs" aria-label="新名称" value={next}
          maxLength={selected.kind==="game"?30:28} onChange={e=>setNext(e.target.value)}/>
        <button className="studio-action studio-action-primary" disabled={!next.trim() || next.trim()===selected.name}
          onClick={()=>setPending(next.trim())}>重命名</button>
        <button className="studio-action" onClick={()=>setPending("")}>移除关联</button>
      </div>}
      {message && <p role="status">{message}</p>}
    </fieldset>
    <ConfirmDialog open={pending!==undefined} title={pending?"确认重命名？":"确认移除关联？"}
      description={selected ? (pending ? "将「"+selected.name+"」改为「"+pending+"」，同名选项会合并。" : "从分享中移除「"+selected.name+"」，保留分享内容。")+"影响 "+selected.ids.length+" 条分享。" : ""}
      confirmText="确认" onCancel={()=>setPending(undefined)} onConfirm={()=>void save()}/>
  </section>;
}
