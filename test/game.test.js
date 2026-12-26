/**
 * 文明引擎测试：资源产出、人口、职业、建筑、科技、时代、跃迁与格式化。
 */

import dayjs from "dayjs";
import XE from "xe-utils";
import { describe, expect, it } from "vite-plus/test";
import { createInitialState, getVocabTotals } from "../src/engine/state.js";
import {
  advance,
  assignWorker,
  buildBuilding,
  formatCost,
  getBuildingCost,
  getBuildingStatus,
  getEra,
  getGlobalMultiplier,
  getHousing,
  getIdleWorkers,
  getPrestigeGain,
  getProductionRates,
  getResourceMultipliers,
  getStudyMultiplier,
  getTechRequirementItems,
  getTechStatus,
  prestige,
  refreshRates,
  researchTech,
} from "../src/engine/game.js";
import { formatAmount, formatDuration, formatRate, formatRelative } from "../src/engine/format.js";

/** 固定测试时间点。 */
const T0 = dayjs("2026-12-26T10:00:00+08:00").valueOf();

/**
 * 创建并刷新速率后的初始状态。
 * @param {number} [now] 时间戳
 * @returns {object} 游戏状态
 */
function fresh(now = T0) {
  const state = createInitialState(now);
  refreshRates(state, now);
  return state;
}

/**
 * 直接写入词汇进度，用于构造科技前置条件。
 * @param {object} state 游戏状态
 * @param {{learned?:number, mastered?:number}} 目标统计
 */
function seedVocab(state, { learned = 0, mastered = 0 } = {}) {
  const total = XE.max([learned, mastered]);
  for (let i = 0; i < total; i++) {
    state.vocab.words[`seedword${i}`] = {
      box: i < mastered ? 5 : 1,
      due: T0 + 86400000,
      correct: 1,
      wrong: 0,
      streak: 1,
      lastSeen: T0,
      firstSeen: T0,
    };
  }
}

describe("初始状态与资源产出", () => {
  it("初始资源、人口与食物净速率为预期值", () => {
    const state = fresh();
    expect(state.game.resources).toMatchObject({
      food: 40,
      wood: 20,
      stone: 10,
      alloy: 0,
      knowledge: 0,
      stardust: 0,
    });
    expect(state.game.pop).toBe(3);
    expect(getHousing(state)).toBe(4);
    expect(getIdleWorkers(state)).toBe(3);
    expect(state.game.rates.food).toBeCloseTo(-0.36, 6);
    expect(state.game.rates.wood).toBe(0);
    expect(getEra(state).name).toBe("原初之汤");
  });

  it("分配与撤回职业工人", () => {
    const state = fresh();
    expect(assignWorker(state, "forager", 2, T0)).toMatchObject({ ok: true, changed: 2 });
    expect(state.game.workers.forager).toBe(2);
    expect(getIdleWorkers(state)).toBe(1);
    expect(state.game.rates.food).toBeCloseTo(2 * 1.0 - 0.36, 6);
    expect(assignWorker(state, "forager", 9, T0)).toMatchObject({ ok: true, changed: 1 });
    expect(assignWorker(state, "forager", 1, T0).ok).toBe(false);
    expect(state.game.workers.forager).toBe(3);
    expect(assignWorker(state, "forager", -9, T0)).toMatchObject({ ok: true, changed: -3 });
    expect(state.game.workers.forager).toBe(0);
    expect(assignWorker(state, "craftsman", 1, T0)).toMatchObject({ ok: false });
    expect(assignWorker(state, "unknown", 1, T0).ok).toBe(false);
  });

  it("工匠需要先研究冶金并建造工坊", () => {
    const state = fresh();
    state.game.resources.wood = 500;
    state.game.resources.stone = 500;
    state.game.resources.knowledge = 500;
    expect(researchTech(state, "metallurgy", T0).ok).toBe(false);
    state.game.techs.writing = true;
    seedVocab(state, { learned: 14 });
    expect(researchTech(state, "metallurgy", T0).ok).toBe(true);
    expect(assignWorker(state, "craftsman", 1, T0).ok).toBe(false);
    expect(buildBuilding(state, "workshop", T0).ok).toBe(true);
    expect(assignWorker(state, "craftsman", 1, T0)).toMatchObject({ ok: true, changed: 1 });
    expect(state.game.rates.alloy).toBeGreaterThan(0);
  });

  it("按时间推进资源与专注衰减", () => {
    const state = fresh();
    assignWorker(state, "forager", 2, T0);
    state.game.resources.food = 40;
    state.game.focus = 100;
    // 初始专注 100 使全局倍率为 2，然后专注线性衰减；为了数值可预测，先把专注清零。
    state.game.focus = 0;
    state.game.resources.food = 40;
    const result = advance(state, 10, T0 + 10000);
    expect(result.seconds).toBe(10);
    expect(state.game.resources.food).toBeCloseTo(40 + (2 - 0.36) * 10, 6);
    expect(state.game.pop).toBe(3);
    expect(state.game.growth).toBeCloseTo(0.021 * 10, 6);
    expect(state.game.lastTick).toBe(T0 + 10000);

    state.game.focus = 10;
    advance(state, 20, T0 + 30000, { log: false });
    expect(state.game.focus).toBe(0);
  });

  it("专注、分心、星尘与掌握单词共同决定全局倍率", () => {
    const state = fresh();
    state.game.focus = 50;
    expect(getGlobalMultiplier(state, T0)).toBeCloseTo(1.5, 6);
    state.game.distractionUntil = T0 + 5000;
    expect(getGlobalMultiplier(state, T0)).toBeCloseTo(1.5 * 0.75, 6);
    expect(getGlobalMultiplier(state, T0 + 6000)).toBeCloseTo(1.5, 6);
    state.game.focus = 0;
    state.game.resources.stardust = 2;
    seedVocab(state, { learned: 10, mastered: 10 });
    expect(getGlobalMultiplier(state, T0 + 6000)).toBeCloseTo(1 + 2 * 0.05 + 10 * 0.01, 6);
  });
});

describe("人口与饥荒", () => {
  it("食物充足时人口增长到上限后停止", () => {
    const state = fresh();
    assignWorker(state, "forager", 2, T0);
    state.game.resources.food = 100;
    advance(state, 40, T0 + 40000, { log: false });
    expect(state.game.pop).toBe(3);
    expect(state.game.growth).toBeGreaterThan(0.8);
    advance(state, 15, T0 + 55000, { log: false });
    expect(state.game.pop).toBe(4);
    expect(getHousing(state)).toBe(4);
    const growthAfterBirth = state.game.growth;
    expect(growthAfterBirth).toBeGreaterThanOrEqual(0);
    expect(growthAfterBirth).toBeLessThan(1);
    advance(state, 120, T0 + 175000, { log: false });
    expect(state.game.pop).toBe(4);
  });

  it("断粮会流失人口并裁减超编工人，人口最低为 1", () => {
    const state = fresh();
    assignWorker(state, "scholar", 3, T0);
    state.game.resources.food = 0;
    advance(state, 13, T0 + 13000, { log: false });
    expect(state.game.pop).toBe(2);
    expect(state.game.workers.scholar).toBe(2);
    advance(state, 12, T0 + 25000, { log: false });
    expect(state.game.pop).toBe(1);
    advance(state, 300, T0 + 325000, { log: false });
    expect(state.game.pop).toBe(1);
  });

  it("人口减少时按职业倒序撤回工人", () => {
    const state = fresh();
    state.game.workers.lumberjack = 1;
    state.game.workers.scholar = 2;
    state.game.pop = 2;
    state.game.resources.food = 0;
    advance(state, 13, T0 + 13000, { log: false });
    expect(state.game.pop).toBe(1);
    expect(state.game.workers.scholar).toBe(0);
    expect(state.game.workers.lumberjack).toBe(1);
  });
});

describe("建筑", () => {
  it("建造成本按增长率递增，建造会扣费并记录日志", () => {
    const state = fresh();
    expect(getBuildingCost({ cost: { wood: 12 }, growth: 1.45 }, 0)).toEqual({ wood: 12 });
    expect(getBuildingCost({ cost: { wood: 12 }, growth: 1.45 }, 1)).toEqual({ wood: 17 });
    expect(formatCost({ wood: 12, stone: 5 })).toBe("12 木材，5 石料");
    expect(getBuildingStatus(state, "tent")).toMatchObject({ canBuild: true, count: 0 });
    const result = buildBuilding(state, "tent", T0);
    expect(result).toMatchObject({ ok: true, count: 1 });
    expect(state.game.resources.wood).toBe(8);
    expect(state.game.buildings.tent).toBe(1);
    expect(getHousing(state)).toBe(6);
    expect(state.game.stats.buildingsBuilt).toBe(1);
    expect(state.game.logs.at(-1).text).toContain("建造了「帐篷」");
    const next = getBuildingStatus(state, "tent");
    expect(next.cost).toEqual({ wood: 17 });
    expect(next.affordable).toBe(false);
    expect(buildBuilding(state, "tent", T0).ok).toBe(false);
  });

  it("未解锁建筑不可建造，已解锁建筑提升对应倍率", () => {
    const state = fresh();
    const locked = getBuildingStatus(state, "farm");
    expect(locked.locked).toBe(true);
    expect(locked.reason).toContain("农业");
    expect(buildBuilding(state, "farm", T0).ok).toBe(false);
    state.game.techs.agriculture = true;
    state.game.resources.wood = 100;
    state.game.resources.stone = 100;
    expect(getResourceMultipliers(state, T0).food).toBeCloseTo(1 + 0.1, 6);
    expect(buildBuilding(state, "farm", T0).ok).toBe(true);
    expect(getResourceMultipliers(state, T0).food).toBeCloseTo(1.25 + 0.1, 6);
    assignWorker(state, "forager", 1, T0);
    expect(state.game.rates.food).toBeCloseTo(1.0 * 1.35 - 0.36, 6);
    expect(state.game.rates.food).toBeGreaterThan(0);
  });

  it("伐木场、采石场与发射台上限生效", () => {
    const state = fresh();
    state.game.techs.astronomy = true;
    state.game.resources.wood = 5000;
    state.game.resources.stone = 5000;
    state.game.resources.alloy = 5000;
    expect(buildBuilding(state, "lumberCamp", T0).ok).toBe(true);
    expect(getResourceMultipliers(state, T0).wood).toBeCloseTo(1.25, 6);
    expect(buildBuilding(state, "quarry", T0).ok).toBe(true);
    expect(getResourceMultipliers(state, T0).stone).toBeCloseTo(1.25, 6);
    expect(buildBuilding(state, "launchpad", T0).ok).toBe(true);
    expect(state.game.buildings.launchpad).toBe(1);
    const second = buildBuilding(state, "launchpad", T0);
    expect(second.ok).toBe(false);
    expect(second.reason).toContain("上限");
  });
});

describe("科技研究", () => {
  it("资源不足时不可研究，研究后扣除成本并提升产出", () => {
    const state = fresh();
    const before = getTechStatus(state, "tools");
    expect(before.canResearch).toBe(false);
    expect(before.reason).toContain("资源不足");
    state.game.resources.stone = 100;
    state.game.resources.knowledge = 100;
    expect(getTechStatus(state, "tools").canResearch).toBe(true);
    expect(researchTech(state, "tools", T0).ok).toBe(true);
    expect(state.game.resources.stone).toBe(80);
    expect(state.game.resources.knowledge).toBe(90);
    expect(state.game.techs.tools).toBe(true);
    expect(getResourceMultipliers(state, T0).food).toBeCloseTo(1.25, 6);
    expect(getResourceMultipliers(state, T0).wood).toBeCloseTo(1.25, 6);
    expect(getResourceMultipliers(state, T0).stone).toBeCloseTo(1.25, 6);
    expect(getResourceMultipliers(state, T0).knowledge).toBeCloseTo(1, 6);
    expect(researchTech(state, "tools", T0).ok).toBe(false);
    expect(getTechStatus(state, "tools").reason).toBe("已研究");
  });

  it("前置科技、已学习与已掌握单词共同构成研究条件", () => {
    const state = fresh();
    const language = getTechStatus(state, "language");
    expect(language.reqOk).toBe(false);
    expect(language.requirements.find((item) => item.id === "learned")).toMatchObject({
      ok: false,
      progress: "0/4",
    });
    seedVocab(state, { learned: 4 });
    state.game.resources.knowledge = 100;
    expect(getTechStatus(state, "language").canResearch).toBe(true);
    expect(researchTech(state, "language", T0).ok).toBe(true);
    expect(getStudyMultiplier(state)).toBeCloseTo(1.5, 6);

    const writing = getTechStatus(state, "writing");
    expect(writing.requirements.find((item) => item.id === "tech:language").ok).toBe(true);
    expect(writing.requirements.find((item) => item.id === "learned")).toMatchObject({
      ok: false,
      progress: "4/10",
    });
    seedVocab(state, { learned: 10 });
    expect(
      getTechStatus(state, "writing").requirements.find((item) => item.id === "learned").ok,
    ).toBe(true);
  });

  it("星舰需要发射台、已学习 25 与已掌握 3", () => {
    const state = fresh();
    state.game.techs = {
      tools: true,
      language: true,
      agriculture: true,
      writing: true,
      metallurgy: true,
      astronomy: true,
    };
    seedVocab(state, { learned: 25, mastered: 3 });
    state.game.resources.wood = 5000;
    state.game.resources.stone = 5000;
    state.game.resources.alloy = 5000;
    state.game.resources.knowledge = 5000;
    let status = getTechStatus(state, "starship");
    expect(status.canResearch).toBe(false);
    expect(status.requirements.find((item) => item.id === "building:launchpad")).toMatchObject({
      ok: false,
    });
    expect(buildBuilding(state, "launchpad", T0).ok).toBe(true);
    status = getTechStatus(state, "starship");
    expect(status.requirements.every((item) => item.ok)).toBe(true);
    expect(status.canResearch).toBe(true);
    expect(researchTech(state, "starship", T0).ok).toBe(true);
    expect(state.game.techs.starship).toBe(true);
    expect(getEra(state).name).toBe("星际文明");
    const items = getTechRequirementItems(state, { requires: { learned: 25, mastered: 3 } });
    expect(items.find((item) => item.id === "mastered")).toMatchObject({
      ok: true,
      progress: "3/3",
    });
  });
});

describe("时代与跃迁", () => {
  it("科技推进时代演进", () => {
    const state = fresh();
    expect(getEra(state).name).toBe("原初之汤");
    state.game.techs.tools = true;
    expect(getEra(state).name).toBe("部落时代");
    state.game.techs.agriculture = true;
    expect(getEra(state).name).toBe("农耕文明");
    state.game.techs.writing = true;
    expect(getEra(state).name).toBe("城邦时代");
    state.game.techs.metallurgy = true;
    expect(getEra(state).name).toBe("工业黎明");
    state.game.techs.astronomy = true;
    expect(getEra(state).name).toBe("星辰观测");
    state.game.techs.starship = true;
    expect(getEra(state).name).toBe("星际文明");
  });

  it("未研究星舰时不能跃迁且收益为 0", () => {
    const state = fresh();
    expect(getPrestigeGain(state)).toBe(0);
    expect(prestige(state, T0).ok).toBe(false);
  });

  it("跃迁重置文明进度但保留星尘、词汇与累计统计", () => {
    const state = fresh();
    state.game.techs.starship = true;
    state.game.stats.runKnowledge = 2000;
    state.game.stats.lifetimeKnowledge = 5000;
    state.game.resources.stardust = 3;
    state.game.resources.knowledge = 999;
    state.game.resources.food = 1;
    state.game.pop = 5;
    state.game.workers.forager = 2;
    state.game.buildings.tent = 2;
    seedVocab(state, { learned: 10, mastered: 2 });
    expect(getPrestigeGain(state)).toBe(XE.floor(Math.sqrt(2000 / 50) + 2 * 2));
    const result = prestige(state, T0 + 1);
    expect(result.ok).toBe(true);
    expect(result.gain).toBe(10);
    expect(state.game.resources.stardust).toBe(13);
    expect(state.game.resources.knowledge).toBe(0);
    expect(state.game.resources.food).toBe(40);
    expect(state.game.resources.wood).toBe(20);
    expect(state.game.pop).toBe(3);
    expect(state.game.workers.forager).toBe(0);
    expect(state.game.buildings.tent).toBe(0);
    expect(state.game.techs).toEqual({});
    expect(state.game.focus).toBe(0);
    expect(state.game.stats.prestiges).toBe(1);
    expect(state.game.stats.runKnowledge).toBe(0);
    expect(state.game.stats.lifetimeKnowledge).toBe(5000);
    expect(getVocabTotals(state)).toMatchObject({ learned: 10, mastered: 2 });
    expect(state.game.logs.at(-1).text).toContain("跃迁");
    expect(state.game.logs.at(-1).text).toContain("10 星尘");
    expect(getGlobalMultiplier(state, T0 + 1)).toBeCloseTo(1 + 13 * 0.05 + 2 * 0.01, 6);
  });
});

describe("格式化工具", () => {
  it("资源数量、速率与时长格式正确", () => {
    expect(formatAmount(0.5)).toBe("0.5");
    expect(formatAmount(12.34)).toBe("12.3");
    expect(formatAmount(123.6)).toBe("124");
    expect(formatAmount(1234.5)).toBe("1.23K");
    expect(formatAmount(1234567)).toBe("1.23M");
    expect(formatAmount(-1500)).toBe("-1.5K");
    expect(formatRate(1.5)).toBe("+1.50/s");
    expect(formatRate(-0.36)).toBe("-0.36/s");
    expect(formatRate(0)).toBe("0.00/s");
    expect(formatDuration(45)).toBe("45秒");
    expect(formatDuration(3725)).toBe("1小时2分");
    expect(formatDuration(90000)).toBe("1天1小时");
    expect(formatRelative(T0, T0 + 10 * 60000)).toContain("10");
    expect(formatRelative(T0, T0 + 10 * 60000)).toContain("分钟");
  });

  it("getProductionRates 返回食物毛产量与消耗", () => {
    const state = fresh();
    assignWorker(state, "forager", 1, T0);
    const rates = getProductionRates(state, T0);
    expect(rates.grossFood).toBeCloseTo(1, 6);
    expect(rates.consumption).toBeCloseTo(0.36, 6);
    expect(rates.food).toBeCloseTo(0.64, 6);
    expect(state.game.rates.food).toBeCloseTo(0.64, 6);
  });
});
