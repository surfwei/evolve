/**
 * 顶部单行状态条（HUD）：时代、人口、专注、全局倍率、星尘与当前键盘焦点。
 */

import stringWidth from "string-width";
import XE from "xe-utils";
import { GLYPH, THEME } from "../theme.js";
import { box, text, makeBar } from "./helpers.js";
import { getEra, getHousing, getGlobalMultiplier } from "../engine/game.js";
import { getVocabTotals } from "../engine/state.js";

/**
 * 渲染顶部状态条。
 * @param {object} props 组件属性
 * @param {object} props.state 游戏状态
 * @param {number} props.now 当前时间戳（毫秒）
 * @param {"nav"|"main"} props.focus 当前键盘焦点面板
 * @param {number} props.columns 终端总列数
 * @returns {React.ReactElement} 状态条元素
 */
export function Header({ state, now, focus, columns }) {
  const game = state.game;
  const era = getEra(state);
  const totals = getVocabTotals(state);
  const multiplier = getGlobalMultiplier(state, now, totals);
  const focusValue = XE.round(game.focus);
  const focusColor =
    focusValue >= 60 ? THEME.success : focusValue >= 30 ? THEME.warning : THEME.danger;
  const distracted = now < game.distractionUntil;
  const rightLabel = focus === "nav" ? `${GLYPH.info} 导航` : `${GLYPH.info} 内容`;
  const rightWidth = stringWidth(rightLabel) + 1;
  const leftWidth = XE.max([10, columns - 2 - rightWidth]);
  const popText = `人口 ${game.pop}/${getHousing(state)}`;
  const multText = `倍率 ×${multiplier.toFixed(2)}`;
  const starText = `星尘 ${game.resources.stardust}`;
  const prestigeText = game.stats.prestiges > 0 ? `跃迁×${game.stats.prestiges}` : "";

  const layout = {
    title: columns >= 96,
    era: columns >= 72,
    barWidth: columns >= 96 ? 10 : columns >= 72 ? 6 : 0,
    prestige: Boolean(prestigeText) && columns >= 112,
    sep: " · ",
  };
  /** 计算当前布局下的纯文本宽度；进度条用等宽方块估算即可。 */
  const measure = () => {
    const parts = [];
    if (layout.era) parts.push(era.name);
    parts.push(popText);
    parts.push(
      layout.barWidth > 0
        ? `专注 ${"█".repeat(layout.barWidth)} ${focusValue}%`
        : `专注 ${focusValue}%`,
    );
    parts.push(multText);
    if (distracted) parts.push("分心中");
    parts.push(starText);
    if (layout.prestige) parts.push(prestigeText);
    const body = parts.join(layout.sep);
    return stringWidth(layout.title ? `EVOLVE TUI │ ${body}` : body);
  };
  // 依次收紧分隔符、进度条、时代名与跃迁次数；星尘与分心中始终保留。
  if (measure() > leftWidth) layout.sep = "·";
  if (measure() > leftWidth) layout.barWidth = XE.min([layout.barWidth, 6]);
  if (measure() > leftWidth) layout.era = false;
  if (measure() > leftWidth) layout.barWidth = 0;
  if (measure() > leftWidth) layout.prestige = false;
  if (measure() > leftWidth) layout.title = false;
  const { sep, barWidth, era: showEra, title: showTitle } = layout;

  return box(
    { flexDirection: "row", width: columns, paddingX: 1, height: 1 },
    box(
      { width: leftWidth, height: 1, overflow: "hidden" },
      text(
        { wrap: "truncate-end" },
        showTitle ? text({ bold: true, color: THEME.primary }, "EVOLVE TUI") : null,
        showTitle ? text({ color: THEME.muted }, " │ ") : null,
        showEra ? text({ color: THEME.text, bold: true }, era.name) : null,
        text({ color: THEME.muted }, showEra ? `${sep}人口 ` : "人口 "),
        text({ color: THEME.text }, `${game.pop}/${getHousing(state)}`),
        text({ color: THEME.muted }, `${sep}专注 `),
        barWidth > 0 ? text({ color: focusColor }, makeBar(game.focus, 100, barWidth)) : null,
        barWidth > 0
          ? text({ color: focusColor }, ` ${focusValue}%`)
          : text({ color: focusColor }, `${focusValue}%`),
        text({ color: THEME.muted }, sep),
        text({ color: THEME.primary }, multText),
        distracted ? text({ color: THEME.danger, bold: true }, `${sep}分心中`) : null,
        text({ color: THEME.muted }, sep),
        text({ color: THEME.accent }, starText),
        layout.prestige ? text({ color: THEME.accent }, `${sep}${prestigeText}`) : null,
      ),
    ),
    text(
      {
        color: focus === "nav" ? THEME.accent : THEME.primary,
        bold: true,
        wrap: "truncate-end",
      },
      ` ${rightLabel}`,
    ),
  );
}
