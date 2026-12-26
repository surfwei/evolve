/**
 * 文明页：主面板为职业/建筑可选中列表，详情面板显示选中项说明与操作方式。
 */

import stringWidth from "string-width";
import XE from "xe-utils";
import { JOBS, BUILDINGS, RESOURCE_BY_ID } from "../engine/content.js";
import {
  getHousing,
  getIdleWorkers,
  getJobLockReason,
  getResourceMultipliers,
  getBuildingStatus,
  formatCost,
} from "../engine/game.js";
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

/** 可操作项总数：职业 + 建筑。 */
const ITEM_COUNT = JOBS.length + BUILDINGS.length;

/**
 * 获取可操作项定义。
 * @param {number} index 下标
 * @returns {{kind:"job"|"building", def:object}} 选中项
 */
function getSelectable(index) {
  const safeIndex = clampIndex(index, ITEM_COUNT);
  if (safeIndex < JOBS.length) return { kind: "job", def: JOBS[safeIndex] };
  return { kind: "building", def: BUILDINGS[safeIndex - JOBS.length] };
}

/**
 * 组装文明页详情行。
 * @param {object} state 游戏状态
 * @param {number} now 当前时间戳（毫秒）
 * @param {number} index 选中下标
 * @param {number} width 可用显示宽度
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
export function buildCivilizationDetail(state, now, index, width) {
  const selectable = getSelectable(index);
  const game = state.game;
  const lines = [];

  if (selectable.kind === "job") {
    const job = selectable.def;
    const lockReason = getJobLockReason(state, job);
    const count = game.workers[job.id] || 0;
    const [resource, base] = Object.entries(job.output)[0];
    const multipliers = getResourceMultipliers(state, now);
    const resName = RESOURCE_BY_ID[resource].name;
    const per = base * multipliers[resource];
    lines.push(
      text(
        { key: "civ-title", bold: true, color: THEME.primary, wrap: "truncate-end" },
        `职业 · ${job.name}`,
      ),
    );
    lines.push(...bulletLines("civ-desc", job.desc, width, THEME.muted, 2));
    lines.push(
      ...bulletLines(
        "civ-output",
        `产出：基础每人 ${base.toFixed(2)} ${resName}/s × 当前倍率 ${(multipliers[resource] || 0).toFixed(2)} = 每人 +${per.toFixed(2)}/s`,
        width,
        THEME.text,
        3,
      ),
    );
    lines.push(...bulletLines("civ-onjob", `在岗：${count} 人`, width, THEME.muted, 1));
    lines.push(
      ...bulletLines(
        "civ-total",
        `合计：+${(per * count).toFixed(2)} ${resName}/s`,
        width,
        THEME.muted,
        1,
      ),
    );
    lines.push(
      ...bulletLines("civ-idle", `空闲：${getIdleWorkers(state)} 人`, width, THEME.muted, 1),
    );
    if (lockReason) {
      lines.push(...bulletLines("civ-lock", `解锁条件：${lockReason}`, width, THEME.warning, 2));
    } else {
      lines.push(...bulletLines("civ-assign", "分配：Enter / +（1 人）", width, THEME.muted, 2));
      lines.push(...bulletLines("civ-remove", "撤回：-", width, THEME.muted, 1));
    }
  } else {
    const def = selectable.def;
    const status = getBuildingStatus(state, def.id);
    lines.push(
      text(
        { key: "civ-title", bold: true, color: THEME.primary, wrap: "truncate-end" },
        `建筑 · ${def.name}（已有 ${status.count} 座）`,
      ),
    );
    lines.push(...bulletLines("civ-effect", `效果：${def.effectText}`, width, THEME.text, 3));
    if (status.locked) {
      lines.push(...bulletLines("civ-lock", `解锁条件：${status.reason}`, width, THEME.warning, 2));
    } else if (status.maxed) {
      lines.push(...bulletLines("civ-maxed", "已达建造上限", width, THEME.muted, 1));
    } else {
      lines.push(
        ...bulletLines(
          "civ-cost",
          status.affordable
            ? `下一座成本：${formatCost(status.cost)}`
            : `下一座成本：${GLYPH.close} ${formatCost(status.cost)}`,
          width,
          status.affordable ? THEME.success : THEME.danger,
          2,
        ),
      );
      lines.push(
        ...bulletLines(
          "civ-hint",
          status.affordable ? "建造：Enter / +（1 座）" : "状态：资源不足，暂时无法建造",
          width,
          status.affordable ? THEME.muted : THEME.danger,
          2,
        ),
      );
    }
  }
  return lines;
}

/**
 * 渲染职业行。
 * @param {object} job 职业定义
 * @param {boolean} selected 是否选中
 * @param {boolean} focused 主面板是否拥有焦点
 * @param {object} state 游戏状态
 * @param {object} multipliers 资源倍率表
 * @param {number} width 可用宽度
 * @returns {React.ReactElement} 职业行元素
 */
function renderJobRow(job, selected, focused, state, multipliers, width) {
  const game = state.game;
  const lockReason = getJobLockReason(state, job);
  const count = game.workers[job.id] || 0;
  const [resource, base] = Object.entries(job.output)[0];
  const per = base * multipliers[resource];
  const palette = rowPalette(selected, focused);
  const infoColor = selected ? palette.fg : lockReason ? THEME.dim : THEME.muted;
  const infoWidth = XE.max([4, width - 18]);
  let info;
  if (lockReason) {
    const variants = [
      ` 锁定：${lockReason}`,
      ` 锁定：${lockReason.replace("需要先", "需要")}`,
      ` ${lockReason.replace("需要先", "需").replace("需要", "需")}`,
    ];
    info = variants.find((item) => stringWidth(item) <= infoWidth) || variants[2];
  } else {
    info = ` 每人 +${per.toFixed(2)} ${RESOURCE_BY_ID[resource].name}/s`;
  }
  return box(
    { key: `job-${job.id}`, flexDirection: "row", width, height: 1, backgroundColor: palette.bg },
    box(
      { width: 12 },
      text(
        {
          color: palette.fg,
          bold: selected,
          backgroundColor: palette.bg,
          wrap: "truncate-end",
        },
        `${selected ? POINTER : POINTER_BLANK} ${job.name}`,
      ),
    ),
    box(
      { width: 6, justifyContent: "flex-end" },
      text({ color: palette.fg, backgroundColor: palette.bg }, `${count} 人`),
    ),
    box(
      { width: infoWidth },
      text({ color: infoColor, backgroundColor: palette.bg, wrap: "truncate-end" }, info),
    ),
  );
}

/**
 * 渲染建筑行。
 * @param {object} def 建筑定义
 * @param {boolean} selected 是否选中
 * @param {boolean} focused 主面板是否拥有焦点
 * @param {object} state 游戏状态
 * @param {number} width 可用宽度
 * @returns {React.ReactElement} 建筑行元素
 */
function renderBuildingRow(def, selected, focused, state, width) {
  const status = getBuildingStatus(state, def.id);
  const palette = rowPalette(selected, focused);
  const infoWidth = XE.max([4, width - 18]);
  let info;
  let infoColor;
  if (status.locked) {
    const variants = [
      ` 锁定：${status.reason}`,
      ` 锁定：${status.reason.replace("需要先", "需要")}`,
      ` ${status.reason.replace("需要先", "需").replace("需要", "需")}`,
    ];
    info = variants.find((item) => stringWidth(item) <= infoWidth) || variants[2];
    infoColor = THEME.dim;
  } else if (status.maxed) {
    info = " 已达上限";
    infoColor = THEME.dim;
  } else {
    info = status.affordable
      ? ` ${formatCost(status.cost)}`
      : ` ${GLYPH.close} ${formatCost(status.cost)}`;
    infoColor = status.affordable ? THEME.success : THEME.danger;
  }
  return box(
    {
      key: `building-${def.id}`,
      flexDirection: "row",
      width,
      height: 1,
      backgroundColor: palette.bg,
    },
    box(
      { width: 12 },
      text(
        {
          color: palette.fg,
          bold: selected,
          backgroundColor: palette.bg,
          wrap: "truncate-end",
        },
        `${selected ? POINTER : POINTER_BLANK} ${def.name}`,
      ),
    ),
    box(
      { width: 6, justifyContent: "flex-end" },
      text({ color: palette.fg, backgroundColor: palette.bg }, `${status.count} 座`),
    ),
    box(
      { width: infoWidth },
      text(
        {
          color: selected ? palette.fg : infoColor,
          backgroundColor: palette.bg,
          wrap: "truncate-end",
        },
        info,
      ),
    ),
  );
}

/**
 * 渲染文明主面板内容行。
 * @param {object} props 组件属性
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
export function CivilizationMain({
  state,
  now,
  width,
  height,
  index,
  focused = false,
  showDetail = true,
}) {
  const game = state.game;
  const safeIndex = clampIndex(index, ITEM_COUNT);
  const multipliers = getResourceMultipliers(state, now);

  const rows = [{ kind: "section", title: "职业" }];
  JOBS.forEach((job, jobIndex) => rows.push({ kind: "job", def: job, selectIndex: jobIndex }));
  rows.push({ kind: "section", title: "建筑" });
  BUILDINGS.forEach((def, buildingIndex) =>
    rows.push({ kind: "building", def, selectIndex: JOBS.length + buildingIndex }),
  );
  const selectedRowIndex = rows.findIndex((row) => row.selectIndex === safeIndex);

  const compactDetail = showDetail
    ? []
    : buildCivilizationDetail(state, now, safeIndex, width).slice(0, 4);
  const listCapacity = XE.max([1, height - 1 - (showDetail ? 0 : compactDetail.length + 1)]);
  const { start, slice } = windowRows(rows, selectedRowIndex, listCapacity);

  const rateText = `${game.rates.food >= 0 ? "+" : ""}${game.rates.food.toFixed(2)}/s`;
  const rangeText =
    slice.length < rows.length ? `列表 ${start + 1}-${start + slice.length}/${rows.length}` : "";
  const fullHead = `人口 ${game.pop}/${getHousing(state)} · 空闲 ${getIdleWorkers(state)} · 食物净值 ${rateText}`;
  const showPopAndIdle = stringWidth(`${fullHead}${rangeText ? ` · ${rangeText}` : ""}`) <= width;
  const shortLabel =
    stringWidth(`食物净值 ${rateText}${rangeText ? ` · ${rangeText}` : ""}`) <= width
      ? "食物净值"
      : "食物";
  const lines = [
    text(
      { key: "civ-summary", wrap: "truncate-end" },
      showPopAndIdle
        ? text(
            { key: "civ-summary-head" },
            text({ color: THEME.muted }, "人口 "),
            text({ color: THEME.text }, `${game.pop}/${getHousing(state)}`),
            text({ color: THEME.muted }, " · 空闲 "),
            text({ color: THEME.text }, String(getIdleWorkers(state))),
            text({ color: THEME.muted }, " · "),
          )
        : null,
      text({ color: THEME.muted }, `${shortLabel} `),
      text({ color: game.rates.food < 0 ? THEME.danger : THEME.success }, rateText),
      rangeText ? text({ color: THEME.dim }, ` · ${rangeText}`) : null,
    ),
  ];

  for (const row of slice) {
    if (row.kind === "section") {
      lines.push(
        text(
          { key: `civ-section-${row.title}`, color: THEME.primary, bold: true, underline: true },
          row.title,
        ),
      );
    } else if (row.kind === "job") {
      lines.push(
        renderJobRow(row.def, row.selectIndex === safeIndex, focused, state, multipliers, width),
      );
    } else {
      lines.push(renderBuildingRow(row.def, row.selectIndex === safeIndex, focused, state, width));
    }
  }

  if (!showDetail && compactDetail.length > 0) {
    lines.push(blankLine("civ-gap"));
    lines.push(...compactDetail);
  }
  return lines.slice(0, height);
}

/**
 * 渲染文明详情面板内容行。
 * @param {object} props 组件属性
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
export function CivilizationDetail({ state, now, width, height, index }) {
  return buildCivilizationDetail(state, now, index, width).slice(0, height);
}
