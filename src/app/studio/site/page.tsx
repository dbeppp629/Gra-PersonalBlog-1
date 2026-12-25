import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {requireStudio} from "@/components/studio/studio-auth-guard";
import {getMergedArticles} from "@/lib/server/articles-server";
import {writeAppMetaBatch} from "@/lib/server/store";
import {defaults,siteProfile} from "@/lib/server/site-profile";
import {StudioHeading} from "@/components/studio/studio-heading";
import {PinnedArticles} from "./pinned-articles";
import {isValidEmail} from "@/lib/utils";

async function save(form:FormData){
  "use server";
  await requireStudio("/studio/site");
  const profile={...defaults};
  for(const key of Object.keys(profile) as (keyof typeof defaults)[]){
    profile[key]=String(form.get(key)??"").trim().slice(0,300);
  }
  const pins=[profile.first,profile.second,profile.third].filter(Boolean);
  const available = new Set((await getMergedArticles()).map(a => a.slug));
  if(pins.some(slug => !available.has(slug))) redirect("/studio/site?error=1");
  if(!profile.title || !profile.author || (profile.contact&&!isValidEmail(profile.contact)) || new Set(pins).size!==pins.length)redirect("/studio/site?error=1");
  await writeAppMetaBatch({"site.profile":JSON.stringify(profile)});
  revalidatePath("/","layout");
  redirect("/studio/site?saved=1");
}
export default async function Site({searchParams}:{searchParams:Promise<{saved?:string;error?:string}>}){
  await requireStudio("/studio/site");
  const profile=await siteProfile();
  const articles=await getMergedArticles();
  const status=await searchParams;
  return <section className="max-w-4xl mx-auto">
    <StudioHeading title="站点设置"/>
    <form action={save} className="site-settings studio-sheet grid min-w-0 gap-6">
      <section className="min-w-0">
        <h2>站点信息</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {Object.entries({title:"网站标题", author:"作者", contact:"公开联系邮箱", footer:"页脚"}).map(([k,label])=>
            <label key={k} className="grid min-w-0 gap-2 font-bold">{label}
              <input className="ui-field" name={k} type={k==="contact"?"email":"text"} maxLength={300}
                required={k==="author"||k==="title"} defaultValue={profile[k as keyof typeof defaults]}/>
            </label>)}
          <label className="grid min-w-0 gap-2 font-bold sm:col-span-2">搜索摘要
            <textarea className="ui-field" rows={2} maxLength={300} name="description" defaultValue={profile.description}/>
          </label>
        </div>
      </section>
      <section className="min-w-0">
        <h2>首页置顶</h2>
        <p>最多置顶三篇文章。选中的文章按序号排在最前，其余按发布时间从新到旧排列。</p>
        <PinnedArticles options={articles.map(({slug,title})=>({slug,title}))} initial={[profile.first,profile.second,profile.third]}/>
      </section>
      <div className="studio-actions">
        <button className="studio-action studio-action-primary">保存设置</button>
        <span role="status">{status.error?"请检查必填项、邮箱和置顶文章是否有效":status.saved?"已保存":""}</span>
      </div>
    </form>
  </section>;
}
