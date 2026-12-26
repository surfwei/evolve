/**
 * Carbon 设计体系的终端配色（适配深色终端）。
 * 面板焦点、选中态、次级选中与状态色都收敛到这里的语义角色。
 */

/** 主题颜色表。 */
export const THEME = {
  text: "#e0e0e0",
  muted: "#8d8d8d",
  dim: "#6f6f6f",
  primary: "#78a9ff",
  accent: "#be95ff",
  success: "#42be65",
  warning: "#f1c21b",
  danger: "#ff8389",
  border: "#525252",
  selectedBg: "#0f62fe",
  selectedFg: "#ffffff",
  highlightBg: "#1f3a5f",
};

/** 日志级别到颜色的映射。 */
export const KIND_COLOR = {
  info: THEME.muted,
  success: THEME.success,
  warning: THEME.warning,
  danger: THEME.danger,
};

/**
 * 行内实心符号：单行高像素图标在字符网格中只有 2 行垂直像素，无法保证清晰，
 * 因此行内标记使用实心字形；导航分区图标来自 withicons（见 src/icons.js 与 assets/icons）。
 */
export const GLYPH = Object.freeze({
  pointer: "▶",
  arrow: "→",
  check: "✔",
  close: "✘",
  bullet: "•",
  info: "●",
  warning: "▲",
  research: "◆",
  locked: "○",
  mastered: "★",
});

/** 日志/提示级别到实心图标的映射，避免只靠颜色表达状态。 */
export const KIND_SYMBOL = {
  info: GLYPH.info,
  success: GLYPH.check,
  warning: GLYPH.warning,
  danger: GLYPH.close,
};
