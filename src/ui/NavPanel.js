/**
 * 左侧导航面板（仿 lazygit 的左侧分区列表）：withicons 图标、分区名称与状态徽标。
 * 图标由 OpenTUI 的 <image> 按终端图形协议显示（Kitty 图形协议 / 六翼 / 字符块兜底），其余文字仍为普通终端文本。
 * 图标格不涂单元格底色：Kitty 协议下单元格底色会盖住图片，选中态改用自带底色的 selected 变体。
 * 按键说明统一放在底部上下文提示条与帮助页，避免导航内出现与当前输入模式不符的提示。
 */

import { createElement } from "react";
import stringWidth from "string-width";
import XE from "xe-utils";
import { GLYPH, THEME } from "../theme.js";
import { NAV_ICON_META, navIconPath } from "../icons.js";
import { box, text, POINTER, POINTER_BLANK } from "./helpers.js";

/** 导航图标占用的终端列数（2 列 × 1 行近似正方形）。 */
export const NAV_ICON_COLS = 2;

/**
 * 渲染左侧导航内容行。
 * @param {object} props 组件属性
 * @param {Array<{id:string,key:number,name:string,badge?:string,alert?:boolean}>} props.sections 分区列表
 * @param {string} props.activeId 当前激活分区 id
 * @param {boolean} props.focused 导航是否拥有键盘焦点
 * @param {number} props.width 面板内部可用宽度
 * @param {number} props.height 面板内部可用行数
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
export function NavPanel({ sections, activeId, focused, width, height }) {
  const innerWidth = XE.max([8, width]);
  const lines = [];

  sections.forEach((section) => {
    const active = section.id === activeId;
    const palette = active
      ? focused
        ? { bg: THEME.selectedBg, fg: THEME.selectedFg, icon: "selected" }
        : { bg: undefined, fg: THEME.primary, icon: "primary" }
      : { bg: undefined, fg: THEME.muted, icon: "muted" };
    const hasIcon = Boolean(NAV_ICON_META[section.id]);
    const pointer = active ? POINTER : POINTER_BLANK;
    const label = `${section.key} ${section.name}`;
    // 徽标去掉空格，保证「▶ + 图标 + 4 背单词 + 新词20」在 18 列内仍留 1 格间距。
    const badge = XE.trim(XE.toString(section.badge)).replace(/\s+/gu, "");
    const badgeWidth = badge ? stringWidth(badge) : 0;
    const leftWidth = XE.max([4, innerWidth - badgeWidth]);
    const labelWidth = XE.max([1, leftWidth - 1 - (hasIcon ? NAV_ICON_COLS : 1)]);
    const badgeColor = active ? palette.fg : section.alert ? THEME.warning : THEME.dim;
    lines.push(
      box(
        {
          key: `nav-${section.id}`,
          flexDirection: "row",
          width: innerWidth,
          height: 1,
        },
        text({ color: palette.fg, bold: active, backgroundColor: palette.bg }, pointer),
        hasIcon
          ? createElement("image", {
              key: `nav-icon-${section.id}`,
              source: navIconPath(section.id, palette.icon),
              width: NAV_ICON_COLS,
              height: 1,
              fit: palette.icon === "selected" ? "fill" : "fit",
              protocol: "auto",
              flexShrink: 0,
            })
          : text({ color: palette.fg, backgroundColor: palette.bg }, GLYPH.info),
        box(
          {
            width: labelWidth,
            height: 1,
            backgroundColor: palette.bg,
          },
          text(
            {
              color: palette.fg,
              bold: active,
              backgroundColor: palette.bg,
              wrap: "truncate-end",
            },
            label,
          ),
        ),
        badge
          ? text(
              {
                color: badgeColor,
                bold: active,
                backgroundColor: palette.bg,
              },
              badge,
            )
          : null,
      ),
    );
  });

  return XE.slice(lines, 0, XE.max([0, height]));
}
