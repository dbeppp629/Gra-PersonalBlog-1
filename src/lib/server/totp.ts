/**
 * TOTP 动态验证码（RFC 6238 / RFC 4226）
 *
 * - 使用 node:crypto 实现，不依赖第三方库
 * - 默认 HMAC-SHA1、30 秒步长、6 位数字，兼容 Google / Microsoft Authenticator
 * - 同时提供恢复码生成与哈希工具，用于丢失验证器后的应急登录
 */
import {
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";

/** Base32 字母表（RFC 4648） */
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** 恢复码字母表（Crockford Base32，去掉易混淆的 I/L/O/U） */
const RECOVERY_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** 默认步长（秒） */
export const TOTP_STEP_SECONDS = 30;
/** 默认位数 */
export const TOTP_DIGITS = 6;

/** Base32 编码 */
export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

/**
 * Base32 解码
 * 忽略空格、连字符与填充符；含非法字符时抛错（调用方按「密钥损坏」处理）
 */
export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=-]/g, "");
  if (!clean) throw new Error("Base32 内容为空");

  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) throw new Error("无效的 Base32 字符");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
      value &= (1 << bits) - 1;
    }
  }
  if (bytes.length === 0) throw new Error("Base32 内容过短");
  return Buffer.from(bytes);
}

/** 生成新的 TOTP 密钥（默认 20 字节 = 160 位，Base32 后 32 字符） */
export function generateTotpSecret(bytes = 20): string {
  return base32Encode(randomBytes(bytes));
}

/** HOTP：基于计数器生成数字码 */
export function hotp(
  key: Buffer,
  counter: number,
  digits = TOTP_DIGITS
): string {
  const message = Buffer.alloc(8);
  message.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  message.writeUInt32BE(counter >>> 0, 4);

  const digest = createHmac("sha1", key).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    (digest[offset + 1] << 16) |
    (digest[offset + 2] << 8) |
    digest[offset + 3];

  return String(binary % 10 ** digits).padStart(digits, "0");
}

/** 计算某个时间点的 TOTP 码 */
export function totpAt(
  secret: string,
  timestampMs: number,
  stepSeconds = TOTP_STEP_SECONDS,
  digits = TOTP_DIGITS
): string {
  const counter = Math.floor(timestampMs / 1000 / stepSeconds);
  return hotp(base32Decode(secret), counter, digits);
}

/** 定长比较两个数字码，避免时序侧信道 */
function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

/**
 * 校验动态验证码
 * 默认容忍前后各一个时间窗（±30 秒），返回命中的计数器用于防重放
 */
export function verifyTotp(
  secret: string,
  code: string,
  options: { window?: number; now?: number; stepSeconds?: number } = {}
): { ok: boolean; counter?: number } {
  const { window = 1, now = Date.now(), stepSeconds = TOTP_STEP_SECONDS } =
    options;
  const input = code.replace(/\D/g, "");
  if (input.length !== TOTP_DIGITS) return { ok: false };

  let key: Buffer;
  try {
    key = base32Decode(secret);
  } catch {
    return { ok: false };
  }

  const current = Math.floor(now / 1000 / stepSeconds);
  for (let offset = -window; offset <= window; offset += 1) {
    const counter = current + offset;
    if (counter < 0) continue;
    if (safeEqual(hotp(key, counter), input)) {
      return { ok: true, counter };
    }
  }
  return { ok: false };
}

/** 生成 otpauth:// 链接，供验证器扫描或手动导入 */
export function buildOtpauthUrl(
  secret: string,
  account: string,
  issuer = "Moon Blog"
): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/* ---------- 恢复码 ---------- */

/** 生成一个未格式化的恢复码（10 位 Crockford Base32） */
function generateRecoveryCodeRaw(): string {
  let code = "";
  for (let i = 0; i < 10; i += 1) {
    code += RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)];
  }
  return code;
}

/** 生成多枚恢复码（明文，仅展示一次） */
export function generateRecoveryCodes(count = 8): string[] {
  return Array.from({ length: count }, () => generateRecoveryCodeRaw());
}

/** 归一化恢复码：大写、去分隔符，并把易混字符 O→0、I/L→1 */
export function normalizeRecoveryCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
}

/** 展示格式：XXXXX-XXXXX */
export function formatRecoveryCode(code: string): string {
  const raw = normalizeRecoveryCode(code);
  return raw.length === 10 ? `${raw.slice(0, 5)}-${raw.slice(5)}` : raw;
}

/** 恢复码哈希（HMAC-SHA256，密钥为工作台会话密钥） */
export function hashRecoveryCode(code: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(normalizeRecoveryCode(code))
    .digest("hex");
}
