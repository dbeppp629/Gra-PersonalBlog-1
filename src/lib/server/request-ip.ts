/**
 * 客户端 IP 解析（服务端）
 *
 * 优先级：cf-connecting-ip → x-real-ip → x-forwarded-for 首项 → 127.0.0.1
 * 同时把常见变体归一化（去掉端口、方括号、IPv4 映射前缀），便于按 IP 记录常用登录地。
 */

/** 归一化 IP 字符串 */
export function normalizeIp(input: string): string {
  let ip = input.trim();
  if (!ip) return "";

  // x-forwarded-for 可能是 "1.2.3.4:5678" 这种带端口的形式
  if (/^\[.*\](:\d+)?$/.test(ip)) {
    // [::1]:3000 → ::1
    ip = ip.replace(/^\[(.*)\](:\d+)?$/, "$1");
  } else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) {
    ip = ip.replace(/:\d+$/, "");
  } else if ((ip.match(/:/g)?.length ?? 0) === 1 && ip.includes(".")) {
    // IPv4:port（仅一个冒号时才按端口处理，避免误伤 IPv6）
    ip = ip.replace(/:\d+$/, "");
  }

  // IPv4 映射的 IPv6 地址
  ip = ip.replace(/^::ffff:/i, "");

  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "0:0:0:0:0:0:0:1") return "127.0.0.1";
  return lower;
}

/** 读取请求的客户端 IP（无法识别时回退到本机地址） */
export function getClientIp(request: Request): string {
  const headers = request.headers;

  const direct =
    headers.get("cf-connecting-ip") || headers.get("x-real-ip") || "";
  if (direct) {
    const ip = normalizeIp(direct);
    if (ip) return ip;
  }

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0] ?? "";
    const ip = normalizeIp(first);
    if (ip) return ip;
  }

  return "127.0.0.1";
}
