// Node 24: node --test tests/features.test.mjs
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { registerSource } from "../scripts/register-source.mjs";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import nodemailer from "nodemailer";

const root = process.cwd();
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "moon-features-"));
process.chdir(sandbox);
const hooks = registerSource();
const { getDb } = await import("../src/lib/server/db.ts");
const db = getDb();
const media = await import("../src/lib/server/media.ts");
const { writeUserArticle, deleteArticle } = await import("../src/lib/server/store.ts");
const { addShare } = await import("../src/lib/server/shares.ts");
const { GET } = await import("../src/app/api/search/route.ts");
const mail = await import("../src/lib/server/mail.ts");
const { trashBatch, listTrash, restoreItem } = await import("../src/lib/server/recycle.ts");
after(() => {
  hooks.deregister();
  db.close();
  process.chdir(root);
  fs.rmSync(sandbox, { recursive: true, force: true });
});

const article = { title: "Title", excerpt: "", content: "<p>body<strong>Match</strong></p>",
  tags: ["TagMatch"], publishedAt: "2020-01-01T00:00:00Z", author: { name: "Test" },
  readingTime: 1, views: 0, rating: 0, ratingCount: 0 };

test("单篇表现按会话去重，乱序上报不回退，曝光和播放各自统计", async () => {
  const {recordSample,contentStats}=await import("../src/lib/server/content-stats.ts");
  const add=(session,mode,seconds,event="")=>recordSample({session,mode,seconds,event,topic:mode==="page"?"abc":"share:abc"});
  add("1","page",22,"finish");
  add("1","page",15,"comment");
  add("1","page",15,"like");
  add("2","page",2,"finish");
  add("3","page",6);
  add("4","card",7,"open");
  add("4","card",7,"open");
  add("5","card",3,"like");
  add("6","media",40,"finish");
  add("7","media",10);
  const stats=contentStats();
  const article=stats("abc"),share=stats("share:abc");
  assert.equal(article.views,3);
  assert.equal(article.reads,2);
  assert.equal(article.completion,50);
  assert.equal(article.engagement,100/3);
  assert.equal(article.dwell,10);
  assert.equal(share.views,2);
  assert.equal(share.dwell,5);
  assert.equal(share.openRate,50);
  assert.equal(share.playRate,50);
  assert.equal(share.playTime,25);
  assert.equal(stats("unknown").completion,null);
  const {rankContent,heat}=await import("../src/lib/content-ranking.ts");
  assert.equal(heat(stats("unknown")),null);
  assert.equal(heat(article),19);
  assert.equal(heat(share),16); // 2 次曝光、3 次打开或播放、1 次完播、1 次点赞、60 秒
  assert.equal(rankContent([{kind:"music",s:share},{kind:"article",s:article}],"heat")[0].kind,"article");
  const inputs=[{kind:"article",s:article},{kind:"article",s:{...article,views:10,reads:1,completion:100}}];
  assert.equal(rankContent(inputs,"reads")[0],inputs[0]);
  assert.equal(rankContent(inputs,"views")[0],inputs[1]);
  assert.equal(rankContent(inputs,"completion")[0],inputs[1]);
});

test("批量标签整批校验，保留原文与发布时间", async () => {
  const { batchArticleTag, readUserArticles } = await import("../src/lib/server/store.ts");
  await writeUserArticle({...article, slug:"tag-a", tags:["原标签"]});
  await writeUserArticle({...article, slug:"tag-b", tags:["1","2","3","4","5","6"]});
  assert.ok(batchArticleTag(["tag-a","tag-b"], "新增", false).error);
  assert.deepEqual((await readUserArticles("tag-a"))["tag-a"].tags,["原标签"]);
  assert.equal(batchArticleTag(["tag-a"], "新增", false).count,1);
  assert.equal(batchArticleTag(["tag-a"], "新增", false).count,0);
  assert.equal(batchArticleTag(["tag-a"], "新增", true).count,1);
  const saved=(await readUserArticles("tag-a"))["tag-a"];
  assert.deepEqual(saved.tags,["原标签"]);
  assert.equal(saved.publishedAt, article.publishedAt);
  await deleteArticle("tag-a");
  await deleteArticle("tag-b");
});

test("网站统计按时间范围去重，区分页面浏览、阅读、互动和回访", async () => {
  const { siteMetrics, dayStart, pageTrend, insights } = await import("../src/lib/server/site-metrics.ts");
  const today=dayStart(1);
  db.exec("SAVEPOINT metrics_fixture");
  try {
    db.prepare("INSERT INTO audience VALUES(?,?,?,?),(?,?,NULL,NULL)").run("a",today,today,today,"b",dayStart(9));
    const add=db.prepare("INSERT INTO activity VALUES(?,?,?,?)");
    for(const [kind,n] of Object.entries({pv:5,article:2,end:1,seconds:50,timed:2,search:3}))add.run(today,kind,"test",n);
    assert.deepEqual(siteMetrics(7),{pv:5,uv:1,reads:2,average:"25 秒",completion:"50%",engagement:"100%",returning:"100%",searches:3});
    assert.equal(siteMetrics(30).uv,2);
    assert.equal(siteMetrics(0).returning,"50%");
    assert.equal(pageTrend().at(-1).value,5);
    assert.deepEqual(insights(7).map(row=>row.kind),["pv","search"]);
    assert.deepEqual(insights(7,true).map(row=>row.kind),["article","end"]);
  } finally {
    db.exec("ROLLBACK TO metrics_fixture; RELEASE metrics_fixture");
  }
});

test("素材删除保护覆盖封面、回收站、草稿和分享", async () => {
  const create = () => media.saveMedia("image", new File(["test"], "test.png", { type: "image/png" }), Buffer.from("test"));
  const item = create();
  await writeUserArticle({ ...article, slug: "old", coverImage: item.url });
  await deleteArticle("old");
  db.prepare("INSERT INTO drafts(key,title,content,savedAt) VALUES ('new','draft',?,'1')").run(item.url);
  addShare({ kind: "image", text: "Photo", title: "", url: item.url });
  const refs = media.listLibrary().find(i => i.id === item.id).references;
  assert.equal(refs.length, 3);
  assert.ok(refs.some(r => r.deleted));
  assert.equal(media.deleteMedia(item.id).references.length, 3);
  const extra=create();
  addShare({kind:"image",title:"",text:"组图",url:item.url,gallery:[extra.url]});
  assert.equal(media.deleteMedia(extra.id).references.length,1);
  const free = create();
  assert.equal(media.deleteMedia(free.id), true);
  assert.equal(fs.existsSync(path.join(media.UPLOAD_DIR, free.filename)), false);
});

test("公开搜索跨行内标签匹配，隐藏定时与已删除内容", async () => {
  await writeUserArticle({ ...article, slug: "public" });
  await writeUserArticle({ ...article, slug: "future", publishedAt: "2099-01-01T00:00:00Z" });
  addShare({ kind: "link", title: "Link", text: "ShareMatch", url: "https://example.org" });
  const hidden = addShare({ kind: "link", title: "Hidden", text: "ShareMatch", url: "https://example.org" });
  db.prepare("UPDATE shares SET deletedAt='1' WHERE id=?").run(hidden.id);
  const search = async q => (await GET(new Request("http://localhost/api/search?q=" + q))).json();
  const result = await search("match");
  assert.deepEqual(result.articles.map(a => a.slug), ["public"]);
  assert.deepEqual(result.tags, ["TagMatch"]);
  assert.deepEqual(result.shares, []);
  const editor = await search("match&scope=articles");
  assert.deepEqual(editor.articles.map(a => a.slug), ["public"]);
  assert.deepEqual(editor.tags, []);
  assert.deepEqual(editor.shares, []);
  assert.equal((await search("BODYMATCH")).articles[0].context, "bodyMatch");
  assert.equal((await GET(new Request("http://localhost/api/search?q="))).status, 400);
});

test("文章与分享批量删除可恢复，重复选择或过期列表整批不删除", async () => {
  for (const kind of ["article", "share"]) {
    const ids = [];
    for (const slug of ["batch-one", "batch-two"]) {
      if (kind === "article") {
        await writeUserArticle({ ...article, slug });
        ids.push(slug);
      } else {
        ids.push(addShare({ kind: "link", title: slug, text: slug, url: "https://example.org" }).id);
      }
    }
    const trashed = () => listTrash().filter(row => row.kind === kind && ids.includes(row.id));
    assert.equal(trashBatch(kind, []), false);
    assert.equal(trashBatch(kind, [ids[0], ids[0]]), false);
    assert.equal(trashBatch(kind, [ids[0], "missing"]), false);
    assert.equal(trashed().length, 0);
    assert.equal(trashBatch(kind, ids), true);
    assert.equal(trashed().length, 2);
    assert.ok(restoreItem(kind, ids[0]));
    assert.equal(trashBatch(kind, ids), false);
    assert.equal(trashed().length, 1);
    assert.ok(restoreItem(kind, ids[1]));
    assert.equal(trashed().length, 0);
  }
});

test("通知队列并发领取、临时故障重试、成功出队、永久失败和重试上限", async t => {
  Object.assign(process.env, { SMTP_HOST: "smtp.invalid", SMTP_USER: "test", SMTP_PASS: "test" });
  let status = 451;
  const ids = [];
  t.mock.method(nodemailer, "createTransport", () => ({ async sendMail(message) {
    ids.push(message.messageId);
    if (status) throw Object.assign(new Error("mock SMTP"), { responseCode: status });
  }}));
  const enqueue = () => mail.sendReplyNotification({ to: "test@example.org", toNickname: "test", replierNickname: "test",
    articleTitle: "title", articleUrl: "https://example.org", replyContent: "reply", originalContent: "original" });
  const advance = () => db.exec("UPDATE mail_queue SET dueAt=0");
  assert.ok(await enqueue());
  await Promise.all([mail.processMailQueue(), mail.processMailQueue()]);
  assert.equal(ids.length, 1);
  assert.equal(mail.pendingMailCount(), 1);
  status = 0;
  advance();
  await mail.processMailQueue();
  assert.equal(ids[0], ids[1]);
  assert.equal(mail.pendingMailCount(), 0);
  status = 550;
  await enqueue();
  await mail.processMailQueue();
  assert.equal(mail.pendingMailCount(), 0);
  status = 421;
  await enqueue();
  for (const minutes of [1, 5, 30]) {
    const start = Date.now();
    await mail.processMailQueue();
    assert.ok(db.prepare("SELECT dueAt FROM mail_queue").get().dueAt >= start + minutes * 60000);
    advance();
  }
  await mail.processMailQueue();
  assert.equal(mail.pendingMailCount(), 0);
  assert.equal(ids.length, 7);
});

test("游客身份、认领、撤回、表情幂等与独立收藏",async()=>{
  const {issueLink,consumeLink}=await import("../src/lib/server/guest.ts");
  const {publishComment,withdraw}=await import("../src/lib/server/discussion.ts");
  const {voteEmoji,readArticleEmojis}=await import("../src/lib/server/store.ts");
  const {findShare}=await import("../src/lib/server/shares.ts");
  const slug="interaction-tests";
  await writeUserArticle({...article,slug});
  const email="claim@example.org";
  const visitor=crypto.randomUUID();
  const comment={articleSlug:slug,id:crypto.randomUUID(),nickname:"读者",content:"测试",likes:0,createdAt:new Date().toISOString()};
  await publishComment({comment,visitor,email,shareId:"",notify:false},"http://localhost");
  const token=issueLink(email,visitor,null);
  assert.equal(consumeLink(token,"wrong"),null);
  assert.equal(consumeLink(token,visitor).id,visitor);
  assert.equal(consumeLink(token,visitor),null);
  assert.equal(consumeLink(issueLink(email,"second",null),"second").id,visitor);
  assert.equal(withdraw(comment.id,"other",false),false);
  assert.equal(withdraw(comment.id,visitor,false),true);
  for(const add of [true,false]){
    voteEmoji(slug,visitor,"🔥",add);
    voteEmoji(slug,visitor,"🔥",add);
    assert.equal((await readArticleEmojis(slug))["🔥"]||0,Number(add));
  }
  const film=addShare({kind:"movie",title:"示例",text:"观后感",url:"",shelfOnly:1,detail:"动画"});
  assert.equal(findShare(film.id).shelfOnly,1);
});

test("定时分享在公开列表、详情、搜索和互动统计同步生效，剧透不进入摘要",async()=>{
  const {findShare,shareStats,listShares,updateShare}=await import("../src/lib/server/shares.ts");
  const {searchSite}=await import("../src/lib/server/site-search.ts");
  const info={kind:"movie",title:"午夜场刊",text:"结局秘密",url:"",attributes:{pinned:true,category:"动画",score:9,spoiler:true}};
  const {id}=addShare(info,new Date(Date.now()+86400000).toISOString());
  assert.equal(findShare(id),undefined);
  assert.equal(findShare(id,true).attributes.score,9);
  assert.equal(listShares(undefined,true).some(s=>s.id===id),true);
  assert.equal(searchSite([],listShares(),info.title).shares.length,0);
  assert.equal(shareStats("anon")[id],undefined);
  updateShare(id,info,new Date(Date.now()-1000).toISOString());
  assert.equal(findShare(id).attributes.pinned,true);
  assert.equal(shareStats("anon")[id].likes,0);
  assert.equal(searchSite([],listShares(),info.title).shares[0].context,"");
  assert.equal(searchSite([],listShares(),info.text).shares.length,0);
});

test("只接续认领设备同邮箱的互动，通知仅由本人修改，退订在出队前再次生效",async t=>{
  const {visitorHistory,setVisitorPreference}=await import("../src/lib/server/visitor-center.ts");
  const {publishComment}=await import("../src/lib/server/discussion.ts");
  const {issueLink,consumeLink}=await import("../src/lib/server/guest.ts");
  const email="owner@example.org";
  const slug="own-history";
  await writeUserArticle({...article,slug});
  const identity=consumeLink(issueLink(email,"home",null),"home").id;
  const send=async(visitor,shareId="",parentId=undefined,address=email)=>{
    const comment={articleSlug:shareId?"share:"+shareId:slug,id:crypto.randomUUID(),nickname:"同名",content:"留言",likes:0,createdAt:new Date().toISOString(),parentId};
    await publishComment({comment,visitor,email:address,shareId,notify:true},"http://localhost");
    return comment.id;
  };
  const share=addShare({kind:"text",title:"",text:"记事",url:""});
  const id=await send("mobile");
  await send("mobile",share.id);
  await send("unknown");
  assert.equal(visitorHistory(identity).entries.length,0);
  assert.equal(setVisitorPreference("mobile",{topic:"*",notify:false}),false);
  assert.equal(consumeLink(issueLink(email,"mobile",null),"mobile").id,identity);
  assert.equal(visitorHistory(identity).entries.length,2);
  assert.equal(visitorHistory("unknown").entries.length,1);
  assert.equal(setVisitorPreference("unknown",{id,notify:false}),false);
  assert.equal(setVisitorPreference(identity,{id,notify:false}),true);
  assert.equal(visitorHistory(identity).entries.find(c=>c.id===id).notify,false);
  assert.equal(setVisitorPreference(identity,{id,notify:true}),true);
  Object.assign(process.env,{SMTP_HOST:"smtp.invalid",SMTP_USER:"test",SMTP_PASS:"test"});
  let delivered=0;
  t.mock.method(nodemailer,"createTransport",()=>({async sendMail(){delivered++}}));
  await send("reply","",id,"other@example.org");
  assert.equal(visitorHistory(identity).entries.filter(c=>c.reply).length,1);
  assert.equal(mail.pendingMailCount(),1);
  assert.equal(setVisitorPreference(identity,{topic:"*",notify:false}),true);
  db.exec("UPDATE mail_queue SET dueAt=0");
  await mail.processMailQueue();
  assert.equal(delivered,0);
  assert.equal(mail.pendingMailCount(),0);
  assert.equal(setVisitorPreference(identity,{topic:"*",notify:true}),true);
  consumeLink(issueLink(email,null,slug),"other");
  assert.deepEqual(visitorHistory(identity).mutes,[slug]);
  assert.equal(setVisitorPreference(identity,{topic:slug,notify:true}),true);
  assert.deepEqual(visitorHistory(identity).mutes,[]);
});

test("手动重试保留次数限制，不暴露收件人，也不发送过期认领邮件",async t=>{
  Object.assign(process.env,{SMTP_HOST:"smtp.invalid",SMTP_USER:"test",SMTP_PASS:"test"});
  let attempts=0;
  t.mock.method(nodemailer,"createTransport",()=>({async sendMail(){
    if(++attempts===1)throw Object.assign(Error("temporary"),{responseCode:451});
  }}));
  await mail.sendReplyNotification({to:"retry@example.org",toNickname:"访客",replierNickname:"博主",articleTitle:"文章",articleUrl:"https://example.org",replyContent:"回复",originalContent:"问题"});
  await mail.processMailQueue();
  const [job]=mail.queuedMail();
  assert.equal(job.attempts,1);
  assert.equal(job.recipient,"r***@example.org");
  assert.equal(mail.retryMail(job.id),true);
  assert.equal(mail.retryMail(job.id),false);
  db.prepare("INSERT INTO mail_queue(id,payload,dueAt) VALUES(?,?,0)").run("expired",JSON.stringify({claim:"missing",to:"expired@example.org"}));
  await mail.processMailQueue();
  assert.equal(attempts,2);
  assert.equal(mail.pendingMailCount(),0);
});

test("分类别名与作品名组合查询，保留剧透保护",async()=>{
  const {searchSite}=await import("../src/lib/server/site-search.ts");
  const rows=[
    {kind:"music",title:"星河 · 房东的猫",text:"晚风"},
    {kind:"movie",title:"海边",text:"结局",attributes:{spoiler:true}},
    {kind:"game",title:"旅途",text:"",attributes:{platform:"Switch"}}
  ];
  const titles=q=>searchSite([],rows,q).shares.map(s=>s.title);
  assert.deepEqual(titles("音乐 房东"),["星河 · 房东的猫"]);
  assert.deepEqual(titles("游戏 switch"),["旅途"]);
  assert.deepEqual(titles("电影"),["海边"]);
  assert.deepEqual(titles("放映室 结局"),[]);
  assert.deepEqual(titles("唱片架"),titles("music"));
});

test("分享分组改名与移除按类型隔离，过期选择不更新，保留封面和回收站", async()=>{
  const {changeShareGroup,findShare,deleteShare}=await import("../src/lib/server/shares.ts");
  const create=(kind)=>addShare({kind,text:"test",title:"demo",url:"https://example.org",
    attributes:{category:"测试同名",cover:"cover.png",pinned:true}});
  const a=create("link"),b=create("link"),c=create("music"),d=create("link");
  deleteShare(d.id);
  assert.equal(changeShareGroup("link","测试同名","改名",[a.id]),false);
  assert.equal(findShare(a.id).attributes.category,"测试同名");
  assert.equal(changeShareGroup("link","测试同名","改名",[a.id,b.id]),true);
  assert.deepEqual(findShare(a.id).attributes,{category:"改名",cover:"cover.png",pinned:true});
  assert.equal(findShare(c.id).attributes.category,"测试同名");
  assert.equal(changeShareGroup("link","改名","",[a.id,b.id]),true);
  assert.equal(findShare(b.id).attributes.category,"");
  restoreItem("share",d.id);
  assert.equal(findShare(d.id).attributes.category,"测试同名");
  const game=addShare({kind:"game",text:"test",title:"test",url:"",attributes:{platform:"主机"}});
  assert.equal(changeShareGroup("game","主机","PC",[game.id]),true);
  assert.equal(findShare(game.id).attributes.platform,"PC");
});
