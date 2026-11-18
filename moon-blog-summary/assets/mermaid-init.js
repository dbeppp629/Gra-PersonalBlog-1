/* Mermaid 初始化：中文字体回退到系统字体，避免默认字体缺字 */
mermaid.initialize({
  startOnLoad: true,
  theme: "neutral",
  securityLevel: "loose",
  themeVariables: {
    fontFamily: '"InstrumentSans", "PingFang SC", "Microsoft YaHei", sans-serif',
    primaryColor: "#ffffff",
    primaryBorderColor: "#dcd6ca",
    primaryTextColor: "#1c1a17",
    lineColor: "#6d665c",
    secondaryColor: "#f2efe6",
    tertiaryColor: "#faf8f3"
  },
  flowchart: {
    curve: "basis",
    padding: 12,
    nodeSpacing: 40,
    rankSpacing: 46
  }
});
