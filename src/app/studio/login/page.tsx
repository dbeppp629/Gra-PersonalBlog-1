/**
 * 工作台登录页（公开访问）
 * 已登录访问时直接跳回工作台
 */
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getStudioSessionDays, isStudioAuthenticated } from "@/lib/server/auth";
import { LoginForm } from "@/components/studio/login-form";

export const metadata: Metadata = {
  title: "工作台登录",
  robots: { index: false, follow: false },
};

export default async function StudioLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  if (await isStudioAuthenticated()) redirect("/studio");

  const { next } = await searchParams;
  return (
    <LoginForm
      next={next ?? "/studio"}
      sessionDays={getStudioSessionDays()}
    />
  );
}
