import { recordSample } from "@/lib/server/content-stats";
import { getDb } from "@/lib/server/db";
import { isStudioAuthenticated } from "@/lib/server/auth";
import { limited,digest } from "@/lib/server/guest";
import { getClientIp } from "@/lib/server/request-ip";
import { formatDayKey } from "@/lib/utils";
import { getMergedArticleBySlug,recordArticleView } from "@/lib/server/articles-server";
import { findShare } from "@/lib/server/shares";

export async function POST(request:Request){
  const done=()=>new Response(null,{status:204});
  if(/bot|crawler|spider|headless/i.test(request.headers.get("user-agent")??""))return done();
  if(request.headers.get("sec-fetch-site")==="cross-site" || await isStudioAuthenticated())return done();
  const body=await request.json().catch(()=>null);
  if(typeof body?.key!=="string" || !/^[a-f0-9-]{36}$/.test(body.key) || limited("metrics:"+getClientIp(request),100))return done();
  if(body.type==="sample"){
    const {mode,topic,session,event}=body;
    const seconds=Number(body.seconds);
    if(!["card","media","page"].includes(mode)||typeof topic!=="string"||typeof session!=="string"||
       !/^[a-f0-9-]{36}$/.test(session)||!Number.isInteger(seconds)||seconds<0||seconds>21600)return done();
    if(mode==="page"){
      if(!await getMergedArticleBySlug(topic))return done();
    }else{
      const item=topic.startsWith("share:")&&findShare(topic.slice(6));
      if(!item || (mode==="media" && !["music","video"].includes(item.kind)))return done();
    }
    recordSample({session:digest(body.key+session),mode,topic,event,seconds});
    return done();
  }
  const day=formatDayKey(new Date());
  const visitor=digest(day+body.key);
  const db=getDb();
  const page=body.page==="guest"?"访客中心":body.page==="tags"?"标签页":
    body.page==="about"?"关于我":body.page==="article"?"文章":"首页";
  function count(kind:string,label:string){
    if(limited(kind+":"+visitor+":"+(kind==="pv"?body.view:label),1,1800000))return false;
    db.prepare("INSERT INTO activity VALUES(?,?,?,1) ON CONFLICT(day,kind,label) DO UPDATE SET n=n+1").run(day,kind,label);
    return true;
  }
  if(body.type==="pv" || body.type==="interaction"){
    // 只保留最近日期，不关联具体内容和游客账号。
    const browser=digest("audience:"+body.key);
    if(body.type==="interaction"){
      db.prepare("UPDATE audience SET interactionDay=? WHERE browser=? AND lastDay=?").run(day,browser,day);
      return done();
    }
    if(typeof body.view!=="string" || !/^[a-f0-9-]{36}$/.test(body.view) || !count("pv",page))return done();
    const oldest=formatDayKey(new Date(Date.now()-30*86400000));
    db.prepare("INSERT INTO audience(browser,lastDay) VALUES(?,?) ON CONFLICT(browser) DO UPDATE SET "+
      "returnDay=CASE WHEN lastDay < excluded.lastDay AND lastDay>=? THEN excluded.lastDay ELSE returnDay END, "+
      "lastDay=excluded.lastDay").run(browser,day,oldest);
  }else if(body.type==="reading"){
    const seconds=Number(body.seconds);
    if(!Number.isInteger(seconds)||seconds<1||seconds>1800)return done();
    const add=db.prepare("INSERT INTO activity VALUES(?,?,?,?) ON CONFLICT(day,kind,label) DO UPDATE SET n=n+excluded.n");
    add.run(day,"seconds","",seconds);
    if(body.first==="1")add.run(day,"timed","",1);
  }else if(body.type==="search"){
    const term=String(body.term).trim().toLowerCase();
    if(/^[\p{L} ]{2,24}$/u.test(term))count("search",term);
  }else if(body.type==="end"){
    if(typeof body.slug==="string" && await getMergedArticleBySlug(body.slug))count("end",body.slug);
  }else if(["share","play","link","zoom","video"].includes(body.type)){
    if(typeof body.id==="string" && findShare(body.id))count(body.type,body.id);
  }else if(body.type==="visit"){
    const slug=typeof body.slug==="string"?body.slug:"";
    if(slug && !await getMergedArticleBySlug(slug))return done();
    if(slug && count("article",slug))await recordArticleView(slug);
    count("page",slug?"文章":page);
    if(!limited("entry:"+visitor,1,86400000)){
      // 只保留最近来访的日期，不保存设备与内容之间的关联。
      const key=digest("return:"+body.key);
      const seen=db.prepare("SELECT day FROM recent_browsers WHERE key=?").get(key);
      const oldest=formatDayKey(new Date(Date.now()-30*86400000));
      if(seen?.day!==day)count("visit",seen&&String(seen.day)>=oldest?"回访":"新访");
      db.prepare("INSERT OR REPLACE INTO recent_browsers VALUES(?,?)").run(key,day);
      db.prepare("DELETE FROM recent_browsers WHERE day<?").run(oldest);
      let host="直接访问";
      try {const url=new URL(body.source);host=url.host===new URL(request.url).host?"站内":url.hostname||host}catch{}
      count("source",host);
    }
  }
  return done();
}
