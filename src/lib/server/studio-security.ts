/**
 * 工作台登录安全状态（服务端）
 *
 * 全部存放在 app_meta 键值表，不改表结构：
 * - studio_totp_secret        已激活的 Base32 密钥
 * - studio_totp_enabled_at    启用时间
 * - studio_totp_last_counter  最近一次登录使用的计数器（防重放）
 * - studio_totp_pending       待激活的密钥（10 分钟有效、最多 5 次校验）
 * - studio_recovery_codes     恢复码哈希（用后作废）
 * - studio_trusted_ips        常用登录 IP
 * - studio_login_events       最近登录事件
 *
 * 密钥存在但无法解码时 fail closed：调用方按「安全数据损坏」报错，
 * 绝不退化为仅密码登录。
 */
import QRCode from "qrcode";
import {
  claimAppMetaCounter,
  deleteAppMeta,
  deleteAppMetaBatch,
  readAppMeta,
  writeAppMeta,
  writeAppMetaBatch,
} from "@/lib/server/store";
import {
  base32Decode,
  buildOtpauthUrl,
  formatRecoveryCode,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  normalizeRecoveryCode,
  verifyTotp,
} from "@/lib/server/totp";

export const KEY_TOTP_SECRET = "studio_totp_secret";
export const KEY_TOTP_ENABLED_AT = "studio_totp_enabled_at";
export const KEY_TOTP_LAST_COUNTER = "studio_totp_last_counter";
export const KEY_TOTP_PENDING = "studio_totp_pending";
export const KEY_RECOVERY_CODES = "studio_recovery_codes";
export const KEY_TRUSTED_IPS = "studio_trusted_ips";
export const KEY_LOGIN_EVENTS = "studio_login_events";

/** 待激活验证 10 分钟内有效 */
const PENDING_TTL_MS = 10 * 60 * 1000;
/** 待激活最多校验 5 次 */
const PENDING_MAX_ATTEMPTS = 5;
/** 常用 IP 最多保留 30 条 */
const MAX_TRUSTED_IPS = 30;
/** 登录事件最多保留 20 条 */
const MAX_LOGIN_EVENTS = 20;

/** 常用登录 IP */
export interface TrustedIp {
  ip: string;
  firstSeenAt: string;
  lastSeenAt: string;
  loginCount: number;
}

/** 登录事件 */
export interface LoginEvent {
  at: string;
  ip: string;
  /** 第二因素方式；未启用动态验证时为 password */
  method: "totp" | "recovery" | "password";
  isNewIp: boolean;
}

interface PendingData {
  secret: string;
  createdAt: string;
  attempts: number;
}

interface RecoveryCodeEntry {
  hash: string;
  usedAt: string | null;
  usedFromIp: string | null;
}

interface RecoveryCodesData {
  version: 1;
  codes: RecoveryCodeEntry[];
}

interface TrustedIpsData {
  version: 1;
  ips: TrustedIp[];
}

/** 恢复码哈希密钥：与会话签名一致 */
function getHashSecret(): string {
  return (
    process.env.STUDIO_SESSION_SECRET || process.env.STUDIO_PASSWORD || "moon"
  );
}

/** 安全解析 JSON（损坏返回 null，交给调用方按空处理） */
function parseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/* ---------- TOTP 状态 ---------- */

/**
 * 读取 TOTP 状态
 * broken = 密钥存在但无法解码（fail closed）
 */
export async function readTotpState(): Promise<{
  enabled: boolean;
  enabledAt: string | null;
  broken: boolean;
}> {
  const secret = await readAppMeta(KEY_TOTP_SECRET);
  if (!secret) return { enabled: false, enabledAt: null, broken: false };

  try {
    const key = base32Decode(secret);
    if (key.length < 10) throw new Error("密钥过短");
  } catch {
    return { enabled: false, enabledAt: null, broken: true };
  }

  const enabledAt = await readAppMeta(KEY_TOTP_ENABLED_AT);
  return { enabled: true, enabledAt, broken: false };
}

/** 读取待激活数据（过期或损坏返回 null） */
async function readPending(): Promise<PendingData | null> {
  const data = parseJson<PendingData>(await readAppMeta(KEY_TOTP_PENDING));
  if (!data?.secret || !data.createdAt) return null;
  if (Date.now() - new Date(data.createdAt).getTime() > PENDING_TTL_MS) {
    return null;
  }
  return {
    secret: data.secret,
    createdAt: data.createdAt,
    attempts: Number(data.attempts) || 0,
  };
}

/** 生成新的待激活密钥与二维码（已启用时返回 null） */
export async function createTotpSetup(): Promise<{
  secret: string;
  otpauthUrl: string;
  qrDataUrl: string;
} | null> {
  const state = await readTotpState();
  if (state.broken) throw new Error("TOTP 密钥已损坏");
  if (state.enabled) return null;

  const secret = generateTotpSecret();
  const pending: PendingData = {
    secret,
    createdAt: new Date().toISOString(),
    attempts: 0,
  };
  await writeAppMeta(KEY_TOTP_PENDING, JSON.stringify(pending));

  const otpauthUrl = buildOtpauthUrl(secret, "博主账号");
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl, {
    margin: 1,
    width: 220,
    color: { dark: "#111111", light: "#ffffff" },
  });

  return { secret, otpauthUrl, qrDataUrl };
}

/** 启用 TOTP：校验待激活的 6 位码，成功后返回一次性恢复码 */
export async function enableTotp(code: string): Promise<
  | { ok: true; recoveryCodes: string[] }
  | { ok: false; reason: "expired" | "invalid" | "already-enabled" | "broken" }
> {
  const state = await readTotpState();
  if (state.broken) return { ok: false, reason: "broken" };
  if (state.enabled) return { ok: false, reason: "already-enabled" };

  const pending = await readPending();
  if (!pending) {
    await deleteAppMeta(KEY_TOTP_PENDING);
    return { ok: false, reason: "expired" };
  }

  const result = verifyTotp(pending.secret, code);
  if (!result.ok) {
    const attempts = pending.attempts + 1;
    if (attempts >= PENDING_MAX_ATTEMPTS) {
      await deleteAppMeta(KEY_TOTP_PENDING);
      return { ok: false, reason: "expired" };
    }
    await writeAppMeta(
      KEY_TOTP_PENDING,
      JSON.stringify({ ...pending, attempts })
    );
    return { ok: false, reason: "invalid" };
  }

  const codes = generateRecoveryCodes(8);
  const hashed: RecoveryCodesData = {
    version: 1,
    codes: codes.map((plain) => ({
      hash: hashRecoveryCode(plain, getHashSecret()),
      usedAt: null,
      usedFromIp: null,
    })),
  };

  await writeAppMetaBatch({
    [KEY_TOTP_SECRET]: pending.secret,
    [KEY_TOTP_ENABLED_AT]: new Date().toISOString(),
    [KEY_RECOVERY_CODES]: JSON.stringify(hashed),
  });
  await deleteAppMetaBatch([KEY_TOTP_PENDING, KEY_TOTP_LAST_COUNTER]);

  return {
    ok: true,
    recoveryCodes: codes.map((plain) => formatRecoveryCode(plain)),
  };
}

/** 关闭 TOTP：清除密钥、防重放、待激活与恢复码，保留 IP 与登录事件 */
export async function disableTotp(): Promise<void> {
  await deleteAppMetaBatch([
    KEY_TOTP_SECRET,
    KEY_TOTP_ENABLED_AT,
    KEY_TOTP_LAST_COUNTER,
    KEY_TOTP_PENDING,
    KEY_RECOVERY_CODES,
  ]);
}

/* ---------- 恢复码 ---------- */

/** 读取恢复码数据（损坏按空处理） */
async function readRecoveryCodes(): Promise<RecoveryCodesData> {
  const data = parseJson<RecoveryCodesData>(
    await readAppMeta(KEY_RECOVERY_CODES)
  );
  if (!data || !Array.isArray(data.codes)) {
    return { version: 1, codes: [] };
  }
  return {
    version: 1,
    codes: data.codes.filter(
      (entry): entry is RecoveryCodeEntry =>
        !!entry && typeof entry.hash === "string"
    ),
  };
}

/** 剩余可用恢复码数量 */
export async function getRecoveryCodesRemaining(): Promise<number> {
  const data = await readRecoveryCodes();
  return data.codes.filter((entry) => !entry.usedAt).length;
}

/**
 * 校验恢复码
 * consume 为 true 时把该码标记为已使用（记录来源 IP）
 */
export async function verifyRecoveryCode(
  code: string,
  options: { consume?: boolean; ip?: string } = {}
): Promise<boolean> {
  const normalized = normalizeRecoveryCode(code);
  if (normalized.length !== 10) return false;

  const data = await readRecoveryCodes();
  if (data.codes.length === 0) return false;

  const hash = hashRecoveryCode(normalized, getHashSecret());
  const index = data.codes.findIndex(
    (entry) => !entry.usedAt && entry.hash === hash
  );
  if (index === -1) return false;

  if (options.consume !== false) {
    data.codes[index] = {
      ...data.codes[index],
      usedAt: new Date().toISOString(),
      usedFromIp: options.ip ?? null,
    };
    await writeAppMeta(KEY_RECOVERY_CODES, JSON.stringify(data));
  }
  return true;
}

/** 重新生成恢复码（旧码全部作废） */
export async function regenerateRecoveryCodes(): Promise<string[]> {
  const codes = generateRecoveryCodes(8);
  const data: RecoveryCodesData = {
    version: 1,
    codes: codes.map((plain) => ({
      hash: hashRecoveryCode(plain, getHashSecret()),
      usedAt: null,
      usedFromIp: null,
    })),
  };
  await writeAppMeta(KEY_RECOVERY_CODES, JSON.stringify(data));
  return codes.map((plain) => formatRecoveryCode(plain));
}

/* ---------- 第二因素校验 ---------- */

/**
 * 校验第二因素：优先按 6 位动态码，其次按恢复码
 * consume=true（登录）时占用 TOTP 计数器并消耗恢复码；
 * 关闭/重置等敏感操作使用 consume=false，不消耗用户可用凭据。
 */
export async function verifySecondFactor(
  code: string,
  options: { consume?: boolean; ip?: string } = {}
): Promise<{ ok: boolean; method?: "totp" | "recovery" }> {
  const secret = await readAppMeta(KEY_TOTP_SECRET);
  if (!secret) return { ok: false };

  const digits = code.replace(/\D/g, "");
  if (digits.length === 6) {
    const result = verifyTotp(secret, digits);
    if (result.ok && result.counter !== undefined) {
      if (options.consume !== false) {
        const claimed = await claimAppMetaCounter(
          KEY_TOTP_LAST_COUNTER,
          result.counter
        );
        // 同一个计数器只能用于一次登录，防止验证码被重放
        if (!claimed) return { ok: false };
      }
      return { ok: true, method: "totp" };
    }
  }

  const recoveryOk = await verifyRecoveryCode(code, {
    consume: options.consume,
    ip: options.ip,
  });
  if (recoveryOk) return { ok: true, method: "recovery" };

  return { ok: false };
}

/* ---------- 常用 IP 与登录事件 ---------- */

/** 读取常用登录 IP（最新在前） */
export async function readTrustedIps(): Promise<TrustedIp[]> {
  const data = parseJson<TrustedIpsData>(await readAppMeta(KEY_TRUSTED_IPS));
  if (!data || !Array.isArray(data.ips)) return [];
  return data.ips
    .filter(
      (item): item is TrustedIp =>
        !!item && typeof item.ip === "string" && !!item.lastSeenAt
    )
    .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
}

/** 读取最近登录事件 */
export async function readLoginEvents(): Promise<LoginEvent[]> {
  const raw = parseJson<LoginEvent[]>(await readAppMeta(KEY_LOGIN_EVENTS));
  return Array.isArray(raw) ? raw.filter((event) => !!event?.at) : [];
}

/** 移除一个常用 IP */
export async function removeTrustedIp(ip: string): Promise<boolean> {
  const list = await readTrustedIps();
  const next = list.filter((item) => item.ip !== ip);
  if (next.length === list.length) return false;
  await writeAppMeta(
    KEY_TRUSTED_IPS,
    JSON.stringify({ version: 1, ips: next } satisfies TrustedIpsData)
  );
  return true;
}

/**
 * 记录一次成功登录
 * 返回该 IP 是否为陌生地址（用于登录提示）
 */
export async function recordLoginSuccess(
  ip: string,
  method: LoginEvent["method"]
): Promise<{ isNewIp: boolean }> {
  const now = new Date().toISOString();
  const ips = await readTrustedIps();
  const existing = ips.find((item) => item.ip === ip);
  const isNewIp = !existing;

  let nextIps: TrustedIp[];
  if (existing) {
    nextIps = ips.map((item) =>
      item.ip === ip
        ? { ...item, lastSeenAt: now, loginCount: item.loginCount + 1 }
        : item
    );
  } else {
    nextIps = [
      { ip, firstSeenAt: now, lastSeenAt: now, loginCount: 1 },
      ...ips,
    ].slice(0, MAX_TRUSTED_IPS);
  }

  const events = await readLoginEvents();
  const nextEvents = [
    { at: now, ip, method, isNewIp },
    ...events,
  ].slice(0, MAX_LOGIN_EVENTS);

  await writeAppMetaBatch({
    [KEY_TRUSTED_IPS]: JSON.stringify({
      version: 1,
      ips: nextIps,
    } satisfies TrustedIpsData),
    [KEY_LOGIN_EVENTS]: JSON.stringify(nextEvents),
  });

  return { isNewIp };
}
