import type { NextConfig } from "next";

/**
 * Next.js 配置文件
 * - 启用 React 严格模式
 * - 配置图片远程域名
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
    ],
  },
  webpack: (config, { dev }) => {
    if (dev) {
      // data/ 下是运行时写入的 SQLite 数据库（浏览量、评论等）。
      // 若不排除，每次请求写库都会触发热编译，进而触发客户端重新拉取 RSC，
      // 形成"请求 → 写库 → 重编译 → 再请求"的死循环。
      config.watchOptions = {
        ...config.watchOptions,
        ignored: ["**/node_modules/**", "**/.next/**", "**/data/**"],
      };
    }
    return config;
  },
};

export default nextConfig;
