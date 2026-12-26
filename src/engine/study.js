/**
 * 背单词引擎：间隔重复调度、题目生成、词库统计与答题奖励结算。
 * 答对获得专注与知识，答错触发分心并降低产出——把背单词和文明发展绑定在一起。
 */

import { GAME_RULES, STUDY_RULES, SRS_INTERVAL_MINUTES, MASTERED_BOX, MAX_BOX } from "./content.js";
import XE from "xe-utils";
import { ensureDaily, getVocabTotals, pushLog } from "./state.js";
import { getGlobalMultiplier, getStudyMultiplier, refreshRates } from "./game.js";
import { BANKS, getBank, getEntry } from "./wordbanks.js";

/**
 * 获取某个单词的学习进度。
 * @param {object} state 游戏状态
 * @param {string} word 小写单词
 * @returns {object|null} 学习进度，未接触过时为 null
 */
export function getProgress(state, word) {
  return state.vocab.words[word] || null;
}

/**
 * 判断某个单词是否已经「掌握」。
 * @param {object|null} progress 学习进度
 * @returns {boolean} 是否掌握（盒号达到 MASTERED_BOX）
 */
export function isMastered(progress) {
  return Boolean(progress && progress.box >= MASTERED_BOX);
}

/**
 * 统计一个词库的学习进度（会先处理跨天重置）。
 * @param {object} state 游戏状态
 * @param {string} bankId 词库 id
 * @param {number} now 当前时间戳（毫秒）
 * @returns {object} 词库统计信息
 */
export function getBankStats(state, bankId, now = Date.now()) {
  const bank = getBank(bankId);
  const daily = ensureDaily(state, now);
  const words = bank.words;
  let newCount = 0;
  let learned = 0;
  let mastered = 0;
  let due = 0;
  let nextDue = null;
  for (const word of words) {
    const progress = state.vocab.words[word];
    if (!progress) {
      newCount += 1;
      continue;
    }
    if ((progress.correct || 0) > 0) learned += 1;
    if ((progress.box || 0) >= MASTERED_BOX) mastered += 1;
    if (progress.due <= now) {
      due += 1;
    } else if (progress.due > now && (nextDue === null || progress.due < nextDue)) {
      nextDue = progress.due;
    }
  }
  return {
    bank,
    total: words.length,
    newCount,
    learned,
    mastered,
    due,
    nextDue,
    newIntroduced: daily.newIntroduced,
    newRemaining: XE.max([0, STUDY_RULES.dailyNewLimit - daily.newIntroduced]),
    dailyReviewed: daily.reviewed,
    dailyCorrect: daily.correct,
  };
}

/**
 * 统计全部词库的学习进度。
 * @param {object} state 游戏状态
 * @param {number} now 当前时间戳（毫秒）
 * @returns {Array<object>} 每个词库的统计信息
 */
export function getAllBankStats(state, now = Date.now()) {
  return BANKS.map((bank) => getBankStats(state, bank.id, now));
}

/**
 * 从词库中挑出下一道题：优先到期复习，其次按词频顺序引入新词。
 * @param {object} state 游戏状态
 * @param {string} bankId 词库 id
 * @param {number} now 当前时间戳（毫秒）
 * @returns {{type:'due'|'new'|'none', word?:string, entry?:object, nextDue?:number|null}} 下一题信息
 */
export function pickNextWord(state, bankId, now = Date.now()) {
  const bank = getBank(bankId);
  const daily = ensureDaily(state, now);
  let dueWord = null;
  let dueAt = Infinity;
  for (const word of bank.words) {
    const progress = state.vocab.words[word];
    if (!progress) continue;
    if (progress.due <= now && progress.due < dueAt) {
      dueWord = word;
      dueAt = progress.due;
    }
  }
  if (dueWord) {
    return { type: "due", word: dueWord, entry: getEntry(dueWord) };
  }
  if (daily.newIntroduced < STUDY_RULES.dailyNewLimit) {
    for (const word of bank.words) {
      if (!state.vocab.words[word]) {
        return { type: "new", word, entry: getEntry(word) };
      }
    }
  }
  let nextDue = null;
  for (const word of bank.words) {
    const progress = state.vocab.words[word];
    if (!progress || progress.due <= now) continue;
    if (nextDue === null || progress.due < nextDue) nextDue = progress.due;
  }
  return { type: "none", nextDue };
}

/**
 * 从已接触过的词中随机挑一个用于抽查练习（不改动间隔重复进度）。
 * @param {object} state 游戏状态
 * @param {string} bankId 词库 id
 * @param {() => number} [rng] 随机数函数，便于测试
 * @returns {string|null} 选中的单词，没有可练习的词时为 null
 */
export function pickPracticeWord(state, bankId, rng = Math.random) {
  const bank = getBank(bankId);
  const candidates = bank.words.filter((word) => {
    const progress = state.vocab.words[word];
    return Boolean(progress && (progress.correct || 0) + (progress.wrong || 0) > 0);
  });
  if (candidates.length === 0) return null;
  const index = XE.min([candidates.length - 1, XE.max([0, XE.floor(rng() * candidates.length)])]);
  return candidates[index];
}

/**
 * 使用给定随机数函数原地洗牌（Fisher-Yates）。
 * @param {Array<T>} list 待洗牌数组
 * @param {() => number} rng 随机数函数，返回 [0, 1)
 * @returns {Array<T>} 原数组
 * @template T
 */
function shuffleWithRng(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = XE.min([i, XE.floor(rng() * (i + 1))]);
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

/**
 * 根据单词与模式生成一道题。
 * @param {string} word 目标单词（小写）
 * @param {string} bankId 词库 id
 * @param {'choice'|'spell'} [mode] 题型：看词选义或看义拼词
 * @param {() => number} [rng] 随机数函数，便于测试
 * @returns {object|null} 题目对象；词条不存在时为 null
 */
export function buildQuestion(word, bankId, mode = "choice", rng = Math.random) {
  const entry = getEntry(word);
  if (!entry) return null;
  if (mode === "spell") {
    return {
      word,
      mode: "spell",
      meaning: entry.meaning,
      phonetic: entry.phonetic,
      length: word.length,
      firstLetter: word[0],
      answer: word,
    };
  }
  const bank = getBank(bankId);
  const distractors = [];
  const usedMeanings = new Set([entry.meaning]);
  let attempts = 0;
  while (distractors.length < 3 && attempts < 80) {
    attempts += 1;
    const candidate = bank.words[XE.floor(rng() * bank.words.length)];
    if (!candidate || candidate === word) continue;
    const candidateEntry = getEntry(candidate);
    if (!candidateEntry || usedMeanings.has(candidateEntry.meaning)) continue;
    usedMeanings.add(candidateEntry.meaning);
    distractors.push(candidateEntry.meaning);
  }
  // 随机采样不足时顺序补齐，保证小词库也能凑够选项。
  if (distractors.length < 3) {
    for (const candidate of bank.words) {
      if (distractors.length >= 3 || candidate === word) continue;
      const candidateEntry = getEntry(candidate);
      if (!candidateEntry || usedMeanings.has(candidateEntry.meaning)) continue;
      usedMeanings.add(candidateEntry.meaning);
      distractors.push(candidateEntry.meaning);
    }
  }
  const options = shuffleWithRng([entry.meaning, ...distractors], rng);
  return {
    word,
    mode: "choice",
    phonetic: entry.phonetic,
    meaning: entry.meaning,
    options,
    answerIndex: options.indexOf(entry.meaning),
    answer: word,
  };
}

/**
 * 结算一次答题：更新 SRS 进度、专注值、连击、知识奖励与日志。
 * @param {object} state 游戏状态
 * @param {{word:string, correct:boolean, type?:'new'|'due'|'practice', now?:number}} params 答题参数
 * @returns {object} 本次答题的结算结果
 */
export function applyAnswer(state, params) {
  const { word, correct } = params;
  const type = params.type || "due";
  const now = params.now ?? Date.now();
  const vocab = state.vocab;
  const game = state.game;
  const daily = ensureDaily(state, now);
  const isNewWord = !vocab.words[word];
  if (isNewWord) {
    vocab.words[word] = {
      box: 0,
      due: now,
      correct: 0,
      wrong: 0,
      streak: 0,
      lastSeen: 0,
      firstSeen: now,
    };
    daily.newIntroduced += 1;
  }
  const progress = vocab.words[word];
  const isPractice = type === "practice";
  daily.reviewed += 1;
  vocab.stats.totalAnswers += 1;

  if (correct) {
    daily.correct += 1;
    vocab.stats.totalCorrect += 1;
    game.combo += 1;
    game.bestCombo = XE.max([game.bestCombo, game.combo]);
    const focusGain =
      GAME_RULES.focusGain * (game.techs.language ? STUDY_RULES.languageFocusMult : 1);
    game.focus = XE.min([GAME_RULES.focusMax, game.focus + focusGain]);
    const base = STUDY_RULES.baseReward[type] ?? STUDY_RULES.baseReward.due;
    const ratio = isPractice ? STUDY_RULES.practiceRewardRatio : 1;
    const comboMult = 1 + XE.min([game.combo, STUDY_RULES.comboCap]) * STUDY_RULES.comboStep;
    const studyMult = getStudyMultiplier(state);
    const globalMult = getGlobalMultiplier(state, now);
    const reward = base * ratio * comboMult * studyMult * globalMult;
    game.resources.knowledge += reward;
    game.stats.runKnowledge += reward;
    game.stats.lifetimeKnowledge += reward;
    if (!isPractice) {
      const nextBox = XE.min([MAX_BOX, (progress.box || 0) + 1]);
      progress.box = nextBox;
      progress.due = now + SRS_INTERVAL_MINUTES[nextBox] * 60000;
      progress.correct += 1;
      progress.streak += 1;
    }
    progress.lastSeen = now;
    if (game.combo > 0 && game.combo % 5 === 0) {
      pushLog(
        state,
        `答题连击 x${game.combo}！知识奖励加成 +${XE.round((comboMult - 1) * 100)}%`,
        "success",
        now,
      );
    }
    refreshRates(state, now);
    return {
      correct: true,
      reward,
      combo: game.combo,
      focus: game.focus,
      box: progress.box,
      due: progress.due,
      mastered: progress.box >= MASTERED_BOX,
      type,
      isNewWord,
    };
  }

  game.combo = 0;
  game.distractionUntil = now + GAME_RULES.distractionMs;
  game.focus = XE.max([0, game.focus - GAME_RULES.focusLoss]);
  if (!isPractice) {
    progress.box = 0;
    progress.wrong += 1;
    progress.streak = 0;
    progress.due = now + STUDY_RULES.wrongDelayMinutes * 60000;
  }
  progress.lastSeen = now;
  refreshRates(state, now);
  return {
    correct: false,
    reward: 0,
    combo: 0,
    focus: game.focus,
    box: progress.box,
    due: progress.due,
    mastered: progress.box >= MASTERED_BOX,
    type,
    isNewWord,
  };
}

/**
 * 生成用于界面展示的词库与总体统计摘要。
 * @param {object} state 游戏状态
 * @param {number} now 当前时间戳（毫秒）
 * @returns {{totals:object, banks:Array<object>, active:object}} 摘要信息
 */
export function getStudySummary(state, now = Date.now()) {
  const totals = getVocabTotals(state);
  const banks = getAllBankStats(state, now);
  const active = banks.find((item) => item.bank.id === state.vocab.activeBank) || banks[0];
  return { totals, banks, active };
}

export { SRS_INTERVAL_MINUTES, MASTERED_BOX, STUDY_RULES } from "./content.js";
