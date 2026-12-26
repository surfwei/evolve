/**
 * 数值、时间与日期格式化工具。日期统一交给 dayjs 处理。
 */

import dayjs from "dayjs";
import "dayjs/locale/zh-cn.js";
import duration from "dayjs/plugin/duration.js";
import relativeTime from "dayjs/plugin/relativeTime.js";
import XE from "xe-utils";

dayjs.extend(duration);
dayjs.extend(relativeTime);
dayjs.locale("zh-cn");

/** 大数单位后缀。 */
const BIG_UNITS = [
  { value: 1e12, suffix: "T" },
  { value: 1e9, suffix: "B" },
  { value: 1e6, suffix: "M" },
  { value: 1e3, suffix: "K" },
];

/**
 * 去掉小数末尾多余的 0。
 * @param {string} text 已格式化的小数字符串
 * @returns {string} 去掉尾随 0 与小圆点后的文本
 */
function trimZeros(text) {
  return text.includes(".") ? text.replace(/\.?0+$/u, "") : text;
}

/**
 * 格式化资源数量：小数保留 1 位，大数使用 K/M/B/T 缩写。
 * @param {number} value 数值
 * @returns {string} 展示用文本
 */
export function formatAmount(value) {
  if (!Number.isFinite(value)) return "0";
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  for (const unit of BIG_UNITS) {
    if (abs >= unit.value) {
      return `${sign}${XE.toFixed(abs / unit.value, 2).replace(/\.?0+$/u, "")}${unit.suffix}`;
    }
  }
  if (abs >= 100) return `${sign}${XE.round(abs)}`;
  return `${sign}${trimZeros(XE.toFixed(abs, 1))}`;
}

/**
 * 带千分位的整数格式化。
 * @param {number} value 数值
 * @returns {string} 例如 12,345
 */
export function formatInteger(value) {
  if (!Number.isFinite(value)) return "0";
  return XE.commafy(XE.round(value));
}

/**
 * 格式化每秒速率，例如 +1.20/s、-0.36/s。
 * @param {number} rate 每秒变化量
 * @param {number} digits 小数位数
 * @returns {string} 展示用文本
 */
export function formatRate(rate, digits = 2) {
  if (!Number.isFinite(rate) || Math.abs(rate) < 0.0001) return "0.00/s";
  const sign = rate > 0 ? "+" : "";
  return `${sign}${XE.toFixed(rate, digits)}/s`;
}

/**
 * 把秒数格式化为中文时长。
 * @param {number} seconds 秒数
 * @returns {string} 例如 1天2小时、3分12秒
 */
export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0秒";
  const d = dayjs.duration(seconds, "seconds");
  const days = XE.floor(d.asDays());
  const hours = d.hours();
  const minutes = d.minutes();
  const secs = d.seconds();
  if (days > 0) return hours > 0 ? `${days}天${hours}小时` : `${days}天`;
  if (hours > 0) return minutes > 0 ? `${hours}小时${minutes}分` : `${hours}小时`;
  if (minutes > 0) return secs > 0 ? `${minutes}分${secs}秒` : `${minutes}分钟`;
  return `${secs}秒`;
}

/**
 * 格式化距今的相对时间（基于 dayjs 的 relativeTime 插件）。
 * @param {number} now 当前时间戳（毫秒）
 * @param {number} target 目标时间戳（毫秒）
 * @returns {string} 例如「10 分钟后」「2 小时前」
 */
export function formatRelative(now, target) {
  return dayjs(target).from(dayjs(now));
}

/**
 * 格式化「距离到期还有多久」。
 * @param {number} now 当前时间戳（毫秒）
 * @param {number|null} due 到期时间戳（毫秒）
 * @returns {string} 已到期显示「现在」，否则显示相对时间
 */
export function formatDueIn(now, due) {
  if (!due) return "—";
  if (due <= now) return "现在";
  return formatRelative(now, due);
}

/**
 * 格式化当天日期字符串，用作每日统计的键。
 * @param {number} now 当前时间戳（毫秒）
 * @returns {string} YYYY-MM-DD
 */
export function todayKey(now) {
  return dayjs(now).format("YYYY-MM-DD");
}

/**
 * 格式化时分秒时钟。
 * @param {number} now 当前时间戳（毫秒）
 * @returns {string} HH:mm:ss
 */
export function formatClock(now) {
  return dayjs(now).format("HH:mm:ss");
}

/**
 * 格式化日期与时间。
 * @param {number} now 当前时间戳（毫秒）
 * @returns {string} MM-DD HH:mm
 */
export function formatDateTime(now) {
  return dayjs(now).format("MM-DD HH:mm");
}

/**
 * 格式化时分（不含秒）。
 * @param {number} now 当前时间戳（毫秒）
 * @returns {string} HH:mm
 */
export function formatTimeHM(now) {
  return dayjs(now).format("HH:mm");
}

export { dayjs };
