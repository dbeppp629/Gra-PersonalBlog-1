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
import { sanitizeArticleHtml } from "@/lib/server/html";

/** 三种助手动作对应的系统提示词 */
const PROMPTS: Record<string, string> = {
  polish:
    "你是一位中文写作润色助手。请润色用户给出的文字：修正语病、优化措辞、使表达更流畅自然。保持原意和篇幅大致不变，只输出润色后的正文，不要任何解释。",
  expand:
    "你是一位中文写作扩写助手。请对用户给出的文字进行扩写：补充细节、论据和过渡，使内容更丰满。保持原有观点，篇幅扩展为原来的 2 倍左右，只输出扩写后的正文，不要任何解释。",
  translate:
    "你是一位翻译助手。请将用户给出的中文翻译成流畅自然的英文，只输出英文译文，不要任何解释。",
};

const STYLES: Record<string, string> = {
  casual: "轻松随笔，口语化、有个人感受",
  tech: "技术文章，结构清晰，讲解准确，必要时给出代码块",
  essay: "深度长文，有观点有论证，文笔考究",
  travel: "游记/生活记录，画面感强，细节生动",
};
const LENGTHS: Record<string, string> = {
  short: "约 500 字",
  medium: "约 1000 字",
  long: "约 2000 字",
};

/** 一键成文：根据大纲 + 图片说明生成完整文章（JSON） */
function buildGenerate(body: Record<string, unknown>) {
  const outline = typeof body.outline === "string" ? body.outline.trim() : "";
  if (!outline || outline.length > 6000) return null;
  const style = STYLES[String(body.style)] ?? STYLES.casual;
  const length = LENGTHS[String(body.length)] ?? LENGTHS.medium;
  const captions = Array.isArray(body.images)
    ? body.images
        .slice(0, 12)
        .map((item) =>
          typeof item === "string" ? item.trim().slice(0, 200) : ""
        )
    : [];

  const imageLines = captions
    .map((caption, i) => `[[图${i + 1}]]：${caption || "（作者未写说明）"}`)
    .join("\n");

  const system =
    "你是一位资深中文博客作者。根据用户给出的大纲/要点（以及可选的配图说明）写出一篇完整博客。" +
    `风格：${style}。篇幅：${length}。` +
    "只输出一个 JSON 对象，不要 Markdown 围栏，格式：" +
    '{"title":"标题","tags":["标签1","标签2"],"html":"正文HTML"}。' +
    "title 不超过 30 字；tags 为 2-4 个简短标签；html 只能使用 <h2><h3><p><ul><ol><li><blockquote><pre><code><strong><em> 标签，不要包含 <h1>，不要写标题本身。" +
    "配图用占位符表示：把 [[图N]] 单独写成一个 <p>[[图N]]</p> 放在最契合的段落之后，每张图恰好使用一次，不得编造占位符。" +
    "不要编造用户未提供的具体事实、数据或引语，缺少细节时用自然的泛化描写。";
  const user =
    `大纲/要点：\n${outline}` + (imageLines ? `\n\n可用配图：\n${imageLines}` : "");

  return { system, user, imageCount: captions.length };
}

export async function POST(req: NextRequest) {
  const denied = await requireStudio();
  if (denied) return denied;

  const body = await req.json().catch(() => null);
  const action = body?.action;
  const text = body?.text;

  const isGenerate = action === "generate";
  const generate = isGenerate ? buildGenerate(body) : null;

  // 参数校验
  const prompt = typeof action === "string" ? PROMPTS[action] : undefined;
  if (isGenerate) {
    if (!generate) {
      return NextResponse.json({ error: "请先填写大纲（不超过 6000 字）" }, { status: 400 });
    }
  } else if (!prompt || typeof text !== "string" || !text.trim()) {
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
        messages: generate
          ? [
              { role: "system", content: generate.system },
              { role: "user", content: generate.user },
            ]
          : [
              { role: "system", content: prompt },
              { role: "user", content: text },
            ],
        temperature: 0.7,
        ...(generate ? { response_format: { type: "json_object" } } : {}),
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

  if (generate) {
    let parsed: { title?: unknown; tags?: unknown; html?: unknown } | null = null;
    try {
      parsed = JSON.parse(
        result.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
      );
    } catch {
      parsed = null;
    }
    if (!parsed || typeof parsed.html !== "string" || !parsed.html.trim()) {
      return NextResponse.json(
        { error: "AI 返回的内容格式有误，请重试" },
        { status: 502 }
      );
    }
    const tags = Array.isArray(parsed.tags)
      ? parsed.tags
          .filter((t): t is string => typeof t === "string")
          .map((t) => t.trim().slice(0, 20))
          .filter(Boolean)
          .slice(0, 4)
      : [];
    return NextResponse.json({
      title: typeof parsed.title === "string" ? parsed.title.trim().slice(0, 60) : "",
      tags,
      html: sanitizeArticleHtml(parsed.html),
      model,
    });
  }

  // 返回结果时带上实际使用的模型名，方便前端展示/排查
  return NextResponse.json({ result, model });
}
