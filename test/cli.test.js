/**
 * CLI 参数与 --help / --version 行为测试。
 */

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";
import { parseArgs } from "../src/cli.js";

/** 可执行入口的绝对路径。 */
const BIN_PATH = fileURLToPath(new URL("../bin/evolve-tui.js", import.meta.url));

/**
 * 以非 TTY 子进程方式运行 CLI。
 * @param {string[]} args 参数列表
 * @returns {{status:number|null, stdout:string, stderr:string}} 运行结果
 */
function runCli(args) {
  const result = spawnSync(process.execPath, [BIN_PATH, ...args], {
    encoding: "utf8",
    env: { ...process.env, EVOLVE_TUI_NO_ALT_SCREEN: "1" },
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

describe("parseArgs", () => {
  it("默认启用备用屏幕且无错误", () => {
    expect(parseArgs([])).toEqual({
      help: false,
      version: false,
      save: null,
      altScreen: true,
      error: "",
    });
  });

  it("支持 --save 两种写法与 --no-alt-screen", () => {
    expect(parseArgs(["--save", "a.json"])).toMatchObject({
      save: "a.json",
      altScreen: true,
      error: "",
    });
    expect(parseArgs(["-s", "b.json"])).toMatchObject({ save: "b.json", error: "" });
    expect(parseArgs(["--save=c.json", "--no-alt-screen"])).toMatchObject({
      save: "c.json",
      altScreen: false,
    });
  });

  it("识别帮助、版本与错误参数", () => {
    expect(parseArgs(["--help"]).help).toBe(true);
    expect(parseArgs(["-v"]).version).toBe(true);
    expect(parseArgs(["--save"]).error).toContain("需要");
    expect(parseArgs(["--save="]).error).toContain("需要");
    expect(parseArgs(["--nope"]).error).toContain("未知参数");
  });
});

describe("CLI 进程行为", () => {
  it("--version 输出版本号", () => {
    const result = runCli(["--version"]);
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe("0.1.0");
  });

  it("--help 输出用法与玩法说明", () => {
    const result = runCli(["--help"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Evolve TUI");
    expect(result.stdout).toContain("--save");
    expect(result.stdout).toContain("背单词");
  });

  it("未知参数返回退出码 2 并输出错误", () => {
    const result = runCli(["--bad-arg"]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("未知参数");
  });

  it("非交互终端下拒绝启动并给出提示", () => {
    const result = runCli([]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("TTY");
  });
});
