/**
 * 确认对话框（Client Component）
 *
 * 替代 window.confirm：原生对话框在部分浏览器/环境下会被自动处理或闪退，
 * 这里用自绘弹窗保证"删除前二次确认"稳定可见。
 */
"use client";

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";

interface ConfirmDialogProps {
  /** 是否显示 */
  open: boolean;
  /** 标题 */
  title: string;
  /** 说明文字 */
  description?: string;
  /** 确认按钮文案 */
  confirmText?: string;
  /** 取消按钮文案 */
  cancelText?: string;
  /** 点击确认 */
  onConfirm: () => void;
  /** 点击取消 / 遮罩 / 按 Esc */
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmText = "确定删除",
  cancelText = "取消",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  // Esc 关闭
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      {/* 遮罩：点击取消 */}
      <div className="absolute inset-0 bg-[var(--color-onyx)]/40" onClick={onCancel} />

      {/* 弹窗主体 */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative w-full max-w-sm rounded-lg border border-[color:var(--color-line)] bg-[var(--color-paper)] p-6 shadow-xl"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 shrink-0 rounded-lg bg-[var(--color-primary)]/10 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5 text-[var(--color-primary)]" />
          </div>
          <div className="min-w-0">
            <h3 className="font-bold text-[var(--color-ink)]">{title}</h3>
            {description && (
              <p className="mt-1 text-sm leading-relaxed text-[color:var(--color-ink-soft)]">
                {description}
              </p>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-6">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-1.5 rounded-lg border border-[color:var(--color-line)] text-sm text-[var(--color-ink)] hover:border-[var(--color-ink)] transition-colors"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-1.5 rounded-lg bg-[var(--color-primary)] text-white text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
