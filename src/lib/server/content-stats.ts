import { getDb } from "./db";
import { dayStart } from "./site-metrics";

export type Sample = {session:string; topic:string; mode:"page"|"card"|"media"; seconds:number; event:string};

// A random session identifies a single impression or playback, never a visitor.
export function recordSample(sample:Sample){
  const db=getDb();
  const {session,topic,mode,seconds,event}=sample;
  db.prepare("DELETE FROM content_samples WHERE day<?").run(dayStart(30));
  db.prepare(`INSERT INTO content_samples(session,day,topic,mode,seconds,finished,liked,commented,opened)
    VALUES(?,?,?,?,?,?,?,?,?)
    ON CONFLICT(session) DO UPDATE SET
      seconds=max(seconds,excluded.seconds),finished=max(finished,excluded.finished),
      liked=max(liked,excluded.liked),commented=max(commented,excluded.commented),
      opened=max(opened,excluded.opened)
    WHERE topic=excluded.topic AND mode=excluded.mode`)
    .run(session,dayStart(1),topic,mode,seconds,Number(event==="finish"),Number(event==="like"),
      Number(event==="comment"),Number(event==="open"));
}

export function contentStats(){
  const rows=getDb().prepare(`SELECT topic,
    sum(min(seconds,60)) attention,
    sum(mode!='media') views,sum(mode='page' AND seconds>=5) reads,
    sum(mode='page' AND seconds>=5 AND finished) ends,
    sum(mode!='media' AND (liked OR commented)) engaged,
    sum(liked) likes,sum(commented) comments,sum(opened) opens,
    sum(mode='media') plays,sum(mode='media' AND finished) completed,
    sum(CASE WHEN mode!='media' THEN seconds ELSE 0 END) dwell,
    sum(CASE WHEN mode='media' THEN seconds ELSE 0 END) played
    FROM content_samples WHERE day>=? GROUP BY topic`).all(dayStart(30));
  const byTopic=new Map(rows.map(r=>[String(r.topic),r]));
  return (topic:string)=>{
    const r=byTopic.get(topic);
    const n=(key:string)=>Number(r?.[key]??0);
    const rate=(key:string,base="views")=>n(base)?100*n(key)/n(base):null;
    const avg=(key:string,base:string)=>n(base)?n(key)/n(base):null;
    return {attention:n("attention"),likes:n("likes"),comments:n("comments"),completed:n("completed"),
      views:n("views"),reads:n("reads"),ends:n("ends"),plays:n("plays"),opens:n("opens"),
      completion:rate("ends","reads"),engagement:rate("engaged"),likeRate:rate("likes"),
      commentRate:rate("comments"),openRate:rate("opens"),playRate:rate("completed","plays"),
      dwell:avg("dwell","views"),playTime:avg("played","plays")};
  };
}
export type ContentStats=ReturnType<ReturnType<typeof contentStats>>;
