/**
 * 工作台趋势数据 API
 * GET /api/studio/trends?granularity=day|month|year
 * 日：近 30 天；月：近 12 个月；年：近 5 年
 */
import { NextResponse } from "next/server";
import {
  getHotArticles,
  getPublishTrend,
  getViewTrend,
  type TrendGranularity,
} from "@/lib/server/articles-server";
import { requireStudio } from "@/lib/server/auth";

export async function GET(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  const param = new URL(request.url).searchParams.get("granularity");
  const granularity: TrendGranularity =
    param === "month" || param === "year" ? param : "day";

  const [views, published, hotArticles] = await Promise.all([
    getViewTrend(granularity),
    getPublishTrend(granularity),
    getHotArticles(),
  ]);
  return NextResponse.json({
    granularity,
    views,
    published,
    hotArticles,
  });
}
