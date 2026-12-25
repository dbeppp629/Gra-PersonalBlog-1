"use client";

import { AlignCenter, AlignJustify, AlignLeft, AlignRight, IndentDecrease, IndentIncrease, Minus, Pilcrow, RemoveFormatting, WrapText } from "lucide-react";
import { editorFonts, editorSizes } from "@/lib/typography";

const blocks = "p,div:not([data-gallery]),h1,h2,h3,h4,h5,h6,li,blockquote,pre";

// 浏览器可能把第一行作为裸文本，后续行才生成 div。仅包裹选中的行内内容。
function wrapTextLines(editor: HTMLElement, range: Range) {
  const { startContainer, startOffset, endContainer, endOffset } = range;
  const children = Array.from(editor.childNodes);
  const groups: ChildNode[][] = [];
  let line: ChildNode[] = [];
  for (const node of children) {
    if (node instanceof Element && node.matches(blocks + ",ul,ol,figure,hr,[data-gallery]")) {
      line = [];
      continue;
    }
    if (!line.length) groups.push(line);
    line.push(node);
    if (node.nodeName === "BR") line = [];
  }
  const selected = groups.filter(group => group.some(node => range.intersectsNode(node)));
  if (!selected.length) return;
  for (const group of selected) {
    const paragraph = document.createElement("p");
    editor.insertBefore(paragraph, group[0]);
    paragraph.append(...group);
  }
  // 移动节点会折叠浏览器选区，按原来的首尾节点还原。
  if (startContainer === editor && children[startOffset]) range.setStartBefore(children[startOffset]);
  else range.setStart(startContainer, startOffset);
  if (endContainer === editor && endOffset) range.setEndAfter(children[endOffset - 1]);
  else range.setEnd(endContainer, endOffset);
}

/** 仅修改选区涉及的正文块，保留段内图片、链接和已有文字格式。 */
export function formatParagraphs(editor: HTMLElement, property: string, value: string) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || !editor.contains(selection.getRangeAt(0).commonAncestorContainer)) return;
  wrapTextLines(editor, selection.getRangeAt(0));
  const getBlocks = () => {
    const range = selection.getRangeAt(0);
    return Array.from(editor.querySelectorAll<HTMLElement>(blocks)).filter(el =>
      range.intersectsNode(el) && !el.querySelector(blocks) && !el.closest("[data-gallery]")
    );
  };
  let targets = getBlocks();
  if (!targets.length) {
    // 在空编辑器或未包裹的纯文本行上先建立段落。
    document.execCommand("formatBlock", false, "p");
    targets = getBlocks();
  }
  for (const el of targets) {
    if (property === "clear" && el.style.clear === "both") el.style.removeProperty("clear");
    else el.style.setProperty(property, value);
  }
}

const options = [
  { label: "字体", action: "fontName", values: Object.entries(editorFonts) },
  { label: "字号", action: "fontSize", values: editorSizes.map((n, i) => [String(i + 1), n ? n + "px" : "默认"]) },
  { label: "段落字重", action: "font-weight", values: [["", "默认"], ["400", "常规"], ["500", "中等"], ["600", "半粗"], ["700", "粗体"], ["900", "特粗"]] },
  { label: "行距", action: "line-height", values: [["", "默认"], ...[1.25, 1.5, 1.75, 2, 2.5].map(n => [String(n), n + " 倍"])] },
  { label: "段后距", action: "margin-bottom", values: [["", "默认"], ...[0, 8, 16, 24, 32, 48].map(n => [n + "px", n + "px"])] },
];

const buttons = [
  [Pilcrow, "普通段落", "formatBlock", "p"],
  [AlignLeft, "左对齐", "text-align", "left"],
  [AlignCenter, "居中", "text-align", "center"],
  [AlignRight, "右对齐", "text-align", "right"],
  [AlignJustify, "两端对齐", "text-align", "justify"],
  [IndentIncrease, "首行缩进两字", "text-indent", "2em"],
  [IndentDecrease, "取消首行缩进", "text-indent", ""],
  [WrapText, "切换本段是否从图片下方开始", "clear", "both"],
  [Minus, "插入分隔线", "insertHorizontalRule", ""],
  [RemoveFormatting, "清除文字格式", "removeFormat", ""],
] as const;

export function TypographyToolbar({ apply }: { apply: (action: string, value: string) => void }) {
  return (
    <details className="type-tools">
      <summary onMouseDown={event => event.preventDefault()}>文字排版</summary>
      <div role="group" aria-label="文字与段落排版">
      {options.map(({ label, action, values }) => (
        <select key={action} aria-label={label} title={label} value="placeholder"
          className="type-select"
          onChange={e => apply(action, e.target.value)}>
          <option value="placeholder" disabled>{label}</option>
          {values.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select>
      ))}
      {buttons.map(([Icon, label, action, value]) => (
        <button key={label} type="button" title={label} aria-label={label}
          className="grid size-9 place-items-center rounded-full hover:bg-mist/15"
          onMouseDown={e => e.preventDefault()} onClick={() => apply(action, value)}>
          <Icon size={16} />
        </button>
      ))}
      </div>
    </details>
  );
}
