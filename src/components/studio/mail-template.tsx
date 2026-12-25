"use client";
import {useState} from "react";
import {exampleSubject,exampleBody,fillTemplate} from "@/lib/mail-template";

export function MailTemplate({initial}:{initial:{subject:string;body:string}}){
  const [subject,setSubject]=useState(initial.subject);
  const [body,setBody]=useState(initial.body);
  const sample={标题:"月光下的散步",昵称:"小雨",回复者:"博主",原评论:"这张照片在哪里拍的？",回复内容:"在校园的湖边，谢谢你喜欢！"};
  return <>
    <p className="text-sm">留空使用默认模板。可用变量 {Object.keys(sample).map(k=>"{"+k+"}").join("、")}。配置博客公开地址后，自动附加对话与退订链接。</p>
    <label className="grid gap-2 my-4 font-bold">邮件标题<input name="subject" className="ui-field" value={subject} maxLength={160} placeholder={exampleSubject} onChange={e=>setSubject(e.target.value)}/></label>
    <label className="grid gap-2 font-bold">邮件正文<textarea name="body" className="ui-field" rows={6} value={body} maxLength={4000} placeholder={exampleBody} onChange={e=>setBody(e.target.value)}/></label>
    <div className="my-4 bg-surface p-5 break-words">
      <span className="bg-accent px-2 text-onyx font-bold">示例预览</span>
      <h3 className="my-3 font-black">{fillTemplate(subject.trim()||exampleSubject,sample)}</h3>
      <p className="whitespace-pre-wrap">{fillTemplate(body.trim()||exampleBody,sample)}</p>
    </div>
  </>;
}
