import { requireStudio } from "@/lib/server/auth";
import { trashBatch } from "@/lib/server/recycle";

export async function POST(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  const kind = body?.kind;
  const ids = body?.ids;
  if ((kind !== "article" && kind !== "share") || !Array.isArray(ids) || !ids.length ||
    ids.some(id => typeof id !== "string" || !id.trim()) || new Set(ids).size !== ids.length) {
    return Response.json({ error: "请选择有效的文章或分享" }, { status: 400 });
  }
  if (!trashBatch(kind, ids)) {
    return Response.json({ error: "列表已变化，本次未删除，请刷新后重选" }, { status: 409 });
  }
  return Response.json({ count: ids.length });
}
