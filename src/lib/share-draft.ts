import type { Share, ShareAttributes, ShareKind } from "@/lib/server/shares";
import { MEDIA_RULES } from "./media-rules";

import { SHARE_KINDS, shareLabels } from "./share-kinds";

export type ShareSource = {
  title: string;
  url: string;
  detail: string;
  gallery: string[];
  fields: ShareAttributes;
  shelfOnly: boolean;
  file: File | null;
  extra: File[];
};
export type ShareDraft = {
  kind: ShareKind;
  text: string;
  schedule: string;
  pinned: boolean;
  sources: Partial<Record<ShareKind, ShareSource>>;
};

export const emptySource: ShareSource = {
  title:"", url:"", detail:"", gallery:[], fields:{}, shelfOnly:false, file:null, extra:[],
};

export function blankDraft(kind: ShareKind): ShareDraft {
  return { kind, text:"", schedule:"", pinned:false, sources:{} };
}

export function editDraft(share: Share, schedule: string): ShareDraft {
  const {pinned = false, ...fields} = share.attributes ?? {};
  const {kind, text, title, url} = share;
  const source = { ...emptySource, title, url, fields, gallery:share.gallery ?? [],
    detail:share.detail ?? "", shelfOnly:!!share.shelfOnly };
  return { kind, text, pinned, schedule, sources:{[kind]:source} };
}

export function updateSource(draft: ShareDraft, changes: Partial<ShareSource>, kind = draft.kind): ShareDraft {
  const source = { ...emptySource, ...draft.sources[kind], ...changes };
  return { ...draft, kind, sources:{ ...draft.sources, [kind]: source } };
}

export function hasShareDraft(draft: ShareDraft) {
  return !!(draft.text || draft.schedule || draft.pinned || Object.values(draft.sources).some(s =>
    s && (s.file || s.url || s.title || s.detail || s.shelfOnly || s.gallery.length ||
    Object.values(s.fields).some(v => v === 0 || !!v))));
}

// 文件对象和 blob 地址只在当前页面内保留，刷新后不能当作已上传素材使用。
export function serializeDraft(draft: ShareDraft) {
  return JSON.stringify(draft, (key, value) => key === "file" || key === "extra" ? undefined : value);
}

export function restoreDraft(raw: string, fallback: ShareKind): ShareDraft {
  const value = JSON.parse(raw);
  if (!value || !Object.hasOwn(shareLabels, value.kind)) return blankDraft(fallback);
  const draft = blankDraft(value.kind);
  draft.text = typeof value.text === "string" ? value.text : "";
  draft.schedule = typeof value.schedule === "string" ? value.schedule : "";
  draft.pinned = !!(value.pinned ?? value.fields?.pinned);
  // 兼容原有单类型草稿。
  const sources = value.sources ?? { [value.kind]: value };
  for (const kind of SHARE_KINDS) {
    const source = sources[kind];
    if (!source) continue;
    const fields = {...source.fields};
    delete fields.pinned;
    draft.sources[kind] = {
      ...emptySource, fields, shelfOnly: !!source.shelfOnly,
      title: typeof source.title === "string" ? source.title : "",
      url: typeof source.url === "string" ? source.url : "",
      detail: typeof source.detail === "string" ? source.detail : "",
      gallery: Array.isArray(source.gallery) ? source.gallery.filter((s:unknown) => typeof s === "string") : [],
    };
  }
  return draft;
}

export function fileError(files: File[], kind: "image" | "video", count = 0) {
  const rule = MEDIA_RULES[kind];
  if (kind === "video" && files.length !== 1) return "一次只能选择一段视频";
  if (kind === "image" && count + files.length > 9) return "一组最多九张图片";
  for (const file of files) {
    if (!Object.hasOwn(rule.mimes,file.type))
      return kind === "image" ? "请选择 JPG、PNG、WebP 或 GIF 图片" : "请选择 MP4 或 WebM 视频";
    if (!file.size || file.size > rule.maxBytes) return "文件不能为空或超过 " + rule.maxBytes / 1048576 + " MB";
  }
  return "";
}
