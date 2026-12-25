import { MotionRows } from "@/components/motion/feedback";
import { StudioHeading } from "@/components/studio/studio-heading";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStudio } from "@/components/studio/studio-auth-guard";
import { ConfirmAction, RestoreButton } from "@/components/studio/confirm-action";
import { labels, listTrash, restoreItem, purgeItem } from "@/lib/server/recycle";

const path = "/studio/recycle";
async function purge(form: FormData) {
  "use server";
  await requireStudio(path);
  const ok = purgeItem(String(form.get("kind")),String(form.get("id")),String(form.get("deletedAt")));
  revalidatePath("/", "layout");
  redirect(ok ? path : path + "?changed=1");
}

async function restore(form: FormData) {
  "use server";
  await requireStudio(path);
  const ok = restoreItem(String(form.get("kind")), String(form.get("id")));
  revalidatePath("/", "layout");
  redirect(ok ? path : path + "?changed=1");
}

export default async function RecyclePage({ searchParams }: {
  searchParams: Promise<{ changed?: string }>;
}) {
  await requireStudio(path);
  const changed = (await searchParams).changed;
  const items = listTrash();
  return (
    <section className="mx-auto max-w-5xl">
      <StudioHeading title="回收站" count={items.length} />
      {changed && <p role="alert">内容状态已变化，请检查最新列表。</p>}
      {!items.length && <p className="studio-sheet font-bold">回收站是空的</p>}
      <MotionRows>{items.map(item => (
        <div data-motion-id={item.kind + ":" + item.id} key={item.kind + ":" + item.id}
          className="flex flex-wrap items-center gap-4 border-t border-[var(--color-line)] py-5">
          <div className="min-w-0 flex-[1_1_15rem]">
            <div className="mb-1 text-sm">{labels[item.kind]} · {new Date(item.deletedAt).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai"})}</div>
            <p className="line-clamp-2 break-all text-lg font-bold">{item.title}</p>
          </div>
          {item.blocked ? <span>请先恢复所属内容或上级评论</span> :
            <form action={restore}>
              <input type="hidden" name="kind" value={item.kind} />
              <input type="hidden" name="id" value={item.id} />
              <RestoreButton />
            </form>}
          <ConfirmAction label="永久删除" action={purge}
            fields={{kind:item.kind,id:item.id,deletedAt:item.deletedAt}}
            description={`将清除「${item.title.slice(0,45)}」及全部下级讨论和点赞，包括单独移入回收站的回复。${item.kind === "article" ? "关联草稿和统计也会被清除。" : ""}无法恢复。`} />
        </div>
      ))}</MotionRows>
    </section>
  );
}
