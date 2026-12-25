"use client";

import { useEffect, useRef, useState, useTransition } from "react";

type Result = { kind: "error" | "reject" | "review" | "publish"; reasons: string[] };
const titles = { error: "未能测试", reject: "禁止发布", review: "需要审核", publish: "可以发布" };

export function RuleTest({previewAction}: {previewAction: (data: FormData) => Promise<Result>}) {
  const [result, setResult] = useState<Result>();
  const [busy, start] = useTransition();
  const button = useRef<HTMLButtonElement>(null);
  const revision = useRef(0);

  useEffect(() => {
    const form = button.current?.form;
    function clear() {
      revision.current++;
      setResult(undefined);
    }
    form?.addEventListener("input", clear);
    return () => form?.removeEventListener("input", clear);
  }, []);

  function test() {
    const data = new FormData(button.current!.form!);
    const version = revision.current;
    start(async () => {
      try {
        const outcome = await previewAction(data);
        if (revision.current === version) setResult(outcome);
      } catch {
        if (revision.current === version) setResult({ kind: "error", reasons: ["请检查连接后重试"] });
      }
    });
  }

  return <details className="rule-test">
    <summary>测试评论规则</summary>
    <p>使用当前表单中的设置模拟访客留言。不会保存设置、发布评论或发送邮件，也不模拟禁言、提交频率和重复留言。</p>
    <div className="rule-grid">
      <label>访客昵称<input name="sampleName" maxLength={20} placeholder="访客" className="ui-field w-28"
        onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}/></label>
      <label>留言记录<select name="history">
        <option value="first">首次留言</option>
        <option value="returning">已发表过</option>
      </select></label>
      <label>已认领邮箱<input name="confirmed" type="checkbox"/></label>
    </div>
    <textarea name="sample" aria-label="测试留言" className="ui-field w-full" rows={3} maxLength={2000}
      placeholder="输入一条留言，试试链接或关键词…"/>
    <div className="mt-3 flex flex-wrap items-center gap-4">
      <button ref={button} type="button" className="studio-action" disabled={busy} onClick={test}>
        {busy ? "测试中…" : "测试规则"}
      </button>
      <div role="status" className="min-w-0 flex-1 basis-52 text-sm">
        {result && <><strong data-verdict={result.kind}>{titles[result.kind]}</strong>{result.reasons.join(" · ")}</>}
      </div>
    </div>
  </details>;
}
