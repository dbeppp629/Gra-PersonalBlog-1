import { useEffect } from "react";

/** 合并严格模式的挂载重试，卸载或切换数据源时取消尚未发出的请求。 */
export function useInitialLoad(load: () => Promise<void>) {
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void load();
    });
    return () => { active = false; };
  }, [load]);
}
