import {redirect, notFound} from "next/navigation";
import {revalidatePath} from "next/cache";
import {requireStudio} from "@/components/studio/studio-auth-guard";
import {StudioHeading} from "@/components/studio/studio-heading";
import {VoteHistory} from "@/components/studio/vote-history";
import {getDb} from "@/lib/server/db";
import {writeAppMetaBatch} from "@/lib/server/store";
import {rules, parseRules, ruleOptions, sortLabels, moderationLabels, type InteractionRules} from "@/lib/server/interaction";
import {inspectComment} from "@/lib/server/spam-guard";
import {RuleTest} from "./rule-test";

const path="/studio/interactions";
function titleFor(topic:string){
  const db=getDb();
  const row=topic.startsWith("share:")
    ?db.prepare("SELECT coalesce(nullif(title,''),nullif(substr(text,1,70),''),kind) title FROM shares WHERE id=? AND deletedAt IS NULL").get(topic.slice(6))
    :db.prepare("SELECT title FROM articles WHERE slug=? AND deletedAt IS NULL").get(topic);
  if(!row)notFound();
  return String(row.title);
}

async function save(form: FormData) {
  "use server";
  await requireStudio(path);
  const next = parseRules(form);
  if (!next) redirect(path + "?error=1");
  await writeAppMetaBatch({"interaction.rules": JSON.stringify(next)});
  revalidatePath("/", "layout");
  redirect(path + "?saved=1");
}

async function preview(form: FormData) {
  "use server";
  await requireStudio(path);
  const policy = parseRules(form);
  if (!policy) return { kind: "error" as const, reasons: ["请检查设置后再试"] };
  return inspectComment(policy, {
    nickname: String(form.get("sampleName") ?? "").trim() || "访客",
    content: String(form.get("sample") ?? ""),
    first: form.get("history") === "first",
    confirmed: form.has("confirmed"),
  });
}

const labels = {
  seconds: "撤回时限", interval: "最短留言间隔", links: "最多链接数",
  maxLength: "评论字数上限", replyLimit: "默认展开回复", foldLines: "长评论折叠",
};

function numberLabel(key: keyof typeof labels, n: number) {
  switch (key) {
    case "replyLimit": return n < 0 ? "全部展开" : n ? n + " 条" : "全部折叠";
    case "foldLines": return n ? n + " 行" : "不折叠";
    case "maxLength": return n + " 字";
    case "links": return n + " 个";
    default: return n ? n + " 秒" : key === "seconds" ? "关闭撤回" : "不额外限制";
  }
}

function RuleFields({policy}: {policy: InteractionRules}) {
  const select = (key: keyof typeof labels) => <label key={key}>
    {labels[key]}
    <select name={key} defaultValue={policy[key]}>
      {ruleOptions[key].map(n => <option key={n} value={n}>{numberLabel(key, n)}</option>)}
    </select>
  </label>;
  return <>
    <section>
      <h2>身份与审核</h2>
      <div className="rule-grid">
        <label>审核方式<select name="moderation" defaultValue={policy.moderation}>
          {Object.entries(moderationLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label>允许未认领邮箱留言<input type="checkbox" name="unverified" defaultChecked={policy.unverified}/></label>
        <label>留言后提示认领邮箱<input type="checkbox" name="claimHint" defaultChecked={policy.claimHint}/></label>
      </div>
      <p>首次留言审核适用于还没有公开留言的访客。文章和分享共用审核记录，之后命中规则仍需审核。</p>
      <p>邮件服务可用时，未认领的访客提交留言后会看到认领提示。</p>
    </section>
    <section>
      <h2>评论展示</h2>
      <div className="rule-grid">
        <label>默认排序<select name="sort" defaultValue={policy.sort}>
          {Object.entries(sortLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        {select("replyLimit")}
        {select("foldLines")}
      </div>
      <p>置顶评论始终在最前。每条一级评论下的回复从早到晚排列，超出默认数量后可手动展开。</p>
    </section>
    <section>
      <h2>评论防护</h2>
      <div className="rule-grid">
        {select("maxLength")}{select("seconds")}{select("interval")}{select("links")}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 mb-3">
        <label className="grid gap-2 font-bold">送审关键词
          <textarea className="ui-field" name="words" rows={4} maxLength={2000} defaultValue={policy.words} placeholder="每行一个词，命中后等待审核"/>
        </label>
        <label className="grid gap-2 font-bold">禁止发布关键词
          <textarea className="ui-field" name="blockedWords" rows={4} maxLength={2000} defaultValue={policy.blockedWords} placeholder="每行一个词，命中后拒绝提交"/>
        </label>
      </div>
      <p>关键词匹配访客昵称和正文，忽略英文大小写。禁止发布优先。含链接或引流用语的留言需审核，超过链接上限直接拒绝。</p>
      <p>字数上限也适用于回复和段落评价。基础反垃圾和频率限制始终生效。</p>
    </section>
    <RuleTest previewAction={preview}/>
  </>;
}

export default async function Interactions({searchParams}:{searchParams:Promise<{topic?:string;saved?:string;error?:string;page?:string;comment?:string}>}){
  await requireStudio(path);
  const params=await searchParams;
  const topic=String(params.topic??"");
  return <section className="mx-auto max-w-4xl">
    <StudioHeading title={topic?"互动记录":"互动管理"}/>
    {topic?<div className="rule-sheet"><h2 className="font-display text-2xl font-black break-words">{titleFor(topic)}</h2>
      <VoteHistory topic={topic} page={params.page} comment={params.comment}/></div>:
    <form className="rule-sheet interaction-form" action={save}>
      <RuleFields policy={rules()}/>
      <button className="studio-action studio-action-primary">保存设置</button>
      <span className="ml-4" role="status">{params.saved?"已保存":params.error?"请检查设置":""}</span>
    </form>}
  </section>;
}
