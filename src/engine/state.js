/**
 * 游戏状态工厂、词汇统计与通用状态工具。
 */

import { GAME_RULES, JOBS, BUILDINGS, TECHS, MAX_BOX, MASTERED_BOX } from "./content.js";
import XE from "xe-utils";
import { todayKey } from "./format.js";

/** 存档结构版本号。 */
export const SAVE_VERSION = 1;

/**
 * 创建一局全新的文明状态（不含词汇与设置）。
 * @param {number} now 当前时间戳（毫秒）
 * @returns {object} 初始游戏状态
 */
export function createGameState(now) {
  return {
    resources: {
      food: 40,
      wood: 20,
      stone: 10,
      alloy: 0,
      knowledge: 0,
      stardust: 0,
    },
    pop: GAME_RULES.startPop,
    growth: 0,
    starveTimer: 0,
    workers: Object.fromEntries(JOBS.map((job) => [job.id, 0])),
    buildings: Object.fromEntries(BUILDINGS.map((item) => [item.id, 0])),
    techs: {},
    focus: 0,
    combo: 0,
    bestCombo: 0,
    distractionUntil: 0,
    rates: { food: 0, wood: 0, stone: 0, alloy: 0, knowledge: 0 },
    stats: {
      lifetimeKnowledge: 0,
      runKnowledge: 0,
      prestiges: 0,
      buildingsBuilt: 0,
      techsResearched: 0,
    },
    logs: [],
    startedAt: now,
    lastTick: now,
  };
}

/**
 * 创建空白词汇学习状态（跨跃迁永久保留）。
 * @returns {object} 初始词汇状态
 */
export function createVocabularyState() {
  return {
    words: {},
    daily: { date: "", reviewed: 0, correct: 0, newIntroduced: 0 },
    stats: { totalAnswers: 0, totalCorrect: 0 },
    activeBank: "cet4",
    mode: "choice",
  };
}

/**
 * 创建完整的初始存档状态。
 * @param {number} [now] 当前时间戳（毫秒）
 * @returns {object} 完整状态
 */
export function createInitialState(now = Date.now()) {
  const state = {
    version: SAVE_VERSION,
    savedAt: now,
    game: createGameState(now),
    vocab: createVocabularyState(),
    settings: {},
  };
  pushLog(state, "文明在原始汤中苏醒。分配人口、采集资源，并背单词获得知识吧。", "info", now);
  return state;
}

/**
 * 追加一条文明日志并裁剪到上限。
 * @param {object} state 游戏状态
 * @param {string} text 日志内容
 * @param {'info'|'success'|'warning'|'danger'} [kind] 日志级别
 * @param {number} [now] 当前时间戳（毫秒）
 */
export function pushLog(state, text, kind = "info", now = Date.now()) {
  const logs = state.game.logs;
  logs.push({ t: now, text, kind });
  if (logs.length > GAME_RULES.logLimit) {
    logs.splice(0, logs.length - GAME_RULES.logLimit);
  }
}

/**
 * 获取词汇累计统计：已学习、已掌握与已接触词数。
 * @param {object} state 游戏状态
 * @returns {{seen:number, learned:number, mastered:number}} 词汇统计
 */
export function getVocabTotals(state) {
  let seen = 0;
  let learned = 0;
  let mastered = 0;
  for (const progress of Object.values(state.vocab.words)) {
    const attempts = (progress.correct || 0) + (progress.wrong || 0);
    if (attempts > 0) seen += 1;
    if ((progress.correct || 0) > 0) learned += 1;
    if ((progress.box || 0) >= MASTERED_BOX) mastered += 1;
  }
  return { seen, learned, mastered };
}

/**
 * 如果跨天则重置每日学习统计。
 * @param {object} state 游戏状态
 * @param {number} now 当前时间戳（毫秒）
 * @returns {{date:string,reviewed:number,correct:number,newIntroduced:number}} 今日统计
 */
export function ensureDaily(state, now) {
  const key = todayKey(now);
  if (!state.vocab.daily || state.vocab.daily.date !== key) {
    state.vocab.daily = { date: key, reviewed: 0, correct: 0, newIntroduced: 0 };
  }
  return state.vocab.daily;
}

/**
 * 把任意数值收敛到指定区间。
 * @param {number} value 输入数值
 * @param {number} min 最小值
 * @param {number} max 最大值
 * @returns {number} 合法数值
 */
function clampNumber(value, min, max) {
  const num = Number(value);
  if (!Number.isFinite(num)) return min;
  return XE.min([max, XE.max([min, num])]);
}

/**
 * 校验并补全读入的存档对象，兼容缺字段的旧存档。
 * @param {object} raw 反序列化得到的原始对象
 * @param {number} [now] 当前时间戳（毫秒）
 * @returns {object} 规范化后的状态
 */
export function normalizeState(raw, now = Date.now()) {
  const base = createInitialState(now);
  if (!raw || typeof raw !== "object") return base;
  const rawGame = raw.game && typeof raw.game === "object" ? raw.game : {};
  const rawVocab = raw.vocab && typeof raw.vocab === "object" ? raw.vocab : {};
  const baseGame = base.game;

  const resources = { ...baseGame.resources };
  for (const key of Object.keys(resources)) {
    const value = rawGame.resources?.[key];
    resources[key] =
      value === undefined ? baseGame.resources[key] : XE.max([0, Number(value) || 0]);
  }
  const workers = { ...baseGame.workers };
  for (const job of JOBS) {
    workers[job.id] = XE.max([0, XE.floor(Number(rawGame.workers?.[job.id]) || 0)]);
  }
  const buildings = { ...baseGame.buildings };
  for (const item of BUILDINGS) {
    buildings[item.id] = XE.max([0, XE.floor(Number(rawGame.buildings?.[item.id]) || 0)]);
  }
  const techs = {};
  for (const tech of TECHS) {
    if (rawGame.techs?.[tech.id]) techs[tech.id] = true;
  }
  const stats = { ...baseGame.stats };
  for (const key of Object.keys(stats)) {
    stats[key] = XE.max([0, Number(rawGame.stats?.[key]) || 0]);
  }
  const logs = Array.isArray(rawGame.logs)
    ? rawGame.logs
        .filter((entry) => entry && typeof entry.text === "string")
        .slice(-GAME_RULES.logLimit)
        .map((entry) => ({
          t: Number(entry.t) || now,
          text: entry.text,
          kind: entry.kind || "info",
        }))
    : [];

  const rawPop = rawGame.pop === undefined ? baseGame.pop : Number(rawGame.pop);
  const game = {
    ...baseGame,
    ...rawGame,
    resources,
    workers,
    buildings,
    techs,
    stats,
    logs,
    pop: XE.max([1, XE.floor(Number.isFinite(rawPop) ? rawPop : baseGame.pop)]),
    growth: clampNumber(rawGame.growth ?? 0, 0, 0.999),
    starveTimer: XE.max([0, Number(rawGame.starveTimer) || 0]),
    focus: clampNumber(rawGame.focus ?? 0, 0, GAME_RULES.focusMax),
    combo: XE.max([0, XE.floor(Number(rawGame.combo) || 0)]),
    bestCombo: XE.max([0, XE.floor(Number(rawGame.bestCombo) || 0)]),
    distractionUntil: XE.max([0, Number(rawGame.distractionUntil) || 0]),
    rates: { ...baseGame.rates },
    startedAt: Number(rawGame.startedAt) || now,
    lastTick: Number(rawGame.lastTick) || now,
  };
  // 人口不能少于在岗工人总数。
  let assigned = 0;
  for (const job of JOBS) assigned += workers[job.id];
  if (assigned > game.pop) {
    let excess = assigned - game.pop;
    for (let i = JOBS.length - 1; i >= 0 && excess > 0; i--) {
      const id = JOBS[i].id;
      const take = XE.min([excess, workers[id]]);
      workers[id] -= take;
      excess -= take;
    }
  }

  const words = {};
  if (rawVocab.words && typeof rawVocab.words === "object") {
    for (const [word, progress] of Object.entries(rawVocab.words)) {
      if (!progress || typeof progress !== "object") continue;
      words[word] = {
        box: clampNumber(progress.box ?? 0, 0, MAX_BOX),
        due: Number(progress.due) || 0,
        correct: XE.max([0, XE.floor(Number(progress.correct) || 0)]),
        wrong: XE.max([0, XE.floor(Number(progress.wrong) || 0)]),
        streak: XE.max([0, XE.floor(Number(progress.streak) || 0)]),
        lastSeen: Number(progress.lastSeen) || 0,
        firstSeen: Number(progress.firstSeen) || 0,
      };
    }
  }
  const vocab = {
    ...base.vocab,
    ...rawVocab,
    words,
    daily: {
      date: rawVocab.daily?.date || "",
      reviewed: XE.max([0, Number(rawVocab.daily?.reviewed) || 0]),
      correct: XE.max([0, Number(rawVocab.daily?.correct) || 0]),
      newIntroduced: XE.max([0, Number(rawVocab.daily?.newIntroduced) || 0]),
    },
    stats: {
      totalAnswers: XE.max([0, Number(rawVocab.stats?.totalAnswers) || 0]),
      totalCorrect: XE.max([0, Number(rawVocab.stats?.totalCorrect) || 0]),
    },
    activeBank:
      typeof rawVocab.activeBank === "string" ? rawVocab.activeBank : base.vocab.activeBank,
    mode: rawVocab.mode === "spell" ? "spell" : "choice",
  };

  return {
    version: SAVE_VERSION,
    savedAt: Number(raw.savedAt) || now,
    game,
    vocab,
    settings: raw.settings && typeof raw.settings === "object" ? raw.settings : {},
  };
}
