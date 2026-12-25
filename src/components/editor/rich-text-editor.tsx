/**
 * 富文本编辑器组件
 * 实现功能：
 * - 基本格式化：粗体、斜体、标题、列表、引用、代码块、链接
 * - 图片插入 + 尺寸调整
 * - 视频插入
 * - 语音输入（Web Speech API）
 * - AI 助手（一键成文 / 润色 / 扩写 / 翻译）
 *
 * 使用 contentEditable 实现轻量级富文本编辑
 */
"use client";
import { uploadFile } from "@/lib/upload-file";

import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState, useEffect, useCallback, useImperativeHandle } from "react";
import {
  Bold,
  Italic,
  Underline,
  Heading1,
  Heading2,
  List,
  ListOrdered,
  Quote,
  Code,
  Link as LinkIcon,
  Image as ImageIcon,
  Video,
  Mic,
  MicOff,
  Wand2,
  Save,
  Eye,
  Undo,
  Redo,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Crop,
  Scissors,
  ListVideo,
  Plus,
  X,
  FileEdit,
  LoaderCircle,
  Images,
  Music,
} from "lucide-react";
import { cn, escapeHtmlAttribute, isSafeLinkUrl } from "@/lib/utils";
import { loadDraft, saveDraft, clearDraft, beaconDraft, hasDraftContent } from "@/lib/draft";
import { ImageCropModal } from "@/components/editor/image-crop-modal";
import { formatParagraphs, TypographyToolbar } from "./typography-toolbar";
import { MediaPickerModal, type PickerMode } from "@/components/editor/media-picker-modal";
import { ConfirmDialog, DialogSheet } from "@/components/ui/confirm-dialog";
import {
  VideoInsertModal,
  VideoTrimModal,
  VideoChaptersModal,
  type Chapter,
} from "@/components/editor/video-tools-modal";

/**
 * 工具栏按钮类型
 */
interface ToolbarButton {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  action: string;
  shortcut?: string;
}

/**
 * 基础格式化按钮组
 */
const FORMAT_BUTTONS: ToolbarButton[] = [
  { icon: Bold, label: "粗体", action: "bold", shortcut: "Ctrl+B" },
  { icon: Italic, label: "斜体", action: "italic", shortcut: "Ctrl+I" },
  { icon: Underline, label: "下划线", action: "underline", shortcut: "Ctrl+U" },
];

const HEADING_BUTTONS: ToolbarButton[] = [
  { icon: Heading1, label: "标题 1", action: "h1" },
  { icon: Heading2, label: "标题 2", action: "h2" },
];

const BLOCK_BUTTONS: ToolbarButton[] = [
  { icon: List, label: "无序列表", action: "insertUnorderedList" },
  { icon: ListOrdered, label: "有序列表", action: "insertOrderedList" },
  { icon: Quote, label: "引用", action: "quote" },
  { icon: Code, label: "代码块", action: "codeBlock" },
];

/**
 * 富文本编辑器 Props
 */
interface RichTextEditorProps {
  ref?: React.Ref<RichTextEditorHandle>;
  /** 初始 HTML 内容 */
  initialContent?: string;
  /** 标题 */
  initialTitle?: string;
  /** 初始标签 */
  initialTags?: string[];
  /** 保存回调；返回 false 表示保存失败（草稿会保留） */
  onSave?: (
    title: string,
    content: string,
    tags: string[],
    publishAt?: string | null,
    coverImage?: string
  ) => Promise<boolean> | boolean;
  /** 初始封面图地址 */
  initialCover?: string;
  onPublished?: (draftCleanupFailed: boolean) => void;
  /** 传入后发布前选择立即发布或定时发布 */
  publishOptions?: {
    publishedAt?: string;
    error: string | null;
    onOpen: () => void;
  };
  /**
   * 草稿键（一般用文章 slug，新建文章用 "new"）
   * 传入后开启自动保存：编辑内容 5 秒防抖写入服务端草稿箱，
   * 草稿需在草稿箱中手动打开才会载入编辑器
   */
  draftKey?: string;
  onDraftsChanged?: () => void;
  /** 预览状态（可选受控：传入后由父组件接管，用于页面级"返回"先退出预览） */
  isPreview?: boolean;
  /** 预览状态变化回调（配合 isPreview 受控使用） */
  onPreviewChange?: (v: boolean) => void;
  /**
   * 为 true 时本次挂载才从服务端草稿恢复内容
   * 默认 false：打开编辑器只显示正式内容，草稿需在草稿箱中手动打开
   */
  restoreDraft?: boolean;
}

export interface RichTextEditorHandle {
  saveForClose: () => Promise<boolean>;
}

/**
 * 富文本编辑器组件
 */
export function RichTextEditor({
  ref,
  initialContent = "",
  initialTitle = "",
  initialTags = [],
  initialCover = "",
  onSave,
  onPublished,
  publishOptions,
  draftKey,
  onDraftsChanged,
  isPreview: controlledPreview,
  onPreviewChange,
  restoreDraft,
}: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  /** 记住编辑器里最近一次选区：点击面板按钮后浏览器会丢失选区，需要靠它恢复 */
  const savedRangeRef = useRef<Range | null>(null);

  /** 选区变化时保存（仅当光标在编辑器内部） */
  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };
  const [title, setTitle] = useState(initialTitle);
  const [coverImage, setCoverImage] = useState(initialCover);
  const [pickerMode, setPickerMode] = useState<PickerMode | null>(null);
  /** 已选标签（最多 6 个）：通过下拉选择已有标签或新建 */
  const [tags, setTags] = useState<string[]>(initialTags.slice(0, 6));
  /** 标签下拉面板开关 */
  const [isTagOpen, setIsTagOpen] = useState(false);
  /** 新建标签输入值 */
  const [newTag, setNewTag] = useState("");
  /** 可选标签（从现有文章中汇总） */
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const router = useRouter();
  /** 标签 → 使用该标签的文章标题 */
  const [tagArticles, setTagArticles] = useState<Record<string, string[]>>({});
  /** 等待确认删除的标签 */
  const [pendingDeleteTag, setPendingDeleteTag] = useState<string | null>(null);
  const [addingLink, setAddingLink] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [copyError, setCopyError] = useState("");
  const [tagDeleteError, setTagDeleteError] = useState("");
  /** 标签区域容器：用于点击外部关闭下拉 */
  const tagBoxRef = useRef<HTMLDivElement>(null);
  const [isVoiceRecording, setIsVoiceRecording] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  /** 预览状态：支持受控（父组件接管）/ 非受控（内部自管理）两种模式 */
  const previewRef = useRef<HTMLDivElement>(null);
  const [internalPreview, setInternalPreview] = useState(false);
  const isPreview = controlledPreview ?? internalPreview;
  useLayoutEffect(() => {
    if (isPreview && previewRef.current) {
      previewRef.current.innerHTML = editorRef.current?.innerHTML ?? "";
    }
  }, [isPreview]);
  const setIsPreview = (v: boolean) => {
    setInternalPreview(v);
    onPreviewChange?.(v);
  };
  const [isAIOpen, setIsAIOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const publishingRef = useRef(false);
  const pendingDraftRef = useRef<Promise<void>>(Promise.resolve());
  const publishDialogRef = useRef<HTMLDialogElement>(null);
  const [publishMode, setPublishMode] = useState<"now" | "scheduled">("now");
  const [publishAtLocal, setPublishAtLocal] = useState("");
  const [publishError, setPublishError] = useState("");

  /* ---------- 自动保存草稿（服务端草稿箱） ---------- */
  /** 内容版本号：编辑器是非受控组件，用 onInput 递增它来触发防抖保存 */
  const [contentTick, setContentTick] = useState(0);
  /** 最近一次草稿保存时间（用于工具栏提示） */
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const [draftFlash, setDraftFlash] = useState<string | null>(null);
  const [isRestoringDraft, setIsRestoringDraft] = useState(!!restoreDraft);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  /** 最近一次正式保存/初始载入的快照：内容与之一致时不写草稿，
   *  避免"打开文章未修改"或"保存后 draftKey 切换"产生多余草稿 */
  const lastSavedRef = useRef({ title: initialTitle, content: initialContent, tags: initialTags.slice(0, 6) });

  /**
   * 读取编辑器净化后的 HTML
   * 移除第三方工具（浏览器扩展/自动化测试）注入的 data-trae-ref 等属性，
   * 避免脏数据进入草稿和正式保存
   */
  const getCleanHtml = useCallback((editor = editorRef.current): string => {
    if (!editor) return "";
    const clone = editor.cloneNode(true) as HTMLElement;
    clone
      .querySelectorAll("[data-trae-ref]")
      .forEach((el) => el.removeAttribute("data-trae-ref"));
    return clone.innerHTML;
  }, []);

  /** 添加标签（去重，最多 6 个） */
  const addTag = useCallback((value: string) => {
    const name = value.trim().slice(0, 20);
    if (!name) return;
    setTags((prev) =>
      prev.includes(name) || prev.length >= 6 ? prev : [...prev, name]
    );
    setNewTag("");
  }, []);

  /** 移除已选标签 */
  const removeTag = (value: string) => {
    setTags((prev) => prev.filter((t) => t !== value));
  };

  /** 从所有文章中彻底删除标签 */
  const confirmDeleteTag = async () => {
    const name = pendingDeleteTag;
    if (!name) return;
    try {
      const res = await fetch(`/api/tags?name=${encodeURIComponent(name)}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setAvailableTags((prev) => prev.filter((t) => t !== name));
      setTagArticles((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
      setTags((prev) => prev.filter((t) => t !== name));
      setPendingDeleteTag(null);
      setTagDeleteError("");
      router.refresh();
    } catch {
      setTagDeleteError("删除失败，请稍后重试");
    }
  };

  // 汇总现有文章的标签，作为下拉可选项
  useEffect(() => {
    let cancelled = false;
    fetch("/api/articles", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        const set = new Set<string>();
        const usage: Record<string, string[]> = {};
        for (const a of data?.articles ?? []) {
          for (const t of a.tags ?? []) {
            set.add(t);
            (usage[t] ||= []).push(a.title);
          }
        }
        setAvailableTags(Array.from(set));
        setTagArticles(usage);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // 点击标签面板外部时关闭下拉
  useEffect(() => {
    if (!isTagOpen) return;
    const handler = (e: MouseEvent) => {
      if (tagBoxRef.current && !tagBoxRef.current.contains(e.target as Node)) {
        setIsTagOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [isTagOpen]);

  /** 防抖保存草稿（异步写入服务端） */
  const saveDraftNow = useCallback(async (force = false) => {
    if (!draftKey || !editorRef.current || publishingRef.current) return false;
    if (isRestoringDraft || restoreError) return !force;
    await pendingDraftRef.current;
    if (!editorRef.current || publishingRef.current) return false;
    // 空标题 + 空正文不写草稿，避免产生垃圾数据
    const html = getCleanHtml();
    if (!hasDraftContent(title, html)) return !force;
    // 与最近一次正式保存（或初始内容）一致：无需写草稿
    const saved = lastSavedRef.current;
    if (!force && saved.title === title && saved.content === html && JSON.stringify(saved.tags) === JSON.stringify(tags)) {
      return true;
    }

    try {
      const request = pendingDraftRef.current.then(() => saveDraft(draftKey, title, html, tags));
      pendingDraftRef.current = request.then(() => undefined, () => undefined);
      const savedAt = await request;
      lastSavedRef.current = { title, content: html, tags };
      setDraftSavedAt(savedAt);
      setDraftFlash(null);
      onDraftsChanged?.();
      return true;
    } catch {
      setDraftFlash("草稿保存失败，请重试");
      return false;
    }
  }, [draftKey, title, tags, getCleanHtml, onDraftsChanged, isRestoringDraft, restoreError]);

  useImperativeHandle(ref, () => ({ saveForClose: () => saveDraftNow() }), [saveDraftNow]);

  /**
   * 手动立即保存草稿（工具栏按钮触发）
   * 不走防抖，直接写；标题或正文都空才拒绝
   */
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const handleManualSaveDraft = async () => {
    if (isSavingDraft) return;
    if (!draftKey) return; // 没传 draftKey 说明是组件外部没启用草稿
    const html = getCleanHtml();
    if (!hasDraftContent(title, html)) {
      setDraftFlash("标题和正文都为空");
      setTimeout(() => setDraftFlash(null), 1600);
      return;
    }
    setIsSavingDraft(true);
    try {
      const ok = await saveDraftNow(true);
      if (ok) {
        setDraftFlash("草稿已保存");
        setTimeout(() => setDraftFlash(null), 1600);
      }
    } finally {
      setIsSavingDraft(false);
    }
  };

  // 仅在父组件显式要求时才恢复草稿（标题 + 标签 + 正文）
  // 默认不自动填充，草稿需在草稿箱里手动打开
  useEffect(() => {
    if (!draftKey || !editorRef.current) return;
    if (!restoreDraft) return;
    let cancelled = false;
    loadDraft(draftKey).then((draft) => {
      if (cancelled || !editorRef.current) return;
      if (!draft) throw new Error("草稿不存在或已被删除");
      // 草稿与已保存内容一致则不打扰
      const saved = lastSavedRef.current;
      const draftTags = draft.tags?.slice(0, 6) ?? [];
      if (draft.title === saved.title && draft.content === saved.content && JSON.stringify(draftTags) === JSON.stringify(saved.tags)) return;
      setTitle(draft.title);
      setTags(draftTags);
      editorRef.current.innerHTML = draft.content;
      // 恢复快照同步为草稿内容：防抖比对以草稿为基准，避免重复回写
      lastSavedRef.current = { title: draft.title, content: draft.content, tags: draftTags };
      setDraftSavedAt(draft.savedAt);
    }).catch((error: unknown) => {
      if (!cancelled) setRestoreError(error instanceof Error ? error.message : "草稿加载失败，请重试");
    }).finally(() => {
      if (!cancelled) setIsRestoringDraft(false);
    });
    return () => {
      cancelled = true;
    };
  }, [draftKey, restoreDraft, restoreAttempt]);

  // 挂载后以浏览器规范化后的 innerHTML 初始化"已保存快照"
  // （dangerouslySetInnerHTML 的原始字符串与 innerHTML 读回结果有细微差异，
  //   直接用原始字符串比对会导致"未修改也写草稿"）
  useEffect(() => {
    if (editorRef.current) {
      lastSavedRef.current = {
        title: initialTitle,
        content: getCleanHtml(),
        tags: initialTags.slice(0, 6),
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 标题/标签或内容变化后 5 秒防抖保存
  useEffect(() => {
    if (!draftKey) return;
    const timer = setTimeout(() => { void saveDraftNow(); }, 5000);
    return () => clearTimeout(timer);
  }, [title, tags, contentTick, draftKey, saveDraftNow]);

  useEffect(() => {
    const handler = () => {
      if (document.visibilityState === "hidden") void saveDraftNow();
    };
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, [saveDraftNow]);

  // 页面关闭/刷新前用 sendBeacon 兜底保存一次
  useEffect(() => {
    if (!draftKey) return;
    const handler = (event: BeforeUnloadEvent) => {
      if (!editorRef.current) return;
      const html = getCleanHtml();
      // 空内容不写草稿
      if (!hasDraftContent(title, html)) return;
      // 与已保存快照一致时不写草稿
      const saved = lastSavedRef.current;
      if (saved.title === title && saved.content === html && JSON.stringify(saved.tags) === JSON.stringify(tags)) return;
      if (!beaconDraft(draftKey, title, html, tags)) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [draftKey, title, tags, getCleanHtml]);

  // 客户端路由切换文章不会触发 beforeunload，卸载时兜底保存一次草稿
  const unmountDraftRef = useRef({ draftKey, title, tags });
  useLayoutEffect(() => {
    unmountDraftRef.current = { draftKey, title, tags };
  }, [draftKey, title, tags]);

  useEffect(() => {
    const editor = editorRef.current;
    return () => {
      const { draftKey, title, tags } = unmountDraftRef.current;
      if (!draftKey || !editor) return;
      const html = getCleanHtml(editor);
      if (!hasDraftContent(title, html)) return;
      const saved = lastSavedRef.current;
      if (saved.title === title && saved.content === html && JSON.stringify(saved.tags) === JSON.stringify(tags)) return;
      void pendingDraftRef.current
        .then(() => saveDraft(draftKey, title, html, tags))
        .then(() => onDraftsChanged?.())
        .catch((error: unknown) => console.error("离开编辑器时保存草稿失败", error));
    };
    // 仅在卸载时执行，数据通过 ref 读取最新值
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- 媒体编辑状态 ---------- */
  /** 当前点选中的媒体元素及其屏幕位置（用于浮动工具条） */
  const selectedMedia = useRef<HTMLElement | null>(null);
  const [activeMedia, setActiveMedia] = useState<{
    type: "image" | "video";
    width: string;
    wrap: string;
    top: number;
    left: number;
  } | null>(null);
  /** 正在裁剪的图片元素 */
  const [cropTarget, setCropTarget] = useState<string | null>(null);
  /** 视频工具弹窗：trim 剪辑 / chapters 章节 */
  const [videoTool, setVideoTool] = useState<{
    mode: "trim" | "chapters";
    el: HTMLVideoElement;
  } | null>(null);
  const [isVideoInsertOpen, setIsVideoInsertOpen] = useState(false);

  // 语音识别实例引用
  const recognitionRef = useRef<any>(null);

  /**
   * 在光标/选区位置插入文本
   * 优先用当前选区；选区丢失（如点击了面板按钮）时回退到保存的选区
   * 若有选中文字，deleteContents 会将其替换，实现"原地润色"
   */
  const insertTextAtCursor = useCallback((text: string): boolean => {
    const selection = window.getSelection();
    let range: Range | null = null;

    if (
      selection &&
      selection.rangeCount > 0 &&
      editorRef.current?.contains(selection.anchorNode)
    ) {
      range = selection.getRangeAt(0);
    } else if (savedRangeRef.current) {
      // 选区已丢失：恢复保存的选区
      range = savedRangeRef.current;
    }

    if (!range || !editorRef.current) return false;

    range.deleteContents();

    // 创建文本节点，插入并移动光标
    const textNode = document.createTextNode(text + " ");
    range.insertNode(textNode);
    range.setStartAfter(textNode);
    range.setEndAfter(textNode);

    selection?.removeAllRanges();
    selection?.addRange(range);
    savedRangeRef.current = range.cloneRange();

    editorRef.current.focus();
    setContentTick((t) => t + 1);
    return true;
  }, []);

  // 检测语音 API 支持
  useEffect(() => {
    let cancelReady: (() => void) | undefined;
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      const ready = requestAnimationFrame(() => setVoiceSupported(true));
      cancelReady = () => cancelAnimationFrame(ready);
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = true;
      recognitionRef.current.interimResults = true;
      recognitionRef.current.lang = "zh-CN";

      // 识别结果回调
      recognitionRef.current.onresult = (event: any) => {
        let finalTranscript = "";

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscript += transcript;
          }
        }

        // 将识别文本插入到光标位置
        if (finalTranscript) {
          insertTextAtCursor(finalTranscript);
        }
      };
    }

    return () => {
      cancelReady?.();
      const recognition = recognitionRef.current;
      if (!recognition) return;
      recognition.onresult = null;
      recognition.onend = null;
      recognition.onerror = null;
      recognition.abort();
      recognitionRef.current = null;
    };
  }, [insertTextAtCursor]);

  /**
   * 执行编辑命令
   */
  const execCommand = (action: string, value?: string) => {
    const editor = editorRef.current;
    if (!editor?.isContentEditable) return;
    const saved = savedRangeRef.current;
    const selection = window.getSelection();
    if (document.activeElement !== editor) {
      editor.focus({ preventScroll: true });
      if (selection && saved && editor.contains(saved.commonAncestorContainer)) {
        selection.removeAllRanges();
        selection.addRange(saved);
      }
    }

    switch (action) {
      case "text-align":
      case "text-indent":
      case "line-height":
      case "font-weight":
      case "margin-bottom":
      case "clear":
        formatParagraphs(editor, action, value ?? "");
        setContentTick(t => t + 1);
        break;
      case "fontName":
      case "fontSize":
        document.execCommand("styleWithCSS", false, "false");
        document.execCommand(action, false, value);
        break;
      case "h1":
        document.execCommand("formatBlock", false, "h1");
        break;
      case "h2":
        document.execCommand("formatBlock", false, "h2");
        break;
      case "quote":
        document.execCommand("formatBlock", false, "blockquote");
        break;
      case "codeBlock":
        document.execCommand("formatBlock", false, "pre");
        break;
      case "createLink": {
        if (!value) break;
        if (selection?.isCollapsed) {
          const link = document.createElement("a");
          link.setAttribute("href", value);
          link.textContent = value;
          document.execCommand("insertHTML", false, link.outerHTML);
        } else {
          document.execCommand("createLink", false, value);
        }
        break;
      }
      default:
        document.execCommand(action, false, value);
    }
    saveSelection();
  };

  /**
   * 切换语音录制
   */
  const toggleVoiceRecording = () => {
    if (!recognitionRef.current) return;

    if (isVoiceRecording) {
      recognitionRef.current.stop();
      setIsVoiceRecording(false);
    } else {
      recognitionRef.current.start();
      setIsVoiceRecording(true);
    }
  };

  /**
   * 插入图片：上传到服务器（进入媒体库），正文只保存地址；上传失败时回退为压缩后的内嵌图
   */
  const [uploadingImages, setUploadingImages] = useState(false);
  const [imageError, setImageError] = useState("");
  const [draggingImages, setDraggingImages] = useState(false);

  async function insertImages(files: File[], position?: Range | null) {
    const editor = editorRef.current;
    if (!editor?.isContentEditable || uploadingImages || !files.length) return;
    const range = (position ?? savedRangeRef.current)?.cloneRange();
    const parts: string[] = [];
    const errors: string[] = [];
    setUploadingImages(true);
    setImageError("");
    try {
      for (const file of files) {
        if (!file.type.startsWith("image/")) {
          errors.push(file.name + " 不是图片");
          continue;
        }
        try {
          const src = await uploadFile(file);
          parts.push(`<img src="${escapeHtmlAttribute(src)}" alt="${escapeHtmlAttribute(file.name)}" class="max-w-full rounded-lg my-4" />`);
        } catch (error) {
          errors.push(error instanceof Error ? error.message : "图片上传失败");
        }
      }
      if (parts.length && editor.isConnected) {
        editor.focus({ preventScroll: true });
        if (range && editor.contains(range.commonAncestorContainer)) {
          const selection = window.getSelection();
          selection?.removeAllRanges();
          selection?.addRange(range);
        }
        execCommand("insertHTML", parts.join(""));
        saveSelection();
        setContentTick(t => t + 1);
      }
      setImageError(errors.join(" · "));
    } finally {
      setUploadingImages(false);
    }
  }

  const handleInsertImage = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png,image/webp,image/gif";
    input.multiple = true;
    input.onchange = () => void insertImages(Array.from(input.files ?? []));
    input.click();
  };

  const handleInsertVideo = () => setIsVideoInsertOpen(true);

  /* ---------- 媒体选中与编辑 ---------- */

  /**
   * 点击编辑器内容：点中图片/视频则弹出浮动工具条，点空白处收起
   */
  const handleEditorClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    const tag = target.tagName;
    if (tag === "IMG" || tag === "VIDEO") {
      const rect = target.getBoundingClientRect();
      selectedMedia.current = target;
      setActiveMedia({
        type: tag === "IMG" ? "image" : "video",
        width: target.style.width,
        wrap: target.style.cssFloat,
        // 工具条浮在元素上方；太靠上则放到元素下方
        top: Math.max(8, Math.min(window.innerHeight - 116, rect.top > 180 ? rect.top - 110 : rect.bottom + 8)),
        left: Math.max(8, Math.min(window.innerWidth - 392, rect.left)),
      });
    } else {
      setActiveMedia(null);
    }
  };

  /** 设置图片文字环绕方式：左环绕 / 块状居中 / 右环绕 */
  const setImageWrap = (mode: "left" | "block" | "right") => {
    const img = selectedMedia.current;
    if (!img) return;
    if (mode !== "block" && (!img.style.width.endsWith("%") || parseFloat(img.style.width) > 75)) {
      img.style.width = "40%";
    }
    if (mode === "left") {
      img.style.cssFloat = "left";
      img.style.margin = "0.25rem 1rem 0.5rem 0";
    } else if (mode === "right") {
      img.style.cssFloat = "right";
      img.style.margin = "0.25rem 0 0.5rem 1rem";
    } else {
      img.style.cssFloat = "none";
      img.style.display = "block";
      img.style.margin = "1rem auto";
    }
    setActiveMedia(prev => prev && { ...prev, width: img.style.width, wrap: img.style.cssFloat });
    setContentTick((t) => t + 1);
  };

  /** 设置媒体宽度百分比（缩放文章中的大小） */
  const setMediaWidth = (pct: number) => {
    const node = selectedMedia.current;
    if (!activeMedia || !node) return;
    const width = `${pct}%`;
    node.style.width = width;
    node.style.maxWidth = "100%";
    setActiveMedia(prev => prev && { ...prev, width });
    setContentTick((t) => t + 1);
  };

  /** 读取视频真实地址（优先 src 属性，其次 <source> 子标签），不含 #t 片段 */
  const getVideoSrc = (v: HTMLVideoElement) =>
    (v.getAttribute("src") || v.querySelector("source")?.getAttribute("src") || "").split("#")[0];

  /** 读取/写入视频地址（保持 <source> 结构不变） */
  const setVideoSrc = (v: HTMLVideoElement, src: string) => {
    const source = v.querySelector("source");
    if (source) source.src = src;
    else v.src = src;
    v.load();
  };

  /** 读取视频已保存的章节标记 */
  const getVideoChapters = (v: HTMLVideoElement): Chapter[] => {
    try {
      return JSON.parse(v.getAttribute("data-chapters") || "[]");
    } catch {
      return [];
    }
  };

  /** 读取视频已保存的剪辑区间（URL 片段 #t=start,end） */
  const getVideoTrim = (v: HTMLVideoElement): { start: number; end: number } => {
    const raw = v.getAttribute("src") || v.querySelector("source")?.getAttribute("src") || "";
    const m = raw.match(/#t=([\d.]+),([\d.]+)/);
    return m ? { start: parseFloat(m[1]), end: parseFloat(m[2]) } : { start: 0, end: 0 };
  };

  /**
   * 保存文章：调用父组件回调（真实写入服务端），成功后清除草稿
   */
  const handleSave = async (publishAt?: string | null) => {
    if (!title.trim() || !editorRef.current || publishingRef.current) return;

    publishingRef.current = true;
    setIsSaving(true);
    const content = getCleanHtml();

    try {
      await pendingDraftRef.current;
      const ok = (await onSave?.(title, content, tags, publishAt, coverImage)) ?? true;
      if (ok) {
        setCoverImage("");
        lastSavedRef.current = { title: "", content: "", tags: [] };
        unmountDraftRef.current = { draftKey, title: "", tags: [] };
        if (editorRef.current) editorRef.current.innerHTML = "";
        setTitle("");
        setTags([]);
        setDraftSavedAt(null);
        let draftCleanupFailed = false;
        if (draftKey) {
          try {
            await clearDraft(draftKey);
          } catch {
            draftCleanupFailed = true;
          }
          onDraftsChanged?.();
        }
        publishDialogRef.current?.close();
        onPublished?.(draftCleanupFailed);
      }
    } finally {
      publishingRef.current = false;
      setIsSaving(false);
    }
  };

  const [checks,setChecks] = useState<string[]>([]);
  async function copyToDraft() {
    if(!editorRef.current || isSaving || isSavingDraft)return;
    setCopyError("");
    setIsSavingDraft(true);
    try {
      const html=getCleanHtml();
      const key="new-"+crypto.randomUUID();
      await saveDraft(key,(title.trim()||"未命名").slice(0,90)+"（副本）",html,tags);
      onDraftsChanged?.();
      router.push("/studio/editor?draft="+key);
    }catch {setCopyError("创建副本失败，请重试")}
    finally{setIsSavingDraft(false)}
  }
  const openPublishDialog = () => {
    if (!publishOptions) {
      void handleSave();
      return;
    }
    const date = publishOptions.publishedAt ? new Date(publishOptions.publishedAt) : null;
    const scheduled = date !== null && date.getTime() > Date.now();
    const pad = (n: number) => String(n).padStart(2, "0");
    setPublishMode(scheduled ? "scheduled" : "now");
    setPublishAtLocal(
      scheduled
        ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
        : ""
    );
    setPublishError("");
    const issues:string[]=[];
    const editor=editorRef.current;
    if(editor){
      const broken=Array.from(editor.querySelectorAll("img")).filter(i=>!i.getAttribute("src") || (i.complete&&!i.naturalWidth));
      const emptyLinks=Array.from(editor.querySelectorAll("a")).filter(a=>["","#"].includes(a.getAttribute("href")?.trim()??""));
      if(broken.length)issues.push(broken.length+" 张图片尚未加载成功");
      if(emptyLinks.length)issues.push(emptyLinks.length+" 处链接缺少地址");
      if(/\[\[图\d+\]\]/.test(editor.innerText))issues.push("正文里还留有图片占位符");
      if(!tags.length)issues.push("还没添加文章标签");
    }
    setChecks(issues);
    publishOptions.onOpen();
    publishDialogRef.current?.showModal();
  };

  const confirmPublish = () => {
    if (publishMode === "now") {
      void handleSave(null);
      return;
    }
    const date = new Date(publishAtLocal);
    if (!publishAtLocal || !Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) {
      setPublishError("请选择晚于当前时间的发布时间");
      return;
    }
    setPublishError("");
    void handleSave(date.toISOString());
  };

  /**
   * AI 辅助按钮回调（调用 DeepSeek 接口，经服务端代理 /api/ai）
   * 返回结果文本和实际使用的模型名
   */
  const handleAIAction = async (
    action: string,
    text: string
  ): Promise<{ result: string; model?: string }> => {
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, text }),
    });

    const data = await res.json();
    if (!res.ok) {
      // 服务端错误（如未配置密钥）直接抛出，由调用方展示
      throw new Error(data?.error ?? "AI 请求失败");
    }

    const result: string = data.result || text;

    // 插入到编辑器；插入函数同时触发草稿自动保存
    if (!insertTextAtCursor(result)) {
      throw new Error("结果已生成，但无法插入编辑器，请重新选择文字后重试");
    }

    return { result, model: data.model };
  };

  /** 一键成文：生成标题/标签/正文，配图占位符替换为真实图片后写入编辑器 */
  const handleAIGenerate = async (
    req: GenerateRequest
  ): Promise<{ model?: string }> => {
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "generate",
        outline: req.outline,
        style: req.style,
        length: req.length,
        images: req.images,
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) throw new Error(data?.error ?? "AI 请求失败");

    const editor = editorRef.current;
    if (!editor) throw new Error("编辑器尚未就绪");

    const used = new Set<number>();
    const imgHtml = (n: number) => {
      const img = req.images[n - 1];
      if (!img || used.has(n)) return "";
      used.add(n);
      return `<img src="${escapeHtmlAttribute(img.src)}" alt="${escapeHtmlAttribute(img.caption || `图${n}`)}" class="max-w-full rounded-lg my-4" />`;
    };
    let html: string = String(data.html)
      .replace(/<p>\s*\[\[图(\d+)\]\]\s*<\/p>/g, (_, n) => imgHtml(Number(n)))
      .replace(/\[\[图(\d+)\]\]/g, (_, n) => imgHtml(Number(n)));
    // AI 漏用的图片追加到文末，避免丢图
    req.images.forEach((_, i) => {
      if (!used.has(i + 1)) html += imgHtml(i + 1);
    });

    if (editor.innerText.trim()) {
      editor.insertAdjacentHTML("beforeend", html);
    } else {
      editor.innerHTML = html;
    }
    if (!title.trim() && data.title) setTitle(data.title);
    if (Array.isArray(data.tags)) {
      setTags((prev) =>
        Array.from(new Set([...prev, ...(data.tags as string[])])).slice(0, 6)
      );
    }
    setContentTick((t) => t + 1);
    return { model: data.model };
  };

  return (
    <div className="overflow-hidden border-t-[6px] border-[var(--color-ink)]" onKeyDown={event=>{
      if(!draftKey||event.nativeEvent.isComposing||event.repeat||!(event.ctrlKey||event.metaKey))return;
      if(event.key.toLowerCase()==="s"){
        event.preventDefault();
        if(!isSaving)void handleManualSaveDraft();
      }
    }}>
      {publishOptions && (
        <dialog
          ref={publishDialogRef}
          aria-labelledby="publish-dialog-title"
          onCancel={(event) => {
            if (isSaving) event.preventDefault();
          }}
          className="m-auto w-[calc(100%-2rem)] max-w-md border-4 border-[var(--color-ink)] bg-[var(--color-paper)] p-8 text-[var(--color-ink)] shadow-2xl backdrop:bg-[var(--color-onyx)]/60"
        >
          <h3 id="publish-dialog-title" className="font-display text-4xl font-black"><span className="marker-title">选择发布方式</span></h3>
          {!!checks.length&&<ul className="mt-5 bg-onyx text-mist px-5 py-4 font-bold">
            {checks.map(issue=><li key={issue}>{issue}</li>)}
          </ul>}
          <div className="mt-6 space-y-4 text-base font-bold">
            <label className="flex items-center gap-3">
              <input className="h-5 w-5 accent-[var(--color-primary)]" type="radio" name="publish-mode" checked={publishMode === "now"} onChange={() => { setPublishMode("now"); setPublishError(""); }} />
              立即发布
            </label>
            <label className="flex items-center gap-3">
              <input className="h-5 w-5 accent-[var(--color-primary)]" type="radio" name="publish-mode" checked={publishMode === "scheduled"} onChange={() => { setPublishMode("scheduled"); setPublishError(""); }} />
              定时发布
            </label>
            {publishMode === "scheduled" && (
              <>
                <label htmlFor="publish-at" className="block text-sm font-black">发布时间（本地时间）</label>
                <input
                  id="publish-at"
                  type="datetime-local"
                  value={publishAtLocal}
                  onChange={(event) => { setPublishAtLocal(event.target.value); setPublishError(""); }}
                  className="w-full border-0 border-b-4 border-[var(--color-ink)] bg-[color:var(--color-line)]/20 px-4 py-3 text-lg outline-none focus:bg-[var(--color-accent)]/40"
                />
                <p className="text-sm font-normal text-[color:var(--color-ink-soft)]/70">到达发布时间前，读者无法查看文章。</p>
              </>
            )}
            {(publishError || publishOptions.error) && (
              <p role="alert" className="text-[var(--color-danger)]">{publishError || publishOptions.error}</p>
            )}
          </div>
          <div className="mt-8 flex justify-end gap-3">
            <button type="button" disabled={isSaving} onClick={() => publishDialogRef.current?.close()} className="rounded-full bg-[var(--color-onyx)] px-6 py-3 text-base font-black text-[var(--color-accent)] disabled:opacity-50">取消</button>
            <button type="button" disabled={isSaving} aria-busy={isSaving} onClick={confirmPublish} className="publish-confirm rounded-full bg-[var(--color-accent)] px-6 py-3 text-base font-black text-[var(--color-onyx)] disabled:opacity-50">
              {isSaving ? "发布中..." : publishMode === "scheduled" ? "确认定时" : "确认发布"}
            </button>
          </div>
        </dialog>
      )}
      {restoreError && (
        <p role="alert" className="px-5 py-3 text-sm text-[var(--color-danger)]">
          {restoreError}。<button type="button" className="ui-text-action" onClick={() => {
            setIsRestoringDraft(true);
            setRestoreError(null);
            setRestoreAttempt((attempt) => attempt + 1);
          }}>重试加载</button>
        </p>
      )}
      <fieldset disabled={isSaving || isRestoringDraft || !!restoreError}>
      {/* 标题输入 */}
      <input
        type="text"
        placeholder="输入文章标题..."
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="w-full px-1 py-5 sm:py-8 text-[clamp(1.75rem,10vw,3rem)] font-display font-black bg-transparent border-b-4 border-ink outline-none placeholder:text-ink-soft/75"
      />

      {/* 标签选择：从已有标签中选，或新建标签 */}
      <div
        ref={tagBoxRef}
        className="relative py-4"
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-black text-[var(--color-primary)]">标签</span>

          {/* 已选标签 */}
          {tags.map((t) => (
            <span
              key={t}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--color-accent)] text-[var(--color-onyx)] text-sm font-black"
            >
              #{t}
              <button
                type="button"
                onClick={() => removeTag(t)}
                className="hover:text-[var(--color-primary)]"
                aria-label={`移除标签 ${t}`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </span>
          ))}

          {/* 打开下拉：选择或新建 */}
          <button
            type="button"
            onClick={() => setIsTagOpen((v) => !v)}
            disabled={tags.length >= 6}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--color-onyx)] text-[var(--color-accent)] text-sm font-black disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" />
            {tags.length >= 6 ? "已达上限" : "添加标签"}
          </button>
        </div>

        {/* 下拉面板 */}
        {isTagOpen && (
          <div className="absolute left-0 right-0 top-full z-30 mt-1 p-5 border-4 border-[var(--color-ink)] bg-[var(--color-paper)] shadow-2xl">
            {/* 已有标签 */}
            <div className="flex flex-wrap gap-2 mb-4">
              {availableTags.filter((t) => !tags.includes(t)).length === 0 ? (
                <span className="text-sm text-[color:var(--color-ink-soft)]/70">没有更多可选标签</span>
              ) : (
                availableTags
                  .filter((t) => !tags.includes(t))
                  .map((t) => (
                    <span key={t} className="inline-flex items-center rounded-full bg-[color:var(--color-line)]/30 hover:bg-[var(--color-accent)] hover:text-[var(--color-onyx)]">
                      <button
                        type="button"
                        onClick={() => addTag(t)}
                        className="py-1.5 pl-4 pr-2 text-sm font-bold"
                      >
                        #{t}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setTagDeleteError(""); setPendingDeleteTag(t); }}
                        className="mr-1.5 rounded-full p-1 hover:bg-[var(--color-primary)] dark:hover:text-primary-contrast hover:text-white"
                        aria-label={`删除候选标签 ${t}`}
                        title="删除这个标签"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))
              )}
            </div>

            {/* 新建标签 */}
            <div className="flex items-center gap-3 pt-4 border-t-4 border-[var(--color-accent)]">
              <input
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addTag(newTag);
                  }
                }}
                placeholder="新建标签，回车添加"
                maxLength={20}
                className="flex-1 border-0 border-b-4 border-[var(--color-ink)] bg-[color:var(--color-line)]/20 px-4 py-2 text-base outline-none focus:bg-[var(--color-accent)]/40"
              />
              <button
                type="button"
                onClick={() => addTag(newTag)}
                disabled={!newTag.trim()}
                className="px-5 py-2 rounded-full bg-[var(--color-accent)] text-[var(--color-onyx)] text-base font-black disabled:opacity-40"
              >
                新建
              </button>
            </div>
          </div>
        )}
        <ConfirmDialog
          open={pendingDeleteTag !== null}
          title={`删除标签 #${pendingDeleteTag ?? ""}`}
          description={(() => {
            const used = pendingDeleteTag ? tagArticles[pendingDeleteTag] ?? [] : [];
            const base = used.length
              ? `有 ${used.length} 篇文章使用了该标签：${used.slice(0, 5).map((t) => `《${t}》`).join("")}${used.length > 5 ? " 等" : ""}。删除后这些文章将不再带有此标签，“按标签查看文章”中对应的标签也会一并消失。`
              : "该标签下没有文章，删除后将不再出现在候选列表中。";
            return tagDeleteError ? `${base}\n${tagDeleteError}` : base;
          })()}
          confirmText="确定删除"
          onConfirm={confirmDeleteTag}
          onCancel={() => setPendingDeleteTag(null)}
        />
      </div>

      {coverImage && !isPreview && (
        <div className="flex items-center gap-4 border-b-4 border-[var(--color-ink)] bg-[var(--color-accent)] px-4 py-3 text-[var(--color-onyx)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={coverImage} alt="" className="h-14 w-24 object-cover" />
          <span className="flex-1 text-base font-black">已设置封面</span>
          <button
            type="button"
            onClick={() => setCoverImage("")}
            className="rounded-full bg-[var(--color-onyx)] px-4 py-1 text-base font-black text-[var(--color-accent)]"
          >
            移除封面
          </button>
        </div>
      )}

      {/* 工具栏 */}
      {!isPreview && (
        <div className="writing-tools flex flex-wrap items-center gap-1 px-4 py-3 bg-onyx text-mist">
          <TypographyToolbar apply={execCommand} />
          {/* 基础格式 */}
          {FORMAT_BUTTONS.map((btn) => (
            <ToolbarBtn key={btn.action} btn={btn} onClick={() => execCommand(btn.action)} />
          ))}

          <Divider />

          {/* 标题 */}
          {HEADING_BUTTONS.map((btn) => (
            <ToolbarBtn key={btn.action} btn={btn} onClick={() => execCommand(btn.action)} />
          ))}

          <Divider />

          {/* 块级元素 */}
          {BLOCK_BUTTONS.map((btn) => (
            <ToolbarBtn key={btn.action} btn={btn} onClick={() => execCommand(btn.action)} />
          ))}

          <ToolbarBtn
            btn={{ icon: LinkIcon, label: "链接", action: "createLink" }}
            onClick={() => { saveSelection(); setLinkError(""); setAddingLink(true); }}
          />

          <Divider />

          {/* 媒体插入 */}
          <ToolbarBtn
            btn={{ icon: ImageIcon, label: "插入图片", action: "image" }}
            onClick={handleInsertImage}
          />
          <ToolbarBtn
            btn={{ icon: Video, label: "插入视频", action: "video" }}
            onClick={handleInsertVideo}
          />
          <ToolbarBtn
            btn={{ icon: Images, label: "媒体库选图 / 图集 / 封面", action: "library" }}
            onClick={() => setPickerMode("images")}
          />
          <ToolbarBtn
            btn={{ icon: Music, label: "插入歌曲", action: "music" }}
            onClick={() => setPickerMode("music")}
          />

          <Divider />

          {/* 语音输入 */}
          {voiceSupported && (
            <button
              onClick={toggleVoiceRecording}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-bold transition-colors",
                isVoiceRecording
                  ? "bg-[var(--color-primary)] text-primary-contrast animate-pulse"
                  : "hover:bg-mist/15"
              )}
              title={isVoiceRecording ? "停止语音输入" : "开始语音输入"}
            >
              {isVoiceRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span className="hidden sm:inline text-sm">
                {isVoiceRecording ? "录音中..." : "语音输入"}
              </span>
            </button>
          )}

          <Divider />

          {/* 撤销/重做 */}
          <ToolbarBtn btn={{ icon: Undo, label: "撤销", action: "undo" }} onClick={() => execCommand("undo")} />
          <ToolbarBtn btn={{ icon: Redo, label: "重做", action: "redo" }} onClick={() => execCommand("redo")} />

          {/* 右侧操作区 */}
          <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2 max-sm:[&>button]:px-3">
            {/* 自动保存状态 / 手动保存反馈 */}
            {draftFlash ? (
              <span role="status" className={(draftFlash==="草稿已保存" ? "save-feedback " : "") + "text-sm font-bold text-[var(--color-accent)]"}>{draftFlash}</span>
            ) : draftKey && draftSavedAt ? (
              <span className="text-sm text-mist/60">
                草稿 {new Date(draftSavedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}
              </span>
            ) : null}

            {/* 手动保存草稿按钮：仅 draftKey 存在时启用（新建文章与编辑都有） */}
            {draftKey && (
              <button
                onClick={handleManualSaveDraft}
                disabled={isSavingDraft}
                className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-mist/15 text-sm font-black hover:bg-mist/25 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                aria-keyshortcuts="Control+S Meta+S" title="保存草稿 (Ctrl / ⌘ + S)"
              >
                {isSavingDraft ? <LoaderCircle className="size-4 motion-safe:animate-spin" /> : <FileEdit className="size-4" />}
                <span className="hidden sm:inline">
                  {isSavingDraft ? "保存中..." : "保存为草稿"}
                </span>
              </button>
            )}

            {draftKey && !/^new(?:-|$)/.test(draftKey) && <button
              className="px-3 py-2 text-sm font-black hover:text-accent"
              disabled={isSaving || isSavingDraft} onClick={copyToDraft}>另存为新稿</button>}
            {/* AI 助手按钮 */}
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setIsAIOpen((v) => !v)}
              aria-label="AI 助手"
              aria-expanded={isAIOpen}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--color-accent)] text-[var(--color-onyx)] text-sm font-black transition-colors"
            >
              <Wand2 className="w-4 h-4" />
              <span className="hidden sm:inline">AI 助手</span>
            </button>

            {/* 预览切换 */}
            <button
              onClick={() => setIsPreview(true)}
              aria-label="预览"
              className="flex items-center gap-1.5 px-4 py-2 rounded-full hover:bg-mist/15 text-sm font-black"
            >
              <Eye className="w-4 h-4" />
              <span className="hidden sm:inline">预览</span>
            </button>

            {/* 发布按钮：标题为空或提交中时禁用（悬停提示原因） */}
            <button
              onClick={openPublishDialog}
              disabled={isSaving || uploadingImages || !title.trim()}
              title={!title.trim() ? "请先输入文章标题" : undefined}
              className="flex items-center gap-1.5 whitespace-nowrap px-6 py-2 rounded-full bg-[var(--color-primary)] text-primary-contrast text-sm font-black disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>{publishOptions ? (isSaving ? "发布中…" : "发布") : (isSaving ? "提交中…" : "提交修改")}</span>
            </button>
          </div>
        </div>
      )}

      {/* AI 助手面板 */}
      {isAIOpen && !isPreview && (
        <AIAssistantPanel
          onAction={handleAIAction}
          onGenerate={handleAIGenerate}
          getSelectedText={() =>
            // 优先用保存的选区：点击"AI 助手"按钮后实时选区通常已丢失
            savedRangeRef.current?.toString() || window.getSelection()?.toString() || ""
          }
        />
      )}

      {/* 编辑器主区域：预览时仅隐藏编辑 DOM，避免返回后未保存内容被初始值覆盖 */}
      {isPreview && (
        <div className="relative">
          <div
            className="article-content mx-auto px-6 pt-16 pb-6"
            ref={previewRef}
          />
          <button
            onClick={() => setIsPreview(false)}
            className="absolute top-3 right-3 flex items-center gap-1.5 px-5 py-2 rounded-full bg-[var(--color-accent)] text-[var(--color-onyx)] text-sm font-black transition-colors"
          >
            继续编辑
          </button>
        </div>
      )}
      <div
        onDragOver={event => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          setDraggingImages(true);
        }}
        onDragLeave={() => setDraggingImages(false)}
        onDrop={event => {
          setDraggingImages(false);
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          const {clientX: x, clientY: y} = event;
          const caret = document.caretPositionFromPoint?.(x, y);
          const range = caret ? document.createRange() : document.caretRangeFromPoint?.(x, y);
          if (caret && range) {
            range.setStart(caret.offsetNode, caret.offset);
            range.collapse(true);
          }
          void insertImages(Array.from(event.dataTransfer.files), range);
        }}
        onPaste={event => {
          const images = Array.from(event.clipboardData.files).filter(file => file.type.startsWith("image/"));
          if (!images.length) return;
          event.preventDefault();
          saveSelection();
          void insertImages(images);
        }}
        ref={editorRef}
        contentEditable={!isSaving && !isRestoringDraft && !restoreError}
        suppressContentEditableWarning
        onMouseUp={saveSelection}
        onKeyUp={saveSelection}
        onBlur={saveSelection}
        onSelect={saveSelection}
        onClick={handleEditorClick}
        onInput={() => { saveSelection(); setContentTick((t) => t + 1); }}
        onScroll={() => setActiveMedia(null)}
        className={cn(
          draggingImages && "ring-2 ring-inset ring-primary bg-accent/10",
          "prose-like min-h-[480px] max-h-[640px] overflow-y-auto px-1 py-8 text-[17px] leading-[1.85] focus:outline-none text-[color:var(--color-ink)]",
          isPreview && "hidden"
        )}
        dangerouslySetInnerHTML={{ __html: initialContent }}
        data-placeholder="开始写点什么...（使用工具栏格式化，或点击麦克风语音输入）"
      />

      {uploadingImages && <p role="status">正在上传图片…</p>}
      {imageError && <p className="break-all text-danger" role="alert">{imageError}</p>}
      {/* CSS for contentEditable placeholder */}
      <style>{`
        [contenteditable]:empty:before {
          content: attr(data-placeholder);
          color: var(--color-ink-soft);
          opacity: 0.8;
          pointer-events: none;
        }
        [contenteditable] h1 { font-size: 1.875rem; font-weight: bold; margin: 1rem 0 0.5rem; }
        [contenteditable] h2 { display: flow-root; font-size: 1.5rem; font-weight: bold; margin: 1rem 0 0.5rem; border-bottom: 1px solid; padding-bottom: 0.25rem; }
        [contenteditable] blockquote { border-left: 4px solid var(--color-primary); padding-left: 1rem; margin: 0.5rem 0; color: var(--color-ink-soft); font-style: italic; }
        [contenteditable] pre { background: #111827; color: #f3f4f6; padding: 1rem; border-radius: 0.5rem; overflow-x: auto; margin: 0.5rem 0; font-size: 0.875rem; }
        [contenteditable] ul { list-style: disc; padding-left: 1.5rem; }
        [contenteditable] ol { list-style: decimal; padding-left: 1.5rem; }
        [contenteditable] a { color: var(--color-primary); text-decoration: underline; }
        [contenteditable] p { margin: 0.5rem 0; }
        [contenteditable] img { max-width: 100%; border-radius: 0.5rem; margin: 1rem 0; cursor: pointer; }
        [contenteditable] video { max-width: 100%; border-radius: 0.5rem; margin: 1rem 0; cursor: pointer; }
      `}</style>

      {/* 媒体浮动工具条：点选图片/视频后浮现 */}
      {activeMedia && !isPreview && (
        <div
          className="fixed z-50 flex w-96 max-w-[calc(100vw-16px)] flex-wrap items-center justify-center gap-1 p-2 rounded-xl bg-[var(--color-onyx)] text-white shadow-lg"
          style={{ top: activeMedia.top, left: activeMedia.left }}
          onMouseDown={(e) => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); }}
        >
          {activeMedia.type === "image" && (
            <>
              {/* 文字环绕方式 */}
              <div className="flex w-full justify-center gap-1">
                {([[AlignLeft, "left", "图左文右"], [AlignCenter, "block", "独占一行"], [AlignRight, "right", "图右文左"]] as const).map(([Icon, mode, label]) => (
                  <button key={mode} type="button"
                    aria-pressed={(activeMedia.wrap || "none") === (mode === "block" ? "none" : mode)}
                    className="flex items-center gap-1 rounded-full px-2 py-1 text-xs hover:bg-white/20 aria-pressed:bg-accent aria-pressed:text-onyx"
                    onClick={() => setImageWrap(mode)}>
                    <Icon size={14} />{label}
                  </button>
                ))}
              </div>
            </>
          )}

          <label className="flex w-full gap-3 items-center px-2 text-xs tabular-nums">
            宽度
            <input type="range" min="10" max="100" aria-label="媒体宽度百分比"
              value={activeMedia.width.endsWith("%") ? parseFloat(activeMedia.width) : 100}
              className="min-w-0 flex-1 accent-accent"
              onChange={e => setMediaWidth(e.target.valueAsNumber)} />
            {activeMedia.width || "自动"}
          </label>
          {[25, 50, 75, 100].map((pct) => (
            <button
              key={pct}
              onClick={() => setMediaWidth(pct)}
              className="px-1.5 py-1 rounded text-xs hover:bg-white/20"
              title={`宽度 ${pct}%`}
            >
              {pct}%
            </button>
          ))}

          <span className="w-px h-4 bg-white/30 mx-0.5" />

          {activeMedia.type === "image" ? (
            <button
              className="flex items-center gap-1 px-1.5 py-1 rounded text-xs hover:bg-white/20"
              onClick={() => {
                setCropTarget((selectedMedia.current as HTMLImageElement).src);
                setActiveMedia(null);
              }}
            >
              <Crop className="w-3.5 h-3.5" /> 裁剪
            </button>
          ) : (
            <>
              <button
                className="flex items-center gap-1 px-1.5 py-1 rounded text-xs hover:bg-white/20"
                onClick={() => {
                  setVideoTool({ mode: "trim", el: selectedMedia.current as HTMLVideoElement });
                  setActiveMedia(null);
                }}
              >
                <Scissors className="w-3.5 h-3.5" /> 剪辑
              </button>
              <button
                className="flex items-center gap-1 px-1.5 py-1 rounded text-xs hover:bg-white/20"
                onClick={() => {
                  setVideoTool({ mode: "chapters", el: selectedMedia.current as HTMLVideoElement });
                  setActiveMedia(null);
                }}
              >
                <ListVideo className="w-3.5 h-3.5" /> 章节
              </button>
            </>
          )}
        </div>
      )}

      {/* 图片裁剪弹窗 */}
      {cropTarget && (
        <ImageCropModal
          src={cropTarget}
          onClose={() => setCropTarget(null)}
          onApply={(dataUrl) => {
            if (selectedMedia.current instanceof HTMLImageElement) selectedMedia.current.src = dataUrl;
            setCropTarget(null);
            setContentTick((t) => t + 1);
          }}
        />
      )}

      {/* 媒体库选图 / 歌曲弹窗 */}
      {pickerMode && (
        <MediaPickerModal
          mode={pickerMode}
          onClose={() => setPickerMode(null)}
          onInsertHtml={(html) => {
            execCommand("insertHTML", html);
            setPickerMode(null);
            setContentTick((t) => t + 1);
          }}
          onSetCover={(url) => {
            setCoverImage(url);
            setPickerMode(null);
          }}
        />
      )}

      {/* 插入视频弹窗 */}
      {isVideoInsertOpen && (
        <VideoInsertModal
          onClose={() => setIsVideoInsertOpen(false)}
          onInsert={(html) => {
            execCommand("insertHTML", html);
            setIsVideoInsertOpen(false);
            setContentTick((t) => t + 1);
          }}
        />
      )}

      {/* 视频剪辑弹窗 */}
      {videoTool?.mode === "trim" && (
        <VideoTrimModal
          src={getVideoSrc(videoTool.el)}
          duration={videoTool.el.duration || 0}
          start={getVideoTrim(videoTool.el).start}
          end={getVideoTrim(videoTool.el).end}
          onClose={() => setVideoTool(null)}
          onApply={(start, end) => {
            // 用 URL 片段实现"剪辑"：浏览器只播放该区间
            setVideoSrc(videoTool.el, `${getVideoSrc(videoTool.el)}#t=${start},${end}`);
            setVideoTool(null);
            setContentTick((t) => t + 1);
          }}
        />
      )}

      {/* 视频章节弹窗 */}
      {videoTool?.mode === "chapters" && (
        <VideoChaptersModal
          src={getVideoSrc(videoTool.el)}
          chapters={getVideoChapters(videoTool.el)}
          onClose={() => setVideoTool(null)}
          onApply={(chs) => {
            // 章节存在 data-chapters 属性里，文章页由 MediaEnhancer 渲染成可点击的章节条
            videoTool.el.setAttribute("data-chapters", JSON.stringify(chs));
            setVideoTool(null);
            setContentTick((t) => t + 1);
          }}
        />
      )}
      </fieldset>
      <DialogSheet open={addingLink} title="插入链接" icon={<LinkIcon aria-hidden="true" size={22}/>}
        onCancel={() => setAddingLink(false)}>
        <form onSubmit={event => {
          event.preventDefault();
          const href = String(new FormData(event.currentTarget).get("href") ?? "").trim();
          if (!isSafeLinkUrl(href)) {
            setLinkError("请使用网页、FTP、邮件、电话或站内相对地址。");
            return;
          }
          setAddingLink(false);
          // 弹窗关闭、编辑区恢复焦点后再应用保存的选区。
          requestAnimationFrame(() => execCommand("createLink", href));
        }}>
          <label className="mt-4 grid gap-2 font-bold">链接地址
            <input name="href" className="ui-field" placeholder="https://…" required
              onInput={() => setLinkError("")} aria-invalid={!!linkError} />
          </label>
          {linkError && <p role="alert">{linkError}</p>}
          <div className="studio-actions justify-end">
            <button type="button" className="studio-action" onClick={() => setAddingLink(false)}>取消</button>
            <button type="submit" className="studio-action studio-action-primary">插入链接</button>
          </div>
        </form>
      </DialogSheet>
      {copyError && <p className="text-danger" role="alert">{copyError}</p>}

    </div>
  );
}

/**
 * 工具栏按钮子组件
 */
function ToolbarBtn({
  btn,
  onClick,
}: {
  btn: ToolbarButton;
  onClick: () => void;
}) {
  const Icon = btn.icon;
  return (
    <button
      type="button"
      onMouseDown={e => e.preventDefault()}
      aria-label={btn.label}
      onClick={onClick}
      title={`${btn.label}${btn.shortcut ? ` (${btn.shortcut})` : ""}`}
      className="flex items-center justify-center w-9 h-9 rounded-full hover:bg-mist/15 transition-colors"
    >
      <Icon className="w-4 h-4" />
    </button>
  );
}

/**
 * 分隔线子组件
 */
function Divider() {
  return <div className="w-px h-5 bg-mist/25 mx-1.5" />;
}

/** 读取图片并压缩为 JPEG/PNG data URL，控制文章体积 */
function readImageCompressed(file: File, maxSide = 1600): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("图片读取失败"));
    reader.onload = () => {
      const src = reader.result as string;
      const img = new window.Image();
      img.onerror = () => reject(new Error("图片格式不支持"));
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        if (scale === 1 && file.size < 600 * 1024 && /^image\/(jpeg|png|gif|webp)$/.test(file.type)) return resolve(src);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(src);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export interface GenerateRequest {
  outline: string;
  style: string;
  length: string;
  images: { src: string; caption: string }[];
}

const GEN_STYLES = [
  { key: "casual", label: "轻松随笔" },
  { key: "tech", label: "技术文章" },
  { key: "essay", label: "深度长文" },
  { key: "travel", label: "游记生活" },
];
const GEN_LENGTHS = [
  { key: "short", label: "短 · 500字" },
  { key: "medium", label: "中 · 1000字" },
  { key: "long", label: "长 · 2000字" },
];

/**
 * AI 助手面板：一键成文 / 处理选中文字 两个标签
 */
function AIAssistantPanel({
  onAction,
  onGenerate,
  getSelectedText,
}: {
  onAction: (action: string, text: string) => Promise<{ result: string; model?: string }>;
  onGenerate: (req: GenerateRequest) => Promise<{ model?: string }>;
  getSelectedText: () => string;
}) {
  const [tab, setTab] = useState<"generate" | "selection">("generate");

  const tabClass = (active: boolean) =>
    `px-5 py-2 rounded-full text-base font-black transition-colors ${
      active
        ? "bg-[var(--color-accent)] text-[var(--color-onyx)]"
        : "text-mist/70 hover:text-mist"
    }`;

  return (
    <div className="bg-[var(--color-onyx)] text-mist p-5 sm:p-6 border-t-4 border-[var(--color-accent)]">
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <h3 className="font-display text-3xl font-black mr-3">AI 写作助手</h3>
        <button
          type="button"
          className={tabClass(tab === "generate")}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setTab("generate")}
        >
          一键成文
        </button>
        <button
          type="button"
          className={tabClass(tab === "selection")}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setTab("selection")}
        >
          处理选中文字
        </button>
      </div>
      {tab === "generate" ? (
        <AIGeneratePanel onGenerate={onGenerate} />
      ) : (
        <AISelectionTools onAction={onAction} getSelectedText={getSelectedText} />
      )}
    </div>
  );
}

/**
 * 一键成文：根据大纲和配图生成标题、标签和正文
 */
function AIGeneratePanel({
  onGenerate,
}: {
  onGenerate: (req: GenerateRequest) => Promise<{ model?: string }>;
}) {
  const [outline, setOutline] = useState("");
  const [style, setStyle] = useState("casual");
  const [length, setLength] = useState("medium");
  const [images, setImages] = useState<{ src: string; caption: string }[]>([]);
  const [reading, setReading] = useState(false);
  const [describing, setDescribing] = useState(false);
  const [loading, setLoading] = useState(false);
  const busy = loading || reading || describing;
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const addImages = async (files: FileList | null) => {
    if (!files?.length || busy) return;
    setReading(true);
    setStatus(null);
    const room = 12 - images.length;
    try {
      const added = await Promise.all(
        Array.from(files)
          .filter((f) => f.type.startsWith("image/"))
          .slice(0, room)
          .map(async (f) => ({ src: await readImageCompressed(f), caption: "" }))
      );
      setImages((prev) => [...prev, ...added]);
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : "图片读取失败" });
    } finally {
      setReading(false);
    }
  };

  const describeImages = async () => {
    const pending = images.filter(img => !img.caption.trim());
    if (!pending.length || busy) return;
    setDescribing(true);
    setStatus(null);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "describe", images: pending }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.captions?.length !== pending.length) {
        throw new Error(data?.error || "未能识别图片，请重试");
      }
      const captions: string[] = data.captions;
      setImages(prev => prev.map(img => {
        const index = pending.indexOf(img);
        return index < 0 ? img : { ...img, caption: captions[index] };
      }));
      setStatus({ ok: true, text: `已补充 ${pending.length} 条图注，可直接修改。` });
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : "图片识别失败" });
    } finally {
      setDescribing(false);
    }
  };

  const submit = async () => {
    if (busy) return;
    if (!outline.trim() && !images.length) {
      setStatus({ ok: false, text: "请先添加图片或填写大纲" });
      return;
    }
    setLoading(true);
    setStatus(null);
    try {
      const { model } = await onGenerate({ outline, style, length, images });
      setStatus({
        ok: true,
        text: `已生成并插入编辑器，请检查后再发布${model ? `（模型：${model}）` : ""}`,
      });
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : "生成失败，请重试" });
    } finally {
      setLoading(false);
    }
  };

  const chip = (active: boolean) =>
    `px-4 py-2 rounded-full text-sm font-black transition-colors ${
      active
        ? "bg-[var(--color-accent)] text-[var(--color-onyx)]"
        : "bg-mist/10 text-mist hover:bg-mist/20"
    }`;

  return (
    <div className="space-y-5">
      <div>
        <label htmlFor="ai-outline" className="block text-sm font-black mb-2 text-[var(--color-accent)]">
          大纲 / 要点（有配图时可留空）
        </label>
        <textarea
          id="ai-outline"
          value={outline}
          onChange={(e) => setOutline(e.target.value)}
          rows={5}
          maxLength={6000}
          placeholder={"例如：\n- 周末去了海边，天气很好\n- 在渔村吃了现捞的海鲜\n- 傍晚看日落，感觉压力被清空"}
          className="w-full bg-mist/10 border-0 border-b-4 border-[var(--color-accent)] px-4 py-3 text-lg text-mist placeholder:text-mist/40 outline-none focus:bg-mist/15 resize-y"
        />
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <span className="text-sm font-black text-[var(--color-accent)]">
            配图（{images.length}/12）
          </span>
          {images.length > 0 && (
            <button type="button" onClick={describeImages}
              disabled={busy || images.every(img => img.caption.trim())}
              className="rounded-full bg-mist/10 px-4 py-2 text-sm font-black hover:bg-mist/20 disabled:opacity-50">
              {describing ? "识别中…" : "识别图片"}
            </button>
          )}
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy || images.length >= 12}
            className="px-4 py-2 rounded-full bg-mist/10 text-sm font-black hover:bg-mist/20 disabled:opacity-40"
          >
            {reading ? "读取中…" : "+ 添加图片"}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              void addImages(e.target.files);
              e.target.value = "";
            }}
          />
        </div>
        <p className="mb-3 text-sm text-mist/70">
          「识别图片」只补全空白图注。也可直接看图成文。识别或生成时，相关配图将发送给 DeepSeek。
        </p>
        {images.length > 0 && (
          <ul className="grid gap-3 sm:grid-cols-2">
            {images.map((img, i) => (
              <li key={i} className="flex gap-3 bg-mist/10 p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.src} alt={`图${i + 1}`} className="w-20 h-20 object-cover shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between text-xs font-black text-[var(--color-accent)]">
                    <span>图{i + 1}</span>
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((_, j) => j !== i))}
                      className="text-mist/70 hover:text-[var(--color-primary)]"
                      aria-label={`移除图${i + 1}`}
                      disabled={busy}
                    >
                      移除
                    </button>
                  </div>
                  <textarea
                    aria-label={`图${i + 1}说明`}
                    rows={2}
                    disabled={busy}
                    value={img.caption}
                    maxLength={200}
                    onChange={(e) =>
                      setImages((prev) =>
                        prev.map((p, j) => (j === i ? { ...p, caption: e.target.value } : p))
                      )
                    }
                    placeholder="可手写说明或让 AI 识别"
                    className="mt-1 w-full bg-transparent border-b-2 border-mist/40 py-1 text-sm text-mist placeholder:text-mist/40 outline-none focus:border-[var(--color-accent)]"
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <span className="block text-sm font-black mb-2 text-[var(--color-accent)]">风格</span>
          <div className="flex flex-wrap gap-2">
            {GEN_STYLES.map((s) => (
              <button key={s.key} type="button" className={chip(style === s.key)} onClick={() => setStyle(s.key)}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="block text-sm font-black mb-2 text-[var(--color-accent)]">篇幅</span>
          <div className="flex flex-wrap gap-2">
            {GEN_LENGTHS.map((s) => (
              <button key={s.key} type="button" className={chip(length === s.key)} onClick={() => setLength(s.key)}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={submit}
          disabled={busy}
          className="px-8 py-3 rounded-full bg-[var(--color-accent)] text-[var(--color-onyx)] text-lg font-black disabled:opacity-50"
        >
          {loading ? "AI 写作中…" : "生成整篇文章"}
        </button>
        {status && (
          <span
            role="status"
            className={`text-base font-bold ${status.ok ? "text-[var(--color-accent)]" : "text-[#ff8a73]"}`}
          >
            {status.text}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * 处理选中文字：润色 / 扩写 / 翻译
 */
function AISelectionTools({
  onAction,
  getSelectedText,
}: {
  onAction: (action: string, text: string) => Promise<{ result: string; model?: string }>;
  getSelectedText: () => string;
}) {
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const actions = [
    { key: "polish", label: "润色" },
    { key: "expand", label: "扩写" },
    { key: "translate", label: "翻译" },
  ];

  const run = async (key: string) => {
    const selected = getSelectedText();
    if (!selected) {
      setStatus({ ok: false, text: "请先在编辑器中选中要处理的文字" });
      return;
    }
    setLoading(true);
    setStatus(null);
    try {
      const { model } = await onAction(key, selected);
      setStatus({ ok: true, text: `已完成，结果已插入编辑器${model ? `（模型：${model}）` : ""}` });
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : "处理失败，请重试" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <p className="mb-4 text-base text-mist/70">先在正文里选中一段文字，再选择操作。</p>
      <div className="flex flex-wrap gap-3">
        {actions.map((action) => (
          <button
            key={action.key}
            // mousedown 阻止默认行为，避免点击按钮时清空编辑器中的文字选区
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => run(action.key)}
            disabled={loading}
            className="px-8 py-3 rounded-full bg-[var(--color-accent)] text-[var(--color-onyx)] text-lg font-black disabled:opacity-50"
          >
            {action.label}
          </button>
        ))}
      </div>
      {loading && <p className="mt-4 text-base font-bold text-[var(--color-accent)]">AI 正在思考…</p>}
      {!loading && status && (
        <p className={`mt-4 text-base font-bold ${status.ok ? "text-[var(--color-accent)]" : "text-[#ff8a73]"}`}>
          {status.text}
        </p>
      )}
    </div>
  );
}
