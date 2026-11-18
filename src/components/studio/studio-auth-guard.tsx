/**
 * 工作台登录守卫（Client Component）
 *
 * 页面本身在服务端正常渲染（便于 Trae 等开发工具解析元素与源码），
 * 挂载后请求一次受保护接口：401 则跳回登录页。
 * 真正的数据接口仍由服务端鉴权，未登录拿不到任何数据。
 */
"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

export function StudioAuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    let cancelled = false;
    fetch("/api/studio/security", { cache: "no-store" })
      .then((res) => {
        if (cancelled || res.status !== 401) return;
        const next = pathname ?? "/studio";
        router.replace(`/studio/login?next=${encodeURIComponent(next)}`);
      })
      .catch(() => {
        // 网络异常时保持当前页面，避免误跳转
      });
    return () => {
      cancelled = true;
    };
  }, [router, pathname]);

  return <>{children}</>;
}
