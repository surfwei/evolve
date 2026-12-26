/**
 * 概览页：主面板为可选中的资源表 + 文明状态 + 下一步建议；详情面板为资源构成与最近日志。
 * 窄屏（无详情栏）时主面板把选中资源的关键构成直接放在状态区下方。
 */

import { RESOURCES, GAME_RULES } from "../engine/content.js";
import {
  getHousing,
  getIdleWorkers,
  getGlobalMultiplier,
  getResourceMultipliers,
} from "../engine/game.js";
import { getVocabTotals } from "../engine/state.js";
import stringWidth from "string-width";
import XE from "xe-utils";
import { formatAmount, formatRate, formatTimeHM } from "../engine/format.js";
import { GLYPH, THEME, KIND_COLOR, KIND_SYMBOL } from "../theme.js";
import {
  box,
  bulletLines,
  clampIndex,
  labeledRow,
  makeBar,
  POINTER,
  POINTER_BLANK,
  rowPalette,
  text,
  wrapText,
} from "./helpers.js";

/**
 * 判断资源是否带每秒速率（星尘为永久货币，不参与每秒产出）。
 * @param {object} res 资源定义
 * @returns {boolean} 是否显示每秒速率
 */
function hasRate(res) {
  return res.id !== "stardust";
}

/**
 * 计算资源数量、速率文本与构成因子。
 * @param {object} state 游戏状态
 * @param {number} now 当前时间戳（毫秒）
 * @param {object} res 资源定义
 * @returns {{amount:number, rate:number|null, rateText:string, factors:string[], globalMult:number, focus:number}} 资源摘要
 */
function getResourceInfo(state, now, res) {
  const game = state.game;
  const amount = game.resources[res.id] || 0;
  const rate = hasRate(res) ? (game.rates[res.id] ?? 0) : null;
  const totals = getVocabTotals(state);
  const globalMult = getGlobalMultiplier(state, now, totals);
  const mults = getResourceMultipliers(state, now, totals);
  const factors = [];
  if (res.id === "food") {
    const workers = game.workers.forager || 0;
    factors.push(`采集者 ${workers} 人 × 1.00 × 倍率 ${mults.food.toFixed(2)}`);
    factors.push(
      `人口消耗 ${game.pop} × ${GAME_RULES.foodPerPop} = ${(game.pop * GAME_RULES.foodPerPop).toFixed(2)}/s`,
    );
  } else if (res.id === "wood") {
    const workers = game.workers.lumberjack || 0;
    factors.push(`伐木工 ${workers} 人 × 0.60 × 倍率 ${mults.wood.toFixed(2)}`);
  } else if (res.id === "stone") {
    const workers = game.workers.quarryman || 0;
    factors.push(`采石工 ${workers} 人 × 0.50 × 倍率 ${mults.stone.toFixed(2)}`);
  } else if (res.id === "alloy") {
    const workers = game.workers.craftsman || 0;
    factors.push(`工匠 ${workers} 人 × 0.10 × 倍率 ${mults.alloy.toFixed(2)}`);
    factors.push("需要研究冶金并建造工坊后才能安排工匠");
  } else if (res.id === "knowledge") {
    const workers = game.workers.scholar || 0;
    factors.push(`学者 ${workers} 人 × 0.12 × 倍率 ${mults.knowledge.toFixed(2)}`);
    factors.push("答题：基础 3/5 × 连击 × 语言/图书馆 × 全局");
  } else {
    factors.push(`每个星尘使全局产出 +${XE.round(GAME_RULES.stardustBonus * 100)}%`);
    factors.push("来源：文明跃迁（科技页研究星舰后可用）");
  }
  const rateText = hasRate(res)
    ? formatRate(rate)
    : `+${XE.round(amount * GAME_RULES.stardustBonus * 100)}% 产出`;
  return { amount, rate, rateText, factors, globalMult, focus: XE.floor(game.focus) };
}

/**
 * 组装窄屏概览使用的紧凑资源明细（不折行，每项一行）。
 * @param {object} state 游戏状态
 * @param {number} now 当前时间戳（毫秒）
 * @param {number} index 选中的资源下标
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
export function buildCompactResourceDetail(state, now, index) {
  const safeIndex = clampIndex(index, RESOURCES.length);
  const res = RESOURCES[safeIndex];
  const info = getResourceInfo(state, now, res);
  const rateColor =
    info.rate === null ? THEME.muted : info.rate >= 0 ? THEME.success : THEME.danger;
  const lines = [
    text(
      { key: "rcd-header", wrap: "truncate-end" },
      text({ bold: true, color: THEME.primary }, res.name),
      text({ color: THEME.muted }, "  数量 "),
      text({ color: THEME.text, bold: true }, formatAmount(info.amount)),
      text({ color: THEME.muted }, "  速率 "),
      text({ color: rateColor }, info.rateText),
    ),
  ];
  info.factors.forEach((factor, factorIndex) => {
    lines.push(
      text(
        { key: `rcd-factor-${factorIndex}`, color: THEME.muted, wrap: "truncate-end" },
        `${GLYPH.bullet} ${factor}`,
      ),
    );
  });
  if (res.id !== "stardust") {
    lines.push(
      text(
        { key: "rcd-global", color: THEME.dim, wrap: "truncate-end" },
        `${GLYPH.bullet} 全局倍率 ×${info.globalMult.toFixed(2)}（专注 ${info.focus}%）`,
      ),
    );
  }
  return lines;
}

/**
 * 组装资源明细行（用于详情面板）；面板标题已展示资源名，正文统一为清单项。
 * @param {object} state 游戏状态
 * @param {number} now 当前时间戳（毫秒）
 * @param {number} index 选中的资源下标
 * @param {number} width 可用显示宽度
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
export function buildResourceDetail(state, now, index, width) {
  const safeIndex = clampIndex(index, RESOURCES.length);
  const res = RESOURCES[safeIndex];
  const info = getResourceInfo(state, now, res);
  const totals = getVocabTotals(state);
  const game = state.game;
  const rateColor =
    info.rate === null ? THEME.muted : info.rate >= 0 ? THEME.success : THEME.danger;
  const lines = [];

  lines.push(...bulletLines("rd-desc", res.desc, width, THEME.muted, 3));
  lines.push(
    ...bulletLines("rd-amount", `数量 ${formatAmount(info.amount)}`, width, THEME.text, 1),
  );
  lines.push(
    ...bulletLines(
      "rd-rate",
      `${res.id === "stardust" ? "效果" : "速率"} ${info.rateText}`,
      width,
      rateColor,
      1,
    ),
  );
  info.factors.forEach((factor, factorIndex) => {
    let textFactor = factor;
    if (stringWidth(`${GLYPH.bullet} ${factor}`) > width) {
      const matched = factor.match(/^(.+?) (\d+) 人 × (\d+\.\d+) × 倍率 (\d+\.\d+)$/);
      if (matched) {
        textFactor = `${matched[1]} ${matched[2]} 人 ×${matched[3]}×倍率 ${matched[4]}`;
      }
    }
    lines.push(...bulletLines(`rd-factor-${factorIndex}`, textFactor, width, THEME.text, 2));
  });
  if (res.id !== "stardust") {
    const permanentMult =
      1 +
      game.resources.stardust * GAME_RULES.stardustBonus +
      totals.mastered * GAME_RULES.masteryBonus;
    lines.push(
      ...bulletLines(
        "rd-global",
        `全局倍率 ×${info.globalMult.toFixed(2)}（专注 ${info.focus}%）`,
        width,
        THEME.text,
        1,
      ),
    );
    lines.push(
      ...bulletLines(
        "rd-permanent",
        `星尘与掌握加成 ×${permanentMult.toFixed(2)}`,
        width,
        THEME.text,
        1,
      ),
    );
  }
  return lines;
}

/**
 * 渲染资源表表头。
 * @param {number} width 可用宽度
 * @returns {React.ReactElement} 表头行元素
 */
function renderResourceHeader(width) {
  return box(
    { key: "res-header", flexDirection: "row", width, height: 1 },
    box({ width: 10 }, text({ color: THEME.muted }, "资源")),
    box({ width: 14, justifyContent: "flex-end" }, text({ color: THEME.muted }, "数量")),
    box({ width: 14, justifyContent: "flex-end" }, text({ color: THEME.muted }, "每秒变化")),
  );
}

/**
 * 渲染资源行。
 * @param {object} res 资源定义
 * @param {number} index 行下标
 * @param {number} selected 选中下标
 * @param {boolean} focused 主面板是否拥有焦点
 * @param {object} state 游戏状态
 * @param {number} width 可用宽度
 * @returns {React.ReactElement} 资源行元素
 */
function renderResourceRow(res, index, selected, focused, state, width) {
  const game = state.game;
  const amount = game.resources[res.id] || 0;
  const rate = hasRate(res) ? (game.rates[res.id] ?? 0) : null;
  const isSelected = index === selected;
  const palette = rowPalette(isSelected, focused);
  const amountColor = isSelected ? palette.fg : res.id === "knowledge" ? THEME.accent : THEME.text;
  const rateColor = isSelected
    ? palette.fg
    : rate === null
      ? THEME.muted
      : rate > 0.0001
        ? THEME.success
        : rate < -0.0001
          ? THEME.danger
          : THEME.muted;
  const rateText = hasRate(res)
    ? formatRate(rate)
    : `+${XE.round(amount * GAME_RULES.stardustBonus * 100)}% 产出`;
  return box(
    { key: `res-${res.id}`, flexDirection: "row", width, height: 1, backgroundColor: palette.bg },
    box(
      { width: 10 },
      text(
        {
          color: palette.fg,
          bold: isSelected,
          backgroundColor: palette.bg,
          wrap: "truncate-end",
        },
        `${isSelected ? POINTER : POINTER_BLANK} ${res.name}`,
      ),
    ),
    box(
      { width: 14, justifyContent: "flex-end" },
      text(
        {
          color: amountColor,
          bold: isSelected || res.id === "knowledge",
          backgroundColor: palette.bg,
          wrap: "truncate-end",
        },
        formatAmount(amount),
      ),
    ),
    box(
      { width: 14, justifyContent: "flex-end" },
      text(
        {
          color: rateColor,
          backgroundColor: palette.bg,
          wrap: "truncate-end",
        },
        rateText,
      ),
    ),
  );
}

/**
 * 生成文明状态行，每项占一行并带固定标签列。
 * @param {object} state 游戏状态
 * @param {number} now 当前时间戳（毫秒）
 * @param {object} summary 学习摘要
 * @param {number} width 主面板可用宽度
 * @returns {Array<React.ReactElement>} 状态行数组
 */
function renderStatusLines(state, now, summary, width) {
  const game = state.game;
  const totals = summary?.totals || getVocabTotals(state);
  const active = summary?.active;
  const idle = getIdleWorkers(state);
  const focusColor =
    game.focus >= 60 ? THEME.success : game.focus >= 30 ? THEME.warning : THEME.danger;
  const distracted = now < game.distractionUntil;
  const distractedSeconds = distracted ? XE.ceil((game.distractionUntil - now) / 1000) : 0;
  const dailyReviewed = active?.dailyReviewed ?? 0;
  const dailyCorrect = active?.dailyCorrect ?? 0;
  const accuracy = dailyReviewed > 0 ? XE.round((dailyCorrect / dailyReviewed) * 100) : 0;
  const accuracyText = dailyReviewed > 0 ? `（${accuracy}%）` : "";
  const narrow = width < 42;
  const barWidth = narrow ? 6 : 8;
  return [
    labeledRow("st-pop", "人口", [
      text({ color: THEME.text }, `${game.pop}/${getHousing(state)}`),
      text({ color: THEME.muted }, "（空闲 "),
      text({ color: idle > 0 ? THEME.warning : THEME.muted }, String(idle)),
      text({ color: THEME.muted }, "）"),
    ]),
    labeledRow("st-growth", "成长", [
      text({ color: THEME.success }, makeBar(game.growth, 1, barWidth)),
      text({ color: THEME.text }, ` ${XE.floor(game.growth * 100)}%`),
    ]),
    labeledRow("st-focus", "专注", [
      text({ color: focusColor }, makeBar(game.focus, 100, barWidth)),
      text({ color: focusColor }, ` ${XE.floor(game.focus)}%`),
      distracted
        ? text(
            { color: THEME.danger },
            ` · 分心 ${distractedSeconds}s ×${GAME_RULES.distractionMult}`,
          )
        : null,
    ]),
    labeledRow("st-combo", "连击", [
      text(
        {
          color: game.combo > 0 ? THEME.warning : THEME.muted,
          bold: game.combo > 0,
        },
        `x${game.combo}`,
      ),
      text({ color: THEME.muted }, `（最佳 x${game.bestCombo}）`),
    ]),
    labeledRow("st-vocab", "词汇", [
      text({ color: THEME.muted }, narrow ? "已学 " : "已学习 "),
      text({ color: THEME.text }, String(totals.learned)),
      text({ color: THEME.muted }, narrow ? " · 掌握 " : " · 已掌握 "),
      text({ color: THEME.success }, String(totals.mastered)),
      text(
        { color: THEME.muted },
        ` · 今日 ${dailyCorrect}/${dailyReviewed}${narrow ? "" : accuracyText}`,
      ),
    ]),
    labeledRow("st-bonus", "加成", [
      text({ color: THEME.muted }, "星尘 "),
      text(
        { color: THEME.accent },
        `+${XE.round(game.resources.stardust * GAME_RULES.stardustBonus * 100)}%`,
      ),
      text({ color: THEME.muted }, " · 掌握 "),
      text(
        { color: THEME.accent },
        `+${XE.round(totals.mastered * GAME_RULES.masteryBonus * 100)}%`,
      ),
    ]),
  ];
}

/**
 * 渲染概览主面板内容行。
 * @param {object} props 组件属性
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
export function DashboardMain({
  state,
  now,
  width,
  height,
  index,
  focused = false,
  summary,
  advice,
  showDetail = true,
}) {
  const safeIndex = clampIndex(index, RESOURCES.length);
  const lines = [renderResourceHeader(width)];
  RESOURCES.forEach((res, resIndex) => {
    lines.push(renderResourceRow(res, resIndex, safeIndex, focused, state, width));
  });
  lines.push(text({ key: "st-title", color: THEME.primary, bold: true }, "文明状态"));
  lines.push(...renderStatusLines(state, now, summary, width));

  if (showDetail) {
    const remainingAfterStatus = height - lines.length;
    const maxTips = XE.max([0, XE.min([3, remainingAfterStatus - 1])]);
    if (maxTips > 0 && advice.length > 0) {
      lines.push(text({ key: "advice-title", color: THEME.primary, bold: true }, "下一步"));
      advice.slice(0, maxTips).forEach((tip, tipIndex) => {
        lines.push(
          text(
            { key: `tip-${tipIndex}`, wrap: "truncate-end" },
            text({ color: THEME.warning, bold: true }, `${GLYPH.arrow} `),
            text({ color: THEME.warning }, tip),
          ),
        );
      });
    }
  } else {
    // 窄屏：把“下一步”压成一行，把剩余空间留给选中资源的构成明细。
    const remaining = height - lines.length;
    if (remaining >= 3 && advice.length > 0) {
      lines.push(
        text({ key: "tip-0", color: THEME.warning, wrap: "truncate-end" }, `下一步：${advice[0]}`),
      );
    }
    const left = height - lines.length;
    if (left > 0) {
      lines.push(...buildCompactResourceDetail(state, now, safeIndex).slice(0, left));
    }
  }
  return lines.slice(0, height);
}

/**
 * 按标点把日志切成短句，避免折行拆开语义。
 * @param {string} source 原始文本
 * @returns {string[]} 短句数组
 */
function splitLogClauses(source) {
  const clauses = [];
  let current = "";
  for (const char of String(source ?? "")) {
    current += char;
    if ("，。；：！？".includes(char)) {
      clauses.push(current);
      current = "";
    }
  }
  if (current) clauses.push(current);
  return clauses;
}

/**
 * 把日志文本折成若干行：优先在标点处断行，单句过长时退回字符级折行。
 * @param {string} source 原始文本
 * @param {number} width 每行可用显示宽度
 * @param {number} [maxLines] 最大行数
 * @returns {string[]} 折行结果
 */
function wrapLogText(source, width, maxLines = 4) {
  const limit = XE.max([4, XE.floor(width)]);
  const lineLimit = XE.max([1, XE.floor(maxLines)]);
  const lines = [];
  let buffer = "";
  const flush = () => {
    if (buffer) {
      lines.push(buffer);
      buffer = "";
    }
  };
  for (const clause of splitLogClauses(source)) {
    if (lines.length >= lineLimit) break;
    if (stringWidth(clause) <= limit) {
      if (buffer && stringWidth(buffer + clause) <= limit) {
        buffer += clause;
      } else {
        flush();
        if (lines.length >= lineLimit) break;
        buffer = clause;
      }
    } else {
      flush();
      if (lines.length >= lineLimit) break;
      lines.push(...wrapText(clause, limit, lineLimit - lines.length));
    }
  }
  flush();
  return lines.slice(0, lineLimit);
}

/**
 * 把一条日志解析成清单式行：离线结算拆成汇总行与逐项变化，普通日志按语义短句折行。
 * @param {object} entry 日志条目
 * @param {number} width 详情可用宽度
 * @param {number} maxLines 本条最多占用的行数
 * @returns {{symbol:string, symbolBold:boolean, timeText:string, indent:string, rows:Array<{text:string, color:string}>}} 渲染数据
 */
function buildLogEntry(entry, width, maxLines) {
  const symbol = KIND_SYMBOL[entry.kind] || GLYPH.info;
  const timeText = `${formatTimeHM(entry.t)} `;
  const prefixWidth = stringWidth(`${symbol} ${timeText}`);
  const bodyWidth = XE.max([4, width - prefixWidth]);
  const baseColor = KIND_COLOR[entry.kind] || THEME.muted;
  const rows = [];
  const offline = String(entry.text).match(/^离线 (.+?)，文明持续运转(?:：(.*))?$/);
  if (offline) {
    const duration = offline[1];
    const parts = (offline[2] || "").split("，").filter(Boolean);
    const fullTitle = `离线 ${duration}，文明持续运转`;
    const title =
      prefixWidth + stringWidth(fullTitle) <= width
        ? fullTitle
        : parts.length > 0
          ? `离线 ${duration}，结算`
          : `离线 ${duration}，无变化`;
    rows.push({ text: title, color: baseColor });
    for (const part of parts) {
      if (rows.length >= maxLines) break;
      const pieces = wrapText(
        part,
        XE.max([4, bodyWidth - 2]),
        XE.max([1, maxLines - rows.length]),
      );
      const partColor = / \+/.test(part)
        ? THEME.success
        : / -/.test(part)
          ? THEME.danger
          : baseColor;
      pieces.forEach((piece, pieceIndex) => {
        if (rows.length >= maxLines) return;
        rows.push({
          text: pieceIndex === 0 ? `${GLYPH.bullet} ${piece}` : `  ${piece}`,
          color: partColor,
        });
      });
    }
  } else {
    const pieces = wrapLogText(entry.text, bodyWidth, maxLines);
    pieces.forEach((piece) => rows.push({ text: piece, color: baseColor }));
  }
  return {
    symbol,
    symbolBold: entry.kind !== "info",
    symbolColor: baseColor,
    timeText,
    indent: " ".repeat(prefixWidth),
    rows: rows.slice(0, maxLines),
  };
}

/**
 * 渲染概览详情面板内容行。
 * @param {object} props 组件属性
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
export function DashboardDetail({ state, now, width, height, index }) {
  const lines = [...buildResourceDetail(state, now, index, width)];
  const remaining = height - lines.length;
  // 至少留出空行、标题和一行正文，避免低高度只显示“最近日志”标题。
  if (remaining >= 3) {
    lines.push(text({ key: "dash-log-gap" }, " "));
    lines.push(
      text(
        { key: "dash-log-title", color: THEME.primary, bold: true, wrap: "truncate-end" },
        "最近日志",
      ),
    );
    const logBudget = remaining - 2;
    const selected = [];
    let left = logBudget;
    for (let logIndex = state.game.logs.length - 1; logIndex >= 0 && left > 0; logIndex--) {
      const built = buildLogEntry(state.game.logs[logIndex], width, left);
      if (built.rows.length === 0) continue;
      selected.unshift(built);
      left -= built.rows.length;
    }
    selected.forEach(({ symbol, symbolBold, symbolColor, timeText, indent, rows }, entryIndex) => {
      rows.forEach((row, rowIndex) => {
        if (rowIndex === 0) {
          lines.push(
            text(
              { key: `dash-log-${entryIndex}-${rowIndex}`, wrap: "truncate-end" },
              text({ color: symbolColor, bold: symbolBold }, `${symbol} `),
              text({ color: THEME.dim }, timeText),
              text({ color: row.color }, row.text),
            ),
          );
        } else {
          lines.push(
            text(
              { key: `dash-log-${entryIndex}-${rowIndex}`, wrap: "truncate-end" },
              text({ color: row.color }, `${indent}${row.text}`),
            ),
          );
        }
      });
    });
  }
  return lines.slice(0, height);
}
