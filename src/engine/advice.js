/**
 * 根据当前状态给出「下一步」建议，用于概览页引导。
 */

import { TECHS, BUILDINGS } from "./content.js";
import { getIdleWorkers, getBuildingStatus, getTechStatus, getEra } from "./game.js";

/**
 * 生成最多 3 条可执行建议。
 * @param {object} state 游戏状态
 * @param {object} [summary] 学习摘要（getStudySummary 的返回值）
 * @returns {string[]} 建议文本列表
 */
export function getAdvice(state, summary) {
  const game = state.game;
  const tips = [];
  const idle = getIdleWorkers(state);
  if (game.resources.food <= 0.01 && game.rates.food < 0 && (game.workers.forager || 0) < 1) {
    tips.push("食物耗尽：去「2 文明」安排采集者");
  }
  if (idle > 0) {
    tips.push(`有 ${idle} 名空闲人口：去「2 文明」分配职业`);
  }
  if (summary) {
    const due = summary.active?.due || 0;
    if (due > 0) {
      tips.push(`有 ${due} 个单词到期：去「4 背单词」复习`);
    } else if (summary.active && summary.active.newRemaining > 0 && summary.active.newCount > 0) {
      tips.push("去「4 背单词」学新词，答对提升专注与产出");
    }
  }
  const readyTech = TECHS.find((tech) => getTechStatus(state, tech.id).canResearch);
  if (readyTech) {
    tips.push(`可研究「${readyTech.name}」：去「3 科技」`);
  }
  const buildable = BUILDINGS.find((item) => getBuildingStatus(state, item.id).canBuild);
  if (buildable) {
    tips.push(`可建造「${buildable.name}」：去「2 文明」`);
  }
  if (tips.length === 0) {
    tips.push(getEra(state).tip);
    if (game.resources.stardust === 0) {
      tips.push("答对背单词可获得知识与专注，专注越高全局产出越高");
    }
  }
  return tips.slice(0, 3);
}
