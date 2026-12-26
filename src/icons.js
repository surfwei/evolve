/**
 * 导航分区的 withicons 图标清单与资源路径。
 * 图标由 scripts/build-icons.mjs 从 @withicons/core 的 solid 风格 SVG 栅格化为 PNG，
 * 运行时交给 OpenTUI 的 <image> 按终端图形协议显示。
 */

import { fileURLToPath } from "node:url";

/** 栅格化后的图标边长（像素）。 */
export const ICON_SIZE = 64;

/** 导航分区到 withicons 图标节点的映射（icon 为规范名，exportName 为 PascalCase 导出名）。 */
export const NAV_ICON_META = Object.freeze({
  dash: { id: "dash", icon: "gauge", exportName: "Gauge", style: "solid" },
  city: { id: "city", icon: "landmark", exportName: "Landmark", style: "solid" },
  tech: { id: "tech", icon: "flask-conical", exportName: "FlaskConical", style: "solid" },
  study: { id: "study", icon: "book", exportName: "Book", style: "solid" },
  help: { id: "help", icon: "help-circle", exportName: "HelpCircle", style: "solid" },
});

/** 着色变体：muted（未激活）、primary（激活但未聚焦）、selected（激活且聚焦，自带选中底色）。 */
export const NAV_ICON_VARIANTS = Object.freeze(["muted", "primary", "selected"]);

/**
 * 取得指定分区图标的 PNG 绝对路径。
 * @param {string} id 分区 id
 * @param {"muted"|"primary"|"selected"} [variant] 着色变体
 * @returns {string} PNG 文件绝对路径
 */
export function navIconPath(id, variant = "muted") {
  const meta = NAV_ICON_META[id];
  if (!meta) throw new Error(`未知导航图标：${id}`);
  return fileURLToPath(new URL(`../assets/icons/${meta.id}-${variant}.png`, import.meta.url));
}
