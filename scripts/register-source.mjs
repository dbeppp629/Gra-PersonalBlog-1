// Node 24 命令行脚本共用 Next 项目的路径别名和相对导入规则。
import { registerHooks } from "node:module";
import path from "node:path";

export function registerSource() {
  return registerHooks({
    resolve(specifier, context, next) {
      if (specifier.startsWith("@/")) return next(new URL("../src/" + specifier.slice(2) + ".ts", import.meta.url).href, context);
      if (specifier.startsWith(".") && context.parentURL?.endsWith(".ts") && !path.extname(specifier))
        return next(specifier + ".ts", context);
      return next(specifier, context);
    },
  });
}
