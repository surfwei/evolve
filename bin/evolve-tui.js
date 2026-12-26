#!/usr/bin/env -S node --experimental-ffi
/**
 * evolve-tui 可执行入口（OpenTUI 在 Node.js 下需要 --experimental-ffi）。
 */

import { main } from "../src/cli.js";

main().catch((error) => {
  process.stderr.write(`启动失败：${error?.stack || error}\n`);
  process.exitCode = 1;
});
