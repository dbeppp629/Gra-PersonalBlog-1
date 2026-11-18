/**
 * 登录限流（进程级）
 *
 * 单 IP 10 分钟内最多 5 次失败，全局最多 20 次；
 * 成功登录后清除该 IP 的失败记录。状态挂在 globalThis 上，
 * 避免开发环境热更新重置计数。
 */

/** 统计窗口：10 分钟 */
const WINDOW_MS = 10 * 60 * 1000;
/** 单 IP 失败上限 */
const MAX_PER_IP = 5;
/** 全局失败上限 */
const MAX_GLOBAL = 20;

interface RateLimitState {
  /** IP → 失败时间戳列表 */
  byIp: Map<string, number[]>;
  /** 全局失败时间戳列表 */
  global: number[];
}

const globalForRateLimit = globalThis as unknown as {
  moonLoginRateLimit?: RateLimitState;
};

/** 获取状态容器 */
function getState(): RateLimitState {
  if (!globalForRateLimit.moonLoginRateLimit) {
    globalForRateLimit.moonLoginRateLimit = { byIp: new Map(), global: [] };
  }
  return globalForRateLimit.moonLoginRateLimit;
}

/** 去掉窗口外的记录 */
function prune(list: number[], now: number): number[] {
  return list.filter((at) => now - at < WINDOW_MS);
}

/** 计算需要等待的秒数（取最早一条失败记录过期时间） */
function retryAfterSeconds(list: number[], now: number): number {
  if (list.length === 0) return 0;
  const earliest = Math.min(...list);
  return Math.max(1, Math.ceil((WINDOW_MS - (now - earliest)) / 1000));
}

/**
 * 检查是否允许尝试登录
 * 被限制时 retryAfterSec 为建议等待秒数
 */
export function checkLoginRateLimit(ip: string): {
  allowed: boolean;
  retryAfterSec: number;
} {
  const state = getState();
  const now = Date.now();

  const ipAttempts = prune(state.byIp.get(ip) ?? [], now);
  state.byIp.set(ip, ipAttempts);
  state.global = prune(state.global, now);

  if (ipAttempts.length >= MAX_PER_IP) {
    return { allowed: false, retryAfterSec: retryAfterSeconds(ipAttempts, now) };
  }
  if (state.global.length >= MAX_GLOBAL) {
    return {
      allowed: false,
      retryAfterSec: retryAfterSeconds(state.global, now),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

/** 记录一次失败 */
export function recordLoginFailure(ip: string): void {
  const state = getState();
  const now = Date.now();
  const list = prune(state.byIp.get(ip) ?? [], now);
  list.push(now);
  state.byIp.set(ip, list);
  state.global = [...prune(state.global, now), now];
}

/** 成功登录后清除该 IP 的失败记录 */
export function resetLoginRateLimit(ip: string): void {
  getState().byIp.delete(ip);
}
