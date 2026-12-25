import {test} from "node:test";
import assert from "node:assert/strict";
import {messageLink,backToMessages} from "../src/lib/message-links.ts";

test("消息来源直达文章或分享，返回时保留筛选和原评论",()=>{
  for(const slug of ["文章 A","share:share-01"]){
    const url=new URL(messageLink({articleSlug:slug,id:"note1"},{filter:"pending",topic:slug,sort:"likes"}),"https://example.org");
    assert.equal(decodeURIComponent(url.pathname),slug.startsWith("share:")?"/about":"/articles/"+slug);
    if(slug.startsWith("share:"))assert.equal(url.searchParams.get("share"),"share-01");
    assert.equal(url.hash,"#comment-note1");
    const back=new URL(backToMessages(Object.fromEntries(url.searchParams)),url);
    assert.equal(back.pathname,"/studio/messages");
    assert.equal(back.searchParams.get("topic"),slug);
    assert.equal(back.searchParams.get("filter"),"pending");
    assert.equal(back.searchParams.get("sort"),"likes");
    assert.equal(back.hash,"#message-note1");
  }
  assert.equal(backToMessages({}),undefined);
});
