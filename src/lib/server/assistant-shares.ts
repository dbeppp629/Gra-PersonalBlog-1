import type { Share, ShareStats } from "./shares";
import { categories } from "./site-search";

const shelves = {
  all: "时间线", music: "唱片架", link: "网络集", movie: "放映室", game: "游戏库",
};
const names = {
  image: "照片", video: "视频", embed: "嵌入视频", text: "随记",
  music: "音乐", link: "网站", movie: "影视", game: "游戏",
};
const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" });
const normalize = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[\s·《》]/g, "");

function keywords(text: string) {
  const result = new Set<string>();
  for (const word of text.match(/[\p{Script=Han}]{2,}|[a-z0-9]{2,}/gu) ?? []) {
    if (/^[a-z0-9]/.test(word)) result.add(word);
    else for (let i = 1; i < word.length; i++) result.add(word.slice(i - 1, i + 1));
  }
  return result;
}

// Search every public item before applying the model's context budget.
export function aboutContext(shares: Share[], stats: Record<string, ShareStats>, questions: string[], shelf?: string) {
  const current = Object.entries(shelves).find(([key]) => key === shelf)?.[1];
  const counts: Record<string, number> = {};
  const queries = questions.slice(-3).reverse().map((q, index) => {
    const text = normalize(q);
    return { text, words: keywords(text), weight: [1, .32, .12][index] };
  });
  const rows = shares.map(s => {
    const a = s.attributes ?? {};
    const kind = s.kind;
    const label = names[kind];
    counts[label] = (counts[label] ?? 0) + 1;
    const visible = a.spoiler ? "" : s.text;
    const title = normalize(s.title || "");
    const fields = [a.spoiler ? "" : s.detail, a.category, a.platform, a.status, a.year, kind === "link" ? s.url : ""];
    const haystack = normalize([s.title, ...fields, visible].join(" "));
    const published = date.format(new Date(s.createdAt));
    const aliases = categories[kind];
    const [year, month, day] = published.split("-");
    let score = current && (shelf === kind || (shelf === "all" && !s.shelfOnly)) ? 2 : 0;
    for (const {text, words, weight} of queries) {
      let match = aliases.some(alias => text.includes(alias)) ? 8 : 0;
      if (title && text.includes(title)) match += 60;
      if (text.includes(published) || text.includes(`${year}年${Number(month)}月${Number(day)}日`)) match += 20;
      for (const word of words) {
        if (title.includes(word)) match += 6;
        else if (haystack.includes(word)) match += 2;
      }
      score += weight * match;
    }
    const info = {
      分享日期: published, 类型: label, 标题: s.title || undefined,
      仅分类收藏: s.shelfOnly ? true : undefined,
      分组或类型: a.category, 年份: a.year, 平台: a.platform, 状态: a.status,
      评分: a.score, 游玩小时: a.hours, 详情: a.spoiler ? undefined : s.detail || undefined,
      短评或配文: a.spoiler ? "含剧透，已隐藏" : visible || undefined,
      图片数: kind === "image" ? 1 + (s.gallery?.length ?? 0) : undefined,
      网址: kind === "link" ? s.url : undefined,
      赞: stats[s.id]?.likes, 评论: stats[s.id]?.comments,
      路径: "/about?share=" + encodeURIComponent(s.id),
    };
    return { score, line: JSON.stringify(info) };
  });
  const lines: string[] = [];
  let budget = 22000;
  for (const row of rows.sort((a,b) => b.score - a.score)) {
    if (row.line.length > budget) continue;
    lines.push(row.line);
    budget -= row.line.length + 1;
  }
  const summary = {
    今天: date.format(new Date()), 当前栏目: current, 公开分享总数: shares.length,
    时间线条数: shares.filter(s => !s.shelfOnly).length, 分类数量: counts, 本次列出: lines.length,
  };
  return [JSON.stringify(summary), ...lines].join("\n");
}
