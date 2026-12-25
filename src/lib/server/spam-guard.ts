import { defaults, rules, type InteractionRules } from "./interaction";

/**
 * 垃圾评论防护（仅服务端，博主本人评论不经过此检查）
 *
 * - 蜜罐字段：隐藏的 website 输入框被填写即判定为机器人
 * - 填写耗时：表单渲染后过快提交判定为机器人
 * - 频率限制：同一 IP / 访客在时间窗口内的评论数量上限
 * - 内容检查：链接数量、重复字符、常见垃圾关键词、短时间重复内容
 *
 * 频率与重复内容记录保存在内存中，重启后重置，足够应对个人博客的灌水场景。
 */

/** 表单渲染后至少停留的毫秒数 */
const MIN_FILL_MS = 2000;
/** 频率限制窗口与上限 */
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_PER_WINDOW = 3;
const RATE_DAY_MAX = 30;
/** 同一内容重复提交的拦截窗口 */
const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;

const SPAM_KEYWORDS = [
  "加微信",
  "加qq",
  "代开发票",
  "办证",
  "博彩",
  "赌场",
  "刷单",
  "兼职赚钱",
  "casino",
  "viagra",
  "crypto giveaway",
  "free money",
];

type Sample = { nickname: string; content: string; confirmed: boolean; first: boolean };

function matches(words: string, text: string) {
  return words.toLowerCase().split(/\r?\n/).some(line => line.trim() && text.includes(line.trim()));
}

export function nicknameError(nickname: string, policy = rules()) {
  if (!nickname) return "请填写昵称。";
  if (nickname.length > 20 || nickname === "博主") return "请使用不超过 20 字的个人昵称，不能使用「博主」";
  const text = nickname.toLowerCase();
  if (matches(policy.blockedWords, text)) return "包含禁止发布的关键词，请修改后再试";
  if (SPAM_KEYWORDS.some(word => text.includes(word))) return "昵称包含违规内容";
  if ((text.match(/https?:\/\/|www\./g)?.length ?? 0) > policy.links) return "昵称中包含过多链接";
}

/** 纯规则判断。试测不写评论、不触发通知，也不占用真实访客的提交次数。 */
export function inspectComment(policy: InteractionRules, sample: Sample) {
  const nickname = sample.nickname.trim();
  const content = sample.content.trim();
  const text = (nickname + "\n" + content).toLowerCase();
  const links = text.match(/https?:\/\/|www\./g)?.length ?? 0;
  const deny = (reason: string, status = 400) => ({ kind: "reject" as const, reasons: [reason], status });
  if (!nickname || !content) return deny("昵称和评论内容不能为空");
  const issue = nicknameError(nickname, policy);
  if (issue) return deny(issue);
  if (content.length > policy.maxLength) return deny(`留言不能超过 ${policy.maxLength} 字`);
  if (!policy.unverified && !sample.confirmed) return deny("请先在访客中心认领邮箱", 403);
  if (matches(policy.blockedWords, content.toLowerCase())) return deny("包含禁止发布的关键词，请修改后再试");
  if (links > policy.links) return deny("评论中包含过多链接");
  if (/(.)\1{9,}/.test(content)) return deny("评论内容疑似灌水，请修改后再试");
  if (SPAM_KEYWORDS.some(word => content.toLowerCase().includes(word))) return deny("评论包含违规内容");

  const reasons: string[] = [];
  if (policy.moderation === "all") reasons.push("所有访客留言均需审核");
  if (policy.moderation === "first" && sample.first) reasons.push("访客尚无已发表的留言");
  if (links) reasons.push(`含 ${links} 个链接`);
  if (/加群|私聊|联系方式/.test(text)) reasons.push("含引流用语");
  if (matches(policy.words, text)) reasons.push("命中送审关键词");
  return reasons.length
    ? { kind: "review" as const, reasons }
    : { kind: "publish" as const, reasons: ["通过身份和内容检查"] };
}

export interface SpamVerdict {
  pending?: boolean;
  status?: number;
  ok: boolean;
  /** 展示给访客的拒绝原因 */
  error?: string;
}

const globalForSpam = globalThis as unknown as {
  spamHits?: Map<string, number[]>;
  spamRecent?: Map<string, number>;
};
const hits: Map<string, number[]> = (globalForSpam.spamHits ??= new Map());
const recent: Map<string, number> = (globalForSpam.spamRecent ??= new Map());

const reject = (error: string): SpamVerdict => ({ ok: false, error });

/** 清理过期记录，避免内存无限增长 */
function prune(now: number) {
  if (hits.size > 2000) {
    for (const [key, times] of hits) {
      if (times.every((t) => now - t > 24 * 60 * 60 * 1000)) hits.delete(key);
    }
  }
  if (recent.size > 2000) {
    for (const [key, time] of recent) {
      if (now - time > DUPLICATE_WINDOW_MS) recent.delete(key);
    }
  }
}

/** 检查一条评论；通过后会记录一次提交 */
export function checkComment(input: {
  ip: string;
  visitorId: string;
  interval?: number;
  links?: number;
  policy?: InteractionRules;
  first?: boolean;
  confirmed?: boolean;
  nickname: string;
  content: string;
  /** 蜜罐字段的值，正常用户为空 */
  honeypot?: unknown;
  /** 表单渲染时间戳（毫秒） */
  renderedAt?: unknown;
}): SpamVerdict {
  const now = Date.now();
  prune(now);

  if (typeof input.honeypot === "string" && input.honeypot.trim()) {
    return reject("评论未通过安全检查");
  }

  if (typeof input.renderedAt !== "number") {
    return reject("评论未通过安全检查，请刷新页面后重试");
  }
  {
    const elapsed = now - input.renderedAt;
    if (elapsed >= 0 && elapsed < MIN_FILL_MS) {
      return reject("提交过快，请稍后再试");
    }
  }

  const policy = input.policy ?? { ...defaults, links: input.links ?? defaults.links };
  const verdict = inspectComment(policy, {
    nickname: input.nickname, content: input.content, confirmed: !!input.confirmed, first: !!input.first,
  });
  if (verdict.kind === "reject") return { ...reject(verdict.reasons[0]), status: verdict.status };

  const duplicateKey = `${input.visitorId}|${input.content.trim()}`;
  const lastSame = recent.get(duplicateKey);
  if (lastSame && now - lastSame < DUPLICATE_WINDOW_MS) {
    return reject("请勿重复提交相同的评论");
  }

  for (const key of [`ip:${input.ip}`, `v:${input.visitorId}`]) {
    const times = (hits.get(key) ?? []).filter(
      (t) => now - t < 24 * 60 * 60 * 1000
    );
    const interval=input.interval ?? policy.interval;
    if (key.startsWith("v:") && interval && times.some(t=>now-t<interval*1000)) return reject("请间隔 "+interval+" 秒再留言");
    const inWindow = times.filter((t) => now - t < RATE_WINDOW_MS).length;
    if (inWindow >= RATE_MAX_PER_WINDOW || times.length >= RATE_DAY_MAX) {
      hits.set(key, times);
      return reject("评论太频繁，请稍后再试");
    }
  }

  for (const key of [`ip:${input.ip}`, `v:${input.visitorId}`]) {
    const times = (hits.get(key) ?? []).filter(
      (t) => now - t < 24 * 60 * 60 * 1000
    );
    times.push(now);
    hits.set(key, times);
  }
  recent.set(duplicateKey, now);
  return { ok: true, pending: verdict.kind === "review" };
}
