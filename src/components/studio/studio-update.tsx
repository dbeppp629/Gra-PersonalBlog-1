"use client";
import {useRouter} from "next/navigation";
import {useEffect,useState} from "react";
import {ConfirmDialog} from "@/components/ui/confirm-dialog";
import {rescueKey,saveDraft,type ArticleDraft} from "@/lib/draft";

export function DraftRecovery({drafts}:{drafts:{key:string;savedAt:number}[]}){
  const router=useRouter();
  const [discard,setDiscard]=useState("");
  const [recovering,setRecovering]=useState(false);
  const [error,setError]=useState("");
  const [backups,setBackups]=useState<(ArticleDraft & {key:string})[]>([]);
  useEffect(()=>{
    const timer=setTimeout(()=>{
      try{
        const entries=[];
        for(const k of Object.keys(localStorage).filter(k=>k.startsWith(rescueKey))){
          const key=k.slice(rescueKey.length);
          const draft=JSON.parse(localStorage.getItem(k)||"null");
          if(!draft || typeof draft.content!=="string")continue;
          if(drafts.some(d=>d.key===key && d.savedAt>=draft.savedAt))localStorage.removeItem(k);
          else entries.push({...draft,key});
        }
        setBackups(entries);
      }catch{}
    },100);
    return ()=>clearTimeout(timer);
  },[drafts]);
  async function recover(draft:ArticleDraft & {key:string}){
    if(recovering)return;
    setRecovering(true);setError("");
    try{
      const key="new-"+crypto.randomUUID();
      await saveDraft(key,draft.title,draft.content,draft.tags);
      localStorage.removeItem(rescueKey+draft.key);
      router.push("/studio/editor?draft="+encodeURIComponent(key));
    }catch{setRecovering(false);setError("恢复失败，本地副本已保留")}
  }
  return <>
    <ConfirmDialog open={!!discard} title="丢弃这份本地副本？" confirmText="丢弃副本"
      onCancel={()=>setDiscard("")} onConfirm={()=>{
        try{localStorage.removeItem(rescueKey+discard);setBackups(prev=>prev.filter(b=>b.key!==discard))}
        catch{setError("无法移除本地副本，请检查浏览器的存储权限")}
        setDiscard("");
      }}/>
    {error&&<p role="alert" className="mb-4 font-bold text-danger">{error}</p>}
    {backups.map(b=><div className="flex flex-wrap gap-5 mb-6 bg-accent text-onyx p-4 font-bold" key={b.key}>
      应急草稿 · {b.title||"未命名"}
      <button disabled={recovering} onClick={()=>recover(b)}>恢复为新草稿</button>
      <button disabled={recovering} onClick={()=>setDiscard(b.key)}>丢弃</button>
    </div>)}
  </>
}
