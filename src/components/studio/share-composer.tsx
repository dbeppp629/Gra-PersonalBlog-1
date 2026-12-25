"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import Image from "next/image";
import { CalendarClock, Film, Gamepad2, ImagePlus, Link2, Loader2, Music2, Pin, Play, Save, Send, Type, Upload, X } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { uploadFile } from "@/lib/upload-file";
import { parseKugouUrl, parseNeteaseId, toVideoEmbedUrl } from "@/lib/media-links";
import { SHARE_KINDS as kinds, shareLabels } from "@/lib/share-kinds";
import { MEDIA_RULES } from "@/lib/media-rules";
import { emptySource, fileError, hasShareDraft, updateSource, type ShareDraft, type ShareSource } from "@/lib/share-draft";
import type { Share } from "@/lib/server/shares";
import { LibraryPicker } from "./library";
import { ShareFields, WorkStatus } from "./share-fields";

export const icons = { text:Type, movie:Film, game:Gamepad2, image:ImagePlus, video:Film, embed:Play, music:Music2, link:Link2 };


function Preview({source,video=false}:{source:File|string;video?:boolean}) {
  const [local,setLocal]=useState("");
  useEffect(()=>{
    if(typeof source==="string")return;
    const href=URL.createObjectURL(source);
    const frame=requestAnimationFrame(()=>setLocal(href));
    return ()=>{cancelAnimationFrame(frame);URL.revokeObjectURL(href)};
  },[source]);
  const src=typeof source==="string"?source:local;
  if(!src)return null;
  return video ? <video controls src={src} preload="metadata"/> :
    <Image src={src} alt="素材预览" width={400} height={225} unoptimized/>;
}

type Props = {
  draft: ShareDraft;
  setDraft: Dispatch<SetStateAction<ShareDraft>>;
  shares: Share[];
  editing: Share | null;
  canSchedule: boolean;
  quick: boolean;
  locked: boolean;
  notice: string;
  onBusy: (busy: boolean) => void;
  onDone: (notice: string) => void;
};

export function ShareComposer({draft,setDraft,shares,editing,canSchedule,quick,locked,notice,onBusy,onDone}:Props) {
  const {kind,text,schedule,pinned}=draft;
  const {url,title,detail,file,extra,fields,shelfOnly,gallery}=draft.sources[kind] ?? emptySource;
  const poster=kind==="movie"||kind==="game";
  const cover=poster||kind==="link"||kind==="music";
  const media=kind==="image"||kind==="video";
  const remote=kind==="link"||kind==="music"||kind==="embed";
  const source=file || (kind==="link"||kind==="music" ? fields.cover : url);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [clearing,setClearing]=useState(false);
  const [drag,setDrag]=useState(false);
  const [timing,setTiming]=useState(false);
  const [progress,setProgress]=useState("");
  const form=useRef<HTMLFormElement>(null);
  const picker=useRef<HTMLInputElement>(null);
  const append=useRef<HTMLInputElement>(null);
  const scheduled=canSchedule && (timing || !!schedule);
  const empty=!editing && !hasShareDraft(draft);

  function patch(changes: Partial<ShareSource>, target=kind) {
    setDraft(previous=>updateSource(previous,changes,target));
  }
  function setCover(value:string) {
    patch(poster ? {url:value,file:null} : {fields:{...fields,cover:value},file:null});
    setError("");
  }
  function choose(list: FileList | null, add=false) {
    if (!list?.length || busy || locked) return;
    const files=Array.from(list);
    if(cover && files.length>1){setError("请选择一张封面图片");return}
    const target=cover?"image":files[0].type.startsWith("video/")?"video":"image";
    const existing=draft.sources.image ?? emptySource;
    const adding=add && kind==="image" && target==="image" && !!source;
    const count=cover || target==="video" ? 0 :
      existing.gallery.length + existing.extra.length + Number(adding);
    const invalid=fileError(files,target,count);
    setError(invalid);
    if(invalid)return;
    if(cover) {
      patch({file:files[0]});
      form.current?.querySelector(".work-extra")?.setAttribute("open","");
    } else if(adding) patch({extra:[...extra,...files]});
    else patch({file:files[0],extra:target==="image"?[...existing.extra,...files.slice(1)]:[]},target);
  }
  function reset() {
    setError("");setTiming(false);setClearing(false);
    onDone("");
  }
  async function publish() {
    if(busy || locked || clearing)return;
    setError("");
    const bad=form.current?.querySelector<HTMLInputElement>("input:invalid,textarea:invalid");
    if(bad){bad.closest("details")?.setAttribute("open","");bad.reportValidity();return}
    if(fields.year && fields.year.length!==4){form.current?.querySelector(".work-extra")?.setAttribute("open","");setError("请填写四位年份");return}
    if(scheduled && (!schedule || !Number.isFinite(Date.parse(schedule)) || Date.parse(schedule)<=Date.now())){
      setError("请选择未来的时间，或取消定时后立即发布");return;
    }
    if(!text.trim() && kind!=="music"){setError("请写一句话");return}
    if((poster || kind==="music") && !title.trim()){setError(poster?"请填写作品名":"请填写歌名");return}
    if(media && !file && !url){setError("请选择文件");return}
    if(kind==="music" && !parseKugouUrl(url) && !parseNeteaseId(url)){setError("请填写酷狗或网易云歌曲链接，或网易云歌曲 ID");return}
    if(kind==="embed" && !toVideoEmbedUrl(url)){setError("请填写 B 站或 YouTube 视频链接");return}
    if(kind==="link" && !/^https?:\/\//i.test(url.trim())){setError("请填写以 http:// 或 https:// 开头的网址");return}
    setBusy(true);onBusy(true);
    try {
      let finalUrl=url;
      let attributes={...fields,pinned};
      const photos=[...gallery];
      const total=Number(!!file)+extra.length;
      let done=0;
      const upload=(f:File)=>{
        setProgress("上传 "+(++done)+" / "+total);
        return uploadFile(f);
      };
      if(file){
        const uploaded=await upload(file);
        if(cover && !poster){
          attributes={...attributes,cover:uploaded};
          patch({fields:{...fields,cover:uploaded},file:null});
        }else{
          finalUrl=uploaded;
          patch({url:uploaded,file:null});
        }
      }
      // 每张成功后记录地址，重试时只补传剩余文件。
      for(const [index,photo] of extra.entries()){
        photos.push(await upload(photo));
        patch({gallery:[...photos],extra:extra.slice(index+1)});
      }
      setProgress("保存中");
      const endpoint="/api/shares"+(editing?"?id="+encodeURIComponent(editing.id):"");
      const res=await fetch(endpoint,{
        method:editing?"PUT":"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({kind,text,url:finalUrl,title,detail,shelfOnly,gallery:photos,attributes,
          publishAt:scheduled?new Date(schedule).toISOString():null}),
      });
      const data=await res.json().catch(()=>null);
      if(!res.ok || !data?.share)throw Error(data?.error??"保存失败，请重试");
      setTiming(false);
      onDone(scheduled?"已安排定时发布":editing?"修改已保存":"分享已发布");
    } catch(e) {setError(e instanceof Error?e.message:"保存失败，请重试")}
    finally {setBusy(false);onBusy(false);setProgress("")}
  }

  const disabled=busy||locked;
  const accept=Object.keys(MEDIA_RULES[kind==="video"?"video":"image"].mimes).join(",");
  const hint=kind==="music"?"酷狗或网易云歌曲链接，也可填网易云 ID":kind==="embed"?"粘贴 B 站或 YouTube 视频链接":"https://…";
  const summary=poster?[fields.platform || fields.category,fields.year,fields.score && fields.score+" 分",fields.hours!=null && fields.hours+" 小时"]: [fields.category,source && "已选封面"];

  return <form ref={form} className="studio-sheet composer scroll-mt-24" noValidate
    onChange={event=>{if(!(event.target instanceof HTMLInputElement) || event.target.type!=="file")setError("")}}
    onSubmit={event=>{event.preventDefault();void publish()}}
    onKeyDown={event=>{
      if(event.key!=="Enter"||event.nativeEvent.isComposing)return;
      if(event.ctrlKey||event.metaKey){event.preventDefault();if(!event.repeat)void publish()}
      else if(event.target instanceof HTMLInputElement)event.preventDefault();
    }}
    onPaste={event=>{if(event.clipboardData.files.length){event.preventDefault();choose(event.clipboardData.files,true)}}}
    onDragOver={event=>{if(event.dataTransfer.types.includes("Files")){event.preventDefault();setDrag(true)}}}
    onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setDrag(false)}}
    onDrop={event=>{setDrag(false);if(event.dataTransfer.files.length){event.preventDefault();choose(event.dataTransfer.files,true)}}}
    data-drag={drag||undefined}>
    {quick && <h2>快速分享</h2>}
    <fieldset disabled={disabled} className="min-w-0">
      <div className="compose-kinds" role="group" aria-label="分享类型">
        {kinds.map(k=>{
          const Icon=icons[k];
          return <button type="button" key={k} aria-pressed={kind===k} onClick={()=>{
            setDraft(prev=>({...prev,kind:k}));setError("");
          }}><Icon size={17}/>{shareLabels[k]}</button>;
        })}
      </div>
      <div className="compose-main" data-media={media||undefined} key={kind}>
        <div className="compose-writing">
          {remote && <label>{kind==="music"?"歌曲来源":kind==="embed"?"视频链接":"网页链接"}
            <input className="share-input" type={kind==="music"?"text":"url"} value={url} onChange={e=>patch({url:e.target.value})} maxLength={500} placeholder={hint} required/>
          </label>}
          {(poster || kind==="music" || kind==="link") && <label>
            {poster?"作品名":kind==="music"?"歌名 · 歌手":"链接标题（可选）"}
            <input className="share-input" value={title} maxLength={80} required={kind!=="link"}
              placeholder={poster?(kind==="game"?"游戏名称":"影视作品名"):kind==="music"?"填写歌曲名称":"留空使用网站域名"} onChange={e=>patch({title:e.target.value})}/>
          </label>}
          {kind==="music" && <p>酷狗支持粘贴分享文案，点击后前往酷狗收听。网易云支持站内播放。</p>}
          <div className="share-editor-card">
            <textarea aria-label="分享文字" value={text} rows={kind==="text"?5:3} maxLength={300} required={kind!=="music"}
              onChange={e=>{const text=e.target.value;setDraft(prev=>({...prev,text}))}}
              placeholder={poster?(kind==="movie"?"写下观影感受…":"写下游玩感受…"):kind==="music"?"写几句推荐语（可选）…":"写下这一刻的想法…"}/>
            <div>
              {!editing && !empty && <button type="button" className="ui-text-action" onClick={()=>setClearing(true)}>清空草稿</button>}
              <span>{text.length} / 300</span>
            </div>
          </div>
          {poster && <WorkStatus film={kind==="movie"} value={fields} onChange={fields=>patch({fields})}/>}
        </div>
        {media && <div className="share-dropzone">
          {source ? <Preview source={source} video={kind==="video"}/> : <Upload size={28}/>}
          <input ref={picker} hidden multiple={kind==="image"} type="file" accept={accept}
            onChange={e=>{choose(e.target.files);e.target.value=""}}/>
          <div className="studio-actions justify-center">
            <button type="button" className="studio-action" onClick={()=>picker.current?.click()}>
              {source?"更换文件":kind==="image"?"选择图片":"选择本地视频"}
            </button>
            {source && <button type="button" className="ui-text-action" onClick={()=>{
              patch(file && url?{file:null}:{file:null,extra:[],url:"",gallery:[]});
              setError("");
            }}>{file && url?"撤销更换":"移除"+(kind==="image"?"图片":"视频")}</button>}
          </div>
          <LibraryPicker kind={kind} onPick={url=>{
            patch({url,file:null,gallery:gallery.filter(photo=>photo!==url)});setError("");
          }}/>
          {kind==="image" && source && <>
            {(!!gallery.length || !!extra.length) && <div className="photo-strip">{[...gallery,...extra].map((photo,index)=>
              <button key={index} type="button" aria-label={"移除第"+(index+2)+"张图片"} onClick={()=>
                typeof photo==="string"?patch({gallery:gallery.filter(x=>x!==photo)}):patch({extra:extra.filter(x=>x!==photo)})}>
                <Preview source={photo}/><X size={14}/>
              </button>)}</div>}
            {gallery.length+extra.length<8 && <>
              <input hidden ref={append} multiple type="file" accept={accept} onChange={e=>{choose(e.target.files,true);e.target.value=""}}/>
              <button className="ui-text-action" type="button" onClick={()=>append.current?.click()}>追加图片 · {1+gallery.length+extra.length}/9</button>
              <LibraryPicker label="从素材库追加" kind="image" onPick={photo=>{
                if(photo===url||gallery.includes(photo))setError("这张图片已在组图中");
                else {patch({gallery:[...gallery,photo]});setError("")}
              }}/>
            </>}
          </>}
          <small>{kind==="image"?"最多 9 张 · 每张 15 MB":"MP4 / WebM · 200 MB"}</small>
        </div>}
      </div>
      {cover && <details className="work-extra" key={kind+"-details"} open={!!editing || undefined}>
        <summary>{poster?"封面与作品资料":"封面与分组"}<span>{summary.filter(Boolean).join(" · ")}</span></summary>
        <div className="compose-options">
          <div className="cover-picker">
            <input hidden type="file" ref={picker} accept={accept} onChange={e=>{choose(e.target.files);e.target.value=""}}/>
            <button type="button" className="cover-upload" onClick={()=>picker.current?.click()}>
              {source && <Preview source={source}/>}
              <span><ImagePlus size={19}/>{source?"更换封面":"上传封面"}</span>
              {!source && <small>点击或拖入图片 · 最大 {MEDIA_RULES.image.maxBytes / 1048576} MB</small>}
            </button>
            <div className="cover-actions">
              <LibraryPicker kind="image" onPick={setCover}/>
              {source && <button type="button" aria-label="移除封面" title="移除封面" onClick={()=>setCover("")}><X size={17}/></button>}
            </div>
          </div>
          <div className="work-fields">
            <ShareFields shares={shares} kind={kind} value={fields} onChange={fields=>patch({fields})}/>
            {poster && <label className="work-detail">补充信息
              <input className="share-input" maxLength={100} placeholder="可选" value={detail} onChange={e=>patch({detail:e.target.value})}/>
            </label>}
          </div>
        </div>
      </details>}
      <div className="compose-footer">
        <div className="compose-options-bar">
          <button type="button" aria-pressed={pinned} onClick={()=>setDraft(prev=>({...prev,pinned:!prev.pinned}))}><Pin size={15}/>置顶展示</button>
          {cover && <label><input type="checkbox" checked={!shelfOnly} onChange={e=>patch({shelfOnly:!e.target.checked})}/>同步到时间线</label>}
          {canSchedule && <button type="button" aria-pressed={scheduled} onClick={()=>{
            setTiming(!scheduled);
            if(scheduled)setDraft(prev=>({...prev,schedule:""}));
            setError("");
          }}><CalendarClock size={16}/>{scheduled?"取消定时":"定时发布"}</button>}
          {scheduled && <input type="datetime-local" className="share-input" aria-label="定时发布时间"
            value={schedule} onChange={e=>{const schedule=e.target.value;setTiming(true);setDraft(prev=>({...prev,schedule}))}}/>}
        </div>
        <div className="studio-actions">
          {editing && <button type="button" onClick={reset} className="studio-action">取消编辑</button>}
          <button type="submit" className="studio-action studio-action-primary" aria-keyshortcuts="Control+Enter Meta+Enter">
            {busy?<Loader2 className="animate-spin"/>:editing?<Save/>:<Send/>}
            {busy?progress:scheduled?"保存定时":editing&&!canSchedule?"保存修改":"发布"}
          </button>
        </div>
      </div>
    </fieldset>
    {(file || extra.length>0) && <p className="mt-3 text-sm text-ink-soft">未上传的文件仅在当前页面保留，刷新或离开后需重新选择。</p>}
    {error?<p role="alert" className="mt-3 font-bold text-danger">{error}</p>:notice && <p role="status" className="mt-3 font-bold">{notice}</p>}
    <ConfirmDialog open={clearing} title="清空分享草稿？" description="所有类型中暂存的文字和附件选择都会清空，已上传的素材仍会保留。"
      confirmText="清空草稿" onCancel={()=>setClearing(false)} onConfirm={reset}/>
  </form>;
}
