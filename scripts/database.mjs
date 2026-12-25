// Node 24. 让命令行和 Next.js 共用同一套 TypeScript 数据层。
import { registerSource } from "./register-source.mjs";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

registerSource();

const [mode, key] = process.argv.slice(2);
const original = process.cwd();
const test = mode === "test" || mode === "test-copy";
const temp = test ? mkdtempSync(join(tmpdir(), "moon-test-")) : null;
let db;
try {
  if (test) {
    mkdirSync(join(temp,"data"));
    if (mode === "test-copy") {
      const source = new DatabaseSync(key ?? "data/moon.db",{readOnly:true});
      source.prepare("VACUUM INTO ?").run(join(temp,"data","moon.db"));
      source.close();
    }
    process.chdir(temp);
  } else if (!["migrate","list-deleted","restore-article","restore-comment"].includes(mode)) {
    throw new Error("请选择 migrate, list-deleted, test, test-copy, restore-article 或 restore-comment");
  }
  const { getDb } = await import("../src/lib/server/db.ts");
  db = getDb();
  const store = await import("../src/lib/server/store.ts");
  if (test) {
    const slug = crypto.randomUUID();
    const now = new Date().toISOString();
    const article = {slug,title:"Test",content:"Hello",excerpt:"",tags:[slug,"A",slug],
      author:{name:"Test"},publishedAt:now,readingTime:1,views:5,rating:0,ratingCount:0};
    await store.writeUserArticle(article);
    await store.bumpArticleViews(slug);
    await store.writeUserArticle(article);
    const read = async () => (await store.readUserArticles(slug))[slug];
    assert.equal((await read()).views,6);
    assert.deepEqual((await read()).tags,[slug,"A"]);
    assert.equal(store.removeArticleTag(slug),1);
    assert.deepEqual((await read()).tags,["A"]);
    // 与公开接口共用投票逻辑，重复操作不改变总数。
    for (const [voter, add, count] of [
      ["a", true, 1], ["a", true, 1], ["b", true, 2],
      ["a", false, 1], ["a", false, 1], ["b", false, 0],
    ]) {
      assert.equal(store.voteEmoji(slug, voter, "👍", add), true);
      assert.equal((await store.readArticleEmojis(slug))["👍"], count);
    }
    assert.equal(store.voteEmoji(slug, "a", "unknown", true), false);
    const savedAt = Date.now();
    await store.writeDraft({key:slug,title:"draft",content:"",tags:[],savedAt});
    assert.equal((await store.readDrafts())[slug].savedAt,savedAt);
    const comment = {id:slug,articleSlug:slug,nickname:"before",content:"test",createdAt:now,likes:0};
    await store.appendUserComment(comment,slug,"old@example.org");
    await store.appendUserComment({...comment,id:slug+"1",parentId:slug,nickname:"after"},slug,"new@example.org");
    assert.equal(await store.readCommentEmail(slug),"old@example.org");
    assert.equal(await store.readVisitorEmail(slug),"new@example.org");
    assert.equal((await read()).commentCount,2);
    const { listTrash, restoreItem } = await import("../src/lib/server/recycle.ts");
    for (const liked of [true,true,false,false]) {
      assert.equal(store.setCommentLike(slug,undefined,slug,liked),Number(liked));
    }
    assert.ok(await store.deleteUserComment(slug));
    assert.ok(listTrash().some(row=>row.id===slug && row.kind==="comment"));
    assert.equal((await read()).commentCount,0);
    assert.ok(store.restoreComment(slug));
    await store.deleteArticle(slug);
    assert.equal(await read(),undefined);
    assert.equal((await store.readUserComments())[slug],undefined);
    assert.ok(store.restoreArticle(slug));
    assert.equal((await read()).commentCount,2);
    db.prepare("UPDATE articles SET slug=? WHERE slug=?").run(slug+"2",slug);
    assert.equal((await store.readUserComments())[slug+"2"].length,2);
    assert.deepEqual(Object.keys(await store.readUserComments(slug+"2")), [slug+"2"]);
    assert.deepEqual(Object.keys(await store.readUserComments(slug)), []);
    const {getCommentsForArticle} = await import("../src/lib/server/articles-server.ts");
    const thread = await getCommentsForArticle(slug+"2");
    assert.equal(thread.length,2);
    assert.ok(thread.every(c=>c.articleSlug===slug+"2" && !("emailSnapshot" in c)));
    assert.deepEqual(await getCommentsForArticle(slug),[]);
    assert.throws(()=>db.exec("INSERT INTO article_stats(articleId) VALUES(-1)"),/FOREIGN KEY/);
    db.prepare("DELETE FROM articles WHERE slug=?").run(slug+"2");
    assert.equal(db.prepare("SELECT 1 FROM comments WHERE id=?").get(slug),undefined);
    const shares = await import("../src/lib/server/shares.ts");
    const add = () => shares.addShare({kind:"link",text:"分享",title:"示例",url:"https://example.org"}).id;
    const a = add(), b = add();
    if (mode === "test") {
      const {getArticleRanking} = await import("../src/lib/server/articles-server.ts");
      await store.writeUserArticle({...article,slug:slug+"-cold",views:0});
      const [cold] = await getArticleRanking();
      assert.equal(cold.views,0);
      assert.equal(cold.publishedAt,now);
      assert.ok(!("content" in cold));
      await store.writeUserArticle({...article,slug:slug+"-later",publishedAt:"2999-01-01T00:00:00Z"});
      assert.deepEqual((await getArticleRanking()).map(a=>a.slug), [cold.slug]);
      await store.deleteArticle(slug+"-later");
      await store.bumpArticleViews(slug+"-cold");
      assert.equal((await getArticleRanking())[0].views,1);
      for (let i=0;i<6;i++) await store.writeUserArticle({...article,slug:slug+"-rank"+i,views:i});
      assert.deepEqual((await getArticleRanking()).map(item=>item.views).sort((a,b)=>b-a),[5,4,3,2,1,1,0]);
      assert.deepEqual(shares.getShareOverview(),{total:2,hot:[]});
      const liked = add(), discussed = add();
      shares.setShareLike(liked,slug,true);
      assert.equal(shares.getShareOverview().hot[0].id,liked);
      store.appendShareComment(discussed,{...comment,id:crypto.randomUUID(),isAuthor:true},undefined,"");
      assert.equal(shares.getShareOverview().hot.length,1);
      const guestId = crypto.randomUUID();
      store.appendShareComment(discussed,{...comment,id:guestId},undefined,"test@example.org");
      assert.equal(shares.getShareOverview().hot.find(item=>item.id===discussed).comments,1);
      shares.deleteShareComment(guestId);
      assert.equal(shares.getShareOverview().hot[0].id,liked);
      shares.deleteShare(liked);
      assert.equal(shares.getShareOverview().hot.length,0);
    }
    assert.equal(shares.setShareLike(a,slug,true),1);
    assert.equal(shares.setShareLike(a,slug,true),1);
    assert.equal(shares.setShareLike(a,slug,false),0);
    assert.equal(shares.setShareLike(a,slug,true),1);
    store.appendShareComment(a,comment,slug,"share@example.org");
    const reply = {...comment,id:slug+"-reply",parentId:comment.id};
    assert.throws(()=>store.appendShareComment(b,reply,slug,"other@example.org"),/FOREIGN KEY/);
    assert.equal(await store.readVisitorEmail(slug),"share@example.org");
    store.appendShareComment(a,reply,slug,"share@example.org");
    assert.equal(shares.shareReplyTarget(a,reply.id)?.nickname,reply.nickname);
    assert.ok(!shares.shareReplyTarget(b,reply.id));
    store.appendShareComment(a,{...comment,id:slug+"-followup",parentId:reply.id},slug,"share@example.org");
    assert.equal(shares.shareComments(a).find(c=>c.id===slug+"-followup")?.parentId,reply.id);
    assert.equal(store.setCommentLike(reply.id,a,slug,true),1);
    assert.deepEqual(shares.shareStats(slug)[a],{likes:1,liked:true,comments:3});
    assert.equal(shares.shareStats(slug+"2")[a].liked,false);
    assert.equal(shares.shareComments(b).length,0);
    assert.equal(shares.shareComments(a).some(c=>"email" in c),false);
    const { isValidEmail } = await import("../src/lib/utils.ts");
    assert.ok(isValidEmail("reader+moon@example.org"));
    for (const address of ["bad", "a..b@example.org", "x@-bad.com", "a@abc.com,b@abc.com"]) {
      assert.equal(isValidEmail(address),false);
    }
    await store.writeUserArticle(article);
    const post = {...comment,id:crypto.randomUUID(),nickname:"guest-"+slug};
    const guest = await store.appendUserComment(post,undefined,"reader@example.org");
    assert.ok(guest);
    const sharePost = {...post,id:crypto.randomUUID()};
    assert.equal(store.appendShareComment(b,sharePost,guest,"Reader@Example.org"),guest);
    assert.equal(db.prepare("SELECT visitorId FROM share_comments WHERE id=?").get(sharePost.id).visitorId,guest);
    assert.notEqual(store.appendShareComment(b,{...post,id:crypto.randomUUID()},undefined,"reader@example.org"),guest);
    assert.notEqual(store.appendShareComment(b,{...post,id:crypto.randomUUID(),nickname:"other-"+slug},undefined,"reader@example.org"),guest);
    assert.notEqual(store.appendShareComment(b,{...post,id:crypto.randomUUID()},undefined,"second@example.org"),guest);
    assert.equal(store.setCommentLike(reply.id,a,slug,true),1);
    const original = shares.findShare(a);
    const edit = {kind:"link",title:"新标题",text:"修改分享",url:"https://example.org/edit"};
    assert.deepEqual({...shares.updateShare(a,edit)},{...original,...edit});
    assert.equal(shares.shareComments(a).length,3);
    assert.equal(shares.shareStats(slug)[a].likes,1);
    assert.ok(shares.deleteShareComment(reply.id));
    assert.equal(shares.shareComments(a).length,1);
    assert.ok(shares.deleteShareComment(slug));
    assert.ok(!restoreItem("reply",reply.id));
    shares.deleteShare(a);
    assert.equal(shares.updateShare(a,edit),undefined);
    assert.ok(!restoreItem("reply",slug));
    assert.ok(listTrash().some(row=>row.id===slug && row.blocked));
    assert.equal(shares.shareComments(a).length,0);
    assert.ok(restoreItem("share",a));
    assert.ok(restoreItem("reply",slug));
    assert.equal(shares.shareComments(a).length,1);
    assert.ok(restoreItem("reply",reply.id));
    assert.deepEqual(shares.shareStats(slug)[a],{likes:1,liked:true,comments:3});

    const { readerSummary, anonymizeReader } = await import("../src/lib/server/readers.ts");
    const { purgeItem } = await import("../src/lib/server/recycle.ts");
    const { commentTree } = await import("../src/lib/comment-tree.ts");
    const tree = shares.shareComments(a);
    assert.deepEqual(commentTree(tree,new Set()).rows.map(r=>r.depth), [0,1,2]);
    assert.deepEqual(commentTree(tree,new Set([reply.id])).rows.map(r=>r.depth), [0,1]);
    const summary = readerSummary(7);
    const reader = summary.readers.find(r=>r.id===guest);
    assert.equal(reader.articles,1);
    assert.equal(reader.shares,1);
    assert.equal(reader.excerpt,sharePost.content);
    assert.equal(reader.email.toLowerCase(),"r***@example.org");
    assert.equal(summary.readers.filter(r=>r.nickname===post.nickname).length,3);
    assert.equal(readerSummary(7,Date.now()+9*86400000).readers.find(r=>r.id===guest).articles,0);
    assert.equal(anonymizeReader(guest,"old"),false);
    await store.deleteUserComment(post.id);
    assert.ok(anonymizeReader(guest,reader.updatedAt));
    assert.ok(restoreItem("comment",post.id));
    assert.equal(await store.readCommentEmail(post.id),"");
    assert.equal(shares.shareReplyTarget(b,sharePost.id).email,null);
    assert.equal(shares.shareReplyTarget(b,sharePost.id).nickname,"匿名访客");
    assert.equal(readerSummary(0).readers.filter(r=>r.nickname===post.nickname).length,2);
    const trash = (kind,id) => listTrash().find(row=>row.kind===kind && row.id===id);
    assert.equal(purgeItem("share",a,now),false);
    assert.ok(shares.deleteShareComment(reply.id));
    assert.equal(purgeItem("reply",reply.id,"stale"),false);
    assert.ok(purgeItem("reply",reply.id,trash("reply",reply.id).deletedAt));
    assert.equal(shares.shareComments(a).length,1);
    assert.equal(db.prepare("SELECT 1 FROM share_comment_votes WHERE commentId=?").get(reply.id),undefined);
    shares.deleteShare(a);
    assert.ok(purgeItem("share",a,trash("share",a).deletedAt));
    assert.equal(restoreItem("share",a),false);
    assert.equal(db.prepare("SELECT 1 FROM share_likes WHERE shareId=?").get(a),undefined);
    assert.ok(await store.deleteUserComment(post.id));
    assert.ok(purgeItem("comment",post.id,trash("comment",post.id).deletedAt));
    await store.deleteArticle(slug);
    assert.ok(purgeItem("article",slug,trash("article",slug).deletedAt));
    assert.equal((await store.readDrafts())[slug],undefined);
    assert.equal(db.prepare("SELECT count(*) n FROM sqlite_schema WHERE type='trigger' AND sql LIKE '%studio_activity%'").get().n, 0);
  }
  if (test) {
    const names = db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(row=>row.name);
    for (const old of ["films","tracks","comment_like_overrides","deleted_comments","studio_activity"]) {
      assert.ok(!names.includes(old), "发现废弃表 " + old);
    }
  }
  if (mode === "list-deleted") {
    console.table(db.prepare("SELECT slug,title,deletedAt FROM articles WHERE deletedAt IS NOT NULL AND legacyStub=0").all());
    console.table(db.prepare(`SELECT a.slug,c.id,c.deletedAt FROM comments c JOIN articles a ON a.id=c.articleId
      WHERE c.deletedBy=c.id AND a.legacyStub=0`).all());
  }
  if (mode === "restore-article") assert.ok(key && store.restoreArticle(key),"文章无法恢复");
  if (mode === "restore-comment") assert.ok(key && store.restoreComment(key),"请先恢复文章及上级评论");
  assert.equal(db.prepare("PRAGMA user_version").get().user_version,3);
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check,"ok");
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(),[]);
  console.log(mode,"OK");
} finally {
  db?.close();
  if (temp) {
    process.chdir(original);
    rmSync(temp,{recursive:true,force:true});
  }
}
