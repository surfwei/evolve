/**
 * 科技页：主面板为科技列表与跃迁入口，详情面板显示前置条件、成本与跃迁预览。
 */

import stringWidth from "string-width";
import XE from "xe-utils";
import { TECHS, GAME_RULES } from "../engine/content.js";
import { getTechStatus, getPrestigeGain, formatCost } from "../engine/game.js";
import { getVocabTotals } from "../engine/state.js";
import { formatAmount } from "../engine/format.js";
import { GLYPH, THEME } from "../theme.js";
import {
  blankLine,
  box,
  bulletLines,
  clampIndex,
  POINTER,
  POINTER_BLANK,
  rowPalette,
  text,
  windowRows,
} from "./helpers.js";

/** 选中项数量：科技 + 跃迁入口。 */
const ROW_COUNT = TECHS.length + 1;

/**
 * 生成科技状态的简短文本；宽度不足时使用紧凑写法。
 * @param {object} status getTechStatus 的返回值
 * @param {number} [maxWidth] 状态列可用宽度
 * @returns {string} 简短状态描述
 */
function shortTechState(status, maxWidth = Infinity) {
  if (status.researched) return "已研究";
  if (status.canResearch) return "可研究";
  const missing = status.requirements.find((item) => !item.ok);
  if (missing) {
    const full = `${missing.label}${missing.progress ? `（${missing.progress}）` : ""}`;
    if (stringWidth(full) <= maxWidth) return full;
    const compactLabel = missing.label
      .replace(/^已学习单词/, "需已学")
      .replace(/^已掌握单词/, "需掌握")
      .replace(/^建筑/, "");
    const compact = `${compactLabel}${missing.progress ? `（${missing.progress}）` : ""}`;
    return stringWidth(compact) <= maxWidth ? compact : compactLabel;
  }
  return `${GLYPH.close} 资源不足`;
}

/**
 * 组装科技详情行。
 * @param {object} state 游戏状态
 * @param {number} index 选中下标（TECHS.length 表示跃迁）
 * @param {"prestige"|null} confirm 是否处于跃迁确认状态
 * @param {number} width 可用显示宽度
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
export function buildResearchDetail(state, index, confirm, width) {
  const game = state.game;
  const totals = getVocabTotals(state);
  const prestigeGain = getPrestigeGain(state);
  const safeIndex = clampIndex(index, ROW_COUNT);
  const lines = [];

  if (confirm === "prestige") {
    const stardust = game.resources.stardust;
    lines.push(
      text(
        { key: "res-confirm-title", bold: true, color: THEME.warning, wrap: "truncate-end" },
        "确认执行文明跃迁？",
      ),
    );
    lines.push(
      ...bulletLines(
        "res-confirm-reset",
        "重置：将重置资源、人口、建筑与科技",
        width,
        THEME.text,
        2,
      ),
    );
    lines.push(
      ...bulletLines(
        "res-confirm-keep",
        "保留：保留词汇进度、星尘与累计统计",
        width,
        THEME.text,
        2,
      ),
    );
    lines.push(
      ...bulletLines(
        "res-confirm-gain",
        `获得：本次获得 ${prestigeGain} 星尘，跃迁后共 ${stardust + prestigeGain} 星尘（永久产出 +${XE.round((stardust + prestigeGain) * GAME_RULES.stardustBonus * 100)}%）`,
        width,
        THEME.accent,
        3,
      ),
    );
    lines.push(
      ...bulletLines(
        "res-confirm-hint",
        "操作：按 y 确认 · 按 n 或 Esc 取消",
        width,
        THEME.warning,
        2,
      ),
    );
    return lines;
  }

  if (safeIndex >= TECHS.length) {
    const stardust = game.resources.stardust;
    lines.push(
      ...bulletLines(
        "res-prestige-desc",
        "说明：重置资源、人口、建筑与科技，换取永久星尘；词汇进度与已掌握单词永久保留。",
        width,
        THEME.text,
        3,
      ),
    );
    if (!game.techs.starship) {
      const starshipStatus = getTechStatus(state, "starship");
      for (const [itemIndex, item] of starshipStatus.requirements.entries()) {
        lines.push(
          ...bulletLines(
            `res-prestige-req-${itemIndex}`,
            `条件：${item.ok ? GLYPH.check : GLYPH.close} ${item.label}${item.progress ? `（${item.progress}）` : ""}`,
            width,
            item.ok ? THEME.success : THEME.warning,
            2,
          ),
        );
      }
      lines.push(
        ...bulletLines("res-prestige-hint", starshipStatus.reason, width, THEME.warning, 3),
      );
    } else {
      lines.push(
        ...bulletLines(
          "res-prestige-gain",
          `本次可获得 ${prestigeGain} 星尘（floor(√(本局知识/50) + 已掌握词数×2)）`,
          width,
          THEME.accent,
          3,
        ),
      );
      lines.push(
        ...bulletLines(
          "res-prestige-stats",
          `本局累计知识 ${formatAmount(game.stats.runKnowledge)} · 已掌握单词 ${totals.mastered} · 现有星尘 ${stardust}`,
          width,
          THEME.muted,
          2,
        ),
      );
      lines.push(
        ...bulletLines(
          "res-prestige-after",
          `跃迁后星尘 ${stardust + prestigeGain}，全局产出加成 +${XE.round((stardust + prestigeGain) * GAME_RULES.stardustBonus * 100)}%（每星尘 +${XE.round(GAME_RULES.stardustBonus * 100)}%）`,
          width,
          THEME.muted,
          2,
        ),
      );
      lines.push(
        ...bulletLines(
          "res-prestige-hint",
          "操作：按 Enter 执行跃迁（需二次确认）",
          width,
          THEME.muted,
          2,
        ),
      );
    }
    return lines;
  }

  const tech = TECHS[safeIndex];
  const status = getTechStatus(state, tech.id);
  const statusText = status.researched ? "已研究" : status.canResearch ? "可研究" : "未满足条件";
  const statusColor = status.researched
    ? THEME.success
    : status.canResearch
      ? THEME.warning
      : THEME.muted;
  lines.push(
    text(
      { key: "res-tech-title", wrap: "truncate-end" },
      text({ bold: true, color: THEME.primary }, `科技 · ${tech.name}`),
      text({ color: statusColor }, ` · ${statusText}`),
    ),
  );
  lines.push(...bulletLines("res-tech-desc", `说明：${tech.desc}`, width, THEME.text, 2));
  lines.push(...bulletLines("res-tech-effect", `效果：${tech.effectText}`, width, THEME.muted, 3));
  lines.push(
    ...bulletLines(
      "res-tech-cost",
      `成本：${formatCost(tech.cost)}`,
      width,
      status.researched || status.affordable ? THEME.success : THEME.danger,
      2,
    ),
  );
  for (const [itemIndex, item] of status.requirements.entries()) {
    lines.push(
      ...bulletLines(
        `res-tech-req-${itemIndex}`,
        `条件：${item.ok ? GLYPH.check : GLYPH.close} ${item.label}${item.progress ? `（${item.progress}）` : ""}`,
        width,
        item.ok ? THEME.success : THEME.warning,
        2,
      ),
    );
  }
  lines.push(
    ...bulletLines(
      "res-tech-hint",
      status.canResearch
        ? "按 Enter 研究"
        : status.researched
          ? "已完成研究"
          : status.reqOk
            ? "不可研究：资源不足"
            : "不可研究：条件未满足",
      width,
      status.canResearch ? THEME.muted : status.researched ? THEME.dim : THEME.warning,
      3,
    ),
  );
  return lines;
}

/**
 * 组装窄屏科技页使用的紧凑详情：优先保留成本、缺失条件、跃迁收益与操作提示。
 * @param {object} state 游戏状态
 * @param {number} index 选中下标
 * @param {"prestige"|null} confirm 是否处于跃迁确认状态
 * @param {number} width 可用显示宽度
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
export function buildResearchCompact(state, index, confirm, width) {
  if (confirm === "prestige") return buildResearchDetail(state, index, confirm, width);
  const game = state.game;
  const safeIndex = clampIndex(index, ROW_COUNT);
  const lines = [];
  if (safeIndex >= TECHS.length) {
    const stardust = game.resources.stardust;
    const gain = getPrestigeGain(state);
    lines.push(
      text({ key: "rc-title", bold: true, color: THEME.accent, wrap: "truncate-end" }, "文明跃迁"),
    );
    if (!game.techs.starship) {
      const starshipStatus = getTechStatus(state, "starship");
      const missing = starshipStatus.requirements.filter((item) => !item.ok);
      missing.slice(0, 2).forEach((item, itemIndex) => {
        lines.push(
          ...bulletLines(
            `rc-req-${itemIndex}`,
            `${GLYPH.close} ${item.label}${item.progress ? `（${item.progress}）` : ""}`,
            width,
            THEME.warning,
            1,
          ),
        );
      });
      lines.push(...bulletLines("rc-hint", starshipStatus.reason, width, THEME.warning, 2));
    } else {
      lines.push(
        ...bulletLines(
          "rc-gain",
          `本次获得 ${gain} 星尘（floor(√(本局知识/50) + 已掌握词数×2)）`,
          width,
          THEME.accent,
          3,
        ),
      );
      lines.push(
        ...bulletLines(
          "rc-after",
          `跃迁后星尘 ${stardust + gain}，永久产出 +${XE.round((stardust + gain) * GAME_RULES.stardustBonus * 100)}%`,
          width,
          THEME.muted,
          2,
        ),
      );
      lines.push(
        ...bulletLines("rc-hint", "操作：按 Enter 执行跃迁（需二次确认）", width, THEME.muted, 2),
      );
    }
    return lines;
  }

  const tech = TECHS[safeIndex];
  const status = getTechStatus(state, tech.id);
  const statusText = status.researched ? "已研究" : status.canResearch ? "可研究" : "未满足条件";
  lines.push(
    text(
      { key: "rc-title", wrap: "truncate-end" },
      text({ bold: true, color: THEME.primary }, `科技 · ${tech.name}`),
      text(
        {
          color: status.researched
            ? THEME.success
            : status.canResearch
              ? THEME.warning
              : THEME.muted,
        },
        ` · ${statusText}`,
      ),
    ),
  );
  // 先展示效果，再展示成本与未满足条件，避免窄屏下看不到科技作用。
  lines.push(...bulletLines("rc-effect", `效果：${tech.effectText}`, width, THEME.text, 2));
  lines.push(
    ...bulletLines(
      "rc-cost",
      `成本：${formatCost(tech.cost)}`,
      width,
      status.researched || status.affordable ? THEME.success : THEME.danger,
      1,
    ),
  );
  const missingItems = status.requirements.filter((item) => !item.ok);
  if (missingItems.length > 0) {
    missingItems.slice(0, 2).forEach((item, itemIndex) => {
      lines.push(
        ...bulletLines(
          `rc-req-${itemIndex}`,
          `${GLYPH.close} ${item.label}${item.progress ? `（${item.progress}）` : ""}`,
          width,
          THEME.warning,
          1,
        ),
      );
    });
  } else if (!status.researched && !status.affordable) {
    lines.push(...bulletLines("rc-hint", "资源不足，暂时无法研究", width, THEME.danger, 1));
  } else if (status.canResearch) {
    lines.push(...bulletLines("rc-hint", "按 Enter 研究", width, THEME.muted, 1));
  } else if (status.researched) {
    lines.push(...bulletLines("rc-hint", "已完成研究", width, THEME.dim, 1));
  }
  return lines;
}

/**
 * 渲染科技主面板内容行。
 * @param {object} props 组件属性
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
export function ResearchMain({
  state,
  width,
  height,
  index,
  focused = false,
  confirm = null,
  showDetail = true,
}) {
  const game = state.game;
  const safeIndex = clampIndex(index, ROW_COUNT);
  const researchedCount = TECHS.filter((tech) => game.techs[tech.id]).length;
  const readyCount = TECHS.filter((tech) => getTechStatus(state, tech.id).canResearch).length;
  const totals = getVocabTotals(state);
  const prestigeGain = getPrestigeGain(state);

  const rows = TECHS.map((tech, techIndex) => ({
    kind: "tech",
    def: tech,
    selectIndex: techIndex,
  }));
  rows.push({ kind: "prestige", selectIndex: TECHS.length });
  const selectedRowIndex = rows.findIndex((row) => row.selectIndex === safeIndex);

  const compactDetail = showDetail
    ? []
    : buildResearchCompact(state, safeIndex, confirm, width).slice(0, 7);
  const listCapacity = XE.max([1, height - 1 - (showDetail ? 0 : compactDetail.length + 1)]);
  const { start, slice } = windowRows(rows, selectedRowIndex, listCapacity);

  const rangeText =
    slice.length < rows.length ? `列表 ${start + 1}-${start + slice.length}/${rows.length}` : "";
  const narrowSummary = width < 42;
  const stats = [
    {
      label: narrowSummary ? "研究 " : "已研究 ",
      value: `${researchedCount}/${TECHS.length}`,
      color: THEME.text,
    },
    {
      label: "可研究 ",
      value: String(readyCount),
      color: readyCount > 0 ? THEME.warning : THEME.muted,
    },
    {
      label: narrowSummary ? "已学 " : "已学习 ",
      value: String(totals.learned),
      color: THEME.text,
    },
    {
      label: narrowSummary ? "掌握 " : "已掌握 ",
      value: String(totals.mastered),
      color: THEME.success,
    },
  ];
  const widthOfStats = (list) =>
    list.reduce((sum, part) => sum + stringWidth(part.label) + stringWidth(part.value), 0) +
    XE.max([0, list.length - 1]) * 3 +
    (rangeText ? 3 + stringWidth(rangeText) : 0);
  while (stats.length > 1 && widthOfStats(stats) > width) stats.pop();
  const summaryChildren = [];
  stats.forEach((part, index) => {
    if (index > 0)
      summaryChildren.push(text({ key: `res-sum-sep-${index}`, color: THEME.muted }, " · "));
    summaryChildren.push(
      text({ key: `res-sum-label-${index}`, color: THEME.muted }, part.label),
      text({ key: `res-sum-value-${index}`, color: part.color }, part.value),
    );
  });
  if (rangeText) {
    summaryChildren.push(text({ key: "res-sum-range", color: THEME.dim }, ` · ${rangeText}`));
  }
  const lines = [text({ key: "res-summary", wrap: "truncate-end" }, summaryChildren)];

  for (const row of slice) {
    const isSelected = row.selectIndex === safeIndex;
    const palette = rowPalette(isSelected, focused);
    if (row.kind === "prestige") {
      const stateText = game.techs.starship ? `可获得 ${prestigeGain} 星尘` : "需要先研究「星舰」";
      lines.push(
        box(
          {
            key: "res-prestige-row",
            flexDirection: "row",
            width,
            height: 1,
            backgroundColor: palette.bg,
          },
          box(
            { width: 20 },
            text(
              {
                color: isSelected ? palette.fg : THEME.accent,
                bold: true,
                backgroundColor: palette.bg,
                wrap: "truncate-end",
              },
              `${isSelected ? POINTER : POINTER_BLANK} ${GLYPH.mastered} 文明跃迁`,
            ),
          ),
          box(
            { width: XE.max([4, width - 20]) },
            text(
              {
                color: isSelected ? palette.fg : game.techs.starship ? THEME.accent : THEME.dim,
                backgroundColor: palette.bg,
                wrap: "truncate-end",
              },
              stateText,
            ),
          ),
        ),
      );
      continue;
    }
    const tech = row.def;
    const status = getTechStatus(state, tech.id);
    const icon = status.researched
      ? GLYPH.check
      : status.canResearch
        ? GLYPH.research
        : GLYPH.locked;
    const iconColor = isSelected
      ? palette.fg
      : status.researched
        ? THEME.success
        : status.canResearch
          ? THEME.warning
          : THEME.dim;
    const stateColor = isSelected
      ? palette.fg
      : status.researched
        ? THEME.success
        : status.canResearch
          ? THEME.warning
          : THEME.muted;
    lines.push(
      box(
        {
          key: `res-tech-${tech.id}`,
          flexDirection: "row",
          width,
          height: 1,
          backgroundColor: palette.bg,
        },
        box(
          { width: 20 },
          text(
            { color: iconColor, backgroundColor: palette.bg, bold: isSelected },
            `${isSelected ? POINTER : POINTER_BLANK} ${icon} `,
          ),
          text(
            {
              color: palette.fg,
              bold: isSelected || status.canResearch,
              backgroundColor: palette.bg,
              wrap: "truncate-end",
            },
            tech.name,
          ),
        ),
        box(
          { width: XE.max([4, width - 20]) },
          text(
            { color: stateColor, backgroundColor: palette.bg, wrap: "truncate-end" },
            shortTechState(status, XE.max([4, width - 20])),
          ),
        ),
      ),
    );
  }

  if (!showDetail && compactDetail.length > 0) {
    lines.push(blankLine("res-gap"));
    lines.push(...compactDetail);
  }
  return lines.slice(0, height);
}

/**
 * 渲染科技详情面板内容行。
 * @param {object} props 组件属性
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
export function ResearchDetail({ state, width, height, index, confirm = null }) {
  return buildResearchDetail(state, index, confirm, width).slice(0, height);
}
