/**
 * AI 文章助手 API 路由（服务端代理）
 *
 * 前端调用 /api/ai，由服务端携带密钥请求 DeepSeek，
 * 避免 API Key 暴露到浏览器端。
 *
 * 环境变量：在项目根目录 .env.local 中配置
 *   DEEPSEEK_API_KEY=sk-xxxxxxxx
 */
import { NextRequest, NextResponse } from "next/server";
import { requireStudio } from "@/lib/server/auth";

/** 三种助手动作对应的系统提示词 */
const PROMPTS: Record<string, string> = {
  polish:
    "你是一位中文写作润色助手。请润色用户给出的文字：修正语病、优化措辞、使表达更流畅自然。保持原意和篇幅大致不变，只输出润色后的正文，不要任何解释。",
  expand:
    "你是一位中文写作扩写助手。请对用户给出的文字进行扩写：补充细节、论据和过渡，使内容更丰满。保持原有观点，篇幅扩展为原来的 2 倍左右，只输出扩写后的正文，不要任何解释。",
  translate:
    "你是一位翻译助手。请将用户给出的中文翻译成流畅自然的英文，只输出英文译文，不要任何解释。",
};

export async function POST(req: NextRequest) {
  const denied = await requireStudio();
  if (denied) return denied;

  const body = await req.json().catch(() => null);
  const action = body?.action;
  const text = body?.text;

  // 参数校验
  const prompt = typeof action === "string" ? PROMPTS[action] : undefined;
  if (!prompt || typeof text !== "string" || !text.trim()) {
    return NextResponse.json({ error: "参数无效" }, { status: 400 });
  }

  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "服务端未配置 DEEPSEEK_API_KEY，请在 .env.local 中填写" },
      { status: 500 }
    );
  }

  // 模型可通过 .env.local 的 DEEPSEEK_MODEL 覆盖，默认 deepseek-flash
  // （DeepSeek 官方模型：deepseek-chat = V3 对话，deepseek-reasoner = R1 推理；
  //   若填入的模型名不存在，DeepSeek 会返回错误，错误信息会透传到 AI 面板）
  const model = process.env.DEEPSEEK_MODEL || "deepseek-flash";

  // 调用 DeepSeek（OpenAI 兼容接口）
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
          { role: "system", content: prompt },
          { role: "user", content: text },
        ],
        temperature: 0.7,
      }),
    });
  } catch {
    return NextResponse.json(
      { error: "DeepSeek 请求失败：网络连接异常" },
      { status: 502 }
    );
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    return NextResponse.json(
      { error: `DeepSeek 请求失败（${res.status}）：${detail.slice(0, 200)}` },
      { status: 502 }
    );
  }

  const data = await res.json().catch(() => null);
  if (!data) {
    return NextResponse.json(
      { error: "DeepSeek 返回了无效响应" },
      { status: 502 }
    );
  }
  const content = data?.choices?.[0]?.message?.content;
  const result: string = typeof content === "string" ? content : "";
  // 返回结果时带上实际使用的模型名，方便前端展示/排查
  return NextResponse.json({ result, model });
}
