import { defaultAboutIntro } from "@/lib/about-intro";
import { readAppMeta } from "./store";

export const aboutIntroKey = "about_page_intro";

export async function readAboutIntro() {
  return (await readAppMeta(aboutIntroKey)) ?? defaultAboutIntro;
}
