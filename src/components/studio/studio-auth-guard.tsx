import { redirect } from "next/navigation";
import { isStudioAuthenticated } from "@/lib/server/auth";

export async function requireStudio(next: string) {
  if (!(await isStudioAuthenticated())) {
    redirect(`/studio/login?next=${encodeURIComponent(next)}`);
  }
}
