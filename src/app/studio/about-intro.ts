"use server";

import { revalidatePath } from "next/cache";
import { aboutIntroLimit, defaultAboutIntro } from "@/lib/about-intro";
import { aboutIntroKey } from "@/lib/server/about-intro";
import { isStudioAuthenticated } from "@/lib/server/auth";
import { deleteAppMeta, writeAppMeta } from "@/lib/server/store";

export async function saveAboutIntro(text: string) {
  if (!(await isStudioAuthenticated())) return "请重新登录工作台";
  if (typeof text !== "string" || !text.trim() || text.length > aboutIntroLimit) {
    return `请输入 1 至 ${aboutIntroLimit} 字的简介`;
  }
  const value = text.trim();
  if (value === defaultAboutIntro) await deleteAppMeta(aboutIntroKey);
  else await writeAppMeta(aboutIntroKey, value);
  revalidatePath("/about");
  revalidatePath("/studio");
  return null;
}
