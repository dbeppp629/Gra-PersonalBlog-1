export const exampleSubject="「{标题}」{回复者}回复了你的评论";
export const exampleBody="{昵称}，你好：\n\n{回复者}回复了你在《{标题}》下的评论。\n\n你的评论：{原评论}\n回复内容：{回复内容}";
export function fillTemplate(template:string, values:Record<string,string>){
  return template.replace(/\{(标题|昵称|回复者|原评论|回复内容)\}/g,(_,key)=>values[key]);
}
