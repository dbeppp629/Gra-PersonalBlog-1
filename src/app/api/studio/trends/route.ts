import {contentStats} from "@/lib/server/content-stats";
import { pageTrend, siteMetrics } from "@/lib/server/site-metrics";
/**
 * 工作台趋势数据 API
 * GET /api/studio/trends?granularity=day|month|year
 * 日：近 30 天；月：近 12 个月；年：近 5 年
 */
import { NextResponse } from "next/server";
import {
  getArticleRanking,
  getPublishTrend,
  getViewTrend,
  type TrendGranularity,
} from "@/lib/server/articles-server";
import { requireStudio } from "@/lib/server/auth";
import { getShareOverview } from "@/lib/server/shares";

export async function GET(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  const params = new URL(request.url).searchParams;
  const param = params.get("granularity");
  const granularity: TrendGranularity =
    param === "month" || param === "year" ? param : "day";

  const hotArticles = await getArticleRanking();
  // 工作台首页仅使用浏览曲线和内容统计，完整接口保留分时趋势。
  const trends = params.get("overview") === "1" ? {} : {
    views: await getViewTrend(granularity),
    published: await getPublishTrend(granularity),
    metrics: { 7: siteMetrics(7), 14: siteMetrics(14), 30: siteMetrics(30) },
  };
  const stats=contentStats();
  const shares=getShareOverview(true);
  const top=shares.hot.map(({id,kind,title,text,likes,comments})=>({
    id,kind,title:title||text.slice(0,100),likes,comments,stats:stats("share:"+id)
  }));
  return NextResponse.json({
    granularity,
    pageViews:pageTrend(),
    ...trends,
    hotArticles:hotArticles.map(a=>({...a,stats:stats(a.slug)})),
    shares:{total:shares.total,hot:top},
  });
}
