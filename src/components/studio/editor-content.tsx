/**
 * 编辑器内容组件
 * Client Component：使用 useSearchParams 获取编辑参数
 * 注意：必须由父组件用 Suspense 包裹
 */
"use client";

import { StudioBackIcon } from "./studio-heading";
import { useInitialLoad } from "./use-initial-load";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { Trash2, FileEdit, X } from "lucide-react";
import { useSearchParams, useRouter } from "next/navigation";
import { RichTextEditor, type RichTextEditorHandle } from "@/components/editor/rich-text-editor";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { Article } from "@/lib/types";

/** 草稿箱条目（来自 /api/drafts） */
interface DraftItem {
  key: string;
  title: string;
  savedAt: number;
}

interface ScheduledItem {
  slug: string;
  title: string;
  publishedAt: string;
}

/** 生成"新建文章"的草稿键：每次都是一条独立草稿，避免互相覆盖 */
function createDraftKey() {
  return `new-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** 是否为新建文章的草稿键（含历史数据里的 "new"） */
function isNewDraftKey(key: string) {
  return key === "new" || key.startsWith("new-");
}

/**
 * 编辑器内容组件
 * - 带 ?slug=xxx 进入时通过 /api/articles/[slug] 加载文章（含 mock 文章，
 *   mock 保存后会在服务端生成同 slug 的用户版本，即"覆盖"）
 * - 带 ?draft=xxx 进入时载入指定草稿
 * - 保存：新建走 POST /api/articles，编辑走 PUT /api/articles/[slug]
 */
export function EditorContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const editSlug = searchParams.get("slug");
  /** URL 中指定的草稿键（从草稿箱打开某条新建文章草稿时使用） */
  const draftParam = searchParams.get("draft");

  /** 要编辑的文章（API 加载） */
  const [published,setPublished]=useState(false);
  const [articleToEdit, setArticleToEdit] = useState<Article | null>(null);
  /** 已加载完成的文章 slug，避免切换时短暂显示上一篇内容 */
  const [loadedSlug, setLoadedSlug] = useState<string | null>(null);
  /** 保存成功后的文章 slug（用于展示"查看文章"链接） */
  const [savedSlug, setSavedSlug] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const editorRef = useRef<RichTextEditorHandle>(null);
  const publishedSlugRef = useRef<string | null>(null);
  /** 预览状态提升到页面层：预览中点"返回"应先回到编辑界面，而不是跳出到仪表盘 */
  const [isPreview, setIsPreview] = useState(false);
  /** 删除确认弹窗开关 */
  const [confirmOpen, setConfirmOpen] = useState(false);
  /** 草稿箱面板是否展开 */
  const [showDrafts, setShowDrafts] = useState(() => searchParams.get("drafts") === "1");
  /** 草稿列表 */
  const [drafts, setDrafts] = useState<DraftItem[]>([]);
  const [scheduled, setScheduled] = useState<ScheduledItem[]>([]);
  const [draftsError, setDraftsError] = useState<string | null>(null);
  const draftsRequestRef = useRef(0);
  /** 等待确认删除的草稿键 */
  const [pendingDraftDelete, setPendingDraftDelete] = useState<string | null>(
    null
  );
  /** 强制编辑器重挂载（用于切换草稿/清空时重建编辑器内部 state） */
  const [remountTick, setRemountTick] = useState(0);
  /**
   * 当前编辑器绑定的草稿键
   * - 编辑已有文章：用文章 slug（一条文章对应一条草稿）
   * - 新建文章：独立的草稿 id，关闭或新建后重新生成，保证能写新草稿
   */
  const [draftKey, setDraftKey] = useState(
    () => editSlug || draftParam || createDraftKey()
  );
  /** 当前已载入到编辑器中的草稿键：null 表示编辑器显示空白/正式内容 */
  const [appliedDraftKey, setAppliedDraftKey] = useState<string | null>(
    () => draftParam || (searchParams.has("resume")?editSlug:null)
  );

  /** 拉取草稿列表 */
  const loadDrafts = useCallback(async () => {
    const requestId = ++draftsRequestRef.current;
    try {
      const res = await fetch("/api/drafts", { cache: "no-store" });
      if (!res.ok) throw new Error("加载失败");
      const data = await res.json();
      if (requestId !== draftsRequestRef.current) return;
      setDrafts(data.drafts);
      setScheduled(data.scheduled);
      setDraftsError(null);
    } catch {
      if (requestId === draftsRequestRef.current) setDraftsError("草稿箱加载失败，请重试");
    }
  }, []);

  useInitialLoad(loadDrafts);

  useEffect(() => {
    if (!scheduled.length) return;
    const delay = Math.min(
      2147483647,
      Math.max(1000, Date.parse(scheduled[0].publishedAt) - Date.now() + 100)
    );
    const timer = window.setTimeout(loadDrafts, delay);
    return () => window.clearTimeout(timer);
  }, [scheduled, loadDrafts]);

  /** 关闭前保存当前内容，再切换到空白编辑器。 */
  const closeEditor = async () => {
    if (!(await editorRef.current?.saveForClose())) return;
    await loadDrafts();
    setAppliedDraftKey(null);
    if (editSlug || draftParam) {
      router.replace("/studio/editor");
    } else {
      setDraftKey(createDraftKey());
      setRemountTick((t) => t + 1);
    }
  };

  /** 打开或关闭草稿前，先保存当前编辑内容。 */
  const toggleDraft = async (key: string) => {
    if (key === draftKey && appliedDraftKey === key) {
      await closeEditor();
      return;
    }
    if (!(await editorRef.current?.saveForClose())) return;
    await loadDrafts();
    if (key === draftKey) {
      setAppliedDraftKey(key);
      setRemountTick((t) => t + 1);
      return;
    }

    // 其他草稿：跳转到对应编辑器并载入该草稿
    setAppliedDraftKey(key);
    if (isNewDraftKey(key)) {
      router.push(`/studio/editor?draft=${encodeURIComponent(key)}`);
    } else {
      router.push(`/studio/editor?slug=${encodeURIComponent(key)}`);
    }
  };

  /** 删除一条草稿 */
  const handleDeleteDraft = async (key: string) => {
    try {
      if (key === draftKey && !(await editorRef.current?.saveForClose())) return;
      const res = await fetch(`/api/drafts/${encodeURIComponent(key)}`, { method: "DELETE" });
      if (!res.ok) throw new Error("删除失败");
      await loadDrafts();
    } catch {
      setDraftsError("删除草稿失败，请重试");
    }
  };

  // URL 参数变化时同步当前草稿键：
  // - ?slug=xxx：编辑文章，草稿键用 slug（不自动载入草稿）
  // - ?draft=xxx：打开一条新建文章草稿，自动载入
  // - 都没有：生成新的独立草稿键（空白编辑器）
  const [route, setRoute] = useState({ editSlug, draftParam });
  if (route.editSlug !== editSlug || route.draftParam !== draftParam) {
    setRoute({ editSlug, draftParam });
    setDraftKey(editSlug || draftParam || createDraftKey());
    setAppliedDraftKey(editSlug ? (appliedDraftKey === editSlug ? editSlug : null) : draftParam);
    setSavedSlug(!editSlug || savedSlug === editSlug ? savedSlug : null);
    setSaveError(null);
    setIsPreview(false);
    setArticleToEdit(null);
    setLoadedSlug(null);
  }

  useEffect(() => {
    if (!editSlug) return;
    let cancelled = false;
    fetch(`/api/articles/${encodeURIComponent(editSlug)}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        setArticleToEdit(data?.article ?? null);
        setPublished(data?.scheduled===false);
        setLoadedSlug(editSlug);
      })
      .catch(() => {
        if (cancelled) return;
        setArticleToEdit(null);
        setLoadedSlug(editSlug);
      });
    return () => {
      cancelled = true;
    };
  }, [editSlug, draftParam]);

  /**
   * 保存回调：真实写入服务端
   * 返回 false 表示失败（编辑器会保留草稿）
   */
  const handleSave = async (
    title: string,
    content: string,
    tags: string[],
    publishAt?: string | null,
    coverImage?: string
  ): Promise<boolean> => {
    setSaveError(null);
    try {
      const payload = { title, content, tags, publishAt, coverImage };
      const res = editSlug
        ? await fetch(`/api/articles/${encodeURIComponent(editSlug)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await fetch("/api/articles", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setSaveError(data?.error ?? "保存失败，请重试");
        return false;
      }

      const slug: string = data?.slug ?? editSlug;
      publishedSlugRef.current = slug;
      return true;
    } catch {
      setSaveError("网络错误，保存失败");
      return false;
    }
  };

  const handlePublished = (draftCleanupFailed: boolean) => {
    if(editSlug && published && !draftCleanupFailed){
      router.replace("/studio/articles?updated="+encodeURIComponent(editSlug));
      return;
    }
    setSavedSlug(publishedSlugRef.current);
    setSaveError(draftCleanupFailed ? "文章已保存，但草稿清理失败，请在草稿箱中手动删除" : null);
    setAppliedDraftKey(null);
    setArticleToEdit(null);
    setLoadedSlug(null);
    setDraftKey(createDraftKey());
    setRemountTick((t) => t + 1);
    if (editSlug || draftParam) router.replace("/studio/editor");
    void loadDrafts();
    router.refresh();
  };

  /**
   * 执行删除当前编辑的文章（确认后调用），成功后返回仪表盘
   */
  const handleDelete = async () => {
    if (!editSlug) return;
    try {
      const res = await fetch(`/api/articles/${encodeURIComponent(editSlug)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setSaveError("删除失败，请重试");
        return;
      }
      router.push("/studio");
      // 刷新服务端渲染的侧边栏/时间轴数据
      loadDrafts();
      router.refresh();
    } catch {
      setSaveError("网络错误，删除失败");
    }
  };

  const draftCount = drafts.length + scheduled.length;

  // 当前 URL 对应的文章数据：slug 未加载完成时保持为空，避免复用上一篇内容
  const editorArticle =
    editSlug && loadedSlug === editSlug ? articleToEdit : null;

  if (editSlug && loadedSlug !== editSlug) {
    return <p className="text-sm text-[color:var(--color-ink-soft)]/50 py-10 text-center">加载文章…</p>;
  }

  if (editSlug && !editorArticle) return <Link href="/studio/articles">文章不存在或加载失败，返回文章管理</Link>;
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="sr-only">{isPreview?"文章预览":editSlug?"编辑文章":"写文章"}</h1>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        {isPreview ? (
          // 预览中：返回 = 退出预览回到编辑界面
          <button
            onClick={() => setIsPreview(false)}
            className="folio-back"
          >
            <StudioBackIcon />返回
          </button>
        ) : (
          // 编辑中：返回 = 回到仪表盘
          <Link
            href={editSlug?"/studio/articles":"/studio"}
            onClick={async (event) => {
              event.preventDefault();
              if (await editorRef.current?.saveForClose()) router.push(editSlug?"/studio/articles":"/studio");
            }}
            className="folio-back"
          >
            <StudioBackIcon />{editSlug?"返回文章管理":"返回工作台"}
          </Link>
        )}
        <span className="flex flex-wrap items-center gap-4 text-base font-black">
          {/* 关闭当前文章：客户端跳转回空白新建文章编辑器 */}
          {(editSlug || draftParam || appliedDraftKey) && (
            <button
              type="button"
              onClick={() => void closeEditor()}
              className="inline-flex items-center gap-1 text-ink-soft hover:text-[var(--color-primary)] transition-colors"
              title="关闭文章，回到空白编辑器"
            >
              <X className="w-4 h-4" />
              关闭
            </button>
          )}

          {/* 删除文章：仅编辑已有文章时显示，点击先弹确认窗口 */}
          {editSlug && !isPreview && (
            <button
              onClick={() => setConfirmOpen(true)}
              className="inline-flex items-center gap-1 text-ink-soft hover:text-[var(--color-primary)] transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              删除文章
            </button>
          )}
          {saveError && (
            <span className="text-[var(--color-danger)]">{saveError}</span>
          )}
          {savedSlug && !saveError && (
            <>
              <span role="status" className="save-feedback text-[var(--color-success)]">已保存！</span>
              <Link
                href={`/studio/preview/${encodeURIComponent(savedSlug)}`}
                className="ui-text-action text-[var(--color-ink)]"
              >
                查看效果
              </Link>
            </>
          )}

          {/* 草稿箱入口：放在工具栏最右侧 */}
          <button
            type="button"
            onClick={() => {
              if (!showDrafts) loadDrafts();
              setShowDrafts((v) => !v);
            }}
            className="inline-flex items-center gap-1 text-ink-soft hover:text-[var(--color-primary)] transition-colors"
          >
            <FileEdit className="w-4 h-4" />
            草稿{draftCount > 0 ? `（${draftCount}）` : ""}
          </button>
        </span>
      </div>

      {/* 草稿箱面板：查看、恢复或删除自动保存的草稿 */}
      {showDrafts && (
        <div className="mb-8 border-t-[6px] border-[var(--color-ink)] pt-4">
          <div className="flex items-center justify-between pb-3">
            <span className="font-display text-4xl font-black marker-title">
              草稿箱（{draftCount}）
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowDrafts(false)}
                className="rounded-full bg-[var(--color-onyx)] px-5 py-2 text-sm font-black text-[var(--color-accent)]"
              >
                收起
              </button>
            </div>
          </div>

          {draftsError && (
            <p role="alert" className="py-3 text-base text-[var(--color-danger)]">{draftsError}</p>
          )}
          {draftCount === 0 ? (
            <p className="py-4 text-base text-[color:var(--color-ink-soft)]/70">
              暂无草稿。编辑内容会每 5 秒自动保存到这里。
            </p>
          ) : (
            <ul className="space-y-3">
              {scheduled.map((article) => (
                <li key={`scheduled-${article.slug}`} className="flex items-center gap-3 bg-[color:var(--color-line)]/15 p-5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-lg font-black">{article.title}</div>
                    <div className="mt-0.5 text-sm text-[color:var(--color-ink-soft)]/70">
                      定时发布 · {new Date(article.publishedAt).toLocaleString("zh-CN")}
                    </div>
                  </div>
                  {article.slug === editSlug && (
                    <span className="rounded-full bg-[var(--color-primary)] px-3 py-1 text-sm font-black text-primary-contrast">当前</span>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      if (article.slug !== editSlug) {
                        if (!(await editorRef.current?.saveForClose())) return;
                        setAppliedDraftKey(null);
                        router.push(`/studio/editor?slug=${encodeURIComponent(article.slug)}`);
                      }
                    }}
                    className="shrink-0 rounded-full bg-[var(--color-accent)] px-5 py-2 text-sm font-black text-[var(--color-onyx)]"
                  >
                    编辑
                  </button>
                </li>
              ))}
              {drafts.map((d) => (
                <li key={d.key} className="flex items-center gap-3 bg-[color:var(--color-line)]/15 p-5">
                  <div className="min-w-0 flex-1">
                    <div className="text-lg font-black truncate">
                      {d.title || (
                        <span className="text-ink-soft">（无标题）</span>
                      )}
                    </div>
                    <div className="text-sm text-[color:var(--color-ink-soft)]/70 mt-0.5">
                      保存于{" "}
                      {new Date(d.savedAt).toLocaleString("zh-CN", {
                        month: "2-digit",
                        day: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      {isNewDraftKey(d.key) ? " · 新文章" : scheduled.some((article) => article.slug === d.key) ? " · 定时文章的未发布修改" : ` · ${d.key}`}
                    </div>
                  </div>

                  <div className="shrink-0 flex items-center gap-2">
                    {d.key === draftKey && (
                      <span className="rounded-full bg-[var(--color-primary)] px-3 py-1 text-sm font-black text-primary-contrast">
                        当前
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleDraft(d.key)}
                      className="inline-flex items-center gap-1 px-5 py-2 rounded-full bg-[var(--color-accent)] text-[var(--color-onyx)] text-sm font-black"
                      title={
                        appliedDraftKey === d.key
                          ? "关闭这条草稿，之后编辑会开始一条新草稿"
                          : "把该草稿载入编辑器"
                      }
                    >
                      {appliedDraftKey === d.key ? "关闭" : "打开"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDraftDelete(d.key)}
                      className="p-2.5 rounded-full bg-[var(--color-onyx)] text-[var(--color-accent)] hover:bg-[var(--color-primary)] dark:hover:text-primary-contrast hover:text-white transition-colors"
                      title={d.key === draftKey ? "删除当前草稿（清空自动保存内容）" : "删除草稿"}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* 编辑器（draftKey 开启自动保存：编辑中文章用 slug，新建文章用独立草稿键）
          用 key 保证切换草稿/文章时编辑器重新挂载，避免残留上一份内容；
          restoreDraft 仅在手动打开草稿时为 true，否则只显示空白或文章正文 */}
      <RichTextEditor
        key={`${draftKey}-${remountTick}`}
        ref={editorRef}
        initialTitle={editorArticle?.title || ""}
        initialContent={editorArticle?.content || ""}
        initialTags={editorArticle?.tags || []}
        initialCover={editorArticle?.coverImage || ""}
        onSave={handleSave}
        onPublished={handlePublished}
        publishOptions={editorArticle && published ? undefined : {
          publishedAt: editorArticle?.publishedAt,
          error: saveError,
          onOpen: () => setSaveError(null),
        }}
        draftKey={draftKey}
        onDraftsChanged={loadDrafts}
        isPreview={isPreview}
        onPreviewChange={setIsPreview}
        restoreDraft={appliedDraftKey === draftKey}
      />

      {/* 删除确认弹窗 */}
      <ConfirmDialog
        open={confirmOpen}
        title="删除文章"
        description={
          editorArticle
            ? `确定删除《${editorArticle.title}》？文章及其评论将隐藏，可在回收站恢复。`
            : "确定删除这篇文章？文章及其评论将隐藏，可在回收站恢复。"
        }
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          handleDelete();
        }}
      />

      {/* 草稿删除确认弹窗 */}
      <ConfirmDialog
        open={!!pendingDraftDelete}
        title="删除草稿"
        description="确定删除这条草稿？删除后无法恢复。"
        onCancel={() => setPendingDraftDelete(null)}
        onConfirm={() => {
          const key = pendingDraftDelete;
          setPendingDraftDelete(null);
          if (key) handleDeleteDraft(key);
        }}
      />

    </div>
  );
}
