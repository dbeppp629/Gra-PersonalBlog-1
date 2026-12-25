"use client";
import {useCallback,useEffect,useState} from "react";
import {ConfirmDialog} from "@/components/ui/confirm-dialog";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {Bell,BellOff,Check} from "lucide-react";
import {GuestAccess} from "./email-claim";
import type {PendingClaim} from "@/lib/server/mail-claim";
import type {visitorHistory,visitorPreferences} from "@/lib/server/visitor-center";

type Profile={blogger:boolean;claim:PendingClaim|null}&ReturnType<typeof visitorHistory>&Awaited<ReturnType<typeof visitorPreferences>>;
const pathFor=(topic:string)=>topic.startsWith("share:")?"/about?share="+encodeURIComponent(topic.slice(6)):"/articles/"+encodeURIComponent(topic);

function Withdraw({seconds,createdAt,onWithdraw,disabled}:{seconds:number;createdAt:string;onWithdraw:()=>void;disabled:boolean}) {
  const [active,setActive]=useState(false);
  useEffect(()=>{
    const remaining=Date.parse(createdAt)+seconds*1000-Date.now();
    if(remaining<=0)return;
    const show=setTimeout(()=>setActive(true),0);
    const hide=setTimeout(()=>setActive(false),remaining);
    return ()=>{clearTimeout(show);clearTimeout(hide)};
  },[createdAt,seconds]);
  return active?<button disabled={disabled} onClick={onWithdraw}>撤回</button>:null;
}

export default function GuestPage(){
  const router=useRouter();
  const [switching,setSwitching]=useState(false);
  const [profile,setProfile]=useState<Profile>();
  const [token,setToken]=useState("");
  const [mute,setMute]=useState(false);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [tab,setTab]=useState("mine");
  const load=useCallback(async()=>{
    const result=await fetch("/api/guest",{cache:"no-store"});
    if(!result.ok)throw Error("暂时无法读取留言");
    const data:Profile=await result.json();
    setProfile(data);
  },[]);
  useEffect(()=>{
    const syncLink=()=>{
      setToken(location.hash.slice(1));
      setMute(new URLSearchParams(location.search).has("mute"));
      setNotice("");
    };
    const timer=setTimeout(()=>{
      syncLink();
      void load().catch(e=>setNotice(e.message));
    },0);
    window.addEventListener("hashchange",syncLink);
    return ()=>{clearTimeout(timer);window.removeEventListener("hashchange",syncLink)};
  },[load]);
  async function send(body:Record<string,unknown>,method="POST"){
    if(busy)return;
    setBusy(true);
    setNotice("");
    try {
      const res=await fetch("/api/guest",{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      const data=await res.json();
      if(!res.ok)throw Error(data.error||"操作未完成");
      if(method==="PATCH")setProfile(data);
      else{
        history.replaceState(null,"","/guest");
        setToken("");
        if(body.reset){location.reload();return}
        setNotice(data.muted?"已关闭该内容的回复通知":"已确认邮箱，已恢复你的访客身份。");
        await load();
      }
    }catch(e){setNotice(e instanceof Error?e.message:"连接失败，请重试")}
    finally{setBusy(false)}
  }
  async function withdraw(id:string,share=false){
    if(busy)return;
    setBusy(true);
    try{
      const response=await fetch("/api/comments?id="+encodeURIComponent(id)+(share?"&share=1":""),{method:"DELETE"});
      if (!response.ok)throw Error("未能撤回，请检查撤回时限");
      if(tab==="pending"&&profile?.pending.length===1)setTab("mine");
      setNotice("已撤回留言");
      await load();
    }catch(error){setNotice(error instanceof Error?error.message:"请稍后重试")}
    finally{setBusy(false)}
  }
  const mine=profile?.entries.filter(r=>!r.reply)??[];
  const replies=profile?.entries.filter(r=>r.reply)??[];
  const list=tab==="mine"?mine:replies;
  const quiet=profile?.mutes.includes("*");
  return <section className="guest-room">
    <ConfirmDialog open={switching} title="切换访客身份？" confirmText="退出当前身份"
      description="未认领邮箱的身份退出后无法找回。本机收藏会保留。"
      onCancel={()=>setSwitching(false)} onConfirm={()=>{setSwitching(false);void send({reset:true})}}/>
    <h1 className="studio-heading"><span className="marker-title">{token&&mute?"关闭通知":token&&!profile?.blogger?"确认访客邮箱":"我的互动"}</span></h1>
    {notice&&<p role="status" className="my-5 font-bold">{notice}</p>}
    {profile?.blogger&&!(mute&&token)?<div className="guest-id">
      <h2>博主身份</h2>
      <p>邮箱认领仅供访客使用。你已登录工作台，可在「评论与消息」中查看和回复留言。如需恢复访客身份，请先退出博主账号。</p>
      <Link className="text-accent font-bold" href="/studio/messages">查看评论与消息 →</Link>
    </div>:token&&profile?<div className="guest-id">
      <p>{mute?"将停止接收这篇内容的回复邮件。":"请在发起认领的浏览器中确认。本机使用该邮箱发表的匿名留言将随身份一并恢复。"}</p>
      <button disabled={busy} onClick={()=>send({token})}>{mute?"确认退订":"确认并恢复身份"}</button>
      <button onClick={()=>{history.replaceState(null,"","/guest");setToken("")}}>取消</button>
    </div>:profile?<><div className="guest-id">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2>{profile.nickname || (profile.confirmed ? "访客" : "访客登录")}
          {profile.nickname && !profile.confirmed && <span className="identity-tag">本机身份</span>}
        </h2>
        {(profile.nickname||profile.email)&&<button disabled={busy} onClick={()=>setSwitching(true)}>切换身份</button>}
      </div>
      <GuestAccess key={profile.confirmed ? "confirmed" : profile.nickname ? "local" : "guest"} profile={profile}
        onSuccess={async message=>{
          await load();
          setNotice(message);
          router.refresh();
        }}/>
      {profile.confirmed&&<div className="flex items-center gap-3 flex-wrap"><Check size={20}/>{profile.email}
        <button disabled={busy} aria-pressed={!quiet} onClick={()=>send({topic:"*",notify:!!quiet},"PATCH")}>{quiet?"恢复回复通知":"暂停全部回复通知"}</button>
      </div>}
    </div>
    <nav className="inbox-tabs">
      <button aria-pressed={tab==="mine"} onClick={()=>setTab("mine")}>我的留言 {mine.length}</button>
      <button aria-pressed={tab==="reply"} onClick={()=>setTab("reply")}>收到回复 {replies.length}</button>
      {!!profile.pending.length&&<button aria-pressed={tab==="pending"} onClick={()=>setTab("pending")}>待审核 {profile.pending.length}</button>}
    </nav>
    {tab==="pending"?profile.pending.map(p=><article key={p.id}>{p.content} <Withdraw seconds={profile.seconds} disabled={busy} createdAt={p.createdAt} onWithdraw={()=>withdraw(p.id)}/></article>):<>
      {!list.length&&<p className="my-9">这里还没有{tab==="mine"?"留言":"回复"}。</p>}
      {list.map(entry=>{
        const muted=profile.mutes.includes(entry.topic);
        return <article key={entry.id}>
          <Link href={pathFor(entry.topic)+"#comment-"+entry.id}>
            <b>{entry.title}</b>
            <p>{entry.reply&&<strong>{entry.nickname}　</strong>}{entry.content}</p>
          </Link>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <time>{new Date(entry.createdAt).toLocaleDateString("zh-CN")}</time>
            {!entry.reply&&<Withdraw seconds={profile.seconds} disabled={busy} createdAt={entry.createdAt} onWithdraw={()=>withdraw(entry.id,entry.topic.startsWith("share:"))}/>}
            {!entry.reply&&profile.mail&&!quiet&&<button disabled={busy} aria-pressed={!muted&&entry.notify}
              onClick={()=>send(muted?{topic:entry.topic,notify:true}:{id:entry.id,notify:!entry.notify},"PATCH")}>
              {muted||!entry.notify?<BellOff size={16}/>:<Bell size={16}/>}{muted?"恢复本篇通知":entry.notify?"关闭此条通知":"开启此条通知"}
            </button>}
          </div>
        </article>
      })}
    </>}
    </>:!notice&&<p>正在读取…</p>}
  </section>
}