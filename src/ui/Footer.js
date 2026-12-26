/**
 * 底部按键提示栏（单行截断）。
 */

import { THEME } from "../theme.js";
import { box, text } from "./helpers.js";

/**
 * 渲染底部提示栏。
 * @param {{hints:string, width:number}} props 组件属性
 * @returns {React.ReactElement} 提示栏元素
 */
export function Footer({ hints, width }) {
  return box(
    { paddingX: 1, height: 1, width, overflow: "hidden" },
    text({ color: THEME.muted, wrap: "truncate-end" }, hints),
  );
}
