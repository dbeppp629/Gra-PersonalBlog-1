import assert from "node:assert/strict";
import { test } from "node:test";
import { registerSource } from "../scripts/register-source.mjs";

registerSource();
const { blankDraft, updateSource, editDraft, serializeDraft, restoreDraft, hasShareDraft, fileError } =
  await import("../src/lib/share-draft.ts");
const { classifyMessages, messageLink, backToMessages } = await import("../src/lib/message-links.ts");
const { formatRelativeTime, formatTime } = await import("../src/lib/utils.ts");

test("切换分享类型独立保留资料，草稿只持久化可恢复的内容", () => {
  const empty = blankDraft("text");
  assert.equal(hasShareDraft(empty), false);
  const song = updateSource(empty, { title:"曲名", url:"12345", fields:{ category:"日常" } }, "music");
  const photo = new File(["bytes"], "one.png", { type:"image/png" });
  const draft = updateSource({ ...song, text:"说明", pinned:true, schedule:"2030-01-02T10:00" },
    { url:"/uploads/a.png", gallery:["/uploads/b.png"], extra:[photo] }, "image");
  assert.equal(hasShareDraft(draft), true);
  assert.equal(song.kind, "music");
  assert.equal(song.sources.image, undefined);
  const payload = serializeDraft(draft);
  assert.equal(payload.includes('"extra"'), false);
  const saved = restoreDraft(payload, "text");
  assert.equal(saved.kind, "image");
  assert.equal(saved.pinned, true);
  assert.equal(saved.schedule, draft.schedule);
  assert.deepEqual(saved.sources.music, song.sources.music);
  assert.deepEqual(saved.sources.image, { ...draft.sources.image, extra:[] });
  assert.equal(updateSource(saved, {}, "music").text, "说明");
});

test("旧分享草稿和已有分享都能转换到分类型编辑表单", () => {
  const restored = restoreDraft(JSON.stringify({ kind:"game", fields:{ pinned:true, hours:0 },
    title:"作品", shelfOnly:true, text:"评价" }), "image");
  assert.equal(restored.pinned, true);
  assert.equal(restored.sources.game.shelfOnly, true);
  assert.deepEqual(restored.sources.game.fields, { hours:0 });
  const edited = editDraft({ kind:"game", title:"作品", text:"评价", url:"", shelfOnly:1,
    attributes:{ pinned:true, hours:0 } }, "");
  assert.deepEqual(restored, edited);
  assert.deepEqual(restoreDraft('{"kind":"constructor"}', "text"), blankDraft("text"));
});

test("追加图片、格式和大小使用上传服务的限制", () => {
  const photo = { size:15 * 1024 * 1024, type:"image/png" };
  assert.equal(fileError([photo], "image", 8), "");
  assert.match(fileError([photo, photo], "image", 8), /九张/);
  assert.match(fileError([{ ...photo, size:photo.size+1 }], "image"), /15 MB/);
  assert.match(fileError([{ ...photo, size:0 }], "image"), /空/);
  assert.match(fileError([photo], "video"), /MP4/);
  assert.match(fileError([photo,photo], "video"), /一段/);
});

test("工作台和消息列表共用待回复口径，撤回、博主回复和标记无需回复的留言不会重复计入", () => {
  const items = [
    { id:"1", content:"提问" },
    { id:"2", content:"答复", isAuthor:true, parentId:"1" },
    { id:"3", content:"追问", parentId:"2" },
    { id:"4", content:"此评论已撤回" },
    { id:"5", content:"不用回复" },
  ];
  const counts = classifyMessages(items, ["5"]);
  assert.deepEqual(counts.visitors.map(c => c.id), ["1","3","5"]);
  assert.deepEqual(counts.pending.map(c => c.id), ["3"]);
  assert.equal(counts.answered.has("1"), true);
});

test("文章和分享详情能带着筛选条件回到对应消息", () => {
  for (const topic of ["日常", "share:123"]) {
    const params = { filter:"unread", topic, sort:"oldest", source:topic.startsWith("share:") ? "share" : "article" };
    const url = new URL(messageLink({ id:"1", articleSlug:topic }, params), "http://localhost");
    assert.equal(url.hash, "#comment-1");
    assert.equal(url.searchParams.get("share"), topic.startsWith("share:") ? "123" : null);
    const back = backToMessages(Object.fromEntries(url.searchParams));
    assert.equal(back, "/studio/messages?" + new URLSearchParams({filter:params.filter,source:params.source,topic,sort:params.sort}) + "#message-1");
  }
});

test("未满一年的日期不会显示为零年前，无效时间显示占位符", () => {
  assert.equal(formatRelativeTime(new Date(0), 364 * 86400000), "12 个月前");
  assert.equal(formatRelativeTime(new Date(0), 365 * 86400000), "1 年前");
  assert.equal(formatTime("invalid"), "—");
});
