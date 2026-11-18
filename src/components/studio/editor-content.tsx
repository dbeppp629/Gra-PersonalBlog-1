/**
 * 编辑器内容组件
 * Client Component：使用 useSearchParams 获取编辑参数
 * 注意：必须由父组件用 Suspense 包裹
 */
"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { ArrowLeft, Trash2, FileEdit, X } from "lucide-react";
import { useSearchParams, useRouter } from "next/navigation";
import { RichTextEditor } from "@/components/editor/rich-text-editor";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { Article } from "@/lib/types";

/** 草稿箱条目（来自 /api/drafts） */
interface DraftItem {
  key: string;
  title: string;
  savedAt: number;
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
  const [articleToEdit, setArticleToEdit] = useState<Article | null>(null);
  /** 已加载完成的文章 slug，避免切换时短暂显示上一篇内容 */
  const [loadedSlug, setLoadedSlug] = useState<string | null>(null);
  /** 保存成功后的文章 slug（用于展示"查看文章"链接） */
  const [savedSlug, setSavedSlug] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** 预览状态提升到页面层：预览中点"返回"应先回到编辑界面，而不是跳出到仪表盘 */
  const [isPreview, setIsPreview] = useState(false);
  /** 删除确认弹窗开关 */
  const [confirmOpen, setConfirmOpen] = useState(false);
  /** 草稿箱面板是否展开 */
  const [showDrafts, setShowDrafts] = useState(false);
  /** 草稿列表 */
  const [drafts, setDrafts] = useState<DraftItem[]>([]);
  /** 等待确认删除的草稿键 */
  const [pendingDraftDelete, setPendingDraftDelete] = useState<string | null>(
    null
  );
  /** 侧边栏时间轴中等待确认删除的文章 */
  const [sidebarDelete, setSidebarDelete] = useState<{
    slug: string;
    title: string;
  } | null>(null);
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
    () => draftParam
  );

  /** 拉取草稿列表 */
  const loadDrafts = useCallback(() => {
    fetch("/api/drafts", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => setDrafts(data?.drafts ?? []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadDrafts();
  }, [loadDrafts]);

  /**
   * 切换草稿载入状态
   * - 首次点击：把该草稿内容载入编辑器
   * - 再次点击：把该草稿从编辑器里关闭；新建文章的草稿键会换成一条全新草稿，
   *   之后编辑的内容写入新草稿，不会覆盖已关闭的这条
   */
  const toggleDraft = (key: string) => {
    if (key === draftKey) {
      if (appliedDraftKey === key) {
        // 关闭：清空编辑器（有文章时回到文章正文），并断开与这条草稿的绑定
        setAppliedDraftKey(null);
        setRemountTick((t) => t + 1);
        if (!editSlug) {
          if (draftParam) {
            // 清掉 URL 上的草稿参数，由同步逻辑生成新的草稿键
            router.replace("/studio/editor");
          } else {
            setDraftKey(createDraftKey());
          }
        }
      } else {
        // 打开：载入这条草稿
        setAppliedDraftKey(key);
        setRemountTick((t) => t + 1);
      }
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
      await fetch(`/api/drafts/${encodeURIComponent(key)}`, { method: "DELETE" });
    } finally {
      loadDrafts();
    }
  };

  /**
   * 新建空白文章
   * - 不删除服务端草稿数据，草稿仍在草稿箱里随时可恢复
   * - 换成一条全新的草稿键，之后编辑内容不会覆盖任何已有草稿
   */
  const startFreshArticle = () => {
    setAppliedDraftKey(null);
    setRemountTick((t) => t + 1);
    if (editSlug) {
      router.push("/studio/editor");
    } else if (draftParam) {
      router.replace("/studio/editor");
    } else {
      setDraftKey(createDraftKey());
    }
  };

  // URL 参数变化时同步当前草稿键：
  // - ?slug=xxx：编辑文章，草稿键用 slug（不自动载入草稿）
  // - ?draft=xxx：打开一条新建文章草稿，自动载入
  // - 都没有：生成新的独立草稿键（空白编辑器）
  const firstSyncRef = useRef(true);
  useEffect(() => {
    // 首次挂载时初始状态已经按 URL 初始化过，无需重复处理
    if (firstSyncRef.current) {
      firstSyncRef.current = false;
      return;
    }
    if (editSlug) {
      setDraftKey(editSlug);
      setAppliedDraftKey((cur) => (cur && cur !== editSlug ? null : cur));
    } else if (draftParam) {
      setDraftKey(draftParam);
      setAppliedDraftKey(draftParam);
    } else {
      setDraftKey(createDraftKey());
      setAppliedDraftKey(null);
    }
  }, [editSlug, draftParam]);

  // 切换文章（含关闭回新建）时重置编辑器相关状态；同一次保存后的地址切换保留“已保存”提示
  useEffect(() => {
    setSavedSlug((cur) => (editSlug && cur === editSlug ? cur : null));
    setSaveError(null);
    setIsPreview(false);
    setSidebarDelete(null);

    if (!editSlug) {
      setArticleToEdit(null);
      setLoadedSlug(null);
      return;
    }

    let cancelled = false;
    setLoadedSlug(null);
    fetch(`/api/articles/${encodeURIComponent(editSlug)}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        setArticleToEdit(data?.article ?? null);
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
  }, [editSlug]);

  // 向右侧时间轴同步当前编辑文章，用于高亮对应条目
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("moon:editor-active-change", {
        detail: { slug: editSlug },
      })
    );
  }, [editSlug]);

  // 侧边栏时间轴发来“删除文章”事件：打开确认弹窗
  useEffect(() => {
    const handler = (e: Event) => {
      const { slug, title } = (
        e as CustomEvent<{ slug: string; title: string }>
      ).detail;
      setSidebarDelete({ slug, title });
    };
    window.addEventListener("moon:delete-article", handler);
    return () => window.removeEventListener("moon:delete-article", handler);
  }, []);

  /**
   * 保存回调：真实写入服务端
   * 返回 false 表示失败（编辑器会保留草稿）
   */
  const handleSave = async (
    title: string,
    content: string,
    tags: string[]
  ): Promise<boolean> => {
    setSaveError(null);
    try {
      const res = editSlug
        ? await fetch(`/api/articles/${encodeURIComponent(editSlug)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title, content, tags }),
          })
        : await fetch("/api/articles", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title, content, tags }),
          });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setSaveError(data?.error ?? "保存失败，请重试");
        return false;
      }

      const slug: string = data?.slug ?? editSlug;
      setSavedSlug(slug);

      // 草稿已随正式保存清除：同步编辑器基准内容并刷新草稿箱
      setArticleToEdit((prev) =>
        prev ? { ...prev, title, content, tags } : prev
      );
      setAppliedDraftKey(null);
      loadDrafts();

      // 新建文章保存成功后切到该文章的编辑地址，
      // 之后再次保存走更新而不是重复创建
      if (!editSlug && slug) {
        router.replace(`/studio/editor?slug=${encodeURIComponent(slug)}`);
        // 刷新服务端渲染的侧边栏/时间轴数据，让新文章立即出现
        router.refresh();
      }
      return true;
    } catch {
      setSaveError("网络错误，保存失败");
      return false;
    }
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
      router.refresh();
    } catch {
      setSaveError("网络错误，删除失败");
    }
  };

  /**
   * 删除侧边栏中选中的文章（确认后调用）
   * 删除当前正在编辑的文章时复用“删除并返回工作台”流程
   */
  const handleSidebarDelete = async () => {
    const target = sidebarDelete;
    setSidebarDelete(null);
    if (!target) return;

    if (target.slug === editSlug) {
      await handleDelete();
      return;
    }

    try {
      const res = await fetch(`/api/articles/${encodeURIComponent(target.slug)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setSaveError("删除失败，请重试");
        return;
      }
      // 刷新服务端渲染的侧边栏/时间轴数据
      router.refresh();
    } catch {
      setSaveError("网络错误，删除失败");
    }
  };

  // 当前 URL 对应的文章数据：slug 未加载完成时保持为空，避免复用上一篇内容
  const editorArticle =
    editSlug && loadedSlug === editSlug ? articleToEdit : null;

  if (editSlug && loadedSlug !== editSlug) {
    return <p className="text-sm text-[color:var(--color-ink-soft)]/50 py-10 text-center">加载文章…</p>;
  }

  return (
    <div>
      {/* 顶部操作栏 */}
      <div className="flex items-center justify-between mb-6">
        {isPreview ? (
          // 预览中：返回 = 退出预览回到编辑界面
          <button
            onClick={() => setIsPreview(false)}
            className="inline-flex items-center gap-1 text-sm text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            返回
          </button>
        ) : (
          // 编辑中：返回 = 回到仪表盘
          <Link
            href="/studio"
            className="inline-flex items-center gap-1 text-sm text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            返回
          </Link>
        )}
        <span className="flex items-center gap-3 text-sm">
          {/* 关闭当前文章：客户端跳转回空白新建文章编辑器 */}
          {editSlug && (
            <button
              type="button"
              onClick={() => router.push("/studio/editor")}
              className="inline-flex items-center gap-1 text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)] transition-colors"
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
              className="inline-flex items-center gap-1 text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)] transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              删除文章
            </button>
          )}
          {saveError && (
            <span className="text-[var(--color-primary)]">{saveError}</span>
          )}
          {savedSlug && !saveError && (
            <>
              <span className="text-[var(--color-success)]">已保存！</span>
              <Link
                href={`/studio/preview/${encodeURIComponent(savedSlug)}`}
                className="underline underline-offset-4 text-[var(--color-ink)]"
              >
                查看效果 →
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
            className="inline-flex items-center gap-1 text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)] transition-colors"
          >
            <FileEdit className="w-4 h-4" />
            草稿{drafts.length > 0 ? `（${drafts.length}）` : ""}
          </button>
        </span>
      </div>

      {/* 草稿箱面板：查看、恢复或删除自动保存的草稿 */}
      {showDrafts && (
        <div className="mb-6 ui-card overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2 border-b border-[color:var(--color-line)]">
            <span className="text-[11px] uppercase tracking-[0.2em] font-bold">
              草稿箱（{drafts.length}）
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={startFreshArticle}
                className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-md border border-[color:var(--color-line)] hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] transition-colors"
                title="开始一条全新的空白草稿（已有关联草稿仍保留在草稿箱）"
              >
                <X className="w-3 h-3" />
                新建空白文章
              </button>
              <button
                type="button"
                onClick={() => setShowDrafts(false)}
                className="text-xs text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)] transition-colors"
              >
                收起
              </button>
            </div>
          </div>

          {drafts.length === 0 ? (
            <p className="px-4 py-4 text-sm text-[color:var(--color-ink-soft)]/60">
              暂无草稿。编辑内容会每 5 秒自动保存到这里。
            </p>
          ) : (
            <ul className="divide-y divide-[color:var(--color-line)]">
              {drafts.map((d) => (
                <li key={d.key} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate">
                      {d.title || (
                        <span className="text-[color:var(--color-ink-soft)]/50">（无标题）</span>
                      )}
                    </div>
                    <div className="text-xs text-[color:var(--color-ink-soft)]/60 mt-0.5">
                      保存于{" "}
                      {new Date(d.savedAt).toLocaleString("zh-CN", {
                        month: "2-digit",
                        day: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      {isNewDraftKey(d.key) ? " · 新文章" : ` · ${d.key}`}
                    </div>
                  </div>

                  <div className="shrink-0 flex items-center gap-2">
                    {d.key === draftKey && (
                      <span className="text-[10px] uppercase tracking-wider font-bold text-[var(--color-primary)]">
                        当前
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleDraft(d.key)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--color-accent)] text-[var(--color-onyx)] text-xs font-semibold"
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
                      className="p-1.5 rounded-lg border border-[color:var(--color-line)] text-[color:var(--color-ink-soft)]/60 hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] transition-colors"
                      title={d.key === draftKey ? "删除当前草稿（清空自动保存内容）" : "删除草稿"}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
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
        initialTitle={editorArticle?.title || ""}
        initialContent={editorArticle?.content || ""}
        initialTags={editorArticle?.tags || []}
        onSave={handleSave}
        draftKey={draftKey}
        isPreview={isPreview}
        onPreviewChange={setIsPreview}
        restoreDraft={appliedDraftKey === draftKey}
      />

      {/* 底部提示 */}
      <p className="mt-4 text-xs text-[color:var(--color-ink-soft)]/50 text-center">
        编辑内容每 5 秒自动保存为草稿，可在草稿箱中手动打开恢复。点击图片可调大小/环绕/裁剪，点击视频可剪辑/加章节。
      </p>

      {/* 删除确认弹窗 */}
      <ConfirmDialog
        open={confirmOpen}
        title="删除文章"
        description={
          editorArticle
            ? `确定删除《${editorArticle.title}》？删除后无法恢复。`
            : "确定删除这篇文章？删除后无法恢复。"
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

      {/* 侧边栏删除文章确认弹窗 */}
      <ConfirmDialog
        open={!!sidebarDelete}
        title="删除文章"
        description={
          sidebarDelete
            ? `确定删除《${sidebarDelete.title}》？删除后无法恢复。`
            : ""
        }
        onCancel={() => setSidebarDelete(null)}
        onConfirm={handleSidebarDelete}
      />
    </div>
  );
}
