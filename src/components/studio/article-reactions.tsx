import { ReactionMark } from "@/components/rating/reactions";
import type { HotArticleItem } from "@/lib/server/articles-server";

export function ArticleReactions({ reactions }: Pick<HotArticleItem, "reactions">) {
  if (!reactions.length) return null;
  return (
    <span className="mt-1.5 flex flex-wrap gap-1.5 text-sm font-bold tabular-nums">
      <span className="sr-only">表情反馈</span>
      {reactions.map(({ emoji, count }) => (
        <span key={emoji} className="vote-mark">
          <ReactionMark emoji={emoji}/> {count.toLocaleString()}
        </span>
      ))}
    </span>
  );
}
