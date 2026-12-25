import { useEffect, useRef, useState } from "react";

export function CommentText({ content, lines }: { content: string; lines: number }) {
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!lines) return;
    const node = paragraph.current!;
    const observer = new ResizeObserver(() => {
      const lineHeight = parseFloat(getComputedStyle(node).lineHeight);
      setLong(node.scrollHeight > lines * lineHeight + 1);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [lines, content]);

  return <>
    <p ref={paragraph} className="comment-text"
      style={lines && !open ? { maxHeight: lines + "lh", overflow: "hidden" } : undefined}>
      {content}
    </p>
    {!!lines && long && <button type="button" className="comment-read-more" aria-expanded={open}
      onClick={() => setOpen(!open)}>{open ? "收起全文" : "展开全文"}</button>}
  </>;
}
