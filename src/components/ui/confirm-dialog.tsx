"use client";

import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";

interface DialogProps {
  open: boolean;
  title: string;
  description?: string;
  icon?: ReactNode;
  onCancel: () => void;
}

export function DialogSheet({ open, title, description, icon, onCancel, children }: DialogProps & { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const hint = useId();
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!open || !node) return;
    node.showModal();
    return () => node.close();
  }, [open]);

  if (!open) return null;
  return <dialog ref={dialog} aria-label={title} aria-describedby={description ? hint : undefined}
    className="confirm-sheet"
    onCancel={event => { event.preventDefault(); onCancel(); }}
    onKeyDown={event => {
      if (event.key === "Escape" && !event.nativeEvent.isComposing && !event.defaultPrevented) {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }
    }}
    onClick={event => { if (event.target === event.currentTarget) onCancel(); }}>
    <div>
      <h3>{icon ?? <AlertTriangle aria-hidden="true" size={22}/>}{title}</h3>
      {description && <p id={hint}>{description}</p>}
      {children}
    </div>
  </dialog>;
}

interface ConfirmDialogProps extends DialogProps {
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
}

export function ConfirmDialog({
  confirmText = "确定删除", cancelText = "取消", onConfirm, ...dialog
}: ConfirmDialogProps) {
  return <DialogSheet {...dialog}>
    <div className="studio-actions justify-end">
      <button type="button" className="studio-action" onClick={dialog.onCancel}>{cancelText}</button>
      <button type="button" className="studio-action studio-action-primary" onClick={onConfirm}>{confirmText}</button>
    </div>
  </DialogSheet>;
}
