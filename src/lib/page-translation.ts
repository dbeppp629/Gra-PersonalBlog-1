import type { Lang } from "./i18n-languages";

// 常驻导航和常用操作无需等待远端模型。
const labels = [
  "文章", "关于我", "图片", "视频", "音乐", "链接", "全部", "工作台",
  "评论", "点赞", "取消点赞", "回复", "关闭", "播放", "暂停", "上一首", "下一首",
  "展开进度", "收起进度", "进度", "音乐播放器", "发送", "网站助手", "清空", "博主",
];
const translations = {
  en: ["Articles","About me","Photos","Videos","Music","Links","All","Studio","Comments","Like","Unlike","Reply","Close","Play","Pause","Previous track","Next track","Show progress","Hide progress","Progress","Music player","Send","Site assistant","Clear","Author"],
  ja: ["記事","自己紹介","写真","動画","音楽","リンク","すべて","管理画面","コメント","いいね","いいねを取り消す","返信","閉じる","再生","一時停止","前の曲","次の曲","進捗を表示","進捗を隠す","再生位置","音楽プレーヤー","送信","サイトアシスタント","クリア","筆者"],
  ko: ["글","소개","사진","동영상","음악","링크","전체","관리","댓글","좋아요","좋아요 취소","답글","닫기","재생","일시 정지","이전 곡","다음 곡","진행률 표시","진행률 숨기기","진행률","음악 플레이어","보내기","사이트 도우미","지우기","글쓴이"],
  fr: ["Articles","À propos","Photos","Vidéos","Musique","Liens","Tout","Studio","Commentaires","J’aime","Je n’aime plus","Répondre","Fermer","Lire","Pause","Piste précédente","Piste suivante","Afficher la progression","Masquer la progression","Progression","Lecteur audio","Envoyer","Assistant du site","Effacer","Auteur"],
  es: ["Artículos","Sobre mí","Fotos","Vídeos","Música","Enlaces","Todo","Estudio","Comentarios","Me gusta","Ya no me gusta","Responder","Cerrar","Reproducir","Pausa","Pista anterior","Pista siguiente","Mostrar progreso","Ocultar progreso","Progreso","Reproductor","Enviar","Asistente del sitio","Borrar","Autor"],
  de: ["Beiträge","Über mich","Fotos","Videos","Musik","Links","Alle","Studio","Kommentare","Gefällt mir","Gefällt mir nicht mehr","Antworten","Schließen","Abspielen","Pause","Vorheriger Titel","Nächster Titel","Fortschritt anzeigen","Fortschritt ausblenden","Fortschritt","Musikplayer","Senden","Website-Assistent","Leeren","Autor"],
} satisfies Record<Exclude<Lang, "zh">, string[]>;

const skip = 'script,style,noscript,pre,code,kbd,samp,[contenteditable],[translate="no"],[data-studio],nextjs-portal,.agent-user,.home-brand-title,.site-footer-mark';
const attributes = ["title", "placeholder", "aria-label", "alt", "aria-description", "aria-valuetext"];

export function translatePage(lang: Exclude<Lang, "zh">, dictionary: Map<string, string>,
  translate: (lang: Lang, text: string) => Promise<string | null>) {
  labels.forEach((label, i) => dictionary.set(label, translations[lang][i]));
  const localized = new Set(dictionary.values());
  const records = new WeakMap<Text | Attr, { source: string; result?: string }>();
  let active = true;

  // 只修改原节点的字符串，保留 React 节点、事件、表单值和链接目标。
  function visit(node: Text | Attr) {
    const el = node instanceof Attr ? node.ownerElement : node.parentElement;
    if (!el || el.closest(skip)) return;
    if (node instanceof Text && (el.closest("textarea,.masthead-title") ||
      (el.closest(".article-content") && !el.closest(".chapter-nav")))) return;
    const source = node.nodeValue ?? "";
    const previous = records.get(node);
    if (!active) {
      if (previous?.result === source) node.nodeValue = previous.source;
      return;
    }
    if (previous?.result === source || (previous?.source === source && !previous.result)) return;
    records.delete(node);
    const text = source.trim();
    if (!/\p{L}/u.test(text) || localized.has(text) || /^(?:https?:\/\/|www\.|\S+@\S+|[\w.-]+\.[a-z]{2,}$|MOON$|AI$)/i.test(text)) return;
    const entry: { source: string; result?: string } = { source };
    records.set(node, entry);
    const apply = (value: string | null) => {
      if (!active || !value || records.get(node) !== entry || node.nodeValue !== source) return;
      entry.result = source.replace(text, () => value);
      if (entry.result !== source) node.nodeValue = entry.result;
    };
    const local = dictionary.get(text);
    if (local) apply(local);
    else void translate(lang, text).then(apply);
  }

  function scan(root: Node) {
    if (root instanceof Text) return visit(root);
    if (!(root instanceof Element) || root.closest(skip)) return;
    for (const name of attributes) {
      const attr = root.getAttributeNode(name);
      if (attr) visit(attr);
    }
    root.childNodes.forEach(scan);
  }

  const observer = new MutationObserver(changes => {
    if (location.pathname.startsWith("/studio")) return;
    for (const change of changes) {
      if (change.type === "childList") change.addedNodes.forEach(scan);
      else if (change.type === "characterData") scan(change.target);
      else if (change.target instanceof Element && change.attributeName) {
        const attr = change.target.getAttributeNode(change.attributeName);
        if (attr) visit(attr);
      }
    }
  });
  const options = { subtree:true, childList:true, characterData:true, attributeFilter:attributes };
  scan(document.body);
  document.querySelectorAll("head title").forEach(scan);
  observer.observe(document.body, options);
  observer.observe(document.head, { subtree:true, childList:true, characterData:true });
  return () => {
    active = false;
    observer.disconnect();
    scan(document.body);
    document.querySelectorAll("head title").forEach(scan);
  };
}
