/**
 * 站点智能体 API（服务端代理，公开访问）
 * 仅向模型提供公开信息，密钥保留在服务端。
 */
import { NextRequest, NextResponse } from "next/server";
import { buildAgentSystemPrompt } from "@/lib/server/agent-context";
import { getClientIp } from "@/lib/server/request-ip";

const MAX_MESSAGES = 12;
const MAX_CONTENT = 500;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX = 10;

const globalForAgent = globalThis as unknown as {
  agentHits?: Map<string, number[]>;
};
const hits: Map<string, number[]> = (globalForAgent.agentHits ??= new Map());

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const now = Date.now();
  const times = (hits.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (times.length >= RATE_MAX) {
    return NextResponse.json({ error: "提问太频繁，请稍后再试" }, { status: 429 });
  }
  times.push(now);
  hits.set(ip, times);
  if (hits.size > 2000) hits.clear();

  const body = await req.json().catch(() => null);
  const raw: unknown = body?.messages;
  if (!Array.isArray(raw)) {
    return NextResponse.json({ error: "参数无效" }, { status: 400 });
  }
  const messages = raw
    .filter(
      (m): m is { role: "user" | "assistant"; content: string } =>
        !!m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim().length > 0
    )
    .slice(-MAX_MESSAGES)
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CONTENT) }));
  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return NextResponse.json({ error: "参数无效" }, { status: 400 });
  }

  const questions = messages.filter(m => m.role === "user").map(m => m.content);
  const shelf = typeof body.shelf === "string" ? body.shelf : undefined;
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "智能体暂未启用：服务端未配置 DEEPSEEK_API_KEY" },
      { status: 500 }
    );
  }
  const model = process.env.DEEPSEEK_MODEL || "deepseek-flash";

  let res: Response;
  try {
    res = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: await buildAgentSystemPrompt(questions, shelf) },
          ...messages,
        ],
        temperature: 0.5,
      }),
    });
  } catch {
    return NextResponse.json({ error: "网络连接异常，请稍后再试" }, { status: 502 });
  }
  if (!res.ok) {
    return NextResponse.json(
      { error: `智能体暂时不可用（${res.status}）` },
      { status: 502 }
    );
  }
  const data = await res.json().catch(() => null);
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    return NextResponse.json({ error: "智能体返回了空响应" }, { status: 502 });
  }
  return NextResponse.json({ reply: content });
}
