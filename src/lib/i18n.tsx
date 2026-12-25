/**
 * 多语言浏览（Client）
 * - 界面文字：内置词典
 * - 文章内容：通过 /api/translate 按需翻译（带缓存与批处理）
 */
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { LANG_COOKIE, isLang, type Lang } from "@/lib/i18n-languages";
import { Languages, AlertCircle } from "lucide-react";
import { usePathname } from "next/navigation";
import { translatePage } from "./page-translation";

type Dict = Record<string, string>;

const zh: Dict = {
  search: "搜索",
  tags: "标签",
  timeline: "时间轴",
  about: "关于",
  aboutText:
    "热爱技术与生活的全栈开发者，喜欢把学到的东西整理成文字，分享给需要的人。",
  articleSearchPlaceholder: "搜索文章",
  searchPlaceholder: "搜索文章、分享、标签",
  minutes: "分钟",
  noArticles: "暂无文章",
  back: "返回文章列表",
  clear: "清除",
  filterResults: "筛选结果",
  latestRecords: "最近的记录",
  tag: "标签",
  searching: "搜索",
  articlesCount: "篇",
  language: "语言",
  original: "显示原文",
  translating: "正在翻译，请稍等一下…",
  translateFailed: "翻译失败，已显示原文",
  switchTheme: "切换主题",
  openMenu: "打开菜单",
  selectHint: "选中正文中的文字，即可发表段落评价",
};

const en: Dict = {
  search: "Search",
  tags: "Tags",
  timeline: "Timeline",
  about: "About",
  aboutText:
    "A full-stack developer who loves tech and life, turning what I learn into words to share with those who need them.",
  articleSearchPlaceholder: "Search articles",
  searchPlaceholder: "Posts, shares, tags",
  minutes: "min",
  noArticles: "No articles yet",
  back: "Back to articles",
  clear: "Clear",
  filterResults: "Results",
  latestRecords: "Latest posts",
  tag: "Tag",
  searching: "Search",
  articlesCount: "articles",
  language: "Language",
  original: "Show original",
  translating: "Translating, please wait…",
  translateFailed: "Translation failed, showing the original",
  switchTheme: "Toggle theme",
  openMenu: "Open menu",
  selectHint: "Select text in the article to comment on a passage",
};

const ja: Dict = {
  search: "検索",
  tags: "タグ",
  timeline: "タイムライン",
  about: "このブログについて",
  aboutText:
    "技術と暮らしを愛するフルスタック開発者。学んだことを文章にまとめ、必要とする人に届けています。",
  articleSearchPlaceholder: "記事を検索",
  searchPlaceholder: "記事・シェア・タグ",
  minutes: "分",
  noArticles: "記事はまだありません",
  back: "記事一覧へ戻る",
  clear: "クリア",
  filterResults: "絞り込み結果",
  latestRecords: "最近の記録",
  tag: "タグ",
  searching: "検索",
  articlesCount: "件",
  language: "言語",
  original: "原文を表示",
  translating: "翻訳中です。少々お待ちください…",
  translateFailed: "翻訳に失敗しました。原文を表示します",
  switchTheme: "テーマ切替",
  openMenu: "メニューを開く",
  selectHint: "本文を選択すると、その段落にコメントできます",
};

const ko: Dict = {
  search: "검색",
  tags: "태그",
  timeline: "타임라인",
  about: "소개",
  aboutText:
    "기술과 삶을 사랑하는 풀스택 개발자로, 배운 것을 글로 정리해 필요한 분들과 나눕니다.",
  articleSearchPlaceholder: "글 검색",
  searchPlaceholder: "글, 공유, 태그",
  minutes: "분",
  noArticles: "아직 글이 없습니다",
  back: "글 목록으로",
  clear: "지우기",
  filterResults: "필터 결과",
  latestRecords: "최근 기록",
  tag: "태그",
  searching: "검색",
  articlesCount: "편",
  language: "언어",
  original: "원문 보기",
  translating: "번역 중입니다. 잠시만 기다려 주세요…",
  translateFailed: "번역에 실패하여 원문을 표시합니다",
  switchTheme: "테마 전환",
  openMenu: "메뉴 열기",
  selectHint: "본문을 선택하면 해당 문단에 댓글을 남길 수 있습니다",
};

const fr: Dict = {
  search: "Recherche",
  tags: "Étiquettes",
  timeline: "Chronologie",
  about: "À propos",
  aboutText:
    "Développeur full-stack passionné de technique et de vie, je mets en mots ce que j’apprends pour le partager.",
  articleSearchPlaceholder: "Rechercher des articles",
  searchPlaceholder: "Articles, partages, tags",
  minutes: "min",
  noArticles: "Aucun article",
  back: "Retour aux articles",
  clear: "Effacer",
  filterResults: "Résultats filtrés",
  latestRecords: "Derniers billets",
  tag: "Étiquette",
  searching: "Recherche",
  articlesCount: "articles",
  language: "Langue",
  original: "Afficher l’original",
  translating: "Traduction en cours, veuillez patienter…",
  translateFailed: "Échec de la traduction, texte original affiché",
  switchTheme: "Changer de thème",
  openMenu: "Ouvrir le menu",
  selectHint: "Sélectionnez du texte pour commenter un passage",
};

const es: Dict = {
  search: "Buscar",
  tags: "Etiquetas",
  timeline: "Línea de tiempo",
  about: "Acerca de",
  aboutText:
    "Desarrollador full-stack apasionado por la tecnología y la vida; convierto lo que aprendo en texto para compartirlo.",
  articleSearchPlaceholder: "Buscar artículos",
  searchPlaceholder: "Artículos, publicaciones, etiquetas",
  minutes: "min",
  noArticles: "Aún no hay artículos",
  back: "Volver a los artículos",
  clear: "Borrar",
  filterResults: "Resultados filtrados",
  latestRecords: "Últimas entradas",
  tag: "Etiqueta",
  searching: "Búsqueda",
  articlesCount: "artículos",
  language: "Idioma",
  original: "Mostrar original",
  translating: "Traduciendo, espera un momento…",
  translateFailed: "Error de traducción, se muestra el original",
  switchTheme: "Cambiar tema",
  openMenu: "Abrir menú",
  selectHint: "Selecciona texto para comentar un pasaje",
};

const de: Dict = {
  search: "Suche",
  tags: "Tags",
  timeline: "Zeitleiste",
  about: "Über",
  aboutText:
    "Full-Stack-Entwickler mit Leidenschaft für Technik und Leben; ich halte Gelerntes in Texten fest und teile es.",
  articleSearchPlaceholder: "Artikel suchen",
  searchPlaceholder: "Artikel, Beiträge, Tags",
  minutes: "Min.",
  noArticles: "Noch keine Artikel",
  back: "Zurück zu den Artikeln",
  clear: "Zurücksetzen",
  filterResults: "Gefilterte Ergebnisse",
  latestRecords: "Neueste Beiträge",
  tag: "Tag",
  searching: "Suche",
  articlesCount: "Artikel",
  language: "Sprache",
  original: "Original anzeigen",
  translating: "Übersetzung läuft, bitte warten…",
  translateFailed: "Übersetzung fehlgeschlagen, Original wird angezeigt",
  switchTheme: "Design wechseln",
  openMenu: "Menü öffnen",
  selectHint: "Text markieren, um eine Passage zu kommentieren",
};

const DICTS: Record<Lang, Dict> = { zh, en, ja, ko, fr, es, de };

/* ---------- 文章内容翻译：批处理 + 缓存 ---------- */

const cache = new Map<string, string>();
type Job = {
  promise: Promise<string | null>;
  resolve: (value: string | null) => void;
};
type Queue = {
  jobs: Map<string, Job>;
  waiting: string[];
  failed: boolean;
  dismiss?: ReturnType<typeof setTimeout>;
};
const queues = new Map<Lang, Queue>();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function notify() {
  listeners.forEach(listener => listener());
}

const BATCH_ITEMS = 40;
const BATCH_CHARS = 4000;

async function requestBatch(lang: Lang, texts: string[]): Promise<string[] | null> {
  try {
    const res = await fetch("/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lang, texts }),
      signal: AbortSignal.timeout(45000),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return Array.isArray(data?.translations) ? data.translations : null;
  } catch {
    return null;
  }
}

async function flush(lang: Lang, queue: Queue) {
  const batches: string[][] = [];
  let chars = 0;
  for (const text of queue.waiting.splice(0)) {
    if (!batches.length || batches.at(-1)!.length >= BATCH_ITEMS || chars + text.length > BATCH_CHARS) {
      batches.push([]);
      chars = 0;
    }
    batches.at(-1)!.push(text);
    chars += text.length;
  }

  // 同一轮请求并行处理，等最慢的一批返回后一起更新页面。
  const results = await Promise.all(batches.map(batch => requestBatch(lang, batch)));
  batches.forEach((batch, i) => {
    batch.forEach((text, j) => {
      const value = results[i]?.[j] || null;
      if (value !== null) cache.set(`${lang}\n${text}`, value);
      else queue.failed = true;
      queue.jobs.get(text)!.resolve(value);
      queue.jobs.delete(text);
    });
  });
  if (!queue.jobs.size && queue.failed) {
    queue.dismiss = setTimeout(() => {
      queue.failed = false;
      notify();
    }, 5000);
  }
  notify();
}

/** 翻译单个文本片段；失败返回 null */
export function translateText(lang: Lang, text: string): Promise<string | null> {
  if (lang === "zh" || !text.trim()) return Promise.resolve(text);
  if (text.length > BATCH_CHARS) {
    const chunks = text.match(/[\s\S]{1,2000}/gu) ?? [];
    return Promise.all(chunks.map(chunk => translateText(lang, chunk)))
      .then(parts => parts.includes(null) ? null : parts.join(""));
  }
  const hit = cache.get(`${lang}\n${text}`);
  if (hit !== undefined) return Promise.resolve(hit);
  let queue = queues.get(lang);
  if (!queue) {
    queue = { jobs: new Map(), waiting: [], failed: false };
    queues.set(lang, queue);
  }
  const existing = queue.jobs.get(text);
  if (existing) return existing.promise;
  const idle = queue.jobs.size === 0;
  if (idle) {
    clearTimeout(queue.dismiss);
    queue.failed = false;
  }
  const job = Promise.withResolvers<string | null>();
  queue.jobs.set(text, job);
  if (queue.waiting.push(text) === 1) setTimeout(flush, 20, lang, queue);
  if (idle) notify();
  return job.promise;
}

function TranslationNotice({ lang }: { lang: Lang }) {
  const status = useSyncExternalStore(subscribe, () => {
    const queue = queues.get(lang);
    return queue?.jobs.size ? "translating" : queue?.failed ? "translateFailed" : "";
  }, () => "");
  if (!status) return null;
  const busy = status === "translating";
  return (
    <div role="status" translate="no" className="translation-notice" data-busy={busy}>
      {busy ? <Languages size={19} /> : <AlertCircle size={19} />}
      <span>{DICTS[lang][status]}</span>
    </div>
  );
}

/* ---------- Context ---------- */

export const defaultAbout = zh.aboutText;

interface I18nValue {
  about: string | null;
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nValue>({
  about: null,
  lang: "zh",
  setLang: () => {},
  t: (key) => zh[key] ?? key,
});

export function LanguageProvider({
  about,
  initialLang,
  children,
}: {
  about: string | null;
  initialLang: Lang;
  children: React.ReactNode;
}) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const pathname = usePathname();

  const setLang = useCallback((next: Lang) => {
    if (!isLang(next)) return;
    document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    setLangState(next);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : lang;
  }, [lang]);

  useEffect(() => {
    if (lang === "zh" || pathname.startsWith("/studio")) return;
    const dictionary = new Map(Object.keys(zh).map(key => [zh[key], DICTS[lang][key]]));
    return translatePage(lang, dictionary, translateText);
  }, [lang, pathname]);

  const value = useMemo<I18nValue>(
    () => ({
      about,
      lang,
      setLang,
      t: (key) => DICTS[lang][key] ?? zh[key] ?? key,
    }),
    [about, lang, setLang]
  );
  return (
    <I18nContext.Provider value={value}>
      {children}
      <TranslationNotice lang={lang} />
    </I18nContext.Provider>
  );
}

export function SidebarAbout() {
  const { about, t } = useI18n();
  return about ? <TranslatedText text={about} /> : <>{t("aboutText")}</>;
}

export function useI18n() {
  return useContext(I18nContext);
}

/** 渲染界面词典文字（供服务端组件使用） */
export function T({ k }: { k: string }) {
  return <>{useI18n().t(k)}</>;
}

/** 文章文本（标题、摘要等）：非中文时按需翻译，失败回退原文 */
export function useTranslatedText(text: string) {
  const { lang } = useI18n();
  const [result, setResult] = useState<{ key: string; value: string } | null>(null);
  const key = `${lang}\n${text}`;

  useEffect(() => {
    if (lang === "zh") return;
    let cancelled = false;
    translateText(lang, text).then((value) => {
      if (!cancelled && value !== null) setResult({ key, value });
    });
    return () => {
      cancelled = true;
    };
  }, [lang, text, key]);

  const display = result?.key === key ? result.value : (cache.get(key) ?? text);
  return lang === "zh" ? text : display;
}

export function TranslatedText({ text }: { text: string }) {
  return <span translate="no" className="contents">{useTranslatedText(text)}</span>;
}
