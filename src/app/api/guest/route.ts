import {isStudioAuthenticated} from "@/lib/server/auth";
import { clearClaims, pendingClaim, requestClaim, verifyClaim } from "@/lib/server/mail-claim";
import {loginVisitor,setVisitorPreference,visitorHistory,visitorPreferences} from "@/lib/server/visitor-center";
import { NextRequest, NextResponse } from "next/server";
import { digest, guestCookie, session, consumeLink, limited } from "@/lib/server/guest";
import { getDb } from "@/lib/server/db";
import { transaction } from "@/lib/server/store";
import { loadMailConfig } from "@/lib/server/mail";
import { getClientIp } from "@/lib/server/request-ip";
import { isValidEmail } from "@/lib/utils";

async function profile(request:NextRequest){
  const id=session(request).id;
  const blogger=await isStudioAuthenticated();
  const claim=blogger ? null : pendingClaim(id);
  const data=request.nextUrl.searchParams.has("claim") ? {claim} :
    {blogger,claim,...visitorHistory(id),...await visitorPreferences(id)};
  return NextResponse.json(data,{headers:{"Cache-Control":"private, no-store"}});
}
export const GET=profile;

export async function PUT(request: NextRequest) {
  if (request.headers.get("sec-fetch-site")==="cross-site" || await isStudioAuthenticated())
    return NextResponse.json({error:"请以访客身份登录。"},{status:403});
  const body = await request.json().catch(()=>null);
  if (typeof body?.nickname!=="string" || typeof body?.email!=="string")
    return NextResponse.json({error:"请填写昵称和邮箱。"},{status:400});
  if (limited("guest-login:" + getClientIp(request), 30))
    return NextResponse.json({error:"操作过于频繁，请稍后再试。"},{status:429});
  const guest = session(request);
  const result = loginVisitor(guest.id, body.nickname, body.email);
  if ("error" in result) return NextResponse.json({error:result.error},{status:result.status});
  return guest.attach(NextResponse.json({ok:true}));
}

export async function PATCH(request:NextRequest){
  const change=await request.json().catch(()=>null);
  if(request.headers.get("sec-fetch-site")==="cross-site"||!change||!setVisitorPreference(session(request).id,change))
    return NextResponse.json({error:"无法修改这条通知"},{status:403});
  return profile(request);
}

export async function POST(request: NextRequest) {
  if(request.headers.get("sec-fetch-site")==="cross-site")return new NextResponse(null,{status:403});
  const body = await request.json().catch(()=>null);
  const guest = session(request);
  const error = (error:string) => NextResponse.json({error},{status:400});
  if (body?.reset) {
    const response = NextResponse.json({ok:true});
    transaction(()=>{
      clearClaims(guest.id);
      getDb().prepare("DELETE FROM visitor_sessions WHERE digest=?").run(digest(request.cookies.get(guestCookie)?.value??""));
    });
    response.cookies.delete(guestCookie);
    return response;
  }
  if(await isStudioAuthenticated()){
    const unsubscribe=typeof body?.token==="string"&&getDb().prepare(
      "SELECT 1 FROM reader_tokens WHERE digest=? AND topic IS NOT NULL"
    ).get(digest(body.token));
    if(!unsubscribe)return NextResponse.json({error:"请先退出博主账号，再以访客身份认领邮箱。"},{status:403});
  }
  if (typeof body?.token === "string") {
    const result = transaction(()=>consumeLink(body.token,guest.id));
    if (!result) return error("链接已失效或未在申请的浏览器中打开");
    const response = NextResponse.json({ok:true,muted:"muted" in result});
    return "id" in result ? guest.attach(response,result.id) : response;
  }
  const email = typeof body?.email==="string" ? body.email.trim().toLowerCase() : "";
  if (!isValidEmail(email)) return error("请输入有效邮箱");
  if (body.code !== undefined) {
    if (typeof body.code !== "string") return error("请输入六位数字验证码。");
    const nickname = typeof body.nickname==="string" ? body.nickname.trim() : "";
    const result = verifyClaim(guest.id, email, body.code, nickname);
    if ("error" in result) {
      return NextResponse.json({error:result.error,claim:pendingClaim(guest.id)},{status:400});
    }
    return guest.attach(NextResponse.json({ok:true}),result.id);
  }
  if (!await loadMailConfig()) return error("邮件服务暂未启用。");
  const result = requestClaim(guest.id, email, getClientIp(request));
  if ("error" in result) return NextResponse.json(result, {status:429});
  return guest.attach(NextResponse.json({ok:true,claim:result.claim},{status:202}));
}
