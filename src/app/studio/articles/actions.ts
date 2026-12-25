"use server";

import { requireStudio } from "@/components/studio/studio-auth-guard";
import { batchArticleTag } from "@/lib/server/store";
import { revalidatePath } from "next/cache";

export async function changeTags(slugs:string[],tag:string,remove:boolean) {
  await requireStudio("/studio/articles");
  const result=batchArticleTag(slugs,tag,remove);
  if(result.count)revalidatePath("/", "layout");
  return result;
}
