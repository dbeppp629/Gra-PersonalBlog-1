import { randomInt, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { getDb } from "./db";
import { confirmReader, limited } from "./guest";
import { transaction } from "./store";
import { nicknameError } from "./spam-guard";

const lifetime = 15 * 60_000;
const cooldown = 60_000;
const maxAttempts = 5;

export type PendingClaim = {
  email: string;
  expiresAt: number;
  resendAt: number;
  status: "queued" | "retrying" | "accepted" | "failed";
};

export function pendingClaim(visitor: string): PendingClaim | null {
  const row = getDb().prepare(`
    SELECT t.email,t.expires,t.codeHash IS NOT NULL AS accepted,q.attempts
    FROM reader_tokens t LEFT JOIN mail_queue q ON json_extract(q.payload,'$.claim')=t.digest
    WHERE t.visitorId=? AND t.topic IS NULL AND t.digest LIKE 'code:%' AND t.expires>?
  `).get(visitor, Date.now());
  if (!row) return null;
  const expiresAt = Number(row.expires);
  return {
    email: String(row.email), expiresAt, resendAt: expiresAt - lifetime + cooldown,
    status: row.accepted ? "accepted" : row.attempts == null ? "failed" : Number(row.attempts) ? "retrying" : "queued",
  };
}

// 重发、切换身份时同时撤销旧验证码与未完成的投递。退订令牌独立保留。
export function clearClaims(visitor: string) {
  const db = getDb();
  const removed = db.prepare("DELETE FROM reader_tokens WHERE visitorId=? AND topic IS NULL RETURNING digest").all(visitor);
  for (const row of removed) db.prepare("DELETE FROM mail_queue WHERE json_extract(payload,'$.claim')=?").run(row.digest);
}

export function requestClaim(visitor: string, email: string, ip: string) {
  return transaction(() => {
    const db = getDb();
    if (db.prepare("SELECT 1 FROM confirmed_readers WHERE visitorId=?").get(visitor))
      return { error: "当前身份已认领邮箱，请先切换身份。" };
    if (limited("claim-device:" + visitor, 1, cooldown)) return { error: "请在上次申请满一分钟后重发。" };
    if (limited("claim:" + ip, 6, 3600000) || limited("claim:" + email, 3, 3600000))
      return { error: "请求过于频繁，请稍后再试。" };
    clearClaims(visitor);
    const now = Date.now();
    const claim = "code:" + randomUUID();
    db.prepare("DELETE FROM reader_tokens WHERE expires<=?").run(now);
    db.prepare("INSERT INTO reader_tokens(digest,email,visitorId,expires) VALUES(?,?,?,?)")
      .run(claim, email, visitor, now + lifetime);
    db.prepare("INSERT INTO mail_queue(id,payload,dueAt) VALUES(?,?,?)")
      .run(randomUUID(), JSON.stringify({ to: email, claim }), now);
    return { claim: pendingClaim(visitor) };
  });
}

// 仅在实际投递时生成，队列、日志和主题都不记录明文验证码。
export function prepareCode(claim: string, expires: number) {
  const code = randomInt(1_000_000).toString().padStart(6, "0");
  const hash = scryptSync(code, claim, 32).toString("hex");
  const minutes = Math.max(1, Math.ceil((expires - Date.now()) / 60_000));
  const note = `请在申请页面输入验证码，剩余有效期约 ${minutes} 分钟。请勿转发或告知他人。如非本人申请，请忽略此邮件。`;
  return {
    hash,
    subject: "MOON · 访客邮箱验证码",
    text: `你的 MOON 邮箱验证码为 ${code}。\n\n${note}`,
    html: `<div style="max-width:480px;margin:auto;padding:24px;background:#fffcf5;color:#0d0d12;font:16px/1.7 sans-serif">
      <strong style="font:900 26px Georgia">MOON</strong>
      <p>认领或恢复访客身份</p>
      <div style="padding:16px;background:#0d0d12;color:#e6ff3d;text-align:center;font:bold 32px monospace;letter-spacing:5px">${code}</div>
      <p>${note}</p></div>`,
  };
}

export function verifyClaim(visitor: string, email: string, code: string, nickname = "") {
  const issue = nickname && nicknameError(nickname);
  if (issue) return { error: issue };
  if (!/^\d{6}$/.test(code)) return { error: "请输入六位数字验证码。" };
  return transaction(() => {
    const db = getDb();
    const row = db.prepare(`SELECT digest,codeHash,failures FROM reader_tokens
      WHERE visitorId=? AND email=? AND topic IS NULL AND digest LIKE 'code:%' AND expires>?`)
      .get(visitor, email, Date.now());
    if (!row) return { error: "验证码已失效，请在申请页面重新获取。" };
    if (!row.codeHash) return { error: "验证码尚未发出，请查看发送状态。" };
    const hash = scryptSync(code, String(row.digest), 32);
    if (!timingSafeEqual(hash, Buffer.from(String(row.codeHash), "hex"))) {
      const remaining = maxAttempts - Number(row.failures) - 1;
      if (remaining <= 0) {
        clearClaims(visitor);
        return { error: "输入错误次数过多，请重新获取验证码。" };
      }
      db.prepare("UPDATE reader_tokens SET failures=failures+1 WHERE digest=?").run(row.digest);
      return { error: `验证码有误，还可尝试 ${remaining} 次。` };
    }
    clearClaims(visitor);
    const reader = confirmReader(email, visitor);
    // 直接认领时可一并补全昵称，恢复已有身份时保留原昵称。
    if (nickname) db.prepare("UPDATE visitors SET nickname=? WHERE id=? AND nickname=''").run(nickname,reader.id);
    return reader;
  });
}
