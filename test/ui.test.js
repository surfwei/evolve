/**
 * OpenTUI 界面测试：仿 lazygit 三栏布局、组件渲染、vim 键位交互与窄屏高度约束。
 */

import fs from "node:fs";
import dayjs from "dayjs";
import XE from "xe-utils";
import os from "node:os";
import path from "node:path";
import { createElement } from "react";
import stringWidth from "string-width";
import { testRender } from "@opentui/react/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { createInitialState } from "../src/engine/state.js";
import { getPrestigeGain, refreshRates } from "../src/engine/game.js";
import { getAdvice } from "../src/engine/advice.js";
import { getBank, BANKS } from "../src/engine/wordbanks.js";
import { applyAnswer, buildQuestion, getStudySummary } from "../src/engine/study.js";
import { todayKey } from "../src/engine/format.js";
import { JOBS } from "../src/engine/content.js";
import { GLYPH } from "../src/theme.js";
import { NAV_ICON_META, NAV_ICON_VARIANTS, navIconPath } from "../src/icons.js";
import { TABS, App, FEEDBACK_AUTO_MS } from "../src/App.js";
import { Panel } from "../src/ui/Panel.js";
import { NavPanel } from "../src/ui/NavPanel.js";
import { Header } from "../src/ui/Header.js";
import { DashboardMain, DashboardDetail } from "../src/ui/Dashboard.js";
import { CivilizationMain, CivilizationDetail } from "../src/ui/Civilization.js";
import { ResearchMain, ResearchDetail } from "../src/ui/Research.js";
import { StudyMain, StudyDetail } from "../src/ui/Study.js";
import { buildHelpLines, HelpMain, HelpDetail } from "../src/ui/Help.js";
import { stepIndex, wrapText } from "../src/ui/helpers.js";

/** 固定测试时间点。 */
const T0 = dayjs("2026-12-26T10:00:00+08:00").valueOf();

/** 行内实心符号的测试别名。 */
const ICONS = {
  pointer: GLYPH.pointer,
  dot: GLYPH.bullet,
  check: GLYPH.check,
  close: GLYPH.close,
  circle: GLYPH.locked,
};

/** 测试期间创建的临时目录。 */
const tempDirs = [];

/**
 * 创建临时目录。
 * @returns {string} 临时目录绝对路径
 */
function makeTempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "evolve-tui-ui-"));
  tempDirs.push(dir);
  return dir;
}

/**
 * 生成可复现的伪随机数函数。
 * @param {number} seed 种子
 * @returns {() => number} 随机数函数
 */
function makeRng(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

/**
 * 等待若干毫秒。
 * @param {number} ms 毫秒
 * @returns {Promise<void>} 定时器 promise
 */
function wait(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * 创建刷新速率后的初始状态。
 * @param {number} [now] 时间戳
 * @returns {object} 游戏状态
 */
function fresh(now = T0) {
  const state = createInitialState(now);
  refreshRates(state, now);
  return state;
}

/** 测试期间挂载的 OpenTUI 渲染器，afterEach 统一销毁。 */
const mounted = [];

/**
 * 用 OpenTUI 测试渲染器渲染一次并抓取字符帧。
 * @param {object} element React 元素
 * @param {number} width 终端宽度
 * @param {number} height 终端高度
 * @returns {Promise<string>} 去掉行尾空白的字符帧
 */
async function renderElement(element, width, height) {
  const setup = await testRender(element, { width, height, exitOnCtrlC: false });
  try {
    await setup.renderOnce();
    return setup
      .captureCharFrame()
      .replace(/[ \t]+$/gm, "")
      .replace(/\n+$/u, "");
  } finally {
    try {
      await setup.dispose();
    } catch {
      // 渲染器已销毁时忽略。
    }
  }
}

/**
 * 用 Panel 包裹单行元素并渲染成文本。
 * @param {object} options 参数
 * @param {string} options.title 面板标题
 * @param {number} options.width 面板外宽
 * @param {number} options.height 面板外高
 * @param {Array} options.lines 内容行
 * @param {boolean} [options.focused] 是否聚焦
 * @param {boolean} [options.alert] 是否告警
 * @returns {Promise<string>} 渲染文本
 */
async function renderPanel({ title, width, height, lines, focused = false, alert = false }) {
  return renderElement(
    createElement(Panel, { title, width, height, focused, alert }, lines),
    width,
    height,
  );
}

/**
 * 渲染单行组件（如顶部状态条）。
 * @param {object} element 元素
 * @returns {Promise<string>} 渲染文本
 */
async function renderText(element) {
  return renderElement(element, 200, 2);
}

afterEach(async () => {
  while (mounted.length > 0) {
    const setup = mounted.pop();
    try {
      setup.renderer.destroy();
      await setup.dispose();
    } catch {
      // 渲染器已销毁时忽略。
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("辅助函数", () => {
  it("stepIndex 支持限制边界与循环两种模式", async () => {
    expect(stepIndex(0, -1, 5)).toBe(0);
    expect(stepIndex(4, 1, 5)).toBe(4);
    expect(stepIndex(0, -1, 5, true)).toBe(4);
    expect(stepIndex(4, 1, 5, true)).toBe(0);
  });

  it("wrapText 折行遵守宽度与中文避头尾规则", async () => {
    const lines = wrapText("甲乙丙丁戊己庚辛。下一句", 8, 4);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      // 标点不放行首（全角字符宽度按 2 计，允许最后一行带省略号时略作检查）
      expect(line.startsWith("。")).toBe(false);
    }
    const short = wrapText("abcdefghijklmnop", 6, 2);
    expect(short).toHaveLength(2);
    expect(short[0].length).toBeLessThanOrEqual(6);
    expect(short[1].endsWith("…")).toBe(true);

    // 数字与百分比等 token 不能被从中间拆断
    const tech = wrapText("不可研究：资源不足：20 石料，10 知识", 30, 3);
    expect(tech.some((line) => line.includes("20"))).toBe(true);
    expect(tech.some((line) => line.includes("10"))).toBe(true);
    for (const line of tech) {
      expect(line).not.toMatch(/^[，。、；：！？）】」』》]/);
    }
    const pct = wrapText("连击最高叠到 +100% 知识，每个星尘提供 +5% 产出。", 12, 4);
    expect(pct.some((line) => line.includes("+100%"))).toBe(true);
    expect(pct.some((line) => line.includes("+5%"))).toBe(true);
    for (const line of pct) {
      expect(line).not.toMatch(/^[，。、；：！？）】」』》%]/);
    }

    // 连续收尾标点「）；」不拆到两行，且任何一行都不超过最大宽度
    const chained = wrapText(
      "答错：专注 -18，连击清零，并进入 8 秒分心（产出 ×0.75）；该词回到盒 0，约 2 分钟后到期。",
      30,
      6,
    );
    for (const line of chained) {
      expect(stringWidth(line)).toBeLessThanOrEqual(30);
      expect(line).not.toMatch(/^[）；，。、；：！？】」』》]/);
    }
    const longWord = wrapText("abcdefghijklmnopqrst，x", 20, 5);
    for (const line of longWord) {
      expect(stringWidth(line)).toBeLessThanOrEqual(20);
      expect(line.startsWith("，")).toBe(false);
    }
    for (const sample of ["abc，def", "abc ，d"]) {
      const broken = wrapText(sample, 4, 5);
      for (const line of broken) {
        expect(stringWidth(line)).toBeLessThanOrEqual(4);
        expect(line.startsWith("，")).toBe(false);
      }
    }
    // 极小宽度下兜底不超宽（含开括号带行与连续收尾标点）
    for (const sample of ["（中）；x", "中 ）；x", "（（（abab", "（（（abab（中）；"]) {
      for (const width of [4, 5, 6]) {
        const broken = wrapText(sample, width, 8);
        for (const line of broken) {
          expect(stringWidth(line)).toBeLessThanOrEqual(width);
        }
      }
    }
  });
});

describe("组件渲染", () => {
  it("顶部 HUD 包含时代、专注、倍率、焦点与星尘", async () => {
    const state = fresh();
    const output = await renderText(
      createElement(Header, { state, now: T0, focus: "main", columns: 100 }),
    );
    expect(output).toContain("EVOLVE TUI");
    expect(output).toContain("原初之汤");
    expect(output).toContain("专注");
    expect(output).toContain("倍率 ×1.00");
    expect(output).toContain("星尘 0");
    expect(output).toContain(`${GLYPH.info} 内容`);
    const navFocused = await renderText(
      createElement(Header, { state, now: T0, focus: "nav", columns: 100 }),
    );
    expect(navFocused).toContain(`${GLYPH.info} 导航`);

    // 80 列窄屏仍保留星尘、分心状态与焦点标识
    const narrowState = fresh();
    narrowState.game.distractionUntil = T0 + 5000;
    const narrow = await renderText(
      createElement(Header, { state: narrowState, now: T0, focus: "main", columns: 80 }),
    );
    expect(narrow).toContain("星尘 0");
    expect(narrow).toContain("分心中");
    expect(narrow).toContain(`${GLYPH.info} 内容`);

    // 后期态（两位数专注/人口、3 位星尘、跃迁次数）在各断点仍保留星尘与分心中，不截断
    const lateState = fresh();
    lateState.game.stats.prestiges = 3;
    lateState.game.resources.stardust = 12;
    lateState.game.focus = 64;
    lateState.game.pop = 10;
    lateState.game.distractionUntil = T0 + 5000;
    for (const cols of [130, 112, 100, 96, 80, 72, 71, 60]) {
      const late = await renderText(
        createElement(Header, { state: lateState, now: T0, focus: "main", columns: cols }),
      );
      expect(late).toContain("星尘 12");
      expect(late).toContain("分心中");
      expect(late).toContain(`${GLYPH.info} 内容`);
      expect(late).not.toContain("…");
      for (const line of late.split("\n")) {
        expect(stringWidth(line)).toBeLessThanOrEqual(cols);
      }
    }
  });

  it("导航面板显示 5 个分区与状态徽标", async () => {
    const sections = [
      { id: "dash", key: 1, name: "概览" },
      { id: "city", key: 2, name: "文明", badge: "空闲 3", alert: true },
      { id: "tech", key: 3, name: "科技", badge: "0/7" },
      { id: "study", key: 4, name: "背单词", badge: "新词 20" },
      { id: "help", key: 5, name: "帮助" },
    ];
    const output = await renderPanel({
      title: "导航",
      width: 20,
      height: 20,
      focused: true,
      lines: NavPanel({ sections, activeId: "dash", focused: true, width: 18, height: 17 }),
    });
    expect(output).toContain("1 概览");
    // 导航图标来自 withicons 的 solid 风格 PNG（OpenTUI <image> 按图形协议显示，字符帧中由兜底块或空白占据）
    for (const meta of Object.values(NAV_ICON_META)) {
      for (const variant of NAV_ICON_VARIANTS) {
        expect(fs.existsSync(navIconPath(meta.id, variant))).toBe(true);
      }
    }
    expect(output).toContain("新词20");
    expect(output).toContain("空闲3");
    expect(output).toContain("4 背单词");
    expect(output).not.toContain("键位");
  });

  it("概览主面板显示资源表、文明状态与下一步建议", async () => {
    const state = fresh();
    const summary = getStudySummary(state, T0);
    const width = 46;
    const lines = DashboardMain({
      state,
      now: T0,
      width,
      height: 17,
      index: 0,
      focused: true,
      summary,
      advice: getAdvice(state, summary),
      showDetail: true,
    });
    const output = await renderPanel({
      title: "概览 · 资源",
      width: 48,
      height: 20,
      focused: true,
      lines,
    });
    expect(output).toContain("概览 · 资源");
    expect(output).toContain("数量");
    expect(output).toContain(`${ICONS.pointer} 食物`);
    expect(output).toContain("-0.36/s");
    expect(output).toContain("文明状态");
    // 文明状态逐项清单化：每项独占一行并对齐标签
    expect(output).toContain("人口  3/4（空闲 3）");
    expect(output).toMatch(/成长\s+[░█]+ 0%/);
    expect(output).toMatch(/专注\s+[░█]+ 0%/);
    expect(output).toContain("连击  x0（最佳 x0）");
    expect(output).toContain("词汇  已学习 0 · 已掌握 0 · 今日 0/0");
    expect(output).toContain("加成  星尘 +0% · 掌握 +0%");
    expect(output).toContain("下一步");
    expect(output).toContain("空闲人口");
  });

  it("概览详情面板显示资源构成、倍率与最近日志", async () => {
    const state = fresh();
    const width = 30;
    const lines = DashboardDetail({ state, now: T0, width, height: 17, index: 0 });
    const output = await renderPanel({ title: "资源 · 食物", width: 32, height: 20, lines });
    expect(output).toContain("食物");
    // 详情正文逐条清单化：描述、数量、速率、构成、倍率都是独立项目
    expect(output).toContain(`${ICONS.dot} 维持人口生存并推动人口增长`);
    expect(output).toContain(`${ICONS.dot} 数量 40`);
    expect(output).toContain(`${ICONS.dot} 速率 -0.36/s`);
    expect(output).toContain(`${ICONS.dot} 采集者 0 人 ×1.00×倍率 1.00`);
    expect(output).toContain(`${ICONS.dot} 人口消耗 3 × 0.12 = 0.36/s`);
    expect(output).toContain(`${ICONS.dot} 全局倍率 ×1.00（专注 0%）`);
    expect(output).toContain(`${ICONS.dot} 星尘与掌握加成 ×1.00`);
    expect(output).toContain("最近日志");
    expect(output).toContain("文明在原始汤中苏醒。");
    expect(output).toContain("分配人口、采集资源，");
    expect(output).toContain("并背单词获得知识吧。");

    // 离线日志按清单展开：汇总行 + 每项变化一行，不再拆开“食物”等词
    const offlineState = fresh();
    offlineState.game.logs = [
      {
        t: T0 + 12 * 60 * 1000,
        text: "离线 9分44秒，文明持续运转：食物 -34.9，人口 -2",
        kind: "info",
      },
      {
        t: T0 + 13 * 60 * 1000,
        text: "新生人口 +1（4/4）",
        kind: "success",
      },
    ];
    const offlineDetail = await renderPanel({
      title: "资源 · 食物",
      width: 40,
      height: 26,
      lines: DashboardDetail({ state: offlineState, now: T0, width: 38, height: 23, index: 0 }),
    });
    expect(offlineDetail).toContain("离线 9分44秒，文明持续运转");
    expect(offlineDetail).toContain(`${ICONS.dot} 食物 -34.9`);
    expect(offlineDetail).toContain(`${ICONS.dot} 人口 -2`);
    expect(offlineDetail).toContain(`${ICONS.check} 10:13 新生人口 +1（4/4）`);
    expect(offlineDetail.replace(/[│\s]/g, "")).not.toContain("持续运转：食");
    // 30 列详情面板改用短汇总行，项目行仍完整
    const narrowOfflineDetail = await renderPanel({
      title: "资源 · 食物",
      width: 32,
      height: 26,
      lines: DashboardDetail({ state: offlineState, now: T0, width: 30, height: 23, index: 0 }),
    });
    expect(narrowOfflineDetail).toContain("离线 9分44秒，结算");
    expect(narrowOfflineDetail).toContain(`${ICONS.dot} 食物 -34.9`);
    expect(narrowOfflineDetail).toContain(`${ICONS.dot} 人口 -2`);
    // 低高度下不为“最近日志”留一个没有正文的空标题
    const shortDetail = await renderPanel({
      title: "资源 · 食物",
      width: 32,
      height: 12,
      lines: DashboardDetail({ state, now: T0, width: 30, height: 9, index: 0 }),
    });
    expect(shortDetail.split("\n").length).toBeLessThanOrEqual(12);
    expect(shortDetail).not.toContain("最近日志");
  });

  it("文明主面板与详情面板显示职业/建筑及选中项说明", async () => {
    const state = fresh();
    const width = 46;
    const mainLines = CivilizationMain({
      state,
      now: T0,
      width,
      height: 17,
      index: 0,
      focused: true,
      showDetail: true,
    });
    const mainOutput = await renderPanel({
      title: "文明 · 职业与建筑",
      width: 48,
      height: 20,
      lines: mainLines,
    });
    expect(mainOutput).toContain("人口 3/4 · 空闲 3");
    expect(mainOutput).toContain("职业");
    expect(mainOutput).toContain(`${ICONS.pointer} 采集者`);
    expect(mainOutput).toContain("工匠");
    expect(mainOutput).toContain("需要先建造「工坊」");
    expect(mainOutput).toContain("建筑");
    expect(mainOutput).toContain("伐木场");
    expect(mainOutput).toContain("发射台");

    // 资源不足时成本前有非颜色符号标记
    const poorState = fresh();
    poorState.game.resources.wood = 0;
    const poorMain = await renderPanel({
      title: "文明 · 职业与建筑",
      width: 48,
      height: 20,
      lines: CivilizationMain({
        state: poorState,
        now: T0,
        width,
        height: 17,
        index: 5,
        focused: true,
        showDetail: true,
      }),
    });
    expect(poorMain).toContain(`${ICONS.close} 12 木材`);

    const detailLines = CivilizationDetail({ state, now: T0, width: 30, height: 17, index: 0 });
    const detailOutput = await renderPanel({
      title: "详情 · 采集者",
      width: 32,
      height: 20,
      lines: detailLines,
    });
    expect(detailOutput).toContain("职业 · 采集者");
    expect(detailOutput).toContain(`${ICONS.dot} 产出：基础每人 1.00 食物/s`);
    expect(detailOutput).toContain(`${ICONS.dot} 分配：Enter / +（1 人）`);
    expect(detailOutput).toContain(`${ICONS.dot} 撤回：-`);
    expect(detailOutput).not.toContain("g/G 首尾");

    // 60 列主面板：摘要保留列表范围，锁定原因不出现省略号截断
    const narrowMain = await renderPanel({
      title: "文明 · 职业与建筑",
      width: 40,
      height: 20,
      lines: CivilizationMain({
        state,
        now: T0,
        width: 38,
        height: 17,
        index: 14,
        focused: true,
        showDetail: false,
      }),
    });
    expect(narrowMain).toContain("列表");
    expect(narrowMain).toContain("发射台");
    expect(narrowMain).toContain("需研究「天文学」");
    expect(narrowMain).not.toContain("天文学…");

    const farmIndex = JOBS.length + 3;
    const farmOutput = await renderPanel({
      title: "详情 · 农田",
      width: 32,
      height: 20,
      lines: CivilizationDetail({ state, now: T0, width: 30, height: 17, index: farmIndex }),
    });
    expect(farmOutput).toContain("建筑 · 农田（已有 0 座）");
    expect(farmOutput).toContain("解锁条件：需要先研究「农业」");

    // 资源不足时成本带像素叉号且不再重复“资源不足：<成本>”原因
    const poorDetail = await renderPanel({
      title: "详情 · 帐篷",
      width: 32,
      height: 20,
      lines: CivilizationDetail({ state: poorState, now: T0, width: 30, height: 17, index: 5 }),
    });
    expect(poorDetail).toContain(`下一座成本：${ICONS.close} 12 木材`);
    expect(poorDetail).not.toContain("资源不足：12 木材");
    expect(poorDetail).toContain("资源不足，暂时无法建造");
  });

  it("科技主面板与详情面板显示研究条件与跃迁入口", async () => {
    const state = fresh();
    const width = 46;
    const mainLines = ResearchMain({
      state,
      width,
      height: 17,
      index: 0,
      focused: true,
      confirm: null,
      showDetail: true,
    });
    const mainOutput = await renderPanel({
      title: "科技 · 研究与跃迁",
      width: 48,
      height: 20,
      lines: mainLines,
    });
    expect(mainOutput).toContain("已研究 0/7");
    expect(mainOutput).toContain(`${ICONS.pointer} ${ICONS.circle} 石器工具`);
    expect(mainOutput).toContain("文明跃迁");
    expect(mainOutput).toContain("需要先研究「星舰」");

    const detailLines = ResearchDetail({ state, width: 30, height: 17, index: 0, confirm: null });
    const detailOutput = await renderPanel({
      title: "详情 · 石器工具",
      width: 32,
      height: 20,
      lines: detailLines,
    });
    expect(detailOutput).toContain("科技 · 石器工具");
    expect(detailOutput).toContain("成本：20 石料，10 知识");
    expect(detailOutput).toContain("不可研究：资源不足");
    expect(detailOutput).not.toContain("不可研究：资源不足：");
    expect(detailOutput).not.toContain("石器工具  未满足条件");

    // 缺失前置条件时只提示条件未满足，不在提示行重复整条条件
    const lockedDetail = await renderPanel({
      title: "详情 · 文字",
      width: 32,
      height: 20,
      lines: ResearchDetail({ state, width: 30, height: 17, index: 3, confirm: null }),
    });
    expect(lockedDetail).toContain("科技 · 文字 · 未满足条件");
    expect(lockedDetail).toContain("不可研究：条件未满足");
    expect(lockedDetail).not.toContain("不可研究：条件未满足：");

    // 60 列窄屏：摘要使用短标签并保留列表范围，状态列不断字
    const narrowMain = await renderPanel({
      title: "科技 · 研究与跃迁",
      width: 40,
      height: 12,
      lines: ResearchMain({
        state,
        width: 38,
        height: 9,
        index: 0,
        focused: true,
        confirm: null,
        showDetail: false,
      }),
    });
    expect(narrowMain).toContain("研究 0/7");
    expect(narrowMain).toContain("列表 1-3/8");
    expect(narrowMain).not.toContain("已学习…");

    state.game.techs = {
      tools: true,
      language: true,
      agriculture: true,
      writing: true,
      metallurgy: true,
      astronomy: true,
      starship: true,
    };
    state.game.stats.runKnowledge = 2000;
    state.game.resources.stardust = 1;
    const gain = getPrestigeGain(state);
    const prestigeOutput = await renderPanel({
      title: "详情 · 文明跃迁",
      width: 32,
      height: 20,
      lines: ResearchDetail({ state, width: 30, height: 17, index: 7, confirm: null }),
    });
    expect(prestigeOutput).toContain(`本次可获得 ${gain} 星尘`);
    expect(prestigeOutput).toContain("按 Enter 执行跃迁");
    const confirmOutput = await renderPanel({
      title: "详情 · 文明跃迁",
      width: 32,
      height: 20,
      alert: true,
      lines: ResearchDetail({ state, width: 30, height: 17, index: 7, confirm: "prestige" }),
    });
    expect(confirmOutput).toContain("确认执行文明跃迁？");
    expect(confirmOutput).toContain("按 y 确认");
  });

  it("背单词主面板与详情面板覆盖选义、拼词、反馈、词库与统计", async () => {
    const state = fresh();
    const bank = getBank("cet4");
    const word = bank.words[0];
    const choice = buildQuestion(word, "cet4", "choice", makeRng(7));
    const summary = getStudySummary(state, T0);
    const mainWidth = 46;
    const baseProps = {
      state,
      now: T0,
      width: mainWidth,
      height: 17,
      view: "quiz",
      question: { ...choice, type: "new", bankId: "cet4" },
      feedback: null,
      inputText: "",
      choiceIndex: 0,
      bankIndex: 0,
      summary,
      retryCount: 0,
      focused: true,
      showDetail: true,
    };
    let output = await renderPanel({
      title: "背单词 · 四级核心",
      width: 48,
      height: 20,
      focused: true,
      lines: StudyMain(baseProps),
    });
    expect(output).toContain("今日 0/0");
    expect(output).not.toContain("今日 0/0（0%）");
    expect(output).toContain("选择正确的中文释义");
    expect(output).toContain(`单词：${word}`);
    expect(output).toContain(choice.phonetic);
    expect(output).toContain("A. ");
    expect(output).toContain("D. ");
    expect(output).toContain(`${ICONS.pointer} A. `);
    expect(output).toContain("j/k 选项");
    expect(output).toContain("Ctrl+B 词库");

    const spellQuestion = buildQuestion(word, "cet4", "spell", makeRng(8));
    output = await renderPanel({
      title: "背单词 · 四级核心",
      width: 48,
      height: 20,
      lines: StudyMain({
        ...baseProps,
        question: { ...spellQuestion, type: "new", bankId: "cet4" },
        inputText: "sta",
      }),
    });
    expect(output).toContain("根据释义拼写英文单词");
    expect(output).toContain("释义：");
    expect(output).toContain(`提示：首字母「${word[0]}」，共 ${word.length} 个字母`);
    expect(output).toContain("> sta▌");

    const wrongState = fresh();
    const wrongResult = applyAnswer(wrongState, { word, correct: false, type: "new", now: T0 });
    output = await renderPanel({
      title: "背单词 · 四级核心",
      width: 48,
      height: 20,
      lines: StudyMain({
        ...baseProps,
        state: wrongState,
        feedback: {
          correct: false,
          result: wrongResult,
          question: { ...choice, type: "new", bankId: "cet4" },
          yourAnswer: "A. 错误选项",
        },
      }),
    });
    expect(output).toContain(`${ICONS.close} 回答错误`);
    expect(output).toContain("正确答案：");
    expect(output).toContain("你的答案：A. 错误选项");
    expect(output).toContain("分心 8 秒");
    expect(output).toContain("按 Enter 继续下一题");

    const rightState = fresh();
    const rightResult = applyAnswer(rightState, { word, correct: true, type: "new", now: T0 });
    output = await renderPanel({
      title: "背单词 · 四级核心",
      width: 48,
      height: 20,
      lines: StudyMain({
        ...baseProps,
        state: rightState,
        feedback: {
          correct: true,
          result: rightResult,
          question: { ...choice, type: "new", bankId: "cet4" },
          yourAnswer: "",
        },
      }),
    });
    expect(output).toContain(`${ICONS.check} 回答正确`);
    expect(output).toContain("下次复习");
    expect(output).toContain("专注 12%");

    const banksOutput = await renderPanel({
      title: "背单词 · 选择词库",
      width: 48,
      height: 20,
      lines: StudyMain({ ...baseProps, view: "banks", bankIndex: 2 }),
    });
    expect(banksOutput).toContain("选择词库");
    for (const item of BANKS) expect(banksOutput).toContain(item.name);
    expect(banksOutput).toContain(getBank("cet4").description);

    const doneState = fresh();
    doneState.vocab.daily = { date: todayKey(T0), reviewed: 0, correct: 0, newIntroduced: 20 };
    output = await renderPanel({
      title: "背单词 · 四级核心",
      width: 48,
      height: 20,
      lines: StudyMain({
        ...baseProps,
        state: doneState,
        question: null,
        summary: getStudySummary(doneState, T0),
      }),
    });
    expect(output).toContain("本词库暂无可学内容");
    expect(output).toContain("今日新词额度已用完");
    expect(output).toContain("f 抽查");

    const detailState = fresh();
    applyAnswer(detailState, { word, correct: true, type: "new", now: T0 });
    const detailOutput = await renderPanel({
      title: "学习统计",
      width: 32,
      height: 20,
      lines: StudyDetail({
        state: detailState,
        now: T0,
        width: 30,
        height: 17,
        summary: getStudySummary(detailState, T0),
      }),
    });
    expect(detailOutput).toContain("学习进度");
    expect(detailOutput).toContain("四级核心");
    expect(detailOutput).toContain("已学习 1 · 已掌握 0");
    expect(detailOutput).toContain("最近学习");
    expect(detailOutput).toContain(word);
    expect(detailOutput).toContain("间隔重复");
    expect(detailOutput).toContain("盒1 5分");
  });

  it("帮助主面板可滚动、详情面板显示键位速查", async () => {
    const helpLines = buildHelpLines("/tmp/evolve-save.json", 46);
    expect(helpLines.length).toBeGreaterThan(17);
    const narrowHelpLines = buildHelpLines("/tmp/evolve-save.json", 46, { includeKeys: false });
    expect(narrowHelpLines.some((line) => line.text.includes("键位（仿 lazygit / vim）"))).toBe(
      false,
    );
    expect(helpLines.some((line) => line.text.includes("键位（仿 lazygit / vim）"))).toBe(true);
    const page1 = await renderPanel({
      title: "帮助 · 1-17/53",
      width: 48,
      height: 20,
      focused: true,
      lines: HelpMain({ lines: helpLines, height: 17, scroll: 0 }),
    });
    expect(page1).toContain("玩法目标");
    expect(page1).toContain("带领文明");
    const bottom = await renderPanel({
      title: "帮助",
      width: 48,
      height: 20,
      lines: HelpMain({ lines: helpLines, height: 17, scroll: XE.max([0, helpLines.length - 17]) }),
    });
    expect(bottom).toContain("存档与数据");
    expect(bottom).toContain("ECDICT");
    const detail = await renderPanel({
      title: "键位速查",
      width: 34,
      height: 20,
      lines: HelpDetail({ width: 32, height: 17 }),
    });
    expect(detail).toContain("h / l");
    expect(detail).toContain("Ctrl+d/u");
    expect(detail).toContain("A-D");
    expect(detail).toContain("Ctrl+B/T");
    expect(detail).toContain("y / n");
    expect(detail).toContain(`选中行带 ${ICONS.pointer}`);
    expect(detail).not.toContain("…");
    expect(HelpDetail({ width: 30, height: 17 })).toHaveLength(14);
    // 低高度下裁剪不超高，并在末行提示完整键位见左侧正文
    const clipped = await renderPanel({
      title: "键位速查",
      width: 34,
      height: 12,
      lines: HelpDetail({ width: 32, height: 9 }),
    });
    expect(clipped.split("\n").length).toBeLessThanOrEqual(12);
    expect(clipped).toContain("完整键位见左侧帮助正文");
  });

  it("80x24 终端（主区域宽 60 高 20）下各页面不超高", async () => {
    const state = fresh();
    const summary = getStudySummary(state, T0);
    const mainWidth = 60;
    const panelHeight = 20;

    const dash = await renderPanel({
      title: "概览 · 资源",
      width: 62,
      height: panelHeight,
      focused: true,
      lines: DashboardMain({
        state,
        now: T0,
        width: mainWidth,
        height: panelHeight - 3,
        index: 0,
        focused: true,
        summary,
        advice: getAdvice(state, summary),
        showDetail: false,
      }),
    });
    expect(dash.split("\n").length).toBeLessThanOrEqual(panelHeight);
    expect(dash).toContain("下一步：");
    expect(dash).toContain("采集者 0 人");

    state.game.distractionUntil = T0 + 8000;
    const distracted = await renderPanel({
      title: "文明 · 职业与建筑",
      width: 62,
      height: panelHeight,
      lines: CivilizationMain({
        state,
        now: T0,
        width: mainWidth,
        height: panelHeight - 3,
        index: 12,
        showDetail: false,
      }),
    });
    expect(distracted.split("\n").length).toBeLessThanOrEqual(panelHeight);
    expect(distracted).toMatch(/列表 \d+-15\/15/);

    // 分心状态下的窄屏概览行不截断关键倍率
    const dashDistracted = await renderPanel({
      title: "概览 · 资源",
      width: 62,
      height: panelHeight,
      focused: true,
      lines: DashboardMain({
        state,
        now: T0,
        width: mainWidth,
        height: panelHeight - 3,
        index: 0,
        focused: true,
        summary,
        advice: getAdvice(state, summary),
        showDetail: false,
      }),
    });
    expect(dashDistracted.split("\n").length).toBeLessThanOrEqual(panelHeight);
    expect(dashDistracted).toContain("分心 8s ×0.75");

    // 100 列（主区域宽 46）后期分心态：状态行仍保留分心倒计时与倍率
    const lateDashState = fresh();
    lateDashState.game.focus = 64;
    lateDashState.game.combo = 12;
    lateDashState.game.pop = 10;
    lateDashState.game.distractionUntil = T0 + 8000;
    const lateDash = await renderPanel({
      title: "概览 · 资源",
      width: 48,
      height: 20,
      focused: true,
      lines: DashboardMain({
        state: lateDashState,
        now: T0,
        width: 46,
        height: 17,
        index: 0,
        focused: true,
        summary: getStudySummary(lateDashState, T0),
        advice: getAdvice(lateDashState, getStudySummary(lateDashState, T0)),
        showDetail: true,
      }),
    });
    expect(lateDash).toContain("分心 8s ×0.75");
    expect(lateDash).not.toContain("分…");

    // 60 列（主区域宽 38）后期分心态：紧凑分隔符下仍显示星尘、分心与连击
    const narrowDashState = fresh();
    narrowDashState.game.focus = 64;
    narrowDashState.game.combo = 12;
    narrowDashState.game.pop = 10;
    narrowDashState.game.distractionUntil = T0 + 8000;
    const narrowDash = await renderPanel({
      title: "概览 · 资源",
      width: 40,
      height: 20,
      focused: true,
      lines: DashboardMain({
        state: narrowDashState,
        now: T0,
        width: 38,
        height: 17,
        index: 0,
        focused: true,
        summary: getStudySummary(narrowDashState, T0),
        advice: getAdvice(narrowDashState, getStudySummary(narrowDashState, T0)),
        showDetail: false,
      }),
    });
    expect(narrowDash.split("\n").length).toBeLessThanOrEqual(20);
    expect(narrowDash).toContain("分心 8s");
    expect(narrowDash).toMatch(/连击\s+x12/);
    expect(narrowDash).toMatch(/词汇\s+已学/);
    expect(narrowDash).not.toContain("（…");

    const tech = await renderPanel({
      title: "科技 · 研究与跃迁",
      width: 62,
      height: panelHeight,
      lines: ResearchMain({
        state,
        width: mainWidth,
        height: panelHeight - 3,
        index: 7,
        confirm: null,
        showDetail: false,
      }),
    });
    expect(tech.split("\n").length).toBeLessThanOrEqual(panelHeight);

    // 窄屏普通科技条目必须保留科技效果，且不重复“不可研究：条件未满足”
    const basicTech = await renderPanel({
      title: "科技 · 研究与跃迁",
      width: 62,
      height: panelHeight,
      lines: ResearchMain({
        state,
        width: mainWidth,
        height: panelHeight - 3,
        index: 0,
        confirm: null,
        showDetail: false,
      }),
    });
    expect(basicTech.split("\n").length).toBeLessThanOrEqual(panelHeight);
    expect(basicTech).toContain("效果：采集类职业产出 +25%");
    expect(basicTech).toContain("资源不足，暂时无法研究");
    expect(basicTech).not.toContain("不可研究：条件未满足");

    // 窄屏下跃迁说明保留收益与二次确认提示
    const starshipState = fresh();
    starshipState.game.techs.starship = true;
    starshipState.game.stats.runKnowledge = 1000;
    const prestige = await renderPanel({
      title: "科技 · 研究与跃迁",
      width: 62,
      height: panelHeight,
      lines: ResearchMain({
        state: starshipState,
        width: mainWidth,
        height: panelHeight - 3,
        index: 7,
        confirm: null,
        showDetail: false,
      }),
    });
    expect(prestige.split("\n").length).toBeLessThanOrEqual(panelHeight);
    expect(prestige).toContain("按 Enter 执行跃迁（需二次确认）");
    expect(prestige).toContain("跃迁后星尘");

    const helpLines = buildHelpLines("/tmp/save.json", mainWidth);
    const help = await renderPanel({
      title: "帮助",
      width: 62,
      height: panelHeight,
      lines: HelpMain({ lines: helpLines, height: panelHeight - 3, scroll: 0 }),
    });
    expect(help.split("\n").length).toBeLessThanOrEqual(panelHeight);
    expect(helpLines.map((line) => line.text).join("\n")).toContain("键位（仿 lazygit / vim）");
    const normalizedHelp = helpLines
      .map((line) => line.text)
      .join("\n")
      .replace(/\s+/g, "");
    expect(normalizedHelp).toContain("可按Ctrl+B切换");
    expect(normalizedHelp).toContain("反馈/完成态也可按b切换");
  });
});

describe("App 交互（仿 lazygit + vim）", () => {
  /**
   * 把 OpenTUI 测试渲染器包装成与旧 Ink 测试相同的输入/帧接口。
   * @param {object} setup testRender 返回值
   * @returns {object} 适配后的应用句柄
   */
  function adaptApp(setup) {
    return {
      setup,
      stdin: {
        /** 把旧测试里的原始按键序列翻译为 mockInput 事件。 */
        write(seq) {
          if (seq === "\r") setup.mockInput.pressEnter();
          else if (seq === "\u001b") setup.mockInput.pressEscape();
          else if (seq === "\u0003") setup.mockInput.pressCtrlC();
          else if (seq === "\u0002") setup.mockInput.pressKey("b", { ctrl: true });
          else if (seq === "\u0004") setup.mockInput.pressKey("d", { ctrl: true });
          else if (seq === "\t") setup.mockInput.pressTab();
          else if (seq === " ") setup.mockInput.pressKey("space");
          else if (seq.length === 1) setup.mockInput.pressKey(seq);
          else for (const ch of seq) setup.mockInput.pressKey(ch);
        },
      },
      /** 当前字符帧（保持 `frames.join("")` 与 `frames.at(-1)` 两种断言写法）。 */
      get frames() {
        return [setup.captureCharFrame()];
      },
      /** 销毁渲染器并恢复终端。 */
      unmount() {
        setup.renderer.destroy();
      },
    };
  }

  /**
   * 渲染 App 并返回实例与状态容器。
   * @param {object} [options] 参数
   * @returns {Promise<{app:object, holder:object, savePath:string}>} 测试上下文
   */
  async function mountApp(options = {}) {
    const now = options.now ?? Date.now();
    const state = options.state ?? createInitialState(now);
    refreshRates(state, now);
    const holder = { current: state };
    const savePath = path.join(makeTempDir(), "save.json");
    const setup = await testRender(createElement(App, { holder, savePath }), {
      width: 100,
      height: 30,
      exitOnCtrlC: false,
    });
    mounted.push(setup);
    await setup.renderOnce();
    return { app: adaptApp(setup), holder, savePath };
  }

  it("三栏布局、h/j/k/l 焦点切换与数字直达分区", async () => {
    const { app } = await mountApp();
    await wait(90);
    const first = app.frames.join("");
    expect(first).toContain("EVOLVE TUI");
    expect(first).toContain("导航");
    expect(first).toContain("概览 · 资源");
    expect(first).toContain("资源 · 食物");
    expect(first).toContain(`${GLYPH.info} 内容`);

    // h 回到导航
    app.stdin.write("h");
    await wait(90);
    expect(app.frames.at(-1)).toContain(`${GLYPH.info} 导航`);
    // 导航里 j 切到文明（预览详情），焦点仍在导航
    app.stdin.write("j");
    await wait(90);
    expect(app.frames.at(-1)).toContain("文明 · 职业与建筑");
    expect(app.frames.at(-1)).toContain(`${GLYPH.info} 导航`);
    // l 进入内容面板
    app.stdin.write("l");
    await wait(90);
    expect(app.frames.at(-1)).toContain(`${GLYPH.info} 内容`);

    // 数字 4 直达背单词并聚焦内容
    app.stdin.write("4");
    await wait(120);
    expect(app.frames.at(-1)).toContain("背单词 · 四级核心");
    expect(app.frames.at(-1)).toContain("选择正确的中文释义");
    app.unmount();
  });

  it("文明页用 j/k/g/G/Enter/+/- 分配人口并建造帐篷", async () => {
    const { app, holder } = await mountApp();
    await wait(80);
    app.stdin.write("2");
    await wait(90);
    expect(app.frames.join("")).toContain("文明 · 职业与建筑");

    // Enter 分配 1 名采集者，- 撤回
    app.stdin.write("\r");
    await wait(70);
    expect(holder.current.game.workers.forager).toBe(1);
    app.stdin.write("-");
    await wait(70);
    expect(holder.current.game.workers.forager).toBe(0);

    // + 再次分配
    app.stdin.write("+");
    await wait(70);
    expect(holder.current.game.workers.forager).toBe(1);

    // G 跳到末项（发射台，锁定），再 g 回到首项
    app.stdin.write("G");
    await wait(70);
    app.stdin.write("\r");
    await wait(70);
    expect(holder.current.game.buildings.launchpad).toBe(0);
    app.stdin.write("g");
    await wait(70);

    // 向下 5 次到帐篷并建造
    for (let i = 0; i < 5; i++) {
      app.stdin.write("j");
      await wait(25);
    }
    const woodBefore = holder.current.game.resources.wood;
    app.stdin.write("\r");
    await wait(90);
    expect(holder.current.game.buildings.tent).toBe(1);
    expect(holder.current.game.resources.wood).toBeCloseTo(woodBefore - 12, 5);
    expect(app.frames.join("")).toContain("建造了「帐篷」");
    app.unmount();
  });

  it("背单词页支持 j/k 选选项、Enter/A-D 作答、b 切换词库与拼写输入", async () => {
    const { app, holder } = await mountApp();
    await wait(80);
    app.stdin.write("4");
    await wait(130);
    expect(app.frames.join("")).toContain("选择正确的中文释义");
    const firstWord = getBank("cet4").words[0];

    // j 向下选 B，Enter 作答
    app.stdin.write("j");
    await wait(60);
    app.stdin.write("\r");
    await wait(100);
    expect(holder.current.vocab.stats.totalAnswers).toBe(1);
    expect(Object.keys(holder.current.vocab.words)).toEqual([firstWord]);
    expect(app.frames.join("")).toContain("回答");

    // Enter 继续下一题，A-D 直接作答
    app.stdin.write("\r");
    await wait(90);
    app.stdin.write("a");
    await wait(100);
    expect(holder.current.vocab.stats.totalAnswers).toBe(2);
    expect(Object.keys(holder.current.vocab.words)).toHaveLength(2);

    // Enter 继续；选择题进行中用 Ctrl+B 打开词库，j 切到六级进阶，Enter 确定
    app.stdin.write("\r");
    await wait(90);
    app.stdin.write("\u0002");
    await wait(90);
    expect(app.frames.join("")).toContain("选择词库");
    app.stdin.write("j");
    await wait(60);
    app.stdin.write("\r");
    await wait(120);
    expect(holder.current.vocab.activeBank).toBe("cet6");
    app.stdin.write("a");
    await wait(100);
    expect(holder.current.vocab.stats.totalAnswers).toBe(3);
    expect(holder.current.vocab.words[getBank("cet6").words[0]]).toBeTruthy();

    // m 切换到拼写模式并输入单词
    app.stdin.write("\r");
    await wait(90);
    app.stdin.write("m");
    await wait(100);
    const spellWord = getBank("cet6").words.find((word) => !holder.current.vocab.words[word]);
    expect(app.frames.join("")).toContain("根据释义拼写英文单词");
    app.stdin.write(spellWord);
    await wait(90);
    app.stdin.write("\r");
    await wait(110);
    expect(holder.current.vocab.words[spellWord].correct).toBe(1);
    app.unmount();
  });

  it("拼写输入时字母不会触发快捷键，Esc 两次返回导航", async () => {
    const now = Date.now();
    const state = createInitialState(now);
    state.vocab.mode = "spell";
    const { app, holder } = await mountApp({ state, now });
    await wait(80);
    app.stdin.write("4");
    await wait(120);
    const word = getBank("cet4").words[0];
    // 输入包含 h/j/k/l/q/s 的单词片段，不应触发导航/保存/退出
    app.stdin.write("hjkl");
    await wait(80);
    expect(holder.current.vocab.activeBank).toBe("cet4");
    expect(app.frames.at(-1)).toContain("hjkl");
    // 拼写输入时数字键不切换分区
    app.stdin.write("2");
    await wait(80);
    expect(app.frames.at(-1)).toContain("背单词 · 四级核心");
    expect(app.frames.at(-1)).not.toContain("文明 · 职业与建筑");
    // 第一次 Esc 清空，第二次 Esc 回到导航
    app.stdin.write("\u001b");
    await wait(80);
    app.stdin.write("\u001b");
    await wait(90);
    expect(app.frames.at(-1)).toContain(`${GLYPH.info} 导航`);
    // l 回到内容，然后完整输入单词并提交
    app.stdin.write("l");
    await wait(80);
    app.stdin.write(word);
    await wait(80);
    app.stdin.write("\r");
    await wait(110);
    expect(holder.current.vocab.words[word]?.correct).toBe(1);
    app.unmount();
  });

  it("科技页用 G 选中文明跃迁并二次确认", async () => {
    const now = Date.now();
    const state = createInitialState(now);
    refreshRates(state, now);
    state.game.techs.starship = true;
    state.game.stats.runKnowledge = 2000;
    state.game.resources.stardust = 2;
    const { app, holder } = await mountApp({ state, now });
    await wait(80);
    app.stdin.write("3");
    await wait(90);
    app.stdin.write("G");
    await wait(80);
    expect(app.frames.join("")).toContain("文明跃迁");
    app.stdin.write("\r");
    await wait(90);
    expect(app.frames.join("")).toContain("确认执行文明跃迁");
    app.stdin.write("n");
    await wait(70);
    expect(holder.current.game.stats.prestiges).toBe(0);
    expect(holder.current.game.techs.starship).toBe(true);

    app.stdin.write("\r");
    await wait(70);
    const expectedGain = getPrestigeGain(holder.current);
    app.stdin.write("y");
    await wait(110);
    expect(holder.current.game.stats.prestiges).toBe(1);
    expect(holder.current.game.resources.stardust).toBe(2 + expectedGain);
    expect(holder.current.game.techs).toEqual({});
    app.unmount();
  });

  it("? 打开帮助，G 滚到底部显示存档与数据来源", async () => {
    const { app } = await mountApp();
    await wait(80);
    app.stdin.write("?");
    await wait(120);
    expect(app.frames.at(-1)).toContain("帮助");
    expect(app.frames.join("")).toContain("玩法目标");
    app.stdin.write("G");
    await wait(100);
    const frame = app.frames.join("");
    expect(frame).toContain("存档与数据");
    expect(frame).toContain("ECDICT");
    app.unmount();
  });

  it("按 s 手动保存并写出存档文件", async () => {
    const { app, holder, savePath } = await mountApp();
    await wait(80);
    app.stdin.write("s");
    await wait(120);
    expect(fs.existsSync(savePath)).toBe(true);
    const saved = JSON.parse(fs.readFileSync(savePath, "utf8"));
    expect(saved.version).toBe(1);
    expect(saved.game.pop).toBe(3);
    expect(holder.current.game.resources.food).toBeGreaterThan(0);
    expect(app.frames.join("")).toContain("存档已保存");
    app.unmount();
  });

  it("选择题中 B 作答、Ctrl+B 词库与 Ctrl+D 不冲突", async () => {
    const { app, holder } = await mountApp();
    await wait(80);
    app.stdin.write("4");
    await wait(130);
    // Ctrl+D 不应被当成选项 D 提交
    app.stdin.write("\u0004");
    await wait(90);
    expect(holder.current.vocab.stats.totalAnswers).toBe(0);
    // 小写 b 直接作答选项 B，不打开词库
    app.stdin.write("b");
    await wait(100);
    expect(holder.current.vocab.stats.totalAnswers).toBe(1);
    expect(app.frames.at(-1)).not.toContain("选择词库");
    // 下一题用 Ctrl+B 打开词库
    app.stdin.write("\r");
    await wait(90);
    app.stdin.write("\u0002");
    await wait(100);
    expect(app.frames.at(-1)).toContain("选择词库");
    app.unmount();
  });

  it("跃迁确认态下 Ctrl+C 仍可保存退出", async () => {
    const now = Date.now();
    const state = createInitialState(now);
    refreshRates(state, now);
    state.game.techs.starship = true;
    state.game.stats.runKnowledge = 2000;
    const { app, savePath } = await mountApp({ state, now });
    await wait(80);
    app.stdin.write("3");
    await wait(90);
    app.stdin.write("G");
    await wait(70);
    app.stdin.write("\r");
    await wait(90);
    expect(app.frames.join("")).toContain("确认执行文明跃迁");
    app.stdin.write("\u0003");
    await wait(140);
    expect(fs.existsSync(savePath)).toBe(true);
    const saved = JSON.parse(fs.readFileSync(savePath, "utf8"));
    expect(saved.game.techs.starship).toBe(true);
    expect(saved.game.stats.prestiges).toBe(0);
    app.unmount();
  });

  it("反馈自动跳转时间常量保持合理区间", async () => {
    expect(FEEDBACK_AUTO_MS).toBeGreaterThanOrEqual(1000);
    expect(FEEDBACK_AUTO_MS).toBeLessThanOrEqual(3000);
    expect(TABS).toHaveLength(5);
  });
});
