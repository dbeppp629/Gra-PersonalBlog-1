import {PeriodPicker, selectedPeriod} from "@/components/studio/period-picker";
import {requireStudio} from "@/components/studio/studio-auth-guard";
import {StudioHeading} from "@/components/studio/studio-heading";
import {Insights} from "@/components/studio/insights";
import {insights,siteMetrics} from "@/lib/server/site-metrics";

export default async function Statistics({searchParams}:{searchParams:Promise<{days?:string}>}){
  await requireStudio("/studio/statistics");
  const params=await searchParams;
  const days = selectedPeriod(params.days);
  const metrics=siteMetrics(days);
  return (
    <section className="readers-page mx-auto max-w-5xl">
      <StudioHeading title="访问统计">
        <PeriodPicker days={days} href={d=>"/studio/statistics?days="+d}/>
      </StudioHeading>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Object.entries({
          页面浏览:metrics.pv,估算访客:metrics.uv,有效阅读:metrics.reads,平均阅读时间:metrics.average,
          阅读完成率:metrics.completion,互动率:metrics.engagement,回访比例:metrics.returning,搜索次数:metrics.searches
        }).map(([name,count],i) =>
          <div key={name} className={"p-4 sm:p-5 " + (i ? "bg-[#0d0d12] text-mist" : "bg-accent text-[#0d0d12]")}>
            <p className="font-bold">{name}</p><strong className="block mt-2 text-3xl lg:text-4xl font-display">{count}</strong>
          </div>)}
      </div>
      <details className="mt-4">
        <summary className="cursor-pointer font-bold">统计口径</summary>
        <p className="mt-2 leading-relaxed">页面浏览统计前台各页面，列表翻页也计入。访客按浏览器去重，回访指过去 30 天内跨日再访。互动率按点赞、表情或留言的访客占比计算。文章可见满 5 秒计有效阅读，同一浏览器同篇 30 分钟内去重，到达末段计完成。平均时长按每次有效停留的前台时间计算，单次最多 30 分钟。新增指标从启用时累计。</p>
      </details>
      <Insights data={[...insights(days),...insights(days,true)]}/>
    </section>
  );
}
