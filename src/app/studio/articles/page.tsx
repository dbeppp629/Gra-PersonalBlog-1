import { requireStudio } from "@/components/studio/studio-auth-guard";
import { ArticleManager } from "@/components/studio/article-manager";
import { getMergedArticles, isScheduled } from "@/lib/server/articles-server";
import { readDrafts } from "@/lib/server/store";

export default async function ArticlesPage() {
  await requireStudio("/studio/articles");
  const [articles, drafts] = await Promise.all([getMergedArticles(true), readDrafts()]);
  return <ArticleManager articles={articles} drafts={Object.keys(drafts)} scheduled={articles.filter(a=>isScheduled(a)).map(a=>a.slug)} />;
}
