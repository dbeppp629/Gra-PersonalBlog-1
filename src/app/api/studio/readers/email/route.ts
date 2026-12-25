import { requireStudio } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";

export async function GET(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return new Response(null, { status: 400 });

  const row = getDb().prepare("SELECT email FROM visitors WHERE id = ?").get(id);
  if (typeof row?.email !== "string" || !row.email.includes("@")) {
    return new Response(null, { status: 404 });
  }
  return Response.json({ email: row.email }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
