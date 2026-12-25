"use server";

import { revalidatePath } from "next/cache";
import { isStudioAuthenticated } from "@/lib/server/auth";
import { deleteAppMeta, writeAppMeta } from "@/lib/server/store";

export async function saveSidebarAbout(text: string) {
  if (!(await isStudioAuthenticated())) return "请重新登录工作台";
  if (typeof text !== "string" || !text.trim() || text.length > 300) {
    return "请输入 1 至 300 字的简介";
  }
  await writeAppMeta("sidebar_about", text.trim());
  revalidatePath("/", "layout");
  return null;
}

export async function resetSidebarAbout() {
  if (!(await isStudioAuthenticated())) return "请重新登录工作台";
  await deleteAppMeta("sidebar_about");
  revalidatePath("/", "layout");
  return null;
}
