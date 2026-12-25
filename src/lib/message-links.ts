type Message={articleSlug:string;id:string};
export function messageLink(comment:Message, state:Record<string,string>={}){
  const topic=comment.articleSlug;
  const params=new URLSearchParams({message:comment.id});
  for(const [key,value] of Object.entries(state))if(value)params.set(key,value);
  const share=topic.startsWith("share:");
  if(share)params.set("share",topic.slice(6));
  return (share?"/about":"/articles/"+encodeURIComponent(topic))+"?"+params+"#comment-"+encodeURIComponent(comment.id);
}

export function backToMessages(params:Record<string,string|string[]|undefined>){
  if(typeof params.message!=="string"||!params.message)return;
  const state=new URLSearchParams();
  for(const key of ["filter","source","topic","sort"]){
    const value=params[key];
    if(typeof value==="string"&&value)state.set(key,value);
  }
  return "/studio/messages"+(state.size?"?"+state:"")+"#message-"+encodeURIComponent(params.message);
}

type InboxComment = { id:string; content:string; parentId?:string; isAuthor?:boolean };

export function classifyMessages<T extends InboxComment>(comments: T[], dismissed: string[]) {
  const answered = new Set(comments.filter(c => c.isAuthor && c.parentId).map(c => c.parentId));
  const ignored = new Set(dismissed);
  const visitors = comments.filter(c => !c.isAuthor && c.content !== "此评论已撤回");
  const pending = visitors.filter(c => !answered.has(c.id) && !ignored.has(c.id));
  return {visitors, pending, answered, ignored};
}
