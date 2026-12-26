/**
 * 命令行入口：解析参数、加载存档、挂载 OpenTUI 应用并处理退出清理。
 */

import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { createCliRenderer } from "@opentui/core";
import { createRoot } from "@opentui/react";
import { loadGame, getDefaultSavePath, saveGame } from "./engine/save.js";
import { App } from "./App.js";

/** 命令行帮助文本。 */
export const HELP_TEXT = `Evolve TUI — 终端文明进化放置游戏 × 间隔重复背单词

用法：
  evolve-tui [选项]

选项：
  -s, --save <路径>    指定存档文件（默认 ~/.evolve-tui/save.json，或环境变量 EVOLVE_TUI_SAVE）
      --no-alt-screen  不使用备用屏幕（便于调试或在不支持全屏的终端中运行）
  -h, --help           显示本帮助
  -v, --version        显示版本号

玩法：
  1-5 / Tab 切换标签；在「文明」分配人口、建造建筑；在「科技」研究进化。
  在「背单词」答题：答对获得知识与专注（专注最高让全局产出翻倍），答错会分心降产。
  答对累计「已学习」与「已掌握」单词，满足科技前置并永久提升产出。
  研究「星舰」后可执行「文明跃迁」，重置文明换取永久星尘。

退出：
  q 保存并退出（拼写输入时请按 Ctrl+C 退出）。每 15 秒自动保存，读档结算最多 8 小时离线收益。
`;

/**
 * 解析命令行参数。
 * @param {string[]} argv 参数列表（不含 node 与脚本路径）
 * @returns {{help:boolean, version:boolean, save:string|null, altScreen:boolean, error:string}} 解析结果
 */
export function parseArgs(argv) {
  const options = { help: false, version: false, save: null, altScreen: true, error: "" };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      options.help = true;
    } else if (arg === "-v" || arg === "--version") {
      options.version = true;
    } else if (arg === "--no-alt-screen") {
      options.altScreen = false;
    } else if (arg === "-s" || arg === "--save") {
      const value = argv[i + 1];
      if (!value || value.startsWith("-")) {
        options.error = `${arg} 需要一个文件路径`;
        break;
      }
      options.save = value;
      i += 1;
    } else if (arg.startsWith("--save=")) {
      const value = arg.slice("--save=".length);
      if (!value) {
        options.error = "--save= 后面需要一个文件路径";
        break;
      }
      options.save = value;
    } else {
      options.error = `未知参数：${arg}`;
      break;
    }
  }
  return options;
}

/**
 * 读取 package.json 中的版本号。
 * @returns {string} 版本号
 */
function getVersion() {
  try {
    const pkgPath = new URL("../package.json", import.meta.url);
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    return String(pkg.version || "0.0.0");
  } catch {
    return "0.0.0";
  }
}

/**
 * 启动应用主流程。
 * @param {string[]} [argv] 参数列表
 * @returns {Promise<void>} 退出时 resolve
 */
export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.error) {
    process.stderr.write(`${options.error}\n\n${HELP_TEXT}`);
    process.exitCode = 2;
    return;
  }
  if (options.help) {
    process.stdout.write(HELP_TEXT);
    return;
  }
  if (options.version) {
    process.stdout.write(`${getVersion()}\n`);
    return;
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    process.stderr.write("evolve-tui 需要在交互式终端（TTY）中运行，请直接在终端里执行。\n");
    process.exitCode = 1;
    return;
  }

  const savePath = options.save ? path.resolve(options.save) : getDefaultSavePath();
  const loaded = loadGame(savePath, Date.now());
  const holder = { current: loaded.state };
  const useAlt = options.altScreen && !process.env.EVOLVE_TUI_NO_ALT_SCREEN;

  /** 静默保存当前进度。 */
  const saveSilently = () => {
    try {
      saveGame(holder.current, savePath, Date.now());
    } catch {
      // 退出阶段保存失败不打断退出流程。
    }
  };

  process.on("exit", saveSilently);

  // 已确认 stdin/stdout 均为 TTY：启用备用屏幕（退出时由 OpenTUI 负责恢复终端）。
  // Ctrl+C 交给 App 保存后调用 renderer.destroy()，因此这里关闭内置 Ctrl+C 退出与信号默认行为。
  const renderer = await createCliRenderer({
    exitOnCtrlC: false,
    exitSignals: [],
    screenMode: useAlt ? "alternate-screen" : "main-screen",
  });
  const root = createRoot(renderer);

  /** 处理 SIGTERM / SIGINT 信号：保存并交给 OpenTUI 恢复终端。 */
  const onSignal = () => {
    saveSilently();
    renderer.destroy();
  };
  process.on("SIGTERM", onSignal);
  process.on("SIGINT", onSignal);

  try {
    root.render(
      createElement(App, {
        holder,
        savePath,
        initialMessage: loaded.message,
        initialError: loaded.error,
      }),
    );
    await renderer.closed;
  } finally {
    saveSilently();
    renderer.destroy();
    process.off("exit", saveSilently);
    process.off("SIGTERM", onSignal);
    process.off("SIGINT", onSignal);
  }
}
