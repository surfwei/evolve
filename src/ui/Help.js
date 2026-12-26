/**
 * 帮助页：主面板为可滚动的说明文本，详情面板为键位速查。
 * 宽屏（显示详情面板）时主面板不重复键位整节，窄屏时主面板附带完整键位说明。
 */

import { GAME_RULES, STUDY_RULES, SRS_INTERVAL_MINUTES, MASTERED_BOX } from "../engine/content.js";
import XE from "xe-utils";
import { GLYPH, THEME } from "../theme.js";
import { box, text, wrapElements, wrapText } from "./helpers.js";

/**
 * 把间隔分钟列表格式化为逐盒可读文本。
 * @returns {string[]} 例如 ["5分", "20分", ..., "7天"]
 */
function describeIntervals() {
  return SRS_INTERVAL_MINUTES.slice(1).map((minutes, index) => {
    const boxIndex = index + 1;
    const label =
      minutes < 60
        ? `${minutes}分`
        : minutes < 1440
          ? `${XE.round(minutes / 60)}时`
          : `${XE.round(minutes / 1440)}天`;
    return `${label}${boxIndex === MASTERED_BOX ? "(掌握)" : ""}`;
  });
}

/**
 * 生成帮助正文的原始段落。
 * @param {string} savePath 存档路径
 * @param {boolean} includeKeys 是否包含完整键位章节（窄屏无详情面板时使用）
 * @returns {Array<{title:string, lines:string[]}>} 帮助段落
 */
function buildSections(savePath, includeKeys) {
  const intervals = describeIntervals();
  const sections = [
    {
      title: "玩法目标",
      lines: [
        "目标：带领文明进化到「星际文明」。",
        "起点：从「原初之汤」出发。",
        "跃迁：研究星舰后执行文明跃迁。",
        "奖励：跃迁获得永久星尘。",
        "发展：在「2 文明」分配人口、建造建筑。",
        "研究：在「3 科技」研究科技。",
        "生产：资源不足就扩大生产。",
      ],
    },
    {
      title: "背单词如何驱动文明",
      lines: [
        `答对：获得知识奖励与专注 +${GAME_RULES.focusGain}。`,
        `连击：最高叠加 +${STUDY_RULES.comboCap * STUDY_RULES.comboStep * 100}% 知识。`,
        "产出：专注从 0 到 100，全局倍率从 ×1.0 到 ×2.0。",
        `答错：专注 -${GAME_RULES.focusLoss}，连击清零。`,
        `答错：进入 ${XE.round(GAME_RULES.distractionMs / 1000)} 秒分心（产出 ×${GAME_RULES.distractionMult}）。`,
        `答错：该词回到盒 0，约 ${STUDY_RULES.wrongDelayMinutes} 分钟后到期。`,
        `衰减：专注每秒 -${GAME_RULES.focusDecayPerSec}。`,
        "前置：已学习单词与已掌握单词。",
        `掌握：每个已掌握单词 +${XE.round(GAME_RULES.masteryBonus * 100)}% 产出。`,
        `星尘：每个星尘 +${XE.round(GAME_RULES.stardustBonus * 100)}% 产出。`,
        `每日：最多引入 ${STUDY_RULES.dailyNewLimit} 个新词。`,
        "抽查：答完新词/到期词后按 f 抽查已学词。",
        "抽查：知识奖励 50%，不改复习计划。",
      ],
    },
    {
      title: "间隔重复",
      lines: [
        "答对：升 1 盒并安排下次复习。",
        `间隔（盒1-4）：${intervals.slice(0, 4).join(" / ")}。`,
        `间隔（盒5-7）：${intervals.slice(4).join(" / ")}。`,
        "答错：回到盒 0。",
        `盒号：盒 0 为初学；盒 ${MASTERED_BOX} 起视为已掌握。`,
      ],
    },
  ];

  if (includeKeys) {
    sections.push({
      title: "键位（仿 lazygit / vim）",
      lines: [
        "切换：1-5 直达分区并聚焦内容面板。",
        "拼写：数字键不会切换分区。",
        "导航：j/k 选择，l 或 Enter 进入。",
        "焦点：h 返回导航，l 或 Enter 进入内容。",
        "切焦点：Tab / Shift+Tab。",
        "标识：边框蓝色，HUD 显示当前焦点。",
        "列表：j/k 或 ↑/↓ 移动。",
        "翻页：g/G 首尾；Ctrl+d/u 翻半页。",
        "文明页：Enter/+ 分配或建造；- 撤回 1 人。",
        "科技页：Enter 研究。",
        "文明跃迁：按 Enter 后按 y 确认。",
        "取消：按 n 或 Esc。",
        "选择作答：A-D，或 j/k 选后 Enter。",
        "拼写：输入字母，Enter 提交，Esc 清空。",
        "拼写返回：Esc 再按一次回到导航。",
        "通用：m 题型；Ctrl+B 词库；f 抽查。",
        "拼写输入：Ctrl+T 题型；Ctrl+B 词库。",
        "帮助页：j/k 或 Ctrl+d/u 滚动。",
        "帮助页：g/G 跳到首尾。",
        "全局：? 帮助；s 保存；q 保存退出。",
        "退出：任何状态 Ctrl+C 保存并退出。",
      ],
    });
  }

  sections.push({
    title: "存档与数据",
    lines: [
      "存档：每 15 秒自动保存，退出时保存。",
      `路径：${savePath}`,
      `离线：读档最多结算 ${GAME_RULES.offlineCapSeconds / 3600} 小时收益。`,
      "词库：ECDICT。",
      "来源：https://github.com/skywind3000/ECDICT",
      "许可：MIT License。",
      "切换：内置 8 个词库，可按 Ctrl+B 切换。",
      "补充：反馈/完成态也可按 b 切换。",
    ],
  });
  return sections;
}

/**
 * 生成按宽度折行后的帮助文本行。
 * @param {string} savePath 存档路径
 * @param {number} width 可用显示宽度
 * @param {{includeKeys?:boolean}} [options] 选项
 * @returns {Array<{text:string, tone:"title"|"body"|"muted"}>} 帮助文本行
 */
export function buildHelpLines(savePath, width, options = {}) {
  const includeKeys = options.includeKeys !== false;
  const limit = XE.max([20, width]);
  const lines = [];
  const sections = buildSections(savePath, includeKeys);
  sections.forEach((section) => {
    lines.push({ text: section.title, tone: "title" });
    section.lines.forEach((entry) => {
      const wrapped = wrapText(entry, XE.max([8, limit - 4]), 6);
      wrapped.forEach((piece, pieceIndex) => {
        lines.push({
          text: pieceIndex === 0 ? `  ${GLYPH.bullet} ${piece}` : `    ${piece}`,
          tone: "body",
        });
      });
    });
  });
  return lines;
}

/**
 * 渲染帮助主面板内容行。
 * @param {object} props 组件属性
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
export function HelpMain({ lines, height, scroll = 0 }) {
  const start = XE.max([0, XE.min([scroll, XE.max([0, lines.length - 1])])]);
  return lines.slice(start, start + height).map((line, index) => {
    if (line.tone === "title") {
      return text(
        { key: `help-${start + index}`, color: THEME.primary, bold: true, wrap: "truncate-end" },
        line.text,
      );
    }
    return text(
      {
        key: `help-${start + index}`,
        color: line.tone === "muted" ? THEME.muted : THEME.text,
        wrap: "truncate-end",
      },
      line.text,
    );
  });
}

/** 完整显示 HelpDetail 所需的最小内容行数；低于它时主帮助需保留键位章节。 */
export const HELP_DETAIL_REQUIRED_LINES = 14;

/** 详情面板被裁剪时显示的提示行。 */
const HELP_DETAIL_CLIPPED_HINT = "… 完整键位见左侧帮助正文";

/**
 * 渲染帮助详情面板的键位速查（说明自动折行，不再被省略号截断）。
 * @param {object} props 组件属性
 * @param {number} props.width 可用显示宽度
 * @param {number} props.height 可用行数
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
export function HelpDetail({ width, height }) {
  const keyRows = [
    ["h / l", "焦点：导航↔内容"],
    ["j / k", "移动/滚动；g/G 首尾"],
    ["Ctrl+d/u", "翻半页"],
    ["A-D", "选择/作答选项"],
    ["Enter", "执行/分配/作答/继续"],
    ["m / b / f", "反馈：题型/词库/抽查"],
    ["Ctrl+B/T", "作答/拼写：词库/题型"],
    ["+ / -", "文明分配 / 撤回"],
    ["y / n", "跃迁确认 / 取消"],
    ["1-5 / Tab", "直达分区 / 切焦点"],
    ["? / s / q", "帮助 / 保存 / 退出"],
    ["Ctrl+C", "任何状态保存并退出"],
  ];
  const keyWidth = 10;
  const descWidth = XE.max([8, width - keyWidth]);
  const lines = [];
  for (const [keyText, desc] of keyRows) {
    const wrapped = wrapText(desc, descWidth, 2);
    wrapped.forEach((piece, pieceIndex) => {
      if (pieceIndex === 0) {
        lines.push(
          box(
            { key: `hd-${keyText}`, flexDirection: "row", width, height: 1 },
            box(
              { width: keyWidth },
              text({ color: THEME.primary, bold: true, wrap: "truncate-end" }, keyText),
            ),
            box({ width: descWidth }, text({ color: THEME.text, wrap: "truncate-end" }, piece)),
          ),
        );
      } else {
        lines.push(
          text(
            { key: `hd-${keyText}-${pieceIndex}`, color: THEME.text, wrap: "truncate-end" },
            `${" ".repeat(keyWidth)}${piece}`,
          ),
        );
      }
    });
  }
  lines.push(
    ...wrapElements("hd-note-1", `选中行带 ${GLYPH.pointer}；焦点边框蓝色`, width, 1, {
      color: THEME.muted,
    }),
  );
  lines.push(
    ...wrapElements("hd-note-2", `当前焦点：${GLYPH.info} 导航/内容`, width, 1, {
      color: THEME.muted,
    }),
  );
  if (lines.length > height) {
    const visible = height > 1 ? lines.slice(0, height - 1) : [];
    visible.push(
      text(
        {
          key: "hd-clipped",
          color: THEME.muted,
          wrap: "truncate-end",
        },
        HELP_DETAIL_CLIPPED_HINT,
      ),
    );
    return visible;
  }
  return lines.slice(0, height);
}
