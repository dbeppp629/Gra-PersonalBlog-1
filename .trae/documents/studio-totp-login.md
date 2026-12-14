# 博主登录安全增强：动态验证码 + 常用 IP + 记住我

## Context

当前工作台仅靠单一密码（`.env.local` 的 `STUDIO_PASSWORD`）登录，密码一旦泄露即可完全控制博客后台；Cookie 固定 7 天，无法自主选择是否长期保留。目标是把登录升级为「密码 + 动态验证码（TOTP）」的双因素模式：

- 启用后，每次新会话登录都需要密码 + 6 位动态码（Google / Microsoft Authenticator 等）。
- 登录时记录并校验客户端 IP，常用 IP 可在安全页查看、移除；陌生 IP 的登录会标记出来。
- 登录页提供「记住我」：勾选为 **30 天**持久 Cookie（可通过 `STUDIO_SESSION_DAYS` 调整），不勾选为浏览器会话 Cookie。
- 提供 8 个一次性恢复码，防止丢失验证器后无法登录。
- 游客端保持现状：仅浏览不写任何 Cookie，只有发表评论时才写入 `moon_visitor`（现有逻辑已满足，无需改动）。

## 设计决策

| 项目 | 方案 |
| --- | --- |
| TOTP 实现 | 用 `node:crypto` 手写（HMAC-SHA1、30s、6 位、±1 时间窗），不引 `otplib` |
| 二维码 | 服务端用 `qrcode` 生成 PNG data URL；新增 `qrcode` + `@types/qrcode` 依赖 |
| 登录交互 | 无状态两步：第一次只验密码并返回 `requiresTotp`；第二次重发密码 + 动态码/恢复码，服务端不暂存密码 |
| Cookie | 勾选记住我 → `maxAge = STUDIO_SESSION_DAYS × 86400`，默认 30 天；不勾选 → 不传 `maxAge/expires`（会话 Cookie）；令牌有效期与 Cookie 时长一致 |
| 常用 IP | 登录成功时记录/更新；安全页可查看、移除；陌生 IP 在登录事件中高亮（不改变认证要求） |
| 限流 | 登录 API 内进程级限流：单 IP 10 分钟 5 次失败，全局 20 次；成功登录重置 |
| 恢复码 | 8 个 10 位 Crockford Base32，`XXXXX-XXXXX` 展示，HMAC-SHA256 哈希存库，仅展示一次，用后作废 |
| 状态存储 | 全部放在现有 `app_meta` 键值表，不改表结构 |
| 防重放 | 登录成功消费 TOTP counter（条件 UPSERT）；激活/关闭 TOTP 时不消费 |

## 数据存储（app_meta）

| Key | 内容 |
| --- | --- |
| `studio_totp_secret` | 已激活的 Base32 secret（存在且可解码 = 已启用） |
| `studio_totp_enabled_at` | 启用时间（ISO） |
| `studio_totp_last_counter` | 最后一次登录使用的 TOTP counter，用于防重放 |
| `studio_totp_pending` | `{ secret, createdAt, attempts }`，10 分钟有效、最多 5 次校验 |
| `studio_recovery_codes` | `{ version: 1, codes: [{ hash, usedAt, usedFromIp }] }` |
| `studio_trusted_ips` | `{ version: 1, ips: [{ ip, firstSeenAt, lastSeenAt, loginCount }] }`，最多 30 条 |
| `studio_login_events` | 最近 20 条 `{ at, ip, method, isNewIp }` |

损坏策略：active secret 存在但无法解码时 **fail closed**（登录报 500，绝不退化为仅密码）；pending / 恢复码 / IP 数据损坏按空处理。

## 新增文件

- `src/lib/server/totp.ts`：Base32 编解码、`generateTotpSecret`、`hotp`、`totpAt`、`verifyTotp`、`buildOtpauthUrl`、恢复码生成与哈希
- `src/lib/server/studio-security.ts`：TOTP 状态读写、启用/关闭、恢复码校验与重置、常用 IP 与登录事件
- `src/lib/server/request-ip.ts`：`getClientIp`（cf-connecting-ip → x-real-ip → x-forwarded-for 首项 → 127.0.0.1）、`normalizeIp`（去端口/方括号、IPv4 映射归一、`::1` → `127.0.0.1`）
- `src/lib/server/login-rate-limit.ts`：`checkLoginRateLimit` / `recordLoginFailure` / `resetLoginRateLimit`，状态挂 `globalThis`
- `src/app/api/studio/security/route.ts`：`GET` 返回 `{ totpEnabled, enabledAt, recoveryCodesRemaining, currentIp, trustedIps, loginEvents }`
- `src/app/api/studio/security/totp/setup/route.ts`：生成 pending secret + otpauth URL + 二维码 data URL（已启用返回 409）
- `src/app/api/studio/security/totp/enable/route.ts`：校验 pending 的 6 位码 → 激活 + 生成 8 个恢复码（仅此一次返回明文）
- `src/app/api/studio/security/totp/disable/route.ts`：密码 + 动态码/恢复码 → 清除 TOTP 相关数据，保留 IP/事件
- `src/app/api/studio/security/recovery-codes/route.ts`：密码 + 动态码/恢复码 → 重新生成 8 个恢复码
- `src/app/api/studio/security/ips/route.ts`：`DELETE ?ip=` 移除常用 IP
- `src/app/studio/(protected)/security/page.tsx` + `security-content.tsx`：安全设置页

## 修改文件

- `src/app/api/studio/login/route.ts`
  - 新增 `rememberMe`、`code`、`method` 处理；按「限流 → 密码 → TOTP 是否启用 → 动态码/恢复码 → 记录 IP → 签发 Cookie」顺序执行
  - TOTP 未启用：保持现有仅密码登录（首次引导）
  - 密码正确但缺动态码：`200 { ok: false, requiresTotp: true }`，不签发 Cookie
  - 动态码/恢复码错误：`401`，带 `requiresTotp: true`
  - 限流：`429` + `Retry-After`
- `src/app/studio/login/login-form.tsx`
  - 两步 UI：密码 + 记住我 → 需要时展开 6 位动态码输入，可切换「使用恢复码」
  - 判断顺序必须是 `data.requiresTotp` 优先于 `res.ok`
  - 密码仅保存在 React state，成功或返回上一步即清空
- `src/app/studio/(protected)/page.tsx`：顶部操作区新增「安全设置」入口（Shield 图标）
- `src/lib/server/store.ts`：新增 `deleteAppMeta`、`writeAppMetaBatch`（事务）、`claimTotpCounter`（条件 UPSERT）
- `src/lib/server/auth.ts`
  - 新增 `getStudioSessionTtlMs()`：读取 `.env.local` 的 `STUDIO_SESSION_DAYS`（默认 30，限制在 1–365），返回毫秒
  - `createStudioToken(ttlMs?)` 支持自定义有效期（默认 30 天），令牌格式不变
- `package.json`：新增 `qrcode`、`@types/qrcode`
- `.gitignore`：确认忽略 `/data/`，避免 SQLite（含 TOTP secret）被提交

## 安全设置页结构

1. 动态验证状态 / 启用按钮 / 二维码 + Base32 密钥 + otpauth 链接 / 6 位码输入框
2. 恢复码：剩余数量、重新生成（需密码 + 动态码/恢复码）、一次性展示面板
3. 常用登录 IP 列表（标记当前 IP），支持移除（`ConfirmDialog` 确认）
4. 最近登录事件（陌生 IP 高亮）
5. 关闭动态验证（密码 + 动态码/恢复码）

样式复用 `.ui-card` 与既有设计 token；动态码输入使用 `inputMode="numeric"`、`autoComplete="one-time-code"`、`maxLength={6}`。

## 实现顺序

1. 备份 `data/moon.db`，安装 `qrcode` / `@types/qrcode`；在 `.env.local` 增加可选 `STUDIO_SESSION_DAYS=30`
2. 实现 `totp.ts`，用 RFC 6238 向量自测（secret `GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ`，t=59 → `287082`）
3. 补 `store.ts` 事务与条件更新辅助函数
4. 实现 `studio-security.ts`、`request-ip.ts`、`login-rate-limit.ts`
5. 实现安全设置 API → 改造登录 API → 改造登录表单
6. 实现安全设置页与工作台入口

## 验证

1. `node -e` 脚本按 secret 计算当前 TOTP 码，核对 RFC 向量。
2. 登录工作台 → `/studio/security` 启用 → 扫码/手动密钥 → 输入动态码激活 → 记录 8 个恢复码。
3. 退出后：仅密码返回 `requiresTotp` 且无 `Set-Cookie`；密码 + 动态码登录成功。
4. 错误码 → 401；连续失败 → 429 + `Retry-After`。
5. 恢复码登录成功后，同一码再次使用失败，剩余数量减 1。
6. 勾选记住我 → `Max-Age=2592000`（30 天，可用 `STUDIO_SESSION_DAYS` 调整）；不勾选 → Cookie 为 Session，且不传 `Max-Age`。
7. 安全页移除当前 IP → 重新登录出现 `isNewIp: true` 并重新加入列表。
8. 关闭动态验证 → 恢复仅密码登录；清理测试 IP 与临时数据。
9. `npm run build` + 页面走查，确认登录页与安全页在亮/暗色下正常，二维码白底可扫。

## 不做的事

- 不引入 middleware；不逐个请求绑定 IP（避免移动网络频繁失效）
- 不为「记住我」改令牌格式；不做多实例共享限流（当前单实例）
- 不改变游客 `moon_visitor` 行为
