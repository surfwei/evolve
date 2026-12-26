/**
 * 文明进化引擎：产出计算、时间推进、人口、职业分配、建筑、科技与跃迁。
 * 所有函数直接修改传入的 state（原地更新），并通过返回值提供操作结果。
 */

import {
  GAME_RULES,
  JOBS,
  JOB_BY_ID,
  BUILDINGS,
  BUILDING_BY_ID,
  TECHS,
  TECH_BY_ID,
  ERAS,
  RESOURCE_BY_ID,
} from "./content.js";
import { createGameState, getVocabTotals, pushLog } from "./state.js";
import XE from "xe-utils";
import { formatAmount } from "./format.js";

/**
 * 计算当前人口上限。
 * @param {object} state 游戏状态
 * @returns {number} 人口上限
 */
export function getHousing(state) {
  return GAME_RULES.baseHousing + (state.game.buildings.tent || 0) * GAME_RULES.housingPerTent;
}

/**
 * 统计已分配职业的人口总数。
 * @param {object} state 游戏状态
 * @returns {number} 在岗工人数
 */
export function getTotalWorkers(state) {
  let total = 0;
  for (const job of JOBS) total += state.game.workers[job.id] || 0;
  return total;
}

/**
 * 获取当前空闲人口数量。
 * @param {object} state 游戏状态
 * @returns {number} 空闲人口
 */
export function getIdleWorkers(state) {
  return XE.max([0, state.game.pop - getTotalWorkers(state)]);
}

/**
 * 计算全局产出倍率：专注、星尘、已掌握单词与分心状态共同决定。
 * @param {object} state 游戏状态
 * @param {number} now 当前时间戳（毫秒）
 * @param {{seen:number,learned:number,mastered:number}} [totals] 可选的词汇统计缓存
 * @returns {number} 全局倍率
 */
export function getGlobalMultiplier(state, now = Date.now(), totals = getVocabTotals(state)) {
  const game = state.game;
  const focusMult = 1 + game.focus / 100;
  const metaMult =
    1 +
    game.resources.stardust * GAME_RULES.stardustBonus +
    totals.mastered * GAME_RULES.masteryBonus;
  const distractionMult = now < game.distractionUntil ? GAME_RULES.distractionMult : 1;
  return focusMult * metaMult * distractionMult;
}

/**
 * 计算背单词答题的知识奖励倍率（来自科技与图书馆）。
 * @param {object} state 游戏状态
 * @returns {number} 答题知识倍率
 */
export function getStudyMultiplier(state) {
  const { techs, buildings } = state.game;
  const languageMult = techs.language ? 1.5 : 1;
  const libraryMult = 1 + (buildings.library || 0) * 0.2;
  return languageMult * libraryMult;
}

/**
 * 计算各资源的产出倍率（已包含全局倍率）。
 * @param {object} state 游戏状态
 * @param {number} now 当前时间戳（毫秒）
 * @param {{seen:number,learned:number,mastered:number}} [totals] 可选的词汇统计缓存
 * @returns {{food:number,wood:number,stone:number,alloy:number,knowledge:number}} 各资源倍率
 */
export function getResourceMultipliers(state, now = Date.now(), totals = getVocabTotals(state)) {
  const { techs, buildings } = state.game;
  const globalMult = getGlobalMultiplier(state, now, totals);
  const toolsMult = techs.tools ? 1.25 : 1;
  return {
    food:
      toolsMult * (1 + (buildings.farm || 0) * 0.25 + (techs.agriculture ? 0.1 : 0)) * globalMult,
    wood: toolsMult * (1 + (buildings.lumberCamp || 0) * 0.25) * globalMult,
    stone: toolsMult * (1 + (buildings.quarry || 0) * 0.25) * globalMult,
    alloy: (1 + (buildings.workshop || 0) * 0.1) * globalMult,
    knowledge:
      (1 +
        (buildings.library || 0) * 0.25 +
        (techs.writing ? 0.1 : 0) +
        (buildings.observatory || 0) * 0.15) *
      globalMult,
  };
}

/**
 * 计算当前每秒产出与食物净速率。
 * @param {object} state 游戏状态
 * @param {number} now 当前时间戳（毫秒）
 * @param {{seen:number,learned:number,mastered:number}} [totals] 可选的词汇统计缓存
 * @returns {{food:number,wood:number,stone:number,alloy:number,knowledge:number,grossFood:number,consumption:number,multipliers:object}} 速率数据
 */
export function getProductionRates(state, now = Date.now(), totals = getVocabTotals(state)) {
  const game = state.game;
  const multipliers = getResourceMultipliers(state, now, totals);
  const rates = { food: 0, wood: 0, stone: 0, alloy: 0, knowledge: 0 };
  for (const job of JOBS) {
    const count = game.workers[job.id] || 0;
    if (!count) continue;
    for (const [resource, base] of Object.entries(job.output)) {
      rates[resource] += base * multipliers[resource] * count;
    }
  }
  const grossFood = rates.food;
  const consumption = game.pop * GAME_RULES.foodPerPop;
  rates.food = grossFood - consumption;
  return { ...rates, grossFood, consumption, multipliers };
}

/**
 * 重新计算并写入展示用速率。
 * @param {object} state 游戏状态
 * @param {number} [now] 当前时间戳（毫秒）
 * @param {{seen:number,learned:number,mastered:number}} [totals] 可选的词汇统计缓存
 * @returns {object} 写入 state.game.rates 的速率数据
 */
export function refreshRates(state, now = Date.now(), totals = getVocabTotals(state)) {
  const rates = getProductionRates(state, now, totals);
  state.game.rates = {
    food: rates.food,
    wood: rates.wood,
    stone: rates.stone,
    alloy: rates.alloy,
    knowledge: rates.knowledge,
  };
  return rates;
}

/**
 * 当人口减少时按职业倒序裁掉超编工人。
 * @param {object} state 游戏状态
 * @returns {number} 裁剪后的在岗工人总数
 */
export function clampWorkers(state) {
  const game = state.game;
  let excess = getTotalWorkers(state) - game.pop;
  if (excess <= 0) return getTotalWorkers(state);
  for (let i = JOBS.length - 1; i >= 0 && excess > 0; i--) {
    const id = JOBS[i].id;
    const take = XE.min([excess, game.workers[id] || 0]);
    game.workers[id] -= take;
    excess -= take;
  }
  return getTotalWorkers(state);
}

/**
 * 执行一个时间步长的经济结算（产出、消耗、专注衰减、人口变化）。
 * @param {object} state 游戏状态
 * @param {number} dt 步长（秒）
 * @param {number} now 当前时间戳（毫秒）
 * @param {{seen:number,learned:number,mastered:number}} totals 词汇统计缓存
 * @param {boolean} logEnabled 是否写入日志
 * @param {Array<object>} events 事件收集数组
 */
function stepOnce(state, dt, now, totals, logEnabled, events) {
  const game = state.game;
  if (game.focus > 0) {
    game.focus = XE.max([0, game.focus - GAME_RULES.focusDecayPerSec * dt]);
  }
  const rates = getProductionRates(state, now, totals);
  const resources = game.resources;
  resources.food += rates.food * dt;
  resources.wood += rates.wood * dt;
  resources.stone += rates.stone * dt;
  resources.alloy += rates.alloy * dt;
  resources.knowledge += rates.knowledge * dt;
  const gainedKnowledge = rates.knowledge * dt;
  game.stats.runKnowledge += gainedKnowledge;
  game.stats.lifetimeKnowledge += gainedKnowledge;

  const starving = resources.food <= 0 && rates.food < 0;
  if (resources.food < 0) resources.food = 0;

  if (starving) {
    game.starveTimer += dt;
    if (game.starveTimer >= GAME_RULES.starveSeconds) {
      game.starveTimer = 0;
      if (game.pop > 1) {
        game.pop -= 1;
        game.growth = 0;
        clampWorkers(state);
        if (logEnabled) pushLog(state, `饥荒：1 人离开，人口降至 ${game.pop}`, "danger", now);
        events.push({ type: "starve", pop: game.pop });
      }
    }
    return;
  }

  game.starveTimer = 0;
  const housing = getHousing(state);
  if (game.pop < housing && resources.food > GAME_RULES.growthFoodThreshold && rates.food >= 0) {
    const growthRate = GAME_RULES.growthBase + GAME_RULES.growthPerPop * game.pop;
    game.growth += growthRate * dt;
    if (game.growth >= 1) {
      game.growth -= 1;
      if (game.pop < housing) {
        game.pop += 1;
        if (logEnabled) pushLog(state, `新生人口 +1（${game.pop}/${housing}）`, "success", now);
        events.push({ type: "birth", pop: game.pop });
      }
    }
  }
}

/**
 * 推进游戏时间。内部按最多 1 秒的步长积分，保证离线结算稳定。
 * @param {object} state 游戏状态
 * @param {number} seconds 推进秒数
 * @param {number} [now] 当前时间戳（毫秒）
 * @param {{log?:boolean}} [options] log=false 时不写入细粒度日志（用于离线结算）
 * @returns {{seconds:number, events:Array<object>}} 实际推进秒数与事件
 */
export function advance(state, seconds, now = Date.now(), options = {}) {
  const logEnabled = options.log !== false;
  const game = state.game;
  const capped = XE.max([0, XE.min([Number(seconds) || 0, GAME_RULES.offlineCapSeconds])]);
  if (capped <= 0) {
    game.lastTick = now;
    refreshRates(state, now);
    return { seconds: 0, events: [] };
  }
  const totals = getVocabTotals(state);
  const steps = XE.min([XE.ceil(capped), XE.ceil(GAME_RULES.offlineCapSeconds)]);
  const dt = capped / steps;
  const events = [];
  for (let i = 0; i < steps; i++) {
    stepOnce(state, dt, now, totals, logEnabled, events);
  }
  game.lastTick = now;
  refreshRates(state, now, totals);
  return { seconds: capped, events };
}

/**
 * 判断某职业当前是否可用，返回锁定原因。
 * @param {object} state 游戏状态
 * @param {object} job 职业定义
 * @returns {string} 锁定原因；可用时返回空串
 */
export function getJobLockReason(state, job) {
  if (job.requiresTech && !state.game.techs[job.requiresTech]) {
    return `需要研究「${TECH_BY_ID[job.requiresTech]?.name ?? job.requiresTech}」`;
  }
  if (job.requiresBuilding && (state.game.buildings[job.requiresBuilding] || 0) < 1) {
    return `需要先建造「${BUILDING_BY_ID[job.requiresBuilding]?.name ?? job.requiresBuilding}」`;
  }
  return "";
}

/**
 * 分配或撤回职业工人。
 * @param {object} state 游戏状态
 * @param {string} jobId 职业 id
 * @param {number} delta 正数为增加，负数为撤回
 * @param {number} [now] 当前时间戳（毫秒）
 * @returns {{ok:boolean, changed?:number, reason?:string}} 操作结果
 */
export function assignWorker(state, jobId, delta, now = Date.now()) {
  const game = state.game;
  const job = JOB_BY_ID[jobId];
  if (!job) return { ok: false, reason: "未知职业" };
  const lockReason = getJobLockReason(state, job);
  if (lockReason) return { ok: false, reason: lockReason };
  if (!Number.isFinite(delta) || delta === 0) return { ok: false, reason: "无变化" };
  const current = game.workers[jobId] || 0;
  if (delta > 0) {
    const idle = getIdleWorkers(state);
    const changed = XE.min([XE.floor(delta), idle]);
    if (changed <= 0) return { ok: false, reason: "没有空闲人口" };
    game.workers[jobId] = current + changed;
    refreshRates(state, now);
    return { ok: true, changed };
  }
  const changed = XE.min([XE.floor(-delta), current]);
  if (changed <= 0) return { ok: false, reason: "该职业没有工人" };
  game.workers[jobId] = current - changed;
  refreshRates(state, now);
  return { ok: true, changed: -changed };
}

/**
 * 计算建筑下一座的建造成本（随已有数量指数增长）。
 * @param {object} def 建筑定义
 * @param {number} count 当前已建数量
 * @returns {Record<string, number>} 资源 id 到成本数量的映射
 */
export function getBuildingCost(def, count) {
  const cost = {};
  for (const [resource, base] of Object.entries(def.cost)) {
    cost[resource] = XE.max([1, XE.floor(base * Math.pow(def.growth || 1, count))]);
  }
  return cost;
}

/**
 * 判断当前资源是否足够支付某项成本。
 * @param {object} state 游戏状态
 * @param {Record<string, number>} cost 成本映射
 * @returns {boolean} 是否足够
 */
export function isAffordable(state, cost) {
  const resources = state.game.resources;
  return Object.entries(cost).every(
    ([resource, need]) => (resources[resource] || 0) + 1e-9 >= need,
  );
}

/**
 * 把成本格式化为中文文本。
 * @param {Record<string, number>} cost 成本映射
 * @returns {string} 例如「12 木材，5 石料」
 */
export function formatCost(cost) {
  return Object.entries(cost)
    .map(
      ([resource, need]) => `${formatAmount(need)} ${RESOURCE_BY_ID[resource]?.name ?? resource}`,
    )
    .join("，");
}

/**
 * 获取建筑当前的可建造状态。
 * @param {object} state 游戏状态
 * @param {string} buildingId 建筑 id
 * @returns {object} 含成本、锁定、可否建造与原因的状态对象
 */
export function getBuildingStatus(state, buildingId) {
  const def = BUILDING_BY_ID[buildingId];
  const count = state.game.buildings[buildingId] || 0;
  const maxed = def.max > 0 && count >= def.max;
  const locked = Boolean(def.requiresTech && !state.game.techs[def.requiresTech]);
  const cost = maxed ? null : getBuildingCost(def, count);
  const affordable = cost ? isAffordable(state, cost) : false;
  let reason = "";
  if (locked) {
    reason = `需要先研究「${TECH_BY_ID[def.requiresTech]?.name ?? def.requiresTech}」`;
  } else if (maxed) {
    reason = "已达建造上限";
  } else if (!affordable) {
    reason = `资源不足：${formatCost(cost)}`;
  }
  return {
    def,
    count,
    cost,
    locked,
    maxed,
    affordable,
    canBuild: !locked && !maxed && affordable,
    reason,
  };
}

/**
 * 建造一座建筑。
 * @param {object} state 游戏状态
 * @param {string} buildingId 建筑 id
 * @param {number} [now] 当前时间戳（毫秒）
 * @returns {{ok:boolean, cost?:object, count?:number, reason?:string}} 操作结果
 */
export function buildBuilding(state, buildingId, now = Date.now()) {
  const status = getBuildingStatus(state, buildingId);
  if (!status.canBuild) return { ok: false, reason: status.reason || "无法建造" };
  const resources = state.game.resources;
  for (const [resource, need] of Object.entries(status.cost)) {
    resources[resource] -= need;
  }
  state.game.buildings[buildingId] = status.count + 1;
  state.game.stats.buildingsBuilt += 1;
  pushLog(state, `建造了「${status.def.name}」（第 ${status.count + 1} 座）`, "info", now);
  refreshRates(state, now);
  return { ok: true, cost: status.cost, count: status.count + 1 };
}

/**
 * 获取科技的前置条件清单（带完成状态与进度）。
 * @param {object} state 游戏状态
 * @param {object} tech 科技定义
 * @returns {Array<{id:string,label:string,ok:boolean,progress?:string}>} 条件清单
 */
export function getTechRequirementItems(state, tech) {
  const items = [];
  const req = tech.requires || {};
  const totals = getVocabTotals(state);
  for (const techId of req.tech || []) {
    items.push({
      id: `tech:${techId}`,
      label: `前置科技「${TECH_BY_ID[techId]?.name ?? techId}」`,
      ok: Boolean(state.game.techs[techId]),
    });
  }
  for (const [buildingId, need] of Object.entries(req.building || {})) {
    const have = state.game.buildings[buildingId] || 0;
    items.push({
      id: `building:${buildingId}`,
      label: `建筑「${BUILDING_BY_ID[buildingId]?.name ?? buildingId}」×${need}`,
      ok: have >= need,
      progress: `${have}/${need}`,
    });
  }
  if (req.learned) {
    items.push({
      id: "learned",
      label: `已学习单词 ≥ ${req.learned}`,
      ok: totals.learned >= req.learned,
      progress: `${totals.learned}/${req.learned}`,
    });
  }
  if (req.mastered) {
    items.push({
      id: "mastered",
      label: `已掌握单词 ≥ ${req.mastered}`,
      ok: totals.mastered >= req.mastered,
      progress: `${totals.mastered}/${req.mastered}`,
    });
  }
  return items;
}

/**
 * 获取科技当前的研究状态。
 * @param {object} state 游戏状态
 * @param {string} techId 科技 id
 * @returns {object} 含前置条件、成本与可否研究的状态对象
 */
export function getTechStatus(state, techId) {
  const def = TECH_BY_ID[techId];
  const researched = Boolean(state.game.techs[techId]);
  const requirements = getTechRequirementItems(state, def);
  const reqOk = requirements.every((item) => item.ok);
  const affordable = isAffordable(state, def.cost);
  let reason = "";
  if (researched) {
    reason = "已研究";
  } else if (!reqOk) {
    const missing = requirements
      .filter((item) => !item.ok)
      .map((item) => `${item.label}${item.progress ? `（${item.progress}）` : ""}`);
    reason = `条件未满足：${missing.join("；")}`;
  } else if (!affordable) {
    reason = `资源不足：${formatCost(def.cost)}`;
  }
  return {
    def,
    researched,
    requirements,
    reqOk,
    cost: def.cost,
    affordable,
    canResearch: !researched && reqOk && affordable,
    reason,
  };
}

/**
 * 研究一项科技。
 * @param {object} state 游戏状态
 * @param {string} techId 科技 id
 * @param {number} [now] 当前时间戳（毫秒）
 * @returns {{ok:boolean, reason?:string}} 操作结果
 */
export function researchTech(state, techId, now = Date.now()) {
  const status = getTechStatus(state, techId);
  if (!status.canResearch) return { ok: false, reason: status.reason || "无法研究" };
  for (const [resource, need] of Object.entries(status.cost)) {
    state.game.resources[resource] -= need;
  }
  state.game.techs[techId] = true;
  state.game.stats.techsResearched += 1;
  pushLog(state, `研究完成「${status.def.name}」：${status.def.desc}`, "success", now);
  refreshRates(state, now);
  return { ok: true };
}

/**
 * 判定当前时代。
 * @param {object} state 游戏状态
 * @returns {{id:number,name:string,tip:string}} 当前时代
 */
export function getEra(state) {
  const techs = state.game.techs;
  if (techs.starship) return ERAS[6];
  if (techs.astronomy) return ERAS[5];
  if (techs.metallurgy) return ERAS[4];
  if (techs.writing) return ERAS[3];
  if (techs.agriculture) return ERAS[2];
  if (techs.tools || techs.language) return ERAS[1];
  return ERAS[0];
}

/**
 * 计算本次跃迁可获得的星尘数量。
 * 公式：floor(sqrt(本局累计知识 / 50) + 已掌握词数 × 2)，至少 1。
 * @param {object} state 游戏状态
 * @returns {number} 可获得星尘；未研究星舰时为 0
 */
export function getPrestigeGain(state) {
  const game = state.game;
  if (!game.techs.starship) return 0;
  const totals = getVocabTotals(state);
  const fromKnowledge = Math.sqrt(XE.max([0, game.stats.runKnowledge]) / 50);
  return XE.max([1, XE.floor(fromKnowledge + totals.mastered * 2)]);
}

/**
 * 执行文明跃迁：重置资源、人口、建筑与科技，保留星尘、词汇进度与累计统计。
 * @param {object} state 游戏状态
 * @param {number} [now] 当前时间戳（毫秒）
 * @returns {{ok:boolean, gain?:number, stardust?:number, reason?:string}} 操作结果
 */
export function prestige(state, now = Date.now()) {
  const old = state.game;
  if (!old.techs.starship) return { ok: false, reason: "需要先研究「星舰」" };
  const gain = getPrestigeGain(state);
  const fresh = createGameState(now);
  fresh.resources.stardust = (old.resources.stardust || 0) + gain;
  fresh.bestCombo = XE.max([old.bestCombo || 0, old.combo || 0]);
  fresh.stats = {
    ...fresh.stats,
    lifetimeKnowledge: old.stats.lifetimeKnowledge || 0,
    runKnowledge: 0,
    prestiges: (old.stats.prestiges || 0) + 1,
    buildingsBuilt: old.stats.buildingsBuilt || 0,
    techsResearched: old.stats.techsResearched || 0,
  };
  fresh.logs = old.logs.slice(-15);
  state.game = fresh;
  pushLog(
    state,
    `文明完成第 ${fresh.stats.prestiges} 次跃迁！获得 ${gain} 星尘（共 ${fresh.resources.stardust}，全局产出 +${XE.round(fresh.resources.stardust * GAME_RULES.stardustBonus * 100)}%）`,
    "success",
    now,
  );
  refreshRates(state, now);
  return { ok: true, gain, stardust: fresh.resources.stardust };
}

/**
 * 汇总科技、建筑与职业列表，便于界面遍历。
 * @returns {{jobs:Array<object>, buildings:Array<object>, techs:Array<object>}} 内容清单
 */
export function getContentLists() {
  return { jobs: JOBS, buildings: BUILDINGS, techs: TECHS };
}
