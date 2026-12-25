import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import nodemailer from "nodemailer";
import { registerSource } from "../scripts/register-source.mjs";

const root = process.cwd();
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "moon-claims-"));
process.chdir(sandbox);
const hooks = registerSource();
const {getDb} = await import("../src/lib/server/db.ts");
const {digest, issueLink, consumeLink} = await import("../src/lib/server/guest.ts");
const {requestClaim, verifyClaim, pendingClaim, clearClaims} = await import("../src/lib/server/mail-claim.ts");
const mail = await import("../src/lib/server/mail.ts");
const {readMailLogs} = await import("../src/lib/server/store.ts");
const {visitorPreferences} = await import("../src/lib/server/visitor-center.ts");
const db = getDb();
const email = "reader@example.org";
const received = [];
const send = (visitor="device", address=email) => requestClaim(visitor,address,"127.0.0.1");
const extract = () => received.at(-1).text.match(/\b\d{6}\b/)[0];
const wrong = code => code === "111111" ? "222222" : "111111";
const advance = () => db.prepare("DELETE FROM action_limits WHERE bucket=?").run(digest("claim-device:device"));
const accepted = {accepted:[email], rejected:[], response:"250 2.0.0 accepted"};

beforeEach(t => {
  db.exec("DELETE FROM reader_tokens; DELETE FROM mail_queue; DELETE FROM mail_logs; DELETE FROM action_limits; DELETE FROM confirmed_readers;");
  received.length = 0;
  delete process.env.SITE_URL;
  Object.assign(process.env,{SMTP_HOST:"smtp.invalid",SMTP_USER:"moon@example.org",SMTP_PASS:"fixture",SMTP_FROM:"MOON <moon@example.org>"});
  t.mock.method(nodemailer,"createTransport",()=>({async sendMail(message) {
    received.push(message);
    return accepted;
  }}));
});
after(()=>{
  db.close();
  hooks.deregister();
  process.chdir(root);
  fs.rmSync(sandbox,{recursive:true,force:true});
});

test("访客登录与评论使用相同的本机资料，不发信也不接管同邮箱的其他身份",async()=>{
  const {readVisitorNickname,readVisitorEmail} = await import("../src/lib/server/store.ts");
  const {loginVisitor,visitorHistory} = await import("../src/lib/server/visitor-center.ts");
  delete process.env.SMTP_HOST;
  assert.ok(loginVisitor("home","  月光  ","  READER@example.org  ").ok);
  assert.equal(await readVisitorNickname("home"),"月光");
  assert.equal(await readVisitorEmail("home"),email);
  assert.equal((await visitorPreferences("home")).confirmed,false);
  assert.equal((await visitorPreferences("home")).mail,false);
  assert.equal(mail.pendingMailCount(),0);
  assert.equal(visitorHistory("home").entries.length,0);
  const owner=consumeLink(issueLink(email,"home",null),"home");
  assert.equal(owner.id,"home");
  assert.ok(loginVisitor("fresh","新访客",email).ok);
  assert.equal((await visitorPreferences("fresh")).confirmed,false);
  assert.equal(await readVisitorNickname("home"),"月光");
  assert.equal(loginVisitor("home","更名","other@example.org").status,409);
  assert.equal(await readVisitorEmail("home"),email);
  assert.equal(loginVisitor("fresh","更名","other@example.org").status,409);
  assert.equal(await readVisitorEmail("fresh"),email);
});

test("访客登录校验昵称和邮箱，直接验证可补全昵称，恢复身份时保留原昵称",async()=>{
  const {loginVisitor} = await import("../src/lib/server/visitor-center.ts");
  const {readVisitorNickname} = await import("../src/lib/server/store.ts");
  for (const name of ["  "," 博主 ","字".repeat(21),"加微信"]) {
    assert.equal(loginVisitor("invalid",name,email).status,400);
  }
  assert.equal(loginVisitor("invalid","正常昵称","not-an-email").status,400);
  assert.equal(await readVisitorNickname("invalid"),"");
  send("first-claim");
  await mail.processMailQueue();
  assert.ok(verifyClaim("first-claim",email,extract(),"博主").error);
  assert.equal(verifyClaim("first-claim",email,extract(),"初见").id,"first-claim");
  assert.equal(await readVisitorNickname("first-claim"),"初见");
  send("recover");
  await mail.processMailQueue();
  assert.equal(verifyClaim("recover",email,extract(),"临时昵称").id,"first-claim");
  assert.equal(await readVisitorNickname("first-claim"),"初见");
});

test("验证码在无站点地址时可用，绑定申请端与邮箱，验证一次后可跨设备重新申请恢复",async()=>{
  assert.equal((await visitorPreferences("device")).mail,true);
  assert.equal(send().claim.status,"queued");
  const queued = JSON.parse(db.prepare("SELECT payload FROM mail_queue").get().payload);
  assert.deepEqual(Object.keys(queued).sort(),["claim","to"]);
  assert.ok(verifyClaim("device",email,"123456").error);
  assert.equal(consumeLink(queued.claim,"device"),null);
  await Promise.all([mail.processMailQueue(),mail.processMailQueue()]);
  assert.equal(received.length,1);
  const msg=received[0], code=extract();
  assert.ok(msg.html.includes(code));
  assert.doesNotMatch(msg.html+msg.text,/https?:|localhost|href=/i);
  assert.doesNotMatch(msg.subject,/\d{6}/);
  assert.match(msg.messageId,/@example\.org>$/);
  assert.equal(pendingClaim("device").status,"accepted");
  const [log]=await readMailLogs();
  assert.equal(log.smtpCode,250);
  assert.equal(log.messageId,msg.messageId);
  assert.equal(log.status,"sent");
  assert.equal(log.subject,msg.subject);
  assert.ok(verifyClaim("other",email,code).error);
  assert.ok(verifyClaim("device","other@example.org",code).error);
  assert.ok(verifyClaim("device",email,"123").error);
  assert.ok(verifyClaim("device",email,wrong(code)).error);
  assert.equal(verifyClaim("device",email,code).id,"device");
  assert.equal(pendingClaim("device"),null);
  assert.ok(verifyClaim("device",email,code).error);
  assert.ok(send().error);
  send("second");
  await mail.processMailQueue();
  assert.equal(verifyClaim("second",email,extract()).id,"device");
});

test("重发清除旧任务，过期、撤销和连续五次错误均使验证码失效",async()=>{
  send();
  assert.ok(send().error);
  const old = db.prepare("SELECT id FROM mail_queue").get().id;
  advance();
  send();
  assert.equal(mail.pendingMailCount(),1);
  assert.notEqual(db.prepare("SELECT id FROM mail_queue").get().id,old);
  await mail.processMailQueue();
  const code=extract();
  for(let i=0;i<5;i++) assert.ok(verifyClaim("device",email,wrong(code)).error);
  assert.ok(verifyClaim("device",email,code).error);
  assert.equal(pendingClaim("device"),null);
  advance();
  send();
  db.exec("UPDATE reader_tokens SET expires=0");
  await mail.processMailQueue();
  assert.equal(received.length,1);
  assert.equal(mail.pendingMailCount(),0);
  assert.equal(pendingClaim("device"),null);
  advance();
  assert.ok(send().error);
  send("new","new@example.org");
  clearClaims("new");
  assert.equal(mail.pendingMailCount(),0);
});

test("队列重试后仅接受成功投递的验证码，永久失败保留脱敏诊断",async t=>{
  let status=451;
  t.mock.method(nodemailer,"createTransport",()=>({async sendMail(msg) {
    received.push(msg);
    if(status) throw Object.assign(new Error("SMTP temporary"),{responseCode:status});
    return accepted;
  }}));
  send();
  await mail.processMailQueue();
  assert.equal(pendingClaim("device").status,"retrying");
  assert.ok(verifyClaim("device",email,extract()).error);
  const job = mail.queuedMail()[0];
  assert.equal(job.recipient,"r***@example.org");
  assert.equal(mail.retryMail(job.id),true);
  status=0;
  await mail.processMailQueue();
  assert.equal(received[0].messageId,received[1].messageId);
  assert.equal(verifyClaim("device",email,extract()).id,"device");
  status=550;
  send("another","another@example.org");
  await mail.processMailQueue();
  assert.equal(pendingClaim("another").status,"failed");
  assert.equal(mail.pendingMailCount(),0);
  assert.equal((await readMailLogs())[0].smtpCode,550);
});

test("验证码在 SMTP 返回前被撤销或送达后过期，均无法再使用",async t=>{
  t.mock.method(nodemailer,"createTransport",()=>({async sendMail(msg) {
    received.push(msg);
    if(received.length===1) clearClaims("device");
    return accepted;
  }}));
  send();
  await mail.processMailQueue();
  assert.equal(pendingClaim("device"),null);
  assert.ok(verifyClaim("device",email,extract()).error);
  assert.equal(mail.pendingMailCount(),0);
  advance();
  send();
  await mail.processMailQueue();
  assert.equal(pendingClaim("device").status,"accepted");
  db.exec("UPDATE reader_tokens SET expires=0");
  assert.ok(verifyClaim("device",email,extract()).error);
});

test("TLS 中断会重试，服务器回显的验证码不会写入失败日志",async t=>{
  t.mock.method(nodemailer,"createTransport",()=>({async sendMail(msg) {
    received.push(msg);
    if(received.length===1) throw Object.assign(new Error("Client network socket disconnected before secure TLS connection was established"),{code:"ESOCKET"});
    throw Object.assign(new Error("SMTP rejected "+extract()),{responseCode:550});
  }}));
  send();
  await mail.processMailQueue();
  assert.equal(pendingClaim("device").status,"retrying");
  assert.match((await readMailLogs())[0].error,/TLS 连接中断/);
  assert.ok(mail.retryMail(mail.queuedMail()[0].id));
  await mail.processMailQueue();
  const rejected=(await readMailLogs()).find(log=>log.smtpCode===550);
  assert.match(rejected.error,/SMTP rejected \*+/);
  assert.ok(!rejected.error.includes(extract()));
});

test("回复通知只附带公开 HTTPS 地址，未配置时仍能收取文字通知",async()=>{
  for (const url of ["http://localhost:3000","https://127.0.0.1","https://app.local","https://demo.example.org/path","https://a:b@demo.example.org"]) {
    assert.equal(mail.publicMailOrigin(url),"");
  }
  const reply={topic:"post",to:email,toNickname:"读者",replierNickname:"博主",isAuthorReply:true,articleTitle:"月亮",originalContent:"问题",replyContent:"测试回复"};
  await mail.sendReplyNotification({...reply,articleUrl:""});
  await mail.processMailQueue();
  assert.match(received[0].text,/测试回复/);
  assert.doesNotMatch(received[0].html,/href=|localhost/);
  await mail.sendReplyNotification({...reply,articleUrl:"https://demo.example.org/articles/post"});
  await mail.processMailQueue();
  const url=received[1].text.match(/https:\/\/demo\.example\.org\/guest\?mute=1#([a-f\d]+)/);
  assert.ok(url);
  assert.ok(consumeLink(url[1],"other").muted);
  assert.equal(await mail.sendReplyNotification({...reply,articleUrl:""}),false);
  assert.equal(consumeLink(issueLink(email,null,"share:id"),"other").muted,true);
});
