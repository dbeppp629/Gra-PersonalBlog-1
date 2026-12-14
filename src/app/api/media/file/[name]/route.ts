/**
 * 公开读取上传文件，支持 Range（视频拖动进度）
 * GET /api/media/file/[name]
 */
import fs from "node:fs";
import path from "node:path";
import { UPLOAD_DIR, getMediaByFilename } from "@/lib/server/media";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ name: string }> };

const HEADERS = {
  "Accept-Ranges": "bytes",
  "Cache-Control": "public, max-age=31536000, immutable",
  "X-Content-Type-Options": "nosniff",
};

export async function GET(request: Request, { params }: Ctx) {
  const { name } = await params;
  const item = /^[\w-]+\.\w+$/.test(name) ? getMediaByFilename(name) : undefined;
  const file = path.join(UPLOAD_DIR, name);
  if (!item || !fs.existsSync(file)) return new Response("Not found", { status: 404 });

  const size = fs.statSync(file).size;
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  let start = 0;
  let end = size - 1;
  let status = 200;
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(Number(range[2]), size - 1);
    } else {
      start = Math.max(0, size - Number(range[2]));
    }
    if (start > end || start >= size) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    status = 206;
  }

  const stream = fs.createReadStream(file, { start, end });
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      stream.on("data", (chunk) => controller.enqueue(new Uint8Array(chunk as Buffer)));
      stream.on("end", () => controller.close());
      stream.on("error", (err) => controller.error(err));
    },
    cancel() {
      stream.destroy();
    },
  });
  const headers: Record<string, string> = {
    ...HEADERS,
    "Content-Type": item.mime,
    "Content-Length": String(end - start + 1),
  };
  if (status === 206) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  return new Response(body, { status, headers });
}
