"use client";

import { useFormStatus } from "react-dom";
import { useRef, useState } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export function ConfirmAction({ label, description, action, fields }: {
  label: string;
  description: string;
  action: (data: FormData) => Promise<void>;
  fields: Record<string,string>;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <form ref={form} action={action}>
      {Object.entries(fields).map(([name,value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <button type="button" className="rounded-full px-3 py-2 text-sm font-bold text-danger ui-text-action" onClick={() => setOpen(true)}>{label}</button>
      <ConfirmDialog open={open} title={label + "？"} description={description} confirmText={label}
        onCancel={() => setOpen(false)} onConfirm={() => {
          setOpen(false);
          form.current?.requestSubmit();
        }} />
    </form>
  );
}

export function RestoreButton() {
  const { pending } = useFormStatus();
  return <button disabled={pending} aria-busy={pending}
    className="restore-action studio-action studio-action-primary">
    {pending ? "恢复中…" : "恢复"}
  </button>;
}
