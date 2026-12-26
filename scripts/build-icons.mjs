/**
 * 把 withicons 的 solid 风格 SVG 栅格化为 PNG，供 OpenTUI 的 <image> 在 Kitty 图形协议终端中显示。
 * 导航图标只保留主题里会用到的三种变体：muted / primary / selected。
 * selected 变体把选中底色烘焙进 PNG：Kitty 图形协议下单元格底色会盖住图片，选中行因此不在图标格上涂底色。
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { toSvg } from "@withicons/core";
import * as solidNodes from "@withicons/core/nodes/solid";
import { Resvg } from "@resvg/resvg-js";
import { THEME } from "../src/theme.js";
import { NAV_ICON_META, ICON_SIZE } from "../src/icons.js";

/** 图标输出目录。 */
const outDir = fileURLToPath(new URL("../assets/icons", import.meta.url));

/** 变体到主题色（与可选背景色）的映射。 */
const VARIANTS = {
  muted: { color: THEME.muted },
  primary: { color: THEME.primary },
  selected: { color: THEME.selectedFg, background: THEME.selectedBg },
};

fs.mkdirSync(outDir, { recursive: true });
for (const meta of Object.values(NAV_ICON_META)) {
  const node = solidNodes[meta.exportName];
  if (!node) throw new Error(`withicons 缺少图标节点：${meta.exportName}`);
  for (const [variant, { color, background }] of Object.entries(VARIANTS)) {
    const svg = toSvg(node, meta.style, { size: ICON_SIZE, color });
    const options = { fitTo: { mode: "width", value: ICON_SIZE } };
    if (background) options.background = background;
    const png = new Resvg(svg, options).render().asPng();
    fs.writeFileSync(path.join(outDir, `${meta.id}-${variant}.png`), png);
  }
}
process.stdout.write(
  `已生成 ${Object.keys(NAV_ICON_META).length * Object.keys(VARIANTS).length} 个图标。\n`,
);
