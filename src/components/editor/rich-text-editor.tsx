/**
 * 富文本编辑器组件
 * 实现功能：
 * - 基本格式化：粗体、斜体、标题、列表、引用、代码块、链接
 * - 图片插入 + 尺寸调整
 * - 视频插入
 * - 语音输入（Web Speech API）
 * - AI 助手（润色/扩写/翻译）
 *
 * 使用 contentEditable 实现轻量级富文本编辑
 */
"use client";

import { useRef, useState, useEffect, useCallback } from "react";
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
} from "lucide-react";
import { cn, escapeHtmlAttribute, isSafeLinkUrl } from "@/lib/utils";
import { loadDraft, saveDraft, clearDraft, beaconDraft } from "@/lib/draft";
import { ImageCropModal } from "@/components/editor/image-crop-modal";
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
  /** 初始 HTML 内容 */
  initialContent?: string;
  /** 标题 */
  initialTitle?: string;
  /** 初始标签 */
  initialTags?: string[];
  /** 保存回调；返回 false 表示保存失败（草稿会保留） */
  onSave?: (title: string, content: string, tags: string[]) => Promise<boolean> | boolean;
  /**
   * 草稿键（一般用文章 slug，新建文章用 "new"）
   * 传入后开启自动保存：编辑内容 5 秒防抖写入服务端草稿箱，
   * 草稿需在草稿箱中手动打开才会载入编辑器
   */
  draftKey?: string;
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

/**
 * 富文本编辑器组件
 */
export function RichTextEditor({
  initialContent = "",
  initialTitle = "",
  initialTags = [],
  onSave,
  draftKey,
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
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };
  const [title, setTitle] = useState(initialTitle);
  /** 已选标签（最多 6 个）：通过下拉选择已有标签或新建 */
  const [tags, setTags] = useState<string[]>(initialTags.slice(0, 6));
  /** 标签下拉面板开关 */
  const [isTagOpen, setIsTagOpen] = useState(false);
  /** 新建标签输入值 */
  const [newTag, setNewTag] = useState("");
  /** 可选标签（从现有文章中汇总） */
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  /** 标签区域容器：用于点击外部关闭下拉 */
  const tagBoxRef = useRef<HTMLDivElement>(null);
  const [isVoiceRecording, setIsVoiceRecording] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  /** 预览状态：支持受控（父组件接管）/ 非受控（内部自管理）两种模式 */
  const [internalPreview, setInternalPreview] = useState(false);
  const isPreview = controlledPreview ?? internalPreview;
  const setIsPreview = (v: boolean) => {
    setInternalPreview(v);
    onPreviewChange?.(v);
  };
  const [isAIOpen, setIsAIOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  /* ---------- 自动保存草稿（服务端草稿箱） ---------- */
  /** 内容版本号：编辑器是非受控组件，用 onInput 递增它来触发防抖保存 */
  const [contentTick, setContentTick] = useState(0);
  /** 最近一次草稿保存时间（用于工具栏提示） */
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  /** 最近一次正式保存/初始载入的快照：内容与之一致时不写草稿，
   *  避免"打开文章未修改"或"保存后 draftKey 切换"产生多余草稿 */
  const lastSavedRef = useRef({ title: initialTitle, content: initialContent });

  /**
   * 读取编辑器净化后的 HTML
   * 移除第三方工具（浏览器扩展/自动化测试）注入的 data-trae-ref 等属性，
   * 避免脏数据进入草稿和正式保存
   */
  const getCleanHtml = useCallback((): string => {
    if (!editorRef.current) return "";
    const clone = editorRef.current.cloneNode(true) as HTMLElement;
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

  // 汇总现有文章的标签，作为下拉可选项
  useEffect(() => {
    let cancelled = false;
    fetch("/api/articles", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        const set = new Set<string>();
        for (const a of data?.articles ?? []) {
          for (const t of a.tags ?? []) set.add(t);
        }
        setAvailableTags(Array.from(set));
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
  const saveDraftNow = useCallback(async () => {
    if (!draftKey || !editorRef.current) return false;
    // 空标题 + 空正文不写草稿，避免产生垃圾数据
    const html = getCleanHtml();
    if (!title.trim() && !html.replace(/<[^>]*>/g, "").trim()) return false;
    // 与最近一次正式保存（或初始内容）一致：无需写草稿
    const saved = lastSavedRef.current;
    if (saved.title === title && saved.content === html) return false;

    await saveDraft(draftKey, title, html, tags);
    setDraftSavedAt(Date.now());
    return true;
  }, [draftKey, title, tags, getCleanHtml]);

  /**
   * 手动立即保存草稿（工具栏按钮触发）
   * 不走防抖，直接写；标题或正文都空才拒绝
   */
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [draftFlash, setDraftFlash] = useState<string | null>(null);
  const handleManualSaveDraft = async () => {
    if (isSavingDraft) return;
    if (!draftKey) return; // 没传 draftKey 说明是组件外部没启用草稿
    const html = getCleanHtml();
    if (!title.trim() && !html.replace(/<[^>]*>/g, "").trim()) {
      setDraftFlash("标题和正文都为空");
      setTimeout(() => setDraftFlash(null), 1600);
      return;
    }
    setIsSavingDraft(true);
    try {
      const ok = await saveDraftNow();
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
      if (cancelled || !draft || !editorRef.current) return;
      // 草稿与已保存内容一致则不打扰
      const saved = lastSavedRef.current;
      if (draft.title === saved.title && draft.content === saved.content) return;
      if (draft.title) setTitle(draft.title);
      if (draft.tags?.length) setTags(draft.tags.slice(0, 6));
      if (draft.content) editorRef.current.innerHTML = draft.content;
      // 恢复快照同步为草稿内容：防抖比对以草稿为基准，避免重复回写
      lastSavedRef.current = { title: draft.title, content: draft.content };
      setDraftSavedAt(draft.savedAt);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey, restoreDraft]);

  // 挂载后以浏览器规范化后的 innerHTML 初始化"已保存快照"
  // （dangerouslySetInnerHTML 的原始字符串与 innerHTML 读回结果有细微差异，
  //   直接用原始字符串比对会导致"未修改也写草稿"）
  useEffect(() => {
    if (editorRef.current) {
      lastSavedRef.current = {
        title: initialTitle,
        content: getCleanHtml(),
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 标题/标签或内容变化后 5 秒防抖保存
  useEffect(() => {
    if (!draftKey) return;
    const timer = setTimeout(saveDraftNow, 5000);
    return () => clearTimeout(timer);
  }, [title, tags, contentTick, draftKey, saveDraftNow]);

  // 页面关闭/刷新前用 sendBeacon 兜底保存一次
  useEffect(() => {
    if (!draftKey) return;
    const handler = () => {
      if (!editorRef.current) return;
      const html = getCleanHtml();
      // 空内容不写草稿
      if (!title.trim() && !html.replace(/<[^>]*>/g, "").trim()) return;
      // 与已保存快照一致时不写草稿
      const saved = lastSavedRef.current;
      if (saved.title === title && saved.content === html) return;
      beaconDraft(draftKey, title, html, tags);
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [draftKey, title, tags, getCleanHtml]);

  // 客户端路由切换文章不会触发 beforeunload，卸载时兜底保存一次草稿
  const unmountDraftRef = useRef({ draftKey, title, tags });
  unmountDraftRef.current = { draftKey, title, tags };

  useEffect(() => {
    return () => {
      const { draftKey, title, tags } = unmountDraftRef.current;
      if (!draftKey || !editorRef.current) return;
      const html = getCleanHtml();
      if (!title.trim() && !html.replace(/<[^>]*>/g, "").trim()) return;
      const saved = lastSavedRef.current;
      if (saved.title === title && saved.content === html) return;
      beaconDraft(draftKey, title, html, tags);
    };
    // 仅在卸载时执行，数据通过 ref 读取最新值
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- 媒体编辑状态 ---------- */
  /** 当前点选中的媒体元素及其屏幕位置（用于浮动工具条） */
  const [activeMedia, setActiveMedia] = useState<{
    type: "image" | "video";
    el: HTMLElement;
    top: number;
    left: number;
  } | null>(null);
  /** 正在裁剪的图片元素 */
  const [cropTarget, setCropTarget] = useState<HTMLImageElement | null>(null);
  /** 视频工具弹窗：trim 剪辑 / chapters 章节 */
  const [videoTool, setVideoTool] = useState<{
    mode: "trim" | "chapters";
    el: HTMLVideoElement;
  } | null>(null);
  const [isVideoInsertOpen, setIsVideoInsertOpen] = useState(false);

  // 语音识别实例引用
  const recognitionRef = useRef<any>(null);

  // 检测语音 API 支持
  useEffect(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      setVoiceSupported(true);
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
      const recognition = recognitionRef.current;
      if (!recognition) return;
      recognition.onresult = null;
      recognition.onend = null;
      recognition.onerror = null;
      recognition.abort();
      recognitionRef.current = null;
    };
  }, []);

  /**
   * 在光标/选区位置插入文本
   * 优先用当前选区；选区丢失（如点击了面板按钮）时回退到保存的选区
   * 若有选中文字，deleteContents 会将其替换，实现"原地润色"
   */
  const insertTextAtCursor = (text: string) => {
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

    if (!range || !editorRef.current) return;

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
  };

  /**
   * 执行编辑命令
   */
  const execCommand = (action: string, value?: string) => {
    editorRef.current?.focus();

    switch (action) {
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
        const url = prompt("输入链接地址：");
        if (url && isSafeLinkUrl(url)) {
          document.execCommand("createLink", false, url);
        } else if (url) {
          alert("仅支持 HTTP、HTTPS、FTP、邮件、电话或相对链接。");
        }
        break;
      }
      default:
        document.execCommand(action, false, value);
    }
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
   * 插入图片
   * 支持本地文件上传（演示用 FileReader Base64 编码）
   */
  const handleInsertImage = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.multiple = true;

    input.onchange = async (e) => {
      const files = (e.target as HTMLInputElement).files;
      if (!files) return;

      for (const file of Array.from(files)) {
        // 使用 FileReader 读取为 Base64（演示用）
        // 生产环境应该上传到服务器/CDN 后获取 URL
        const reader = new FileReader();
        reader.onload = (event) => {
          const result = event.target?.result as string;
          if (result) {
            // 插入图片 HTML
            execCommand(
              "insertHTML",
              `<img src="${escapeHtmlAttribute(result)}" alt="${escapeHtmlAttribute(file.name)}" class="max-w-full rounded-lg my-4" />`
            );
          }
        };
        reader.readAsDataURL(file);
      }
    };

    input.click();
  };

  /**
   * 插入视频：打开插入弹窗（本地上传 / URL 两种方式）
   */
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
      setActiveMedia({
        type: tag === "IMG" ? "image" : "video",
        el: target,
        // 工具条浮在元素上方；太靠上则放到元素下方
        top: rect.top > 60 ? rect.top - 48 : rect.bottom + 8,
        left: Math.max(8, rect.left),
      });
    } else {
      setActiveMedia(null);
    }
  };

  /** 设置图片文字环绕方式：左环绕 / 块状居中 / 右环绕 */
  const setImageWrap = (mode: "left" | "block" | "right") => {
    const img = activeMedia?.el as HTMLImageElement | undefined;
    if (!img) return;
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
    setContentTick((t) => t + 1);
  };

  /** 设置媒体宽度百分比（缩放文章中的大小） */
  const setMediaWidth = (pct: number) => {
    if (!activeMedia) return;
    (activeMedia.el as HTMLElement).style.width = `${pct}%`;
    (activeMedia.el as HTMLElement).style.maxWidth = "100%";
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
  const handleSave = async () => {
    if (!title.trim() || !editorRef.current) return;

    setIsSaving(true);
    const content = getCleanHtml();

    const ok = (await onSave?.(title, content, tags)) ?? true;
    // 正式保存成功后清掉自动保存的草稿，并更新"已保存快照"
    if (ok) {
      lastSavedRef.current = { title, content };
      if (draftKey) {
        clearDraft(draftKey);
        setDraftSavedAt(null);
      }
    }
    setIsSaving(false);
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

    // 插入到编辑器
    editorRef.current?.focus();
    insertTextAtCursor(result);

    return { result, model: data.model };
  };

  return (
    <div className="ui-card overflow-hidden">
      {/* 标题输入 */}
      <input
        type="text"
        placeholder="输入文章标题..."
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="w-full px-5 py-4 text-xl font-serif font-bold bg-[color:var(--color-line)]/10 border-b border-[color:var(--color-line)] outline-none"
      />

      {/* 标签选择：从已有标签中选，或新建标签 */}
      <div
        ref={tagBoxRef}
        className="relative px-5 py-2.5 bg-[color:var(--color-line)]/10 border-b border-[color:var(--color-line)]"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[color:var(--color-ink-soft)]/50">标签</span>

          {/* 已选标签 */}
          {tags.map((t) => (
            <span
              key={t}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--color-accent)] text-[var(--color-onyx)] text-xs font-semibold"
            >
              #{t}
              <button
                type="button"
                onClick={() => removeTag(t)}
                className="hover:text-[var(--color-primary)]"
                aria-label={`移除标签 ${t}`}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}

          {/* 打开下拉：选择或新建 */}
          <button
            type="button"
            onClick={() => setIsTagOpen((v) => !v)}
            disabled={tags.length >= 6}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-dashed border-[color:var(--color-line)] text-xs text-[color:var(--color-ink-soft)] disabled:opacity-40"
          >
            <Plus className="w-3 h-3" />
            {tags.length >= 6 ? "已达上限" : "添加标签"}
          </button>
        </div>

        {/* 下拉面板 */}
        {isTagOpen && (
          <div className="absolute left-5 right-5 top-full z-30 mt-1 p-3 rounded-lg border border-[color:var(--color-line)] bg-[var(--color-paper)] shadow-lg">
            {/* 已有标签 */}
            <div className="flex flex-wrap gap-1.5 mb-3">
              {availableTags.filter((t) => !tags.includes(t)).length === 0 ? (
                <span className="text-xs text-[color:var(--color-ink-soft)]/50">没有更多可选标签</span>
              ) : (
                availableTags
                  .filter((t) => !tags.includes(t))
                  .map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => addTag(t)}
                      className="px-2 py-0.5 rounded border border-[color:var(--color-line)] text-xs hover:border-[var(--color-primary)] hover:text-[var(--color-primary)]"
                    >
                      #{t}
                    </button>
                  ))
              )}
            </div>

            {/* 新建标签 */}
            <div className="flex items-center gap-2 pt-2 border-t border-[color:var(--color-line)]">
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
                className="flex-1 px-2 py-1 rounded border border-[color:var(--color-line)] bg-transparent text-xs outline-none focus:border-[var(--color-primary)]"
              />
              <button
                type="button"
                onClick={() => addTag(newTag)}
                disabled={!newTag.trim()}
                className="px-2 py-1 rounded bg-[var(--color-accent)] text-[var(--color-onyx)] text-xs font-semibold disabled:opacity-40"
              >
                新建
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 工具栏 */}
      {!isPreview && (
        <div className="flex flex-wrap items-center gap-1 px-3 py-2 border-b border-[color:var(--color-line)] bg-[color:var(--color-line)]/10">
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
            onClick={() => execCommand("createLink")}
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

          <Divider />

          {/* 语音输入 */}
          {voiceSupported && (
            <button
              onClick={toggleVoiceRecording}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm transition-colors",
                isVoiceRecording
                  ? "bg-[var(--color-primary)] text-white animate-pulse"
                  : "hover:bg-[color:var(--color-line)]/40"
              )}
              title={isVoiceRecording ? "停止语音输入" : "开始语音输入"}
            >
              {isVoiceRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span className="hidden sm:inline text-xs">
                {isVoiceRecording ? "录音中..." : "语音输入"}
              </span>
            </button>
          )}

          <Divider />

          {/* 撤销/重做 */}
          <ToolbarBtn btn={{ icon: Undo, label: "撤销", action: "undo" }} onClick={() => execCommand("undo")} />
          <ToolbarBtn btn={{ icon: Redo, label: "重做", action: "redo" }} onClick={() => execCommand("redo")} />

          {/* 右侧操作区 */}
          <div className="ml-auto flex items-center gap-2">
            {/* 自动保存状态 / 手动保存反馈 */}
            {draftFlash ? (
              <span className="text-xs text-[var(--color-primary)]">{draftFlash}</span>
            ) : draftKey && draftSavedAt ? (
              <span className="text-xs text-[color:var(--color-ink-soft)]/50">
                草稿 {new Date(draftSavedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}
              </span>
            ) : null}

            {/* 手动保存草稿按钮：仅 draftKey 存在时启用（新建文章与编辑都有） */}
            {draftKey && (
              <button
                onClick={handleManualSaveDraft}
                disabled={isSavingDraft}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[color:var(--color-line)] hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                title="立即保存为草稿（不发布）"
              >
                <FileEdit className="w-4 h-4" />
                <span className="hidden sm:inline">
                  {isSavingDraft ? "保存中..." : "保存草稿"}
                </span>
              </button>
            )}

            {/* AI 助手按钮 */}
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setIsAIOpen((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--color-accent)] text-[var(--color-onyx)] text-sm font-semibold hover:bg-[var(--color-accent-dark)] transition-colors"
            >
              <Wand2 className="w-4 h-4" />
              <span className="hidden sm:inline">AI 助手</span>
            </button>

            {/* 预览切换 */}
            <button
              onClick={() => setIsPreview(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg hover:bg-[color:var(--color-line)]/40 text-sm"
            >
              <Eye className="w-4 h-4" />
              <span className="hidden sm:inline">预览</span>
            </button>

            {/* 发布按钮：标题为空或提交中时禁用（悬停提示原因） */}
            <button
              onClick={handleSave}
              disabled={isSaving || !title.trim()}
              title={!title.trim() ? "请先输入文章标题" : undefined}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[var(--color-accent)] text-[var(--color-onyx)] text-sm font-semibold hover:bg-[var(--color-accent-dark)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>{isSaving ? "发布中..." : "发布"}</span>
            </button>
          </div>
        </div>
      )}

      {/* AI 助手面板 */}
      {isAIOpen && !isPreview && (
        <AIAssistantPanel
          onAction={handleAIAction}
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
            className="article-content p-6 max-w-none"
            dangerouslySetInnerHTML={{
              __html: editorRef.current?.innerHTML || "",
            }}
          />
          <button
            onClick={() => setIsPreview(false)}
            className="absolute top-3 right-3 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-white text-sm hover:bg-primary-dark transition-colors"
          >
            继续编辑
          </button>
        </div>
      )}
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onMouseUp={saveSelection}
        onKeyUp={saveSelection}
        onClick={handleEditorClick}
        onInput={() => setContentTick((t) => t + 1)}
        onScroll={() => setActiveMedia(null)}
        className={cn(
          "prose-like min-h-[400px] max-h-[600px] overflow-y-auto p-6 focus:outline-none text-[color:var(--color-ink)]",
          isPreview && "hidden"
        )}
        dangerouslySetInnerHTML={{ __html: initialContent }}
        data-placeholder="开始写点什么...（使用工具栏格式化，或点击麦克风语音输入）"
      />

      {/* CSS for contentEditable placeholder */}
      <style>{`
        [contenteditable]:empty:before {
          content: attr(data-placeholder);
          color: var(--color-ink-soft);
          opacity: 0.5;
          pointer-events: none;
        }
        [contenteditable] h1 { font-size: 1.875rem; font-weight: bold; margin: 1rem 0 0.5rem; }
        [contenteditable] h2 { font-size: 1.5rem; font-weight: bold; margin: 1rem 0 0.5rem; border-bottom: 1px solid; padding-bottom: 0.25rem; }
        [contenteditable] blockquote { border-left: 4px solid #3b82f6; padding-left: 1rem; margin: 0.5rem 0; color: #6b7280; font-style: italic; }
        [contenteditable] pre { background: #111827; color: #f3f4f6; padding: 1rem; border-radius: 0.5rem; overflow-x: auto; margin: 0.5rem 0; font-size: 0.875rem; }
        [contenteditable] ul { list-style: disc; padding-left: 1.5rem; }
        [contenteditable] ol { list-style: decimal; padding-left: 1.5rem; }
        [contenteditable] a { color: #3b82f6; text-decoration: underline; }
        [contenteditable] p { margin: 0.5rem 0; }
        [contenteditable] img { max-width: 100%; border-radius: 0.5rem; margin: 1rem 0; cursor: pointer; }
        [contenteditable] video { max-width: 100%; border-radius: 0.5rem; margin: 1rem 0; cursor: pointer; }
      `}</style>

      {/* 媒体浮动工具条：点选图片/视频后浮现 */}
      {activeMedia && !isPreview && (
        <div
          className="fixed z-40 flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[var(--color-onyx)] text-white shadow-lg"
          style={{ top: activeMedia.top, left: activeMedia.left }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {activeMedia.type === "image" && (
            <>
              {/* 文字环绕方式 */}
              <button className="p-1.5 rounded hover:bg-white/20" title="左环绕（文字在右）" onClick={() => setImageWrap("left")}>
                <AlignLeft className="w-4 h-4" />
              </button>
              <button className="p-1.5 rounded hover:bg-white/20" title="块状居中（不环绕）" onClick={() => setImageWrap("block")}>
                <AlignCenter className="w-4 h-4" />
              </button>
              <button className="p-1.5 rounded hover:bg-white/20" title="右环绕（文字在左）" onClick={() => setImageWrap("right")}>
                <AlignRight className="w-4 h-4" />
              </button>
              <span className="w-px h-4 bg-white/30 mx-0.5" />
            </>
          )}

          {/* 尺寸缩放 */}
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
                setCropTarget(activeMedia.el as HTMLImageElement);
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
                  setVideoTool({ mode: "trim", el: activeMedia.el as HTMLVideoElement });
                  setActiveMedia(null);
                }}
              >
                <Scissors className="w-3.5 h-3.5" /> 剪辑
              </button>
              <button
                className="flex items-center gap-1 px-1.5 py-1 rounded text-xs hover:bg-white/20"
                onClick={() => {
                  setVideoTool({ mode: "chapters", el: activeMedia.el as HTMLVideoElement });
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
          src={cropTarget.src}
          onClose={() => setCropTarget(null)}
          onApply={(dataUrl) => {
            cropTarget.src = dataUrl;
            setCropTarget(null);
            setContentTick((t) => t + 1);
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
      onClick={onClick}
      title={`${btn.label}${btn.shortcut ? ` (${btn.shortcut})` : ""}`}
      className="flex items-center justify-center w-8 h-8 rounded-lg hover:bg-[color:var(--color-line)]/40 transition-colors"
    >
      <Icon className="w-4 h-4" />
    </button>
  );
}

/**
 * 分隔线子组件
 */
function Divider() {
  return <div className="w-px h-5 bg-[color:var(--color-line)] mx-1" />;
}

/**
 * AI 助手面板子组件
 */
function AIAssistantPanel({
  onAction,
  getSelectedText,
}: {
  onAction: (action: string, text: string) => Promise<{ result: string; model?: string }>;
  getSelectedText: () => string;
}) {
  const [loading, setLoading] = useState(false);
  const [actionType, setActionType] = useState("");
  const [status, setStatus] = useState("");
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    };
  }, []);

  const actions = [
    { key: "polish", label: "润色" },
    { key: "expand", label: "扩写" },
    { key: "translate", label: "翻译" },
  ];

  const handleAIAction = async (key: string) => {
    const selected = getSelectedText();
    if (!selected) {
      alert("请先在编辑器中选中要处理的文字");
      return;
    }

    setLoading(true);
    setActionType(key);
    setStatus("AI 正在思考...");

    try {
      const { model } = await onAction(key, selected);
      // 展示实际使用的模型名，方便确认走的是什么模型
      setStatus(`✅ 已完成，结果已插入编辑器${model ? `（模型：${model}）` : ""}`);
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
      statusTimerRef.current = setTimeout(() => {
        setStatus("");
        setActionType("");
        statusTimerRef.current = null;
      }, 4000);
    } catch (e) {
      // 展示具体原因（如未配置 DEEPSEEK_API_KEY）
      setStatus(`❌ ${e instanceof Error ? e.message : "处理失败，请重试"}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-3 border-b border-[color:var(--color-line)]">
      {/* 只保留三个操作按钮；关闭通过工具栏"AI 助手"按钮切换 */}
      <div className="grid grid-cols-3 gap-2">
        {actions.map((action) => (
          <button
            key={action.key}
            // mousedown 阻止默认行为，避免点击按钮时清空编辑器中的文字选区
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleAIAction(action.key)}
            disabled={loading}
            className="py-2 rounded-lg bg-[var(--color-accent)] text-[var(--color-onyx)] text-sm font-semibold text-center hover:bg-[var(--color-accent-dark)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {action.label}
          </button>
        ))}
      </div>

      {loading && (
        <p className="mt-2 text-xs text-primary">{status}</p>
      )}
      {!loading && status && actionType && (
        <p className="mt-2 text-xs text-[var(--color-success)]">{status}</p>
      )}
    </div>
  );
}
