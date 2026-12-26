/**
 * OpenTUI 的轻量封装与通用布局工具：直接用 React.createElement 组装 box / text / span，
 * 保留 Ink 时代的属性名（color / backgroundColor / bold / wrap），在这里映射到 OpenTUI 的 fg / bg / attributes / wrapMode。
 */

import React from "react";
import { TextAttributes } from "@opentui/core";
import XE from "xe-utils";
import stringWidth from "string-width";
import { GLYPH, THEME } from "../theme.js";

/** 选中项指针（实心三角）。 */
export const POINTER = GLYPH.pointer;

/** 非选中行与选中项等宽的空白占位。 */
export const POINTER_BLANK = XE.repeat(" ", stringWidth(POINTER));

/**
 * 把子元素摊平并去掉空值，得到 OpenTUI 可接受的子节点数组。
 * @param {Array<any>} children 子元素
 * @returns {Array<any>} 干净的子节点数组
 */
function flattenChildren(children) {
  return XE.filter(
    XE.flatten(children, true),
    (child) => child !== null && child !== undefined && child !== false && child !== true,
  );
}

/**
 * 把 Ink 风格的文本属性映射为 OpenTUI 属性。
 * @param {object} props Ink 风格属性
 * @returns {object} OpenTUI 属性
 */
function mapTextProps(props) {
  const { color, backgroundColor, bold, wrap, ...rest } = props;
  const mapped = { ...rest, selectable: false };
  if (color !== undefined) mapped.fg = color;
  if (backgroundColor !== undefined) mapped.bg = backgroundColor;
  if (bold) mapped.attributes = (mapped.attributes ?? 0) | TextAttributes.BOLD;
  if (wrap === "truncate-end") {
    mapped.wrapMode = "none";
    mapped.truncate = true;
  } else if (wrap) {
    mapped.wrapMode = "word";
  }
  return mapped;
}

/**
 * 把嵌套的 text 元素转为 span：OpenTUI 只允许 span 等文本节点作为 text 的子元素。
 * @param {any} child 子节点
 * @returns {any} 可直接交给 text 的子节点
 */
function toTextChild(child) {
  if (typeof child === "number") return String(child);
  if (!React.isValidElement(child) || child.type !== "text") return child;
  const { children, ...props } = child.props;
  const spanProps = {};
  if (child.key !== null && child.key !== undefined) spanProps.key = child.key;
  for (const name of ["fg", "bg", "attributes"]) {
    if (props[name] !== undefined) spanProps[name] = props[name];
  }
  return React.createElement("span", spanProps, ...flattenChildren([children]).map(toTextChild));
}

/**
 * 创建 OpenTUI 的 box 元素。
 * @param {object} props box 属性（兼容 Ink 命名）
 * @param {...any} children 子元素
 * @returns {React.ReactElement} box 元素
 */
export function box(props, ...children) {
  const { borderStyle, ...rest } = props;
  const mapped = { ...rest };
  // Ink 的 Box 默认横向排列，OpenTUI 默认纵向；这里保持 Ink 语义，列布局需显式写 flexDirection: "column"。
  if (!mapped.flexDirection) mapped.flexDirection = "row";
  if (borderStyle) {
    mapped.border = true;
    mapped.borderStyle = borderStyle === "round" ? "rounded" : borderStyle;
  }
  return React.createElement("box", mapped, ...flattenChildren(children));
}

/**
 * 创建 OpenTUI 的 text 元素。
 * @param {object} props text 属性（兼容 Ink 命名）
 * @param {...any} children 子内容
 * @returns {React.ReactElement} text 元素
 */
export function text(props, ...children) {
  return React.createElement(
    "text",
    mapTextProps(props),
    ...flattenChildren(children).map(toTextChild),
  );
}

/**
 * 创建 OpenTUI 的 span 元素（text 内部的行内样式片段）。
 * @param {object} props span 属性（兼容 Ink 命名）
 * @param {...any} children 子内容
 * @returns {React.ReactElement} span 元素
 */
export function span(props, ...children) {
  const { color, backgroundColor, bold, ...rest } = props;
  const mapped = { ...rest };
  if (color !== undefined) mapped.fg = color;
  if (backgroundColor !== undefined) mapped.bg = backgroundColor;
  if (bold) mapped.attributes = (mapped.attributes ?? 0) | TextAttributes.BOLD;
  return React.createElement(
    "span",
    mapped,
    ...flattenChildren(children).map((child) =>
      typeof child === "number" ? String(child) : child,
    ),
  );
}

/**
 * 生成文本进度条。
 * @param {number} value 当前值
 * @param {number} max 最大值
 * @param {number} [width] 进度条字符宽度
 * @returns {string} 进度条字符串
 */
export function makeBar(value, max, width = 10) {
  const ratio = max > 0 ? XE.min([1, XE.max([0, value / max])]) : 0;
  const filled = XE.round(ratio * width);
  return XE.repeat("█", filled) + XE.repeat("░", XE.max([0, width - filled]));
}

/**
 * 根据选中项计算滚动窗口，保证选中行始终可见。
 * @param {Array<any>} rows 全部行
 * @param {number} selectedRowIndex 选中行下标
 * @param {number} capacity 窗口最多显示行数
 * @returns {{start:number, slice:Array<any>}} 起始下标与可见行
 */
export function windowRows(rows, selectedRowIndex, capacity) {
  const cap = XE.max([1, XE.floor(capacity)]);
  if (rows.length <= cap) return { start: 0, slice: rows };
  const maxStart = rows.length - cap;
  let start = XE.max([0, XE.min([maxStart, selectedRowIndex - XE.floor(cap / 2)])]);
  if (selectedRowIndex < start) start = selectedRowIndex;
  if (selectedRowIndex >= start + cap) start = selectedRowIndex - cap + 1;
  start = XE.max([0, XE.min([maxStart, start])]);
  return { start, slice: XE.slice(rows, start, start + cap) };
}

/**
 * 计算列表行的选中配色：键盘焦点决定高亮强度。
 * @param {boolean} selected 是否选中
 * @param {boolean} focused 所在面板是否拥有键盘焦点
 * @returns {{bg: string|undefined, fg: string}} 背景色与前景色
 */
export function rowPalette(selected, focused) {
  if (!selected) return { bg: undefined, fg: THEME.text };
  return focused
    ? { bg: THEME.selectedBg, fg: THEME.selectedFg }
    : { bg: THEME.highlightBg, fg: THEME.text };
}

/**
 * 在区间内移动下标；可选择是否循环。
 * @param {number} index 当前下标
 * @param {number} delta 移动步长
 * @param {number} length 列表长度
 * @param {boolean} [wrap] 是否循环
 * @returns {number} 新的下标
 */
export function stepIndex(index, delta, length, wrap = false) {
  if (length <= 0) return 0;
  const next = index + delta;
  if (wrap) {
    return ((next % length) + length) % length;
  }
  return XE.max([0, XE.min([length - 1, next])]);
}

/**
 * 把下标限制在合法区间内。
 * @param {number} index 当前下标
 * @param {number} length 列表长度
 * @returns {number} 合法下标
 */
export function clampIndex(index, length) {
  if (length <= 0) return 0;
  return XE.max([0, XE.min([length - 1, XE.floor(Number(index) || 0)])]);
}

/**
 * 用空格生成一个占位空行。
 * @param {string} key React key
 * @returns {React.ReactElement} 空行元素
 */
export function blankLine(key) {
  return text({ key }, " ");
}

/**
 * 生成带固定标签列的清单行：左侧留两格缩进，标签后留两格分隔（适用于两字标签）。
 * @param {string} key React key
 * @param {string} label 状态/字段标签
 * @param {Array<any>} children 值元素数组
 * @returns {React.ReactElement} 单行元素
 */
export function labeledRow(key, label, children) {
  return text(
    { key, wrap: "truncate-end" },
    text({ color: THEME.muted }, `  ${label}  `),
    ...children,
  );
}

/**
 * 生成清单项目行：首行带实心圆点，续行缩进对齐。
 * @param {string} key React key 前缀
 * @param {string} content 项目内容
 * @param {number} width 可用显示宽度
 * @param {string} color 内容颜色
 * @param {number} [maxLines] 最多行数
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
export function bulletLines(key, content, width, color, maxLines = 2) {
  const contentWidth = XE.max([4, width - 2]);
  const pieces = wrapText(content, contentWidth, maxLines);
  return XE.map(pieces, (piece, pieceIndex) =>
    text(
      { key: `${key}-${pieceIndex}`, wrap: "truncate-end" },
      text({ color: THEME.muted }, pieceIndex === 0 ? `${GLYPH.bullet} ` : "  "),
      text({ color }, piece),
    ),
  );
}

/**
 * 把文本拆成不可拆分的词元：连续 ASCII 字母/数字与紧邻的符号（如 +100%、10、×1.00）视为一个整体，
 * 空白与中文/其他字符各自成为词元。标点、括号用于避头尾处理。
 * @param {string} source 原始文本
 * @returns {Array<{text:string, kind:"word"|"space"|"char"}>} 词元数组
 */
function tokenizeText(source) {
  const segmenter = new Intl.Segmenter("zh", { granularity: "grapheme" });
  const segments = [...segmenter.segment(source)].map((part) => part.segment);
  const wordPart = /^[A-Za-z0-9_+\-%.×/:@#]$/u;
  const tokens = [];
  let word = "";
  for (const segment of segments) {
    if (wordPart.test(segment)) {
      word += segment;
      continue;
    }
    if (word) {
      tokens.push({ text: word, kind: "word" });
      word = "";
    }
    if (/\s/u.test(segment)) {
      tokens.push({ text: " ", kind: "space" });
    } else {
      tokens.push({ text: segment, kind: "char" });
    }
  }
  if (word) tokens.push({ text: word, kind: "word" });
  return tokens;
}

/**
 * 按显示宽度把文本折行：
 * - 中文避头尾规则：标点不放行首，开括号不留行尾；
 * - 连续 ASCII 数字/字母与 ±%/× 等符号作为整体，不会被从中间拆断；
 * - 超过最大行数时在最后一行加省略号。
 * @param {string} value 原始文本
 * @param {number} maxWidth 每行最大显示宽度
 * @param {number} [maxLines] 最大行数
 * @returns {string[]} 折行后的单行文本数组
 */
export function wrapText(value, maxWidth, maxLines = 2) {
  const source = XE.toString(value);
  const limit = XE.max([4, XE.floor(maxWidth)]);
  const lineLimit = XE.max([1, XE.floor(maxLines)]);
  if (source.length === 0) return [""];

  const noLineStart = new Set([
    "，",
    "。",
    "、",
    "；",
    "：",
    "！",
    "？",
    "）",
    "】",
    "」",
    "』",
    "》",
    "…",
    "—",
    ",",
    ".",
    ";",
    ":",
    "!",
    "?",
    ")",
    "]",
  ]);
  const noLineEnd = new Set(["（", "【", "「", "『", "《", "(", "["]);
  const segmenter = new Intl.Segmenter("zh", { granularity: "grapheme" });
  const tokens = tokenizeText(source);
  const lines = [];
  let current = [];
  let currentWidth = 0;

  /** 把当前行压入结果并重置状态；会清除行尾空白。 */
  const pushLine = () => {
    while (current.length > 0 && current[current.length - 1].kind === "space") {
      current.pop();
    }
    if (current.length > 0) {
      lines.push(current.map((token) => token.text).join(""));
    }
    current = [];
    currentWidth = 0;
  };

  /** 把超长词元按字素拆开并逐字放入当前行。 */
  const appendBrokenToken = (token) => {
    for (const piece of segmenter.segment(token.text)) {
      const segment = piece.segment;
      const width = stringWidth(segment);
      if (currentWidth > 0 && currentWidth + width > limit) pushLine();
      current.push({ text: segment, kind: "char" });
      currentWidth += width;
    }
  };

  for (const token of tokens) {
    if (token.kind === "space") {
      if (current.length === 0) continue;
      if (currentWidth + 1 > limit) {
        pushLine();
        continue;
      }
      current.push(token);
      currentWidth += 1;
      continue;
    }

    const tokenWidth = stringWidth(token.text);

    if (currentWidth > 0 && currentWidth + tokenWidth > limit) {
      if (token.kind === "char" && noLineStart.has(token.text)) {
        // 避头：把行尾连续收尾标点与锚点一起带到下一行，避免出现「）；」行首。
        while (current.length > 0 && current[current.length - 1].kind === "space") {
          current.pop();
          currentWidth -= 1;
        }
        const closers = [];
        while (current.length > 0) {
          const lastTokenInLine = current[current.length - 1];
          if (lastTokenInLine.kind === "char" && noLineStart.has(lastTokenInLine.text)) {
            closers.unshift(current.pop());
            currentWidth -= stringWidth(lastTokenInLine.text);
          } else {
            break;
          }
        }
        const anchor = current.length > 0 ? current.pop() : null;
        const anchorWidth = anchor ? stringWidth(anchor.text) : 0;
        if (anchor) currentWidth -= anchorWidth;
        const closersWidth = closers.reduce((sum, item) => sum + stringWidth(item.text), 0);
        const groupWidth = anchorWidth + closersWidth + tokenWidth;
        if (groupWidth <= limit) {
          if (current.length > 0) pushLine();
          current = anchor ? [anchor, ...closers, token] : [...closers, token];
          currentWidth = groupWidth;
          continue;
        }
        const capacity = limit - closersWidth - tokenWidth;
        if (anchor && capacity >= 1) {
          const pieces = [...segmenter.segment(anchor.text)].map((part) => part.segment);
          let splitIndex = pieces.length;
          let suffixWidth = 0;
          for (let i = pieces.length - 1; i >= 0; i--) {
            const width = stringWidth(pieces[i]);
            if (suffixWidth + width > capacity) break;
            suffixWidth += width;
            splitIndex = i;
          }
          if (splitIndex < pieces.length) {
            const prefix = pieces.slice(0, splitIndex).join("");
            const suffix = pieces.slice(splitIndex).join("");
            if (prefix) {
              current.push({ text: prefix, kind: anchor.kind });
              currentWidth += stringWidth(prefix);
            }
            if (current.length > 0) pushLine();
            current = [{ text: suffix, kind: anchor.kind }, ...closers, token];
            currentWidth = suffixWidth + closersWidth + tokenWidth;
            continue;
          }
        }
        // 兜底：极窄宽度下无法整体保留锚点与标点组时，逐字素拆开以保证不超宽。
        if (current.length > 0) pushLine();
        if (groupWidth <= limit) {
          current = anchor ? [anchor, ...closers, token] : [...closers, token];
          currentWidth = groupWidth;
        } else {
          const fallbackTokens = [...(anchor ? [anchor] : []), ...closers, token];
          for (const item of fallbackTokens) appendBrokenToken(item);
        }
        continue;
      }
      // 避尾：行尾不留开括号。
      const lastToken = current[current.length - 1];
      let carry = null;
      if (lastToken && noLineEnd.has(lastToken.text) && current.length > 1) {
        carry = current.pop();
        currentWidth -= stringWidth(carry.text);
      }
      pushLine();
      if (carry) {
        current.push(carry);
        currentWidth += stringWidth(carry.text);
      }
      if (tokenWidth > limit) {
        if (currentWidth > 0) pushLine();
        appendBrokenToken(token);
      } else if (currentWidth > 0 && currentWidth + tokenWidth > limit) {
        // 开括号带到下一行后若仍放不下当前词元，先单独成行，避免超宽。
        pushLine();
        current.push(token);
        currentWidth = tokenWidth;
      } else {
        current.push(token);
        currentWidth += tokenWidth;
      }
      continue;
    }

    if (tokenWidth > limit) {
      if (currentWidth > 0) pushLine();
      appendBrokenToken(token);
      continue;
    }

    current.push(token);
    currentWidth += tokenWidth;
  }
  pushLine();
  if (lines.length === 0) lines.push("");

  if (lines.length <= lineLimit) return lines;
  const result = lines.slice(0, lineLimit);
  const lastIndex = lineLimit - 1;
  let last = result[lastIndex];
  const ellipsis = "…";
  const ellipsisWidth = stringWidth(ellipsis);
  while (last.length > 0 && stringWidth(last) + ellipsisWidth > limit) {
    last = [...last].slice(0, -1).join("");
  }
  result[lastIndex] = `${last}${ellipsis}`;
  return result;
}

/**
 * 把一段文本按宽度折行成若干单行 Text 元素。
 * @param {string} keyPrefix React key 前缀
 * @param {string} value 文本内容
 * @param {number} width 每行最大显示宽度
 * @param {number} [maxLines] 最大行数
 * @param {{color?: string, bold?: boolean}} [props] 额外文本样式
 * @returns {Array<React.ReactElement>} 折行后的单行元素数组
 */
export function wrapElements(keyPrefix, value, width, maxLines = 2, props = {}) {
  return wrapText(value, width, maxLines).map((line, index) =>
    text(
      {
        key: `${keyPrefix}-${index}`,
        color: props.color ?? THEME.text,
        bold: props.bold,
        wrap: "truncate-end",
      },
      line,
    ),
  );
}

/**
 * 把可能为空的值转为数组。
 * @param {any} value 输入值
 * @returns {Array<any>} 数组
 */
export function toArray(value) {
  if (Array.isArray(value)) return value;
  if (value === null || value === undefined || value === false) return [];
  return [value];
}
