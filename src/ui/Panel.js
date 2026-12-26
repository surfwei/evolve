/**
 * 仿 lazygit 的面板容器：圆角边框、内嵌标题、焦点边框色与固定行数裁剪。
 * 每个子元素都必须是单行元素，Panel 会按可用行数硬裁剪，避免内容溢出终端高度。
 */

import XE from "xe-utils";
import { THEME } from "../theme.js";
import { box, text, POINTER, POINTER_BLANK } from "./helpers.js";

/**
 * 渲染带边框的面板。
 * @param {object} props 组件属性
 * @param {string} props.title 面板标题（显示在面板内容第一行）
 * @param {boolean} [props.focused] 是否拥有键盘焦点
 * @param {boolean} [props.alert] 是否显示告警边框（如跃迁确认）
 * @param {number} [props.width] 固定宽度（包含边框）
 * @param {number} [props.flexGrow] 弹性宽度权重
 * @param {number} [props.flexShrink] 收缩权重
 * @param {number} [props.flexBasis] 弹性基础宽度
 * @param {number} props.height 面板总高度（包含上下边框与标题行）
 * @returns {React.ReactElement} 面板元素
 */
export function Panel({
  title,
  focused = false,
  alert = false,
  width,
  flexGrow,
  flexShrink,
  flexBasis,
  height,
  children,
}) {
  const maxLines = XE.max([0, height - 3]);
  const visible = XE.slice(
    XE.filter(
      XE.flatten(children, true),
      (child) => child !== null && child !== undefined && child !== false,
    ),
    0,
    maxLines,
  );
  const borderColor = alert ? THEME.warning : focused ? THEME.primary : THEME.border;
  return box(
    {
      flexDirection: "column",
      borderStyle: "round",
      borderColor,
      width,
      flexGrow,
      flexShrink,
      flexBasis,
      minWidth: 0,
      height,
      overflow: "hidden",
    },
    text(
      {
        bold: focused,
        color: focused ? THEME.primary : THEME.muted,
        wrap: "truncate-end",
      },
      `${focused ? `${POINTER} ` : `${POINTER_BLANK} `}${title}`,
    ),
    ...visible,
  );
}
