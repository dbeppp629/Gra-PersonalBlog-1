import {readAppMeta} from "@/lib/server/store";
export const defaults={
  title:"Moon 的个人博客",author:"Moon",description:"一个分享前端技术、全栈实践和生活随笔的个人博客。",
  footer:"Next.js + TailwindCSS",contact:"",first:"",second:"",third:""
};
export async function siteProfile():Promise<typeof defaults>{
  return {...defaults,...JSON.parse(await readAppMeta("site.profile")||"{}")};
}
export async function frontPage<T extends {slug:string}>(articles:T[],profile?:typeof defaults){
  const {first,second,third}=profile??await siteProfile();
  const priority=[first,second,third];
  const rank=(item:T)=>priority.includes(item.slug)?priority.indexOf(item.slug):3;
  return articles.slice().sort((a,b)=>rank(a)-rank(b));
}

