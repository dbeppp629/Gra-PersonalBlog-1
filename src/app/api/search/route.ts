import { getMergedArticles } from "@/lib/server/articles-server";
import { searchSite } from "@/lib/server/site-search";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const term = params.get("q")?.trim();
  const articlesOnly = params.get("scope") === "articles";
  if (!term || term.length > 80) return Response.json({ error: "请填写 1 至 80 个字符" }, { status: 400 });
  const results = searchSite(await getMergedArticles(), [], term);
  if (articlesOnly) results.tags = [];
  return Response.json(results, {
    headers: { "Cache-Control": "no-store" },
  });
}
