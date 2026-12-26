/**
 * 应用根组件：仿 lazygit 的三栏布局（导航 / 主面板 / 详情）+ 顶部 HUD + 底部日志与按键提示。
 * 操作采用 vim 风格：h/j/k/l 切换焦点与移动，Tab 切换焦点，1-5 直达分区。
 */

import { createElement, useEffect, useRef, useState } from "react";
import XE from "xe-utils";
import { useKeyboard, useRenderer, useTerminalDimensions } from "@opentui/react";
import { useInterval, useMemoizedFn } from "ahooks";
import { GAME_RULES, JOBS, BUILDINGS, TECHS, RESOURCES, MASTERED_BOX } from "./engine/content.js";
import { BANKS, getBank } from "./engine/wordbanks.js";
import {
  advance,
  assignWorker,
  buildBuilding,
  researchTech,
  prestige as doPrestige,
  getPrestigeGain,
  getTechStatus,
  getHousing,
} from "./engine/game.js";
import {
  applyAnswer,
  buildQuestion,
  getStudySummary,
  pickNextWord,
  pickPracticeWord,
} from "./engine/study.js";
import { saveGame } from "./engine/save.js";
import { getAdvice } from "./engine/advice.js";
import { formatClock, formatTimeHM } from "./engine/format.js";
import { GLYPH, THEME, KIND_COLOR, KIND_SYMBOL } from "./theme.js";
import { box, text, clampIndex, stepIndex } from "./ui/helpers.js";
import { Panel } from "./ui/Panel.js";
import { Header } from "./ui/Header.js";
import { Footer } from "./ui/Footer.js";
import { NavPanel } from "./ui/NavPanel.js";
import { DashboardMain, DashboardDetail } from "./ui/Dashboard.js";
import { CivilizationMain, CivilizationDetail } from "./ui/Civilization.js";
import { ResearchMain, ResearchDetail } from "./ui/Research.js";
import { StudyMain, StudyDetail } from "./ui/Study.js";
import { HELP_DETAIL_REQUIRED_LINES, buildHelpLines, HelpMain, HelpDetail } from "./ui/Help.js";

/** 分区定义（顺序对应数字键 1-5）。 */
export const TABS = [
  { id: "dash", name: "概览" },
  { id: "city", name: "文明" },
  { id: "tech", name: "科技" },
  { id: "study", name: "背单词" },
  { id: "help", name: "帮助" },
];

/** 答题反馈自动进入下一题的延迟（毫秒）。 */
export const FEEDBACK_AUTO_MS = 1800;

/** 提示气泡停留时长（毫秒）。 */
export const TOAST_MS = 2600;

/** 自动保存间隔（毫秒）。 */
export const AUTOSAVE_MS = 15000;

/**
 * 判断是否按下了指定 Ctrl 组合键。
 * @param {object} key Ink 按键对象
 * @param {string} input 输入文本
 * @param {string} letter 小写字母
 * @returns {boolean} 是否匹配
 */
function isCtrl(key, input, letter) {
  return Boolean(key.ctrl && typeof input === "string" && input.toLowerCase() === letter);
}

/**
 * 应用根组件。
 * @param {object} props 组件属性
 * @param {{current: object}} props.holder 持有可变游戏状态的容器
 * @param {string} props.savePath 存档路径
 * @param {string} [props.initialMessage] 启动提示信息
 * @param {string} [props.initialError] 启动错误信息
 * @param {string} [props.initialTab] 启动时显示的分区 id
 * @returns {React.ReactElement} 根元素
 */
export function App({
  holder,
  savePath,
  initialMessage = "",
  initialError = "",
  initialTab = "dash",
}) {
  const state = holder.current;
  const renderer = useRenderer();
  const exit = useMemoizedFn(() => renderer.destroy());
  const windowSize = useTerminalDimensions();
  const columns = XE.max([60, windowSize.width || 100]);
  const rows = XE.max([16, windowSize.height || 30]);
  const showDetail = columns >= 100;
  const navWidth = columns >= 140 ? 32 : columns >= 120 ? 28 : columns >= 100 ? 26 : 20;
  const detailWidth = columns >= 130 ? 40 : columns >= 110 ? 36 : 32;
  const panelHeight = XE.max([10, rows - 4]);
  const mainWidth = columns - navWidth - (showDetail ? detailWidth : 0);
  const mainInnerWidth = XE.max([20, mainWidth - 2]);
  const mainInnerHeight = XE.max([4, panelHeight - 3]);
  const navInnerWidth = XE.max([8, navWidth - 2]);
  const navInnerHeight = XE.max([4, panelHeight - 3]);
  const detailInnerWidth = XE.max([10, detailWidth - 2]);
  const detailInnerHeight = XE.max([4, panelHeight - 3]);
  const pageStep = XE.max([1, XE.floor(mainInnerHeight / 2)]);

  const [, setFrame] = useState(0);
  const refresh = useMemoizedFn(() => setFrame((value) => value + 1));
  const [tab, setTab] = useState(() =>
    TABS.some((item) => item.id === initialTab) ? initialTab : "dash",
  );
  const [focus, setFocus] = useState("main");
  const [resourceIndex, setResourceIndex] = useState(0);
  const [cityIndex, setCityIndex] = useState(0);
  const [techIndex, setTechIndex] = useState(0);
  const [helpScroll, setHelpScroll] = useState(0);
  const [studyView, setStudyView] = useState("quiz");
  const [bankIndex, setBankIndex] = useState(() =>
    XE.max([0, BANKS.findIndex((bank) => bank.id === state.vocab.activeBank)]),
  );
  const [question, setQuestion] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [choiceIndex, setChoiceIndex] = useState(0);
  const [inputText, setInputText] = useState("");
  const [confirm, setConfirm] = useState(null);
  const [retryCount, setRetryCount] = useState(0);
  const [toast, setToast] = useState(() => {
    if (initialError) return { text: initialError, kind: "danger", at: Date.now() };
    if (initialMessage) return { text: initialMessage, kind: "info", at: Date.now() };
    return null;
  });
  const retryRef = useRef([]);

  const now = Date.now();
  const summary = getStudySummary(state, now);
  const advice = getAdvice(state, summary);
  const helpHasDetailKeys = showDetail && detailInnerHeight >= HELP_DETAIL_REQUIRED_LINES;
  const helpLines = buildHelpLines(savePath, mainInnerWidth, {
    includeKeys: !showDetail || !helpHasDetailKeys,
  });
  const helpMaxScroll = XE.max([0, helpLines.length - mainInnerHeight]);
  const safeHelpScroll = XE.min([helpScroll, helpMaxScroll]);
  const safeResourceIndex = clampIndex(resourceIndex, RESOURCES.length);
  const cityCount = JOBS.length + BUILDINGS.length;
  const safeCityIndex = clampIndex(cityIndex, cityCount);
  const techCount = TECHS.length + 1;
  const safeTechIndex = clampIndex(techIndex, techCount);
  const citySelectable = [...JOBS, ...BUILDINGS][safeCityIndex];

  // 左侧导航徽标：只放可操作或需要关注的状态，常态保持安静。
  const idle = XE.max([
    0,
    state.game.pop - Object.values(state.game.workers).reduce((a, b) => a + b, 0),
  ]);
  const readyTech = TECHS.filter((tech) => getTechStatus(state, tech.id).canResearch).length;
  const researched = TECHS.filter((tech) => state.game.techs[tech.id]).length;
  const navSections = [
    { id: "dash", key: 1, name: "概览" },
    {
      id: "city",
      key: 2,
      name: "文明",
      badge: idle > 0 ? `空闲 ${idle}` : `${state.game.pop}/${getHousing(state)}`,
      alert: idle > 0,
    },
    {
      id: "tech",
      key: 3,
      name: "科技",
      badge: readyTech > 0 ? `可研 ${readyTech}` : `${researched}/${TECHS.length}`,
      alert: readyTech > 0,
    },
    {
      id: "study",
      key: 4,
      name: "背单词",
      badge:
        summary.active.due > 0
          ? `待复 ${summary.active.due}`
          : `新词 ${summary.active.newRemaining}`,
      alert: summary.active.due > 0,
    },
    { id: "help", key: 5, name: "帮助" },
  ];

  let mainTitle = "概览 · 资源";
  if (tab === "city") mainTitle = "文明 · 职业与建筑";
  else if (tab === "tech") mainTitle = "科技 · 研究与跃迁";
  else if (tab === "study") {
    mainTitle =
      studyView === "banks"
        ? "背单词 · 选择词库"
        : `背单词 · ${getBank(state.vocab.activeBank).name}`;
  } else if (tab === "help") {
    mainTitle =
      helpLines.length > mainInnerHeight
        ? `帮助 · ${XE.min([helpLines.length, safeHelpScroll + 1])}-${XE.min([helpLines.length, safeHelpScroll + mainInnerHeight])}/${helpLines.length}`
        : "帮助 · 操作说明";
  }

  let detailTitle = "详情";
  if (tab === "dash") detailTitle = `资源 · ${RESOURCES[safeResourceIndex].name}`;
  else if (tab === "city") detailTitle = `详情 · ${citySelectable.name}`;
  else if (tab === "tech") detailTitle = `详情 · ${TECHS[safeTechIndex]?.name ?? "文明跃迁"}`;
  else if (tab === "study") detailTitle = "学习统计";
  else if (tab === "help") detailTitle = "键位速查";

  /**
   * 显示一条短暂提示。
   * @param {string} msg 提示内容
   * @param {"info"|"success"|"warning"|"danger"} [kind] 提示级别
   */
  const showToast = useMemoizedFn((msg, kind = "info") => {
    setToast({ text: msg, kind, at: Date.now() });
  });

  /**
   * 用给定单词与题型生成一道题。
   * @param {string} word 单词
   * @param {string} bankId 词库 id
   * @param {string} mode 题型
   * @param {"new"|"due"|"practice"} type 题目来源
   * @returns {object|null} 题目对象
   */
  const makeQuestion = useMemoizedFn((word, bankId, mode, type) => {
    const built = buildQuestion(word, bankId, mode, Math.random);
    if (!built) return null;
    return { ...built, type, bankId };
  });

  /**
   * 加载下一题：优先错题重现队列，其次到期复习，再其次新词；没有可学内容时置空。
   */
  const loadQuestion = useMemoizedFn(() => {
    const curr = holder.current;
    const queue = retryRef.current;
    for (const item of queue) item.skip -= 1;
    const readyIndex = queue.findIndex((item) => item.skip <= 0);
    if (readyIndex >= 0) {
      const [item] = queue.splice(readyIndex, 1);
      setRetryCount(queue.length);
      const retried = makeQuestion(item.word, item.bankId, curr.vocab.mode, "due");
      if (retried) {
        setQuestion(retried);
        setFeedback(null);
        setChoiceIndex(0);
        setInputText("");
        return;
      }
    }
    const bankId = curr.vocab.activeBank;
    const picked = pickNextWord(curr, bankId, Date.now());
    if (picked.type === "none") {
      setQuestion(null);
      setFeedback(null);
      setChoiceIndex(0);
      setInputText("");
      return;
    }
    const built = makeQuestion(picked.word, bankId, curr.vocab.mode, picked.type);
    setQuestion(built);
    setFeedback(null);
    setChoiceIndex(0);
    setInputText("");
  });

  /**
   * 提交当前题目的答案并结算。
   * @param {boolean} correct 是否答对
   * @param {string} yourAnswer 用户作答文本（用于反馈展示）
   */
  const submitAnswer = useMemoizedFn((correct, yourAnswer) => {
    if (!question || feedback) return;
    const curr = holder.current;
    const nowTs = Date.now();
    const result = applyAnswer(curr, {
      word: question.word,
      correct,
      type: question.type,
      now: nowTs,
    });
    setFeedback({ correct, result, question, yourAnswer });
    if (!correct && question.type !== "practice") {
      retryRef.current.push({ word: question.word, bankId: question.bankId, skip: 3 });
      setRetryCount(retryRef.current.length);
    }
    if (result.correct && result.mastered && result.box === MASTERED_BOX) {
      showToast(`已掌握「${question.word}」！全局产出 +1%`, "success");
    }
    setInputText("");
    refresh();
  });

  /**
   * 切换题型：看词选义 <-> 看义拼词；若当前正在作答则重建当前题。
   */
  const toggleMode = useMemoizedFn(() => {
    const curr = holder.current;
    const nextMode = curr.vocab.mode === "choice" ? "spell" : "choice";
    curr.vocab.mode = nextMode;
    if (question && !feedback) {
      const rebuilt = makeQuestion(question.word, question.bankId, nextMode, question.type);
      if (rebuilt) setQuestion(rebuilt);
      setChoiceIndex(0);
      setInputText("");
    }
    showToast(nextMode === "choice" ? "题型：看词选义" : "题型：看义拼词", "info");
    refresh();
  });

  /**
   * 打开词库选择视图。
   */
  const openBanks = useMemoizedFn(() => {
    const idx = XE.max([0, BANKS.findIndex((bank) => bank.id === holder.current.vocab.activeBank)]);
    setBankIndex(idx);
    setStudyView("banks");
  });

  /**
   * 选择词库并清空错题重现队列，开始新词库的学习。
   * @param {string} bankId 词库 id
   */
  const selectBank = useMemoizedFn((bankId) => {
    const curr = holder.current;
    curr.vocab.activeBank = getBank(bankId).id;
    retryRef.current = [];
    setRetryCount(0);
    setStudyView("quiz");
    setQuestion(null);
    setFeedback(null);
    setInputText("");
    setChoiceIndex(0);
    loadQuestion();
    refresh();
  });

  /**
   * 随机抽查练习：从已接触过的词中抽一个，不改动 SRS 进度。
   */
  const startPractice = useMemoizedFn(() => {
    const curr = holder.current;
    const bankId = curr.vocab.activeBank;
    const word = pickPracticeWord(curr, bankId, Math.random);
    if (!word) {
      showToast("这个词库还没有已接触的单词，先学几个新词吧", "warning");
      return;
    }
    const built = makeQuestion(word, bankId, curr.vocab.mode, "practice");
    if (!built) return;
    setQuestion(built);
    setFeedback(null);
    setChoiceIndex(0);
    setInputText("");
  });

  /**
   * 保存当前状态并提示。
   */
  const saveNow = useMemoizedFn(() => {
    try {
      saveGame(holder.current, savePath, Date.now());
      showToast("存档已保存", "success");
      refresh();
    } catch (err) {
      showToast(`保存失败：${err.message}`, "danger");
    }
  });

  /**
   * 保存并退出应用。
   */
  const quitApp = useMemoizedFn(() => {
    try {
      saveGame(holder.current, savePath, Date.now());
    } catch {
      // 退出阶段的保存错误不再打断退出流程。
    }
    exit();
  });

  /**
   * 切换分区；需要时自动加载背单词题目。
   * @param {string} nextTab 目标分区 id
   * @param {boolean} [focusMain] 切换后是否把焦点放到内容面板
   */
  const selectSection = useMemoizedFn((nextTab, focusMain = false) => {
    setConfirm(null);
    setTab(nextTab);
    if (focusMain) setFocus("main");
    if (nextTab === "study" && studyView === "quiz" && !question && !feedback) {
      loadQuestion();
    }
  });

  /**
   * 在左侧导航中移动分区选择。
   * @param {number} delta 移动方向（+1 向下，-1 向上）
   */
  const moveSection = useMemoizedFn((delta) => {
    const currentIndex = XE.max([0, TABS.findIndex((item) => item.id === tab)]);
    const nextIndex = stepIndex(currentIndex, delta, TABS.length, true);
    selectSection(TABS[nextIndex].id, false);
  });

  // 每秒推进游戏时间并刷新界面。
  useInterval(() => {
    const curr = holder.current;
    const nowTs = Date.now();
    const elapsed = XE.max([0, (nowTs - (curr.game.lastTick || nowTs)) / 1000]);
    advance(curr, XE.min([elapsed, GAME_RULES.liveCapSeconds]), nowTs, { log: true });
    if (toast && nowTs - toast.at > TOAST_MS) setToast(null);
    refresh();
  }, 1000);

  // 定时自动保存。
  useInterval(() => {
    try {
      saveGame(holder.current, savePath, Date.now());
    } catch (err) {
      showToast(`自动保存失败：${err.message}`, "danger");
    }
  }, AUTOSAVE_MS);

  // 答题反馈显示片刻后自动进入下一题（仅在背单词页且焦点在内容面板时生效）。
  useEffect(() => {
    if (!feedback || tab !== "study" || studyView !== "quiz" || focus !== "main") {
      return undefined;
    }
    const timer = setTimeout(() => {
      loadQuestion();
    }, FEEDBACK_AUTO_MS);
    return () => clearTimeout(timer);
  }, [feedback, tab, studyView, focus, loadQuestion]);

  /**
   * 全局键盘处理入口：把 OpenTUI 的 KeyEvent 归一化为原 Ink 风格（input + key 布尔字段）。
   * Ctrl/Meta 组合键的输入取 key.name（例如 Ctrl+B -> "b"），其余取 key.sequence。
   */
  useKeyboard((event) => {
    const ctrl = Boolean(event.ctrl);
    const meta = Boolean(event.meta);
    const input = ctrl || meta ? event.name : event.sequence;
    const key = {
      ctrl,
      meta,
      shift: Boolean(event.shift),
      tab: event.name === "tab",
      return: event.name === "return" || event.name === "enter",
      escape: event.name === "escape",
      backspace: event.name === "backspace",
      delete: event.name === "delete",
      upArrow: event.name === "up",
      downArrow: event.name === "down",
      leftArrow: event.name === "left",
      rightArrow: event.name === "right",
    };
    const curr = holder.current;
    const nowTs = Date.now();
    const typing = Boolean(
      tab === "study" &&
      focus === "main" &&
      studyView === "quiz" &&
      question &&
      !feedback &&
      question.mode === "spell",
    );

    // 1. Ctrl+C 在任何状态（包括跃迁确认与拼写输入）都保存并退出。
    if (isCtrl(key, input, "c")) {
      quitApp();
      return;
    }

    // 2. 跃迁二次确认，屏蔽除 y/n/Esc/Ctrl+C 之外的操作。
    if (confirm === "prestige") {
      if (input === "y" || input === "Y") {
        const result = doPrestige(curr, nowTs);
        setConfirm(null);
        if (result.ok) {
          setTechIndex(0);
          setCityIndex(0);
          setResourceIndex(0);
          setHelpScroll(0);
          showToast(`文明跃迁完成，获得 ${result.gain} 星尘`, "success");
        } else {
          showToast(result.reason, "warning");
        }
        refresh();
      } else if (input === "n" || input === "N" || key.escape) {
        setConfirm(null);
      }
      return;
    }

    // 3. 全局分区直达（1-5）与焦点切换（Tab / Shift+Tab）；拼写输入时数字键不切分区。
    if (!typing && !key.ctrl && !key.meta && input && /^[1-5]$/.test(input)) {
      const target = TABS[Number(input) - 1];
      if (target) {
        selectSection(target.id, true);
        return;
      }
    }
    if (key.tab) {
      setFocus((value) => (value === "nav" ? "main" : "nav"));
      return;
    }

    // 4. 背单词相关的 Ctrl 组合键在拼写输入时也可用。
    if (tab === "study" && focus === "main") {
      if (isCtrl(key, input, "t")) {
        toggleMode();
        return;
      }
      if (isCtrl(key, input, "b")) {
        openBanks();
        return;
      }
    }

    // 5. 拼写输入：字母全部进入输入框，不触发单键快捷键。
    if (typing) {
      if (key.backspace || key.delete) {
        setInputText((value) => value.slice(0, -1));
        return;
      }
      if (key.return) {
        const answer = inputText.trim().toLowerCase();
        if (!answer) {
          showToast("请先输入单词再提交", "warning");
          return;
        }
        submitAnswer(answer === question.word, inputText.trim());
        return;
      }
      if (key.escape) {
        if (inputText.length > 0) setInputText("");
        else setFocus("nav");
        return;
      }
      if (!key.ctrl && !key.meta && !key.tab && input) {
        const cleaned = input.toLowerCase().replace(/[^a-z'-]/g, "");
        if (cleaned) {
          setInputText((value) => `${value}${cleaned}`.slice(0, 40));
        }
      }
      return;
    }

    // 6. 非输入状态的通用键。
    if (input === "s" || input === "S") {
      saveNow();
      return;
    }
    if (input === "q" || input === "Q") {
      quitApp();
      return;
    }
    if (input === "?") {
      if (tab === "help") {
        setFocus("main");
      } else {
        setHelpScroll(0);
        selectSection("help", true);
      }
      return;
    }

    // 7. 左侧导航焦点：j/k 选分区，l/Enter 进入内容，g/G 首尾。
    if (focus === "nav") {
      if (key.downArrow || input === "j") {
        moveSection(1);
        return;
      }
      if (key.upArrow || input === "k") {
        moveSection(-1);
        return;
      }
      if (input === "g") {
        selectSection(TABS[0].id, false);
        return;
      }
      if (input === "G") {
        selectSection(TABS[TABS.length - 1].id, false);
        return;
      }
      if (input === "l" || key.rightArrow || key.return) {
        if (tab === "study" && studyView === "quiz" && !question && !feedback) {
          loadQuestion();
        }
        setFocus("main");
      }
      return;
    }

    // 8. 内容面板：h / ← 回到导航。
    if (input === "h" || key.leftArrow) {
      setFocus("nav");
      return;
    }

    // 9. 概览：选择资源。
    if (tab === "dash") {
      if (key.downArrow || input === "j") {
        setResourceIndex((value) => stepIndex(value, 1, RESOURCES.length));
      } else if (key.upArrow || input === "k") {
        setResourceIndex((value) => stepIndex(value, -1, RESOURCES.length));
      } else if (input === "g") {
        setResourceIndex(0);
      } else if (input === "G") {
        setResourceIndex(RESOURCES.length - 1);
      } else if (isCtrl(key, input, "d")) {
        setResourceIndex((value) => stepIndex(value, pageStep, RESOURCES.length));
      } else if (isCtrl(key, input, "u")) {
        setResourceIndex((value) => stepIndex(value, -pageStep, RESOURCES.length));
      }
      return;
    }

    // 10. 文明：分配人口 / 建造建筑 / 撤回工人。
    if (tab === "city") {
      if (key.downArrow || input === "j") {
        setCityIndex((value) => stepIndex(value, 1, cityCount));
        return;
      }
      if (key.upArrow || input === "k") {
        setCityIndex((value) => stepIndex(value, -1, cityCount));
        return;
      }
      if (input === "g") {
        setCityIndex(0);
        return;
      }
      if (input === "G") {
        setCityIndex(cityCount - 1);
        return;
      }
      if (isCtrl(key, input, "d")) {
        setCityIndex((value) => stepIndex(value, pageStep, cityCount));
        return;
      }
      if (isCtrl(key, input, "u")) {
        setCityIndex((value) => stepIndex(value, -pageStep, cityCount));
        return;
      }
      const idx = clampIndex(cityIndex, cityCount);
      const add = key.return || input === " " || input === "+" || input === "=";
      const sub = input === "-" || input === "_";
      if (idx < JOBS.length) {
        const job = JOBS[idx];
        if (add) {
          const result = assignWorker(curr, job.id, 1, nowTs);
          if (!result.ok) showToast(result.reason, "warning");
          refresh();
        } else if (sub) {
          const result = assignWorker(curr, job.id, -1, nowTs);
          if (!result.ok) showToast(result.reason, "warning");
          refresh();
        }
      } else if (add) {
        const building = BUILDINGS[idx - JOBS.length];
        const result = buildBuilding(curr, building.id, nowTs);
        if (result.ok) showToast(`建造了「${building.name}」`, "success");
        else showToast(result.reason, "warning");
        refresh();
      }
      return;
    }

    // 11. 科技：研究科技 / 触发文明跃迁确认。
    if (tab === "tech") {
      if (key.downArrow || input === "j") {
        setTechIndex((value) => stepIndex(value, 1, techCount));
        return;
      }
      if (key.upArrow || input === "k") {
        setTechIndex((value) => stepIndex(value, -1, techCount));
        return;
      }
      if (input === "g") {
        setTechIndex(0);
        return;
      }
      if (input === "G") {
        setTechIndex(techCount - 1);
        return;
      }
      if (isCtrl(key, input, "d")) {
        setTechIndex((value) => stepIndex(value, pageStep, techCount));
        return;
      }
      if (isCtrl(key, input, "u")) {
        setTechIndex((value) => stepIndex(value, -pageStep, techCount));
        return;
      }
      const idx = clampIndex(techIndex, techCount);
      const activate = key.return || input === " " || input === "+" || input === "=";
      if (!activate) return;
      if (idx >= TECHS.length) {
        if (getPrestigeGain(curr) > 0) setConfirm("prestige");
        else showToast("需要先研究「星舰」", "warning");
        return;
      }
      const tech = TECHS[idx];
      const result = researchTech(curr, tech.id, nowTs);
      if (result.ok) showToast(`研究完成「${tech.name}」`, "success");
      else showToast(result.reason, "warning");
      refresh();
      return;
    }

    // 12. 帮助：滚动说明文本。
    if (tab === "help") {
      if (key.downArrow || input === "j") {
        setHelpScroll((value) => XE.max([0, XE.min([helpMaxScroll, value + 1])]));
        return;
      }
      if (key.upArrow || input === "k") {
        setHelpScroll((value) => XE.max([0, XE.min([helpMaxScroll, value - 1])]));
        return;
      }
      if (input === "g") {
        setHelpScroll(0);
        return;
      }
      if (input === "G") {
        setHelpScroll(helpMaxScroll);
        return;
      }
      if (isCtrl(key, input, "d")) {
        setHelpScroll((value) => XE.max([0, XE.min([helpMaxScroll, value + pageStep])]));
        return;
      }
      if (isCtrl(key, input, "u")) {
        setHelpScroll((value) => XE.max([0, XE.min([helpMaxScroll, value - pageStep])]));
      }
      return;
    }

    // 13. 背单词（非拼写输入状态）。
    if (studyView === "banks") {
      if (key.downArrow || input === "j") {
        setBankIndex((value) => stepIndex(value, 1, BANKS.length));
        return;
      }
      if (key.upArrow || input === "k") {
        setBankIndex((value) => stepIndex(value, -1, BANKS.length));
        return;
      }
      if (input === "g") {
        setBankIndex(0);
        return;
      }
      if (input === "G") {
        setBankIndex(BANKS.length - 1);
        return;
      }
      if (key.return) {
        const bank = BANKS[clampIndex(bankIndex, BANKS.length)];
        if (bank) selectBank(bank.id);
        return;
      }
      if (key.escape || input === "b" || input === "B") {
        setStudyView("quiz");
        if (!question && !feedback) loadQuestion();
      }
      return;
    }

    if (feedback) {
      if (input === "m" || input === "M") {
        toggleMode();
        return;
      }
      if (input === "b" || input === "B") {
        openBanks();
        return;
      }
      if (key.return || input === " ") loadQuestion();
      return;
    }

    if (!question) {
      if (input === "f" || input === "F") {
        startPractice();
        return;
      }
      if (input === "b" || input === "B") {
        openBanks();
        return;
      }
      if (input === "m" || input === "M") toggleMode();
      return;
    }

    // 选择题进行中：A-D 作答优先，b 不再抢作词库快捷键（词库用 Ctrl+B）。
    if (input === "m" || input === "M") {
      toggleMode();
      return;
    }
    if (question.mode === "choice") {
      const options = question.options || [];
      if (options.length === 0) return;
      if (key.downArrow || input === "j") {
        setChoiceIndex((value) => stepIndex(value, 1, options.length, true));
        return;
      }
      if (key.upArrow || input === "k") {
        setChoiceIndex((value) => stepIndex(value, -1, options.length, true));
        return;
      }
      if (!key.ctrl && !key.meta && input && input.length === 1) {
        const letterIndex = "abcd".indexOf(input.toLowerCase());
        if (letterIndex >= 0 && letterIndex < options.length) {
          setChoiceIndex(letterIndex);
          submitAnswer(
            letterIndex === question.answerIndex,
            `${String.fromCharCode(65 + letterIndex)}. ${options[letterIndex]}`,
          );
          return;
        }
      }
      if (key.return) {
        const idx = clampIndex(choiceIndex, options.length);
        submitAnswer(
          idx === question.answerIndex,
          `${String.fromCharCode(65 + idx)}. ${options[idx]}`,
        );
      }
    }
  });

  /**
   * 计算当前上下文的按键提示。
   * @param {boolean} compact 是否为窄终端压缩写法
   * @returns {string} 提示文本
   */
  const buildHints = (compact) => {
    if (confirm === "prestige") return "y 确认跃迁 · n / Esc 取消";
    if (focus === "nav") {
      return compact
        ? "j/k 分区 · l/Enter 进入 · 1-5 直达 · s 保存 · q 退出"
        : "j/k 选分区 · l/Enter 进入 · 1-5 直达 · Tab 切焦点 · s 保存 · q 退出";
    }
    if (tab === "dash") {
      return compact
        ? "j/k 选择 · g/G 首尾 · h 导航 · ? 帮助 · s 保存 · q 退出"
        : "j/k 选资源 · g/G 首尾 · h 导航 · Tab 焦点 · ? 帮助 · s 保存 · q 退出";
    }
    if (tab === "city") {
      return compact
        ? "j/k 选择 · Enter/+ 分配或建造 · - 撤回 · h 导航 · ? 帮助"
        : "j/k 选择 · Enter/+ 分配或建造 · - 撤回 · g/G 首尾 · h 导航 · ? 帮助";
    }
    if (tab === "tech") {
      return compact
        ? "j/k 选择 · Enter 研究/跃迁 · g/G 首尾 · h 导航 · ? 帮助"
        : "j/k 选择 · Enter 研究/跃迁 · g/G 首尾 · h 导航 · Tab 焦点 · ? 帮助";
    }
    if (tab === "help") {
      return "j/k 滚动 · g/G 首尾 · Ctrl+d/u 翻页 · h 导航 · Tab 焦点";
    }
    if (studyView === "banks") {
      return "j/k 选词库 · Enter 确定 · Esc 返回 · h 导航 · Tab 焦点";
    }
    if (feedback) {
      return "Enter 继续 · m 题型 · b 词库 · h 导航 · Tab 焦点";
    }
    if (!question) {
      return "f 抽查 · b 词库 · m 题型 · h 导航 · Tab 焦点 · ? 帮助";
    }
    if (question.mode === "spell") {
      return compact
        ? "字母输入 · Enter 提交 · Esc 清空/返回 · Ctrl+T/B 题型/词库"
        : "字母输入 · Enter 提交 · Esc 清空/返回 · Ctrl+T 题型 · Ctrl+B 词库 · Tab 焦点";
    }
    return compact
      ? "j/k 选项 · Enter/A-D 作答 · m 题型 · Ctrl+B 词库 · h 导航"
      : "j/k 选项 · Enter/A-D 作答 · m 题型 · Ctrl+B 词库 · h 导航 · Tab 焦点";
  };
  const hints = buildHints(columns < 72);

  let mainContent;
  if (tab === "dash") {
    mainContent = DashboardMain({
      state,
      now,
      width: mainInnerWidth,
      height: mainInnerHeight,
      index: safeResourceIndex,
      focused: focus === "main",
      summary,
      advice,
      showDetail,
    });
  } else if (tab === "city") {
    mainContent = CivilizationMain({
      state,
      now,
      width: mainInnerWidth,
      height: mainInnerHeight,
      index: safeCityIndex,
      focused: focus === "main",
      showDetail,
    });
  } else if (tab === "tech") {
    mainContent = ResearchMain({
      state,
      width: mainInnerWidth,
      height: mainInnerHeight,
      index: safeTechIndex,
      focused: focus === "main",
      confirm,
      showDetail,
    });
  } else if (tab === "study") {
    mainContent = StudyMain({
      state,
      now,
      width: mainInnerWidth,
      height: mainInnerHeight,
      view: studyView,
      question,
      feedback,
      inputText,
      choiceIndex,
      bankIndex,
      summary,
      retryCount,
      focused: focus === "main",
      showDetail,
    });
  } else {
    mainContent = HelpMain({
      lines: helpLines,
      height: mainInnerHeight,
      scroll: safeHelpScroll,
    });
  }

  let detailContent = null;
  if (showDetail) {
    if (tab === "dash") {
      detailContent = DashboardDetail({
        state,
        now,
        width: detailInnerWidth,
        height: detailInnerHeight,
        index: safeResourceIndex,
      });
    } else if (tab === "city") {
      detailContent = CivilizationDetail({
        state,
        now,
        width: detailInnerWidth,
        height: detailInnerHeight,
        index: safeCityIndex,
      });
    } else if (tab === "tech") {
      detailContent = ResearchDetail({
        state,
        width: detailInnerWidth,
        height: detailInnerHeight,
        index: safeTechIndex,
        confirm,
      });
    } else if (tab === "study") {
      detailContent = StudyDetail({
        state,
        now,
        width: detailInnerWidth,
        height: detailInnerHeight,
        summary,
      });
    } else {
      detailContent = HelpDetail({ width: detailInnerWidth, height: detailInnerHeight });
    }
  }

  let statusNode;
  if (toast) {
    statusNode = box(
      { paddingX: 1, height: 1, width: columns, overflow: "hidden" },
      text(
        { color: KIND_COLOR[toast.kind] || THEME.primary, wrap: "truncate-end" },
        `${KIND_SYMBOL[toast.kind] || GLYPH.info} ${toast.text}`,
      ),
    );
  } else if (tab === "dash" && showDetail) {
    // 概览详情面板已经展示最近日志，这里改为显示保存状态，避免重复。
    statusNode = box(
      { paddingX: 1, height: 1, width: columns, overflow: "hidden" },
      text(
        { color: THEME.dim, wrap: "truncate-end" },
        `上次保存 ${formatClock(state.savedAt)} · 按 s 手动保存`,
      ),
    );
  } else {
    const lastLog = state.game.logs.at(-1);
    statusNode = box(
      { paddingX: 1, height: 1, width: columns, overflow: "hidden" },
      text(
        { wrap: "truncate-end" },
        text({ color: THEME.dim }, "日志 "),
        lastLog
          ? text(
              { color: KIND_COLOR[lastLog.kind] || THEME.muted, bold: lastLog.kind !== "info" },
              `${KIND_SYMBOL[lastLog.kind] || GLYPH.info} `,
            )
          : null,
        text({ color: THEME.dim }, lastLog ? `${formatTimeHM(lastLog.t)} ` : ""),
        text(
          { color: KIND_COLOR[lastLog?.kind] || THEME.muted },
          lastLog ? lastLog.text : "暂无日志",
        ),
      ),
    );
  }

  return box(
    { flexDirection: "column" },
    createElement(Header, { state, now, focus, columns }),
    box(
      { flexDirection: "row", height: panelHeight },
      createElement(
        Panel,
        {
          title: "导航",
          focused: focus === "nav",
          width: navWidth,
          flexShrink: 0,
          height: panelHeight,
        },
        NavPanel({
          sections: navSections,
          activeId: tab,
          focused: focus === "nav",
          width: navInnerWidth,
          height: navInnerHeight,
        }),
      ),
      createElement(
        Panel,
        {
          title: mainTitle,
          focused: focus === "main",
          flexGrow: 1,
          flexShrink: 1,
          flexBasis: 0,
          height: panelHeight,
        },
        mainContent,
      ),
      showDetail
        ? createElement(
            Panel,
            {
              title: detailTitle,
              focused: false,
              alert: Boolean(confirm),
              width: detailWidth,
              flexShrink: 0,
              height: panelHeight,
            },
            detailContent,
          )
        : null,
    ),
    statusNode,
    createElement(Footer, { hints, width: columns }),
  );
}
