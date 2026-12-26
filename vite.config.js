/**
 * Vite+ 配置：统一管理测试、代码检查与格式化。
 * 本项目是直接在 Node 中运行的 OpenTUI 应用，不需要浏览器打包。
 */

import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    include: ["test/**/*.test.js"],
    environment: "node",
  },
  lint: {
    ignorePatterns: ["data/**", "node_modules/**", "dist/**"],
  },
  fmt: {
    ignorePatterns: [
      "data/**",
      "node_modules/**",
      "dist/**",
      "pnpm-lock.yaml",
      "test.md",
      "AGENTS.md",
      "docs/**",
      "README.md",
      "DESIGN.md",
    ],
  },
});
