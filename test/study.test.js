/**
 * 背单词引擎测试：间隔重复调度、题目生成、奖励、每日上限与词库统计。
 */

import dayjs from "dayjs";
import { describe, expect, it } from "vite-plus/test";
import { createInitialState, getVocabTotals } from "../src/engine/state.js";
import { refreshRates, getGlobalMultiplier, getStudyMultiplier } from "../src/engine/game.js";
import { BANKS, getBank, getEntry } from "../src/engine/wordbanks.js";
import {
  applyAnswer,
  buildQuestion,
  getAllBankStats,
  getBankStats,
  getProgress,
  getStudySummary,
  isMastered,
  pickNextWord,
  pickPracticeWord,
} from "../src/engine/study.js";
import { todayKey } from "../src/engine/format.js";

/** 固定测试时间点。 */
const T0 = dayjs("2026-12-26T10:00:00+08:00").valueOf();

/**
 * 创建刷新速率后的初始状态。
 * @param {number} [now] 时间戳
 * @returns {object} 游戏状态
 */
function fresh(now = T0) {
  const state = createInitialState(now);
  refreshRates(state, now);
  return state;
}

/**
 * 生成可复现的伪随机数函数。
 * @param {number} seed 初始种子
 * @returns {() => number} 返回 [0,1) 的随机数函数
 */
function makeRng(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

describe("词库与统计", () => {
  it("内置 8 个词库且默认回退到四级核心", () => {
    expect(BANKS.map((bank) => bank.id)).toEqual([
      "zk",
      "gk",
      "cet4",
      "cet6",
      "ky",
      "ielts",
      "toefl",
      "gre",
    ]);
    expect(getBank("not-exist").id).toBe("cet4");
    const first = getBank("cet4").words[0];
    expect(getEntry(first).meaning.length).toBeGreaterThan(0);
    expect(getEntry(first).meaning).not.toContain("\\n");
  });

  it("初始词库统计正确，且摘要与当前词库一致", () => {
    const state = fresh();
    const bank = getBank("cet4");
    const stats = getBankStats(state, "cet4", T0);
    expect(stats.total).toBe(bank.words.length);
    expect(stats.newCount).toBe(bank.words.length);
    expect(stats.learned).toBe(0);
    expect(stats.mastered).toBe(0);
    expect(stats.due).toBe(0);
    expect(stats.newRemaining).toBe(20);
    expect(stats.newIntroduced).toBe(0);
    const summary = getStudySummary(state, T0);
    expect(summary.totals).toEqual({ seen: 0, learned: 0, mastered: 0 });
    expect(summary.active.bank.id).toBe("cet4");
    expect(getAllBankStats(state, T0)).toHaveLength(BANKS.length);
  });
});

describe("间隔重复调度", () => {
  it("新词按词频顺序引入，答对后升盒并按间隔到期", () => {
    const state = fresh();
    const bank = getBank("cet4");
    const first = bank.words[0];
    const second = bank.words[1];
    const picked = pickNextWord(state, "cet4", T0);
    expect(picked.type).toBe("new");
    expect(picked.word).toBe(first);
    expect(picked.entry).toEqual(getEntry(first));

    const result = applyAnswer(state, { word: first, correct: true, type: "new", now: T0 });
    expect(result).toMatchObject({
      correct: true,
      combo: 1,
      box: 1,
      mastered: false,
      isNewWord: true,
      type: "new",
    });
    expect(result.focus).toBe(12);
    // 奖励 = 基础 3 × 连击 1.1 × 答题倍率 1 × 全局倍率（专注 12 → ×1.12）
    expect(result.reward).toBeCloseTo(3 * 1.1 * 1.12, 6);
    expect(result.due).toBe(T0 + 5 * 60000);
    expect(state.game.resources.knowledge).toBeCloseTo(result.reward, 6);
    expect(state.game.stats.runKnowledge).toBeCloseTo(result.reward, 6);
    expect(state.game.stats.lifetimeKnowledge).toBeCloseTo(result.reward, 6);
    expect(state.game.combo).toBe(1);
    expect(state.game.bestCombo).toBe(1);
    expect(state.vocab.daily).toMatchObject({
      date: todayKey(T0),
      reviewed: 1,
      correct: 1,
      newIntroduced: 1,
    });
    expect(state.vocab.stats).toEqual({ totalAnswers: 1, totalCorrect: 1 });
    expect(getProgress(state, first)).toMatchObject({ box: 1, correct: 1, wrong: 0, streak: 1 });
    expect(getVocabTotals(state)).toEqual({ seen: 1, learned: 1, mastered: 0 });

    // 新词还没到期，下一题应继续引入新词。
    expect(pickNextWord(state, "cet4", T0 + 1000).word).toBe(second);

    // 到期后优先复习到期词。
    const duePick = pickNextWord(state, "cet4", T0 + 5 * 60000);
    expect(duePick).toMatchObject({ type: "due", word: first });

    const secondAnswer = applyAnswer(state, {
      word: first,
      correct: true,
      type: "due",
      now: T0 + 5 * 60000,
    });
    expect(secondAnswer.box).toBe(2);
    expect(secondAnswer.combo).toBe(2);
    expect(secondAnswer.focus).toBe(24);
    expect(secondAnswer.due).toBe(T0 + 5 * 60000 + 20 * 60000);
    expect(secondAnswer.reward).toBeCloseTo(5 * 1.2 * 1.24, 6);
  });

  it("答错归零盒号、清空连击、触发分心并降低专注", () => {
    const state = fresh();
    const word = getBank("cet4").words[0];
    // 先把专注和连击垫高。
    state.game.focus = 50;
    state.game.combo = 4;
    state.game.distractionUntil = 0;
    const result = applyAnswer(state, { word, correct: false, type: "new", now: T0 });
    expect(result).toMatchObject({ correct: false, reward: 0, combo: 0, box: 0, mastered: false });
    expect(result.focus).toBe(50 - 18);
    expect(result.due).toBe(T0 + 2 * 60000);
    expect(state.game.distractionUntil).toBe(T0 + 8000);
    expect(getGlobalMultiplier(state, T0)).toBeCloseTo((1 + 32 / 100) * 0.75, 6);
    expect(getProgress(state, word)).toMatchObject({ box: 0, wrong: 1, correct: 0, streak: 0 });
    expect(state.vocab.daily).toMatchObject({ reviewed: 1, correct: 0, newIntroduced: 1 });
    expect(state.vocab.stats).toEqual({ totalAnswers: 1, totalCorrect: 0 });
    // 新词答错也算引入，不因错误重复计入新词额度。
    applyAnswer(state, { word, correct: false, type: "due", now: T0 + 1000 });
    expect(state.vocab.daily.newIntroduced).toBe(1);
    expect(state.vocab.daily.reviewed).toBe(2);
  });

  it("连续答对可升至盒 5 并成为已掌握，提供永久产出加成", () => {
    const state = fresh();
    const word = getBank("cet4").words[0];
    let now = T0;
    let result = null;
    for (let i = 0; i < 5; i++) {
      result = applyAnswer(state, { word, correct: true, type: i === 0 ? "new" : "due", now });
      now = result.due;
    }
    expect(result.box).toBe(5);
    expect(result.mastered).toBe(true);
    expect(isMastered(getProgress(state, word))).toBe(true);
    expect(getVocabTotals(state)).toMatchObject({ learned: 1, mastered: 1 });
    // 专注已满 100，但把专注清零后检查掌握加成 +1%。
    state.game.focus = 0;
    expect(getGlobalMultiplier(state, now)).toBeCloseTo(1.01, 6);
    // 第 6 次答对到盒 6（3 天），仍是已掌握。
    const sixth = applyAnswer(state, { word, correct: true, type: "due", now });
    expect(sixth.box).toBe(6);
    expect(sixth.due - now).toBe(4320 * 60000);
    expect(isMastered(getProgress(state, word))).toBe(true);
  });

  it("抽查练习不改动复习计划，知识奖励减半", () => {
    const state = fresh();
    const word = getBank("cet4").words[0];
    applyAnswer(state, { word, correct: true, type: "new", now: T0 });
    const before = { ...getProgress(state, word) };
    const practice = applyAnswer(state, { word, correct: true, type: "practice", now: T0 + 10000 });
    expect(practice.type).toBe("practice");
    const progress = getProgress(state, word);
    expect(progress.box).toBe(before.box);
    expect(progress.due).toBe(before.due);
    expect(progress.correct).toBe(before.correct);
    // 连击变为 2；奖励 = 基础 2 × 0.5 × 1.2 × 全局倍率（专注已满 24 → 1.24）
    expect(practice.reward).toBeCloseTo(2 * 0.5 * 1.2 * 1.24, 6);
    expect(practice.focus).toBe(24);
    // 抽查答错：触发分心，但同样不改盒号与到期时间。
    state.game.distractionUntil = 0;
    const wrongPractice = applyAnswer(state, {
      word,
      correct: false,
      type: "practice",
      now: T0 + 20000,
    });
    expect(wrongPractice.correct).toBe(false);
    expect(getProgress(state, word)).toMatchObject({
      box: before.box,
      due: before.due,
      wrong: before.wrong,
    });
    expect(state.game.distractionUntil).toBe(T0 + 20000 + 8000);
  });

  it("语言科技提升专注获取与答题知识倍率", () => {
    const state = fresh();
    state.game.techs.language = true;
    expect(getStudyMultiplier(state)).toBeCloseTo(1.5, 6);
    const word = getBank("cet4").words[0];
    const result = applyAnswer(state, { word, correct: true, type: "new", now: T0 });
    expect(result.focus).toBeCloseTo(12 * 1.2, 6);
    expect(result.reward).toBeCloseTo(3 * 1.1 * 1.5 * (1 + 14.4 / 100), 6);
  });

  it("每日新词上限生效，次日重置，到期复习不受上限影响", () => {
    const state = fresh();
    state.vocab.daily = { date: todayKey(T0), reviewed: 0, correct: 0, newIntroduced: 20 };
    const none = pickNextWord(state, "cet4", T0);
    expect(none).toEqual({ type: "none", nextDue: null });
    // 有到期词时仍可复习。
    const word = getBank("cet4").words[0];
    state.vocab.words[word] = {
      box: 1,
      due: T0 - 1,
      correct: 1,
      wrong: 0,
      streak: 1,
      lastSeen: T0 - 10,
      firstSeen: T0 - 10,
    };
    expect(pickNextWord(state, "cet4", T0)).toMatchObject({ type: "due", word });
    const farFuture = T0 + 10 * 24 * 3600 * 1000;
    state.vocab.words[word].due = farFuture;
    const waitPick = pickNextWord(state, "cet4", T0);
    expect(waitPick.type).toBe("none");
    expect(waitPick.nextDue).toBe(farFuture);
    // 次日每日额度重置，重新可以引入新词。
    const nextDay = T0 + 24 * 3600 * 1000;
    const picked = pickNextWord(state, "cet4", nextDay);
    expect(picked.type).toBe("new");
    expect(picked.word).not.toBe(word);
    expect(getBankStats(state, "cet4", nextDay).newIntroduced).toBe(0);
  });

  it("按当天日期滚动每日统计", () => {
    const state = fresh();
    const word = getBank("cet4").words[0];
    applyAnswer(state, { word, correct: true, type: "new", now: T0 });
    expect(state.vocab.daily.reviewed).toBe(1);
    const nextDay = T0 + 24 * 3600 * 1000;
    const stats = getBankStats(state, "cet4", nextDay);
    expect(stats.dailyReviewed).toBe(0);
    expect(state.vocab.daily).toMatchObject({
      date: todayKey(nextDay),
      reviewed: 0,
      correct: 0,
      newIntroduced: 0,
    });
    expect(state.vocab.stats.totalAnswers).toBe(1);
    expect(stats.learned).toBe(1);
  });

  it("抽查只从已接触过的词中抽取", () => {
    const state = fresh();
    expect(pickPracticeWord(state, "cet4")).toBeNull();
    const bank = getBank("cet4");
    applyAnswer(state, { word: bank.words[0], correct: true, type: "new", now: T0 });
    applyAnswer(state, { word: bank.words[1], correct: false, type: "new", now: T0 });
    const picked = pickPracticeWord(state, "cet4", () => 0.99);
    expect([bank.words[0], bank.words[1]]).toContain(picked);
  });
});

describe("题目生成", () => {
  it("看词选义生成 4 个不重复选项并标记正确下标", () => {
    const bank = getBank("cet4");
    const word = bank.words[10];
    const entry = getEntry(word);
    const question = buildQuestion(word, "cet4", "choice", makeRng(42));
    expect(question.word).toBe(word);
    expect(question.mode).toBe("choice");
    expect(question.phonetic).toBe(entry.phonetic);
    expect(question.options).toHaveLength(4);
    expect(new Set(question.options).size).toBe(4);
    expect(question.options).toContain(entry.meaning);
    expect(question.options[question.answerIndex]).toBe(entry.meaning);
    expect(question.answer).toBe(word);
    // 固定随机数时走兜底补齐，也不应产生重复选项。
    const fixed = buildQuestion(word, "cet4", "choice", () => 0.42);
    expect(fixed.options).toHaveLength(4);
    expect(new Set(fixed.options).size).toBe(4);
    expect(fixed.options[fixed.answerIndex]).toBe(entry.meaning);
  });

  it("看义拼词不泄露答案，仅提供长度与首字母提示", () => {
    const word = getBank("cet4").words[5];
    const entry = getEntry(word);
    const question = buildQuestion(word, "cet4", "spell", makeRng(1));
    expect(question).toMatchObject({
      word,
      mode: "spell",
      meaning: entry.meaning,
      phonetic: entry.phonetic,
      length: word.length,
      firstLetter: word[0],
      answer: word,
    });
    expect(question.options).toBeUndefined();
    expect(question.answerIndex).toBeUndefined();
  });

  it("未知单词返回 null", () => {
    expect(buildQuestion("zzzzzznotaword", "cet4", "choice")).toBeNull();
  });
});
