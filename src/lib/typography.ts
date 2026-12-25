/** 编辑、预览、发布共用的字体和浏览器字号档位。 */
export const editorFonts = {
  "Microsoft YaHei": "黑体",
  "Noto Serif SC": "宋体",
  KaiTi: "楷体",
  FangSong: "仿宋",
  "Bodoni Moda": "杂志体",
  "JetBrains Mono": "等宽体",
};

// 浏览器会在第 3 档移除 size 属性，继承所在段落的字号。
export const editorSizes = [14, 16, null, 18, 24, 32, 48];
