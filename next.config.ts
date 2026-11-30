import type { NextConfig } from "next";

// 모든 화면이 로그인 사용자별 데이터라 요청 시 렌더링한다. (cacheComponents 사용 안 함)
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
