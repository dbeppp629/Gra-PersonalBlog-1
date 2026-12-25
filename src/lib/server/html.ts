/**
 * 服务端富文本处理：在保留编辑器媒体能力的同时清除可执行内容。
 */
import sanitizeHtml from "sanitize-html";
import { editorFonts, editorSizes } from "@/lib/typography";

/** 去掉 HTML 标签取纯文本（保持摘要与阅读时长的既有计算方式） */
export function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

export function hasArticleBody(html: string) {
  return !!stripHtml(html).replace(/&(?:nbsp|#160|#xA0);|[\s\u200b-\u200d\ufeff]/gi, "")
    || /<(?:img|video|source|iframe)\b[^>]*\ssrc="[^"]+"/i.test(html);
}

/** 摘要：只取正文段落（跳过标题、列表），段落之间用空格连接，避免读起来像一团文字 */
export function makeExcerpt(html: string, max = 120): string {
  const paras = Array.from(html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi))
    .map((m) => stripHtml(m[1]))
    .filter(Boolean);
  const text = paras.length ? paras.join(" ") : stripHtml(html);
  return text.length > max ? text.slice(0, max) + "…" : text;
}

/** 净化文章与草稿 HTML；读取历史数据时也应调用，避免旧脏数据进入 DOM */
export function sanitizeArticleHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [
      "h1", "h2", "h3", "h4", "h5", "h6",
      "p", "br", "hr", "div", "span", "font",
      "strong", "b", "em", "i", "u", "s", "sub", "sup", "mark",
      "ul", "ol", "li", "blockquote", "pre", "code",
      "a", "img", "figure", "figcaption",
      "video", "source", "iframe",
    ],
    allowedAttributes: {
      "*": ["class", "title", "dir"],
      a: ["href", "name", "target", "rel"],
      font: [
        { name: "face", values: Object.keys(editorFonts) },
        { name: "size", values: editorSizes.map((_, i) => String(i + 1)) },
      ],
      span: ["style"],
      li: ["style"],
      blockquote: ["style"],
      pre: ["style"],
      img: ["src", "alt", "width", "height", "loading", "style"],
      div: ["style", "data-gallery"],
      p: ["style"],
      h1: ["style"],
      h2: ["style"],
      h3: ["style"],
      h4: ["style"],
      h5: ["style"],
      h6: ["style"],
      video: [
        "src", "controls", "preload", "poster", "width", "height",
        "data-chapters", "style",
      ],
      source: ["src", "type"],
      iframe: [
        "src", "width", "height", "frameborder", "allow", "allowfullscreen",
        "loading", "referrerpolicy", "style",
      ],
    },
    allowedSchemes: ["http", "https", "ftp", "mailto", "tel"],
    allowedSchemesByTag: {
      img: ["http", "https", "data", "blob"],
      video: ["http", "https", "blob"],
      source: ["http", "https", "blob"],
      iframe: ["http", "https"],
    },
    allowedSchemesAppliedToAttributes: ["href", "src", "poster"],
    allowProtocolRelative: true,
    allowedIframeHostnames: [
      "player.bilibili.com",
      "www.youtube.com",
      "www.youtube-nocookie.com",
      "music.163.com",
    ],
    allowIframeRelativeUrls: false,
    transformTags: {
      a: (tagName, attribs) => ({
        tagName,
        attribs: attribs.target === "_blank"
          ? { ...attribs, rel: "noopener noreferrer" }
          : attribs,
      }),
    },
    allowedStyles: {
      "*": {
        float: [/^(?:left|right|none)$/],
        display: [/^(?:block|inline|inline-block)$/],
        width: [/^(?:\d{1,2}(?:\.\d+)?|100(?:\.0+)?)%$/],
        "max-width": [/^100%$/],
        margin: [
          /^(?:auto|-?\d+(?:\.\d+)?(?:px|rem|em|%)?)(?:\s+(?:auto|-?\d+(?:\.\d+)?(?:px|rem|em|%)?)){0,3}$/,
        ],
        "text-align": [/^(?:left|right|center|justify)$/],
        "line-height": [/^(?:1\.25|1\.5|1\.75|2|2\.5)$/],
        "margin-bottom": [/^(?:0|8|16|24|32|48)px$/],
        "text-indent": [/^(?:0px|2em)$/],
        clear: [/^both$/],
        "font-weight": [/^(?:bold|normal|[4-9]00)$/],
        "font-style": [/^italic$/],
        "text-decoration": [/^(?:underline|line-through)$/],
        "font-size": [/^(?:14|16|18|20|24|32|48)px$/],
        "font-family": [/^(?:Microsoft YaHei|Noto Serif SC|KaiTi|FangSong|Bodoni Moda|JetBrains Mono)$/],
      },
    },
    // 图片只允许图片 DataURL；其他标签的 data: 不在各自协议白名单中
    exclusiveFilter: (frame) => {
      if (frame.tag === "img") {
        const src = frame.attribs.src;
        if (src?.trim().toLowerCase().startsWith("data:")) {
          return !/^data:image\/[a-z0-9.+-]+;base64,/i.test(src.trim());
        }
      }
      return false;
    },
  });
}
