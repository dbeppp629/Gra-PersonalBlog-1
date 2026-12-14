/** 支持的浏览语言（zh 为原文） */
export type Lang = "zh" | "en" | "ja" | "ko" | "fr" | "es" | "de";

export const LANGUAGES: { code: Lang; label: string }[] = [
  { code: "zh", label: "简体中文" },
  { code: "en", label: "English" },
  { code: "ja", label: "日本語" },
  { code: "ko", label: "한국어" },
  { code: "fr", label: "Français" },
  { code: "es", label: "Español" },
  { code: "de", label: "Deutsch" },
];

/** 供翻译提示词使用的目标语言名称 */
export const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  ja: "Japanese",
  ko: "Korean",
  fr: "French",
  es: "Spanish",
  de: "German",
};

export const LANG_COOKIE = "moon-lang";

export function isLang(v: unknown): v is Lang {
  return LANGUAGES.some((l) => l.code === v);
}
