/**
 * 存档与离线收益测试。
 */

import fs from "node:fs";
import dayjs from "dayjs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { createInitialState, normalizeState } from "../src/engine/state.js";
import { advance, assignWorker, refreshRates } from "../src/engine/game.js";
import { loadGame, saveGame } from "../src/engine/save.js";

/** 固定测试时间点。 */
const T0 = dayjs("2026-12-26T10:00:00+08:00").valueOf();

/** 测试期间创建的临时目录列表。 */
const tempDirs = [];

/**
 * 创建临时目录。
 * @returns {string} 临时目录绝对路径
 */
function makeTempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "evolve-tui-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("存档读写", () => {
  it("保存后能原样读回并保留词汇进度", () => {
    const dir = makeTempDir();
    const file = path.join(dir, "nested", "save.json");
    const state = createInitialState(T0);
    refreshRates(state, T0);
    assignWorker(state, "forager", 2, T0);
    advance(state, 10, T0 + 10000);
    state.vocab.words.state = {
      box: 2,
      due: T0 + 123456,
      correct: 2,
      wrong: 1,
      streak: 1,
      lastSeen: T0 + 5000,
      firstSeen: T0,
    };
    state.vocab.activeBank = "cet6";
    state.vocab.mode = "spell";
    const savedPath = saveGame(state, file, T0 + 10000);
    expect(savedPath).toBe(path.resolve(file));
    expect(fs.existsSync(file)).toBe(true);
    const loaded = loadGame(file, T0 + 10000);
    expect(loaded.loaded).toBe(true);
    expect(loaded.error).toBe("");
    expect(loaded.offlineSeconds).toBe(0);
    expect(loaded.state.game.resources.food).toBeCloseTo(state.game.resources.food, 6);
    expect(loaded.state.game.workers.forager).toBe(2);
    expect(loaded.state.vocab.words.state).toMatchObject({ box: 2, correct: 2, wrong: 1 });
    expect(loaded.state.vocab.activeBank).toBe("cet6");
    expect(loaded.state.vocab.mode).toBe("spell");
    expect(loaded.state.game.lastTick).toBe(T0 + 10000);
  });

  it("存档不存在时返回全新状态", () => {
    const dir = makeTempDir();
    const loaded = loadGame(path.join(dir, "none.json"), T0);
    expect(loaded.loaded).toBe(false);
    expect(loaded.error).toBe("");
    expect(loaded.state.game.resources.food).toBe(40);
    expect(loaded.state.game.pop).toBe(3);
    expect(loaded.state.vocab.words).toEqual({});
  });

  it("存档损坏时给出错误并回退到新游戏", () => {
    const dir = makeTempDir();
    const file = path.join(dir, "bad.json");
    fs.writeFileSync(file, "{ this is not json", "utf8");
    const loaded = loadGame(file, T0);
    expect(loaded.loaded).toBe(false);
    expect(loaded.error).toContain("存档损坏");
    expect(loaded.state.game.resources.food).toBe(40);
    expect(loaded.state.version).toBe(1);
  });

  it("normalizeState 补全缺省字段并收敛异常数值", () => {
    const raw = {
      game: {
        resources: { food: 5 },
        pop: 0,
        focus: 500,
        workers: { forager: 99 },
        techs: { tools: true, fakeTech: true },
      },
      vocab: {
        words: {
          state: { box: 99, due: "oops", correct: -5, wrong: 3 },
        },
      },
    };
    const state = normalizeState(raw, T0);
    expect(state.game.resources.food).toBe(5);
    expect(state.game.resources.wood).toBe(20);
    expect(state.game.pop).toBe(1);
    expect(state.game.focus).toBe(100);
    expect(state.game.workers.forager).toBe(1);
    expect(state.game.techs).toEqual({ tools: true });
    expect(state.vocab.words.state.box).toBe(7);
    expect(state.vocab.words.state.due).toBe(0);
    expect(state.vocab.words.state.correct).toBe(0);
    expect(state.vocab.words.state.wrong).toBe(3);
    expect(state.vocab.mode).toBe("choice");
  });
});

describe("离线收益", () => {
  it("读档时结算离线产出并写入日志", () => {
    const dir = makeTempDir();
    const file = path.join(dir, "save.json");
    const state = createInitialState(T0);
    refreshRates(state, T0);
    assignWorker(state, "forager", 2, T0);
    advance(state, 5, T0 + 5000);
    const savedFood = state.game.resources.food;
    const savedKnowledge = state.game.resources.knowledge;
    saveGame(state, file, T0 + 5000);
    const oneHourLater = T0 + 5000 + 3600 * 1000;
    const loaded = loadGame(file, oneHourLater);
    expect(loaded.loaded).toBe(true);
    expect(loaded.offlineSeconds).toBe(3600);
    expect(loaded.message).toContain("离线 1小时");
    expect(loaded.message).toContain("食物");
    expect(loaded.state.game.resources.food).toBeGreaterThan(savedFood + 5000);
    expect(loaded.state.game.resources.knowledge).toBeCloseTo(savedKnowledge, 6);
    expect(loaded.state.game.lastTick).toBe(oneHourLater);
    expect(loaded.state.game.logs.at(-1).text).toContain("离线 1小时");
    expect(loaded.state.game.pop).toBe(4);
  });

  it("离线收益最多结算 8 小时", () => {
    const dir = makeTempDir();
    const file = path.join(dir, "save.json");
    const state = createInitialState(T0);
    refreshRates(state, T0);
    assignWorker(state, "forager", 2, T0);
    state.game.focus = 100;
    saveGame(state, file, T0);
    const loaded = loadGame(file, T0 + 24 * 3600 * 1000);
    expect(loaded.offlineSeconds).toBe(8 * 3600);
    expect(loaded.message).toContain("离线 8小时");
    expect(loaded.state.game.focus).toBe(0);
  });

  it("离线不足 5 秒不产生离线日志", () => {
    const dir = makeTempDir();
    const file = path.join(dir, "save.json");
    const state = createInitialState(T0);
    refreshRates(state, T0);
    saveGame(state, file, T0);
    const loaded = loadGame(file, T0 + 3000);
    expect(loaded.offlineSeconds).toBe(3);
    expect(loaded.message).toBe("");
    expect(loaded.state.game.logs.some((entry) => entry.text.includes("离线"))).toBe(false);
  });
});
