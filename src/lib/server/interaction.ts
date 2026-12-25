import {getDb} from "./db";

export const ruleOptions = {
  seconds: [0, 15, 30, 60, 120], interval: [0, 5, 15, 30, 60], links: [0, 1, 2, 3],
  maxLength: [200, 300, 500], replyLimit: [0, 2, 3, 5, -1], foldLines: [4, 6, 8, 0],
};
export const moderationLabels = { rules: "仅命中规则审核", first: "首次留言审核", all: "全部审核" };
export const sortLabels = { newest: "最新发布", oldest: "最早发布", likes: "获赞最多" };

export const defaults = {
  unverified: true, claimHint: true, moderation: "first" as keyof typeof moderationLabels,
  sort: "newest" as keyof typeof sortLabels, replyLimit: 3, foldLines: 6,
  seconds: 30, interval: 0, links: 1, maxLength: 500, words: "", blockedWords: "",
};
export type InteractionRules = typeof defaults;

// 保存和试测都从同一份表单读取，避免未保存的改动在试测时被忽略。
export function parseRules(form: FormData): InteractionRules | null {
  const next = { ...defaults, unverified: form.has("unverified"), claimHint: form.has("claimHint") };
  for (const key of Object.keys(ruleOptions) as (keyof typeof ruleOptions)[]) {
    const value = form.get(key);
    if (typeof value !== "string" || !ruleOptions[key].some(n => String(n) === value)) return null;
    next[key] = Number(value);
  }
  const mode = String(form.get("moderation"));
  const sort = String(form.get("sort"));
  if (!Object.hasOwn(moderationLabels, mode) || !Object.hasOwn(sortLabels, sort)) return null;
  next.moderation = mode as InteractionRules["moderation"];
  next.sort = sort as InteractionRules["sort"];
  for (const key of ["words", "blockedWords"] as const) {
    const value = form.get(key);
    if (typeof value !== "string") return null;
    const words = value.replace(/\r\n?/g, "\n").trim();
    if (words.length > 2000) return null;
    next[key] = words;
  }
  return next;
}

export function hasPublishedComment(visitor: string) {
  return !!getDb().prepare(`
    SELECT 1 FROM comments WHERE visitorId=? AND isAuthor=0 AND deletedAt IS NULL
    UNION ALL
    SELECT 1 FROM share_comments WHERE visitorId=? AND isAuthor=0 AND deletedAt IS NULL
    LIMIT 1
  `).get(visitor, visitor);
}
export const mailDefaults={author:true,guest:true,subject:"",body:""};

export function settings<T extends object>(key:string, fallback:T):T {
  const value=getDb().prepare("SELECT value FROM app_meta WHERE key=?").get(key)?.value;
  if (!value) return Array.isArray(fallback)?fallback:{...fallback};
  const parsed=JSON.parse(String(value));
  return Array.isArray(fallback) ? parsed : {...fallback,...parsed};
}
export function rules(): InteractionRules {
  const saved = settings<Partial<InteractionRules> & { review?: boolean }>("interaction.rules", {});
  // 保留旧版用户明确选过的审核方式。
  const moderation = saved.moderation ?? (saved.review === undefined ? defaults.moderation : saved.review ? "all" : "rules");
  return { ...defaults, ...saved, moderation };
}
export const mailRules=()=>settings("interaction.mail",mailDefaults);
export function pinnedComment(topic:string){
  const pin=getDb().prepare("SELECT value FROM app_meta WHERE key=?").get("interaction.pin."+topic);
  return String(pin?.value??"");
}
