import { requireStudio } from "@/components/studio/studio-auth-guard";
import { Library } from "@/components/studio/library";
import { listLibrary } from "@/lib/server/media";

export const metadata = { title: "素材库", robots: { index: false } };

export default async function LibraryPage() {
  await requireStudio("/studio/library");
  return <Library items={listLibrary()} />;
}
