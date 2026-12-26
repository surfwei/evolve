/**
 * 存档读写与离线收益结算。
 */

import fs from "node:fs";
import XE from "xe-utils";
import os from "node:os";
import path from "node:path";
import { GAME_RULES, RESOURCE_BY_ID } from "./content.js";
import { createInitialState, normalizeState, ensureDaily, pushLog } from "./state.js";
import { advance, refreshRates } from "./game.js";
import { formatAmount, formatDuration } from "./format.js";

/**
 * 获取默认存档路径：优先环境变量 EVOLVE_TUI_SAVE，其次 ~/.evolve-tui/save.json。
 * @returns {string} 存档文件绝对路径
 */
export function getDefaultSavePath() {
  if (process.env.EVOLVE_TUI_SAVE) return path.resolve(process.env.EVOLVE_TUI_SAVE);
  return path.join(os.homedir(), ".evolve-tui", "save.json");
}

/**
 * 原子写入存档：先写临时文件再重命名。
 * @param {object} state 游戏状态
 * @param {string} [savePath] 存档路径
 * @param {number} [now] 当前时间戳（毫秒）
 * @returns {string} 实际写入的存档路径
 */
export function saveGame(state, savePath = getDefaultSavePath(), now = Date.now()) {
  const resolved = path.resolve(savePath);
  state.savedAt = now;
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const tmpPath = `${resolved}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state), "utf8");
  fs.renameSync(tmpPath, resolved);
  return resolved;
}

/**
 * 读取存档并结算离线收益；存档不存在或损坏时返回新游戏状态。
 * @param {string} [savePath] 存档路径
 * @param {number} [now] 当前时间戳（毫秒）
 * @returns {{state:object, loaded:boolean, offlineSeconds:number, message:string, error:string}} 加载结果
 */
export function loadGame(savePath = getDefaultSavePath(), now = Date.now()) {
  const resolved = path.resolve(savePath);
  if (!fs.existsSync(resolved)) {
    const state = createInitialState(now);
    refreshRates(state, now);
    return { state, loaded: false, offlineSeconds: 0, message: "", error: "" };
  }

  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(resolved, "utf8"));
  } catch (err) {
    const state = createInitialState(now);
    refreshRates(state, now);
    return {
      state,
      loaded: false,
      offlineSeconds: 0,
      message: "",
      error: `存档损坏，已开始新游戏（${err.message}）`,
    };
  }

  const state = normalizeState(raw, now);
  ensureDaily(state, now);

  const lastTick = Number(state.game.lastTick) || now;
  const elapsedMs = XE.max([0, now - lastTick]);
  const offlineSeconds = XE.floor(XE.min([elapsedMs, GAME_RULES.offlineCapSeconds * 1000]) / 1000);
  let message = "";
  if (offlineSeconds >= 5) {
    const before = { ...state.game.resources };
    const beforePop = state.game.pop;
    advance(state, offlineSeconds, now, { log: false });
    const parts = [];
    for (const key of ["food", "wood", "stone", "alloy", "knowledge"]) {
      const diff = state.game.resources[key] - before[key];
      if (Math.abs(diff) > 0.05) {
        const sign = diff > 0 ? "+" : "";
        parts.push(`${RESOURCE_BY_ID[key].name} ${sign}${formatAmount(diff)}`);
      }
    }
    if (state.game.pop !== beforePop) {
      const popDiff = state.game.pop - beforePop;
      parts.push(`人口 ${popDiff > 0 ? "+" : ""}${popDiff}`);
    }
    message = `离线 ${formatDuration(offlineSeconds)}，文明持续运转${parts.length > 0 ? `：${parts.join("，")}` : ""}`;
    pushLog(state, message, "info", now);
  }
  state.game.lastTick = now;
  refreshRates(state, now);
  return { state, loaded: true, offlineSeconds, message, error: "" };
}

/**
 * 把状态导出为可读 JSON 文本（用于备份或调试）。
 * @param {object} state 游戏状态
 * @returns {string} 格式化后的 JSON 文本
 */
export function exportState(state) {
  return JSON.stringify(state, null, 2);
}
