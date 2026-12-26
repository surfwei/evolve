/**
 * 游戏静态内容与平衡参数：资源、职业、建筑、科技、时代与学习规则。
 * 这里只放纯数据，所有状态变更逻辑位于 game.js / study.js。
 */

/** 资源定义（数组顺序即界面展示顺序）。 */
export const RESOURCES = [
  { id: "food", name: "食物", desc: "维持人口生存并推动人口增长" },
  { id: "wood", name: "木材", desc: "基础建造材料" },
  { id: "stone", name: "石料", desc: "基础建造材料" },
  { id: "alloy", name: "合金", desc: "高级建造材料，由工匠冶炼" },
  { id: "knowledge", name: "知识", desc: "研究科技的核心资源，背单词答题可直接获得" },
  { id: "stardust", name: "星尘", desc: "文明跃迁后保留的永久货币，每个使全局产出 +5%" },
];

/** 经济与学习联动的核心规则常数。 */
export const GAME_RULES = {
  /** 初始人口。 */
  startPop: 3,
  /** 无帐篷时的人口上限。 */
  baseHousing: 4,
  /** 每座帐篷增加的人口上限。 */
  housingPerTent: 2,
  /** 每人每秒消耗的食物。 */
  foodPerPop: 0.12,
  /** 人口增长基础速率（每秒）。 */
  growthBase: 0.012,
  /** 每多一人增加的人口增长速率（每秒）。 */
  growthPerPop: 0.003,
  /** 断粮后每隔多少秒流失 1 人口。 */
  starveSeconds: 12,
  /** 专注值上限。 */
  focusMax: 100,
  /** 专注值每秒自然衰减。 */
  focusDecayPerSec: 0.5,
  /** 答对一题获得的基础专注值。 */
  focusGain: 12,
  /** 答错一题扣除的专注值。 */
  focusLoss: 18,
  /** 答错后「分心」状态持续毫秒数。 */
  distractionMs: 8000,
  /** 「分心」状态下的全局产出倍率。 */
  distractionMult: 0.75,
  /** 每个星尘提供的全局产出加成。 */
  stardustBonus: 0.05,
  /** 每个已掌握单词提供的全局产出加成。 */
  masteryBonus: 0.01,
  /** 离线收益最多结算 8 小时。 */
  offlineCapSeconds: 8 * 3600,
  /** 断粮时食物低于该值时停止人口增长。 */
  growthFoodThreshold: 5,
  /** 日志最多保留条数。 */
  logLimit: 40,
  /** 单次实时推进最多结算的秒数（防止休眠唤醒后异常跳变）。 */
  liveCapSeconds: 3600,
};

/** 背单词规则常数。 */
export const STUDY_RULES = {
  /** 每日最多引入的新词数量。 */
  dailyNewLimit: 20,
  /** 不同题型的答题基础知识奖励。 */
  baseReward: { new: 3, due: 5, practice: 2 },
  /** 抽查练习的知识奖励折扣。 */
  practiceRewardRatio: 0.5,
  /** 每层连击提供的知识奖励加成。 */
  comboStep: 0.1,
  /** 连击加成计算上限。 */
  comboCap: 10,
  /** 掌握了「语言」科技后的知识奖励倍率。 */
  languageRewardMult: 1.5,
  /** 掌握了「语言」科技后的专注获取倍率。 */
  languageFocusMult: 1.2,
  /** 每座图书馆提供的答题知识加成。 */
  libraryQuizBonus: 0.2,
  /** 答错后再次出现的延迟（分钟）。 */
  wrongDelayMinutes: 2,
};

/**
 * 间隔重复（Leitner 盒）间隔：索引为答对后所处的盒号，单位分钟。
 * 盒 0 代表刚答错/未掌握；盒 5 起视为「已掌握」。
 */
export const SRS_INTERVAL_MINUTES = [0, 5, 20, 60, 360, 1440, 4320, 10080];

/** 达到「已掌握」所需的最小盒号。 */
export const MASTERED_BOX = 5;

/** 最大盒号。 */
export const MAX_BOX = SRS_INTERVAL_MINUTES.length - 1;

/** 行为型职业定义。 */
export const JOBS = [
  {
    id: "forager",
    name: "采集者",
    desc: "采集食物，是文明最初的支柱",
    output: { food: 1.0 },
    requiresTech: null,
    requiresBuilding: null,
  },
  {
    id: "lumberjack",
    name: "伐木工",
    desc: "砍伐木材，用于建造与升级",
    output: { wood: 0.6 },
    requiresTech: null,
    requiresBuilding: null,
  },
  {
    id: "quarryman",
    name: "采石工",
    desc: "开采石料，用于科技与建筑",
    output: { stone: 0.5 },
    requiresTech: null,
    requiresBuilding: null,
  },
  {
    id: "scholar",
    name: "学者",
    desc: "整理知识（受图书馆与观星台加成）",
    output: { knowledge: 0.12 },
    requiresTech: null,
    requiresBuilding: null,
  },
  {
    id: "craftsman",
    name: "工匠",
    desc: "冶炼合金（需要先建造工坊）",
    output: { alloy: 0.1 },
    requiresTech: null,
    requiresBuilding: "workshop",
  },
];

/** 可重复建造的建筑定义。 */
export const BUILDINGS = [
  {
    id: "tent",
    name: "帐篷",
    desc: "人口上限 +2",
    cost: { wood: 12 },
    growth: 1.45,
    requiresTech: null,
    max: 0,
    effectText: "每座使人口上限 +2",
  },
  {
    id: "lumberCamp",
    name: "伐木场",
    desc: "木材产出 +25%",
    cost: { wood: 20, stone: 10 },
    growth: 1.4,
    requiresTech: null,
    max: 0,
    effectText: "每座使木材产出 +25%",
  },
  {
    id: "quarry",
    name: "采石场",
    desc: "石料产出 +25%",
    cost: { wood: 25, stone: 5 },
    growth: 1.4,
    requiresTech: null,
    max: 0,
    effectText: "每座使石料产出 +25%",
  },
  {
    id: "farm",
    name: "农田",
    desc: "食物产出 +25%",
    cost: { wood: 25, stone: 5 },
    growth: 1.4,
    requiresTech: "agriculture",
    max: 0,
    effectText: "每座使食物产出 +25%",
  },
  {
    id: "library",
    name: "图书馆",
    desc: "知识产出 +25%；答题知识奖励 +20%",
    cost: { wood: 40, stone: 30 },
    growth: 1.45,
    requiresTech: "writing",
    max: 0,
    effectText: "每座使知识产出 +25%，并使答题知识奖励 +20%",
  },
  {
    id: "workshop",
    name: "工坊",
    desc: "解锁工匠职业；合金产出 +10%",
    cost: { wood: 60, stone: 60 },
    growth: 1.45,
    requiresTech: "metallurgy",
    max: 0,
    effectText: "至少 1 座可安排工匠；每座使合金产出 +10%",
  },
  {
    id: "observatory",
    name: "观星台",
    desc: "知识产出 +15%",
    cost: { stone: 150, alloy: 40 },
    growth: 1.5,
    requiresTech: "astronomy",
    max: 0,
    effectText: "每座使知识产出 +15%",
  },
  {
    id: "launchpad",
    name: "发射台",
    desc: "研究「星舰」的前提（限 1 座）",
    cost: { wood: 200, stone: 300, alloy: 150 },
    growth: 1,
    requiresTech: "astronomy",
    max: 1,
    effectText: "拥有 1 座后才可以研究「星舰」",
  },
];

/** 一次性研究的科技定义（按解锁顺序排列）。 */
export const TECHS = [
  {
    id: "tools",
    name: "石器工具",
    desc: "食物、木材、石料产出 +25%",
    cost: { stone: 20, knowledge: 10 },
    requires: {},
    effectText: "采集类职业产出 +25%",
  },
  {
    id: "language",
    name: "语言",
    desc: "答题知识奖励 +50%，答题专注获取 +20%",
    cost: { knowledge: 40 },
    requires: { learned: 4 },
    effectText: "答题知识 ×1.5，答对获得专注 ×1.2",
  },
  {
    id: "agriculture",
    name: "农业",
    desc: "解锁农田；食物产出 +10%",
    cost: { wood: 30, knowledge: 50 },
    requires: { learned: 6 },
    effectText: "解锁建筑「农田」，食物产出 +10%",
  },
  {
    id: "writing",
    name: "文字",
    desc: "解锁图书馆；知识产出 +10%",
    cost: { wood: 50, knowledge: 100 },
    requires: { tech: ["language"], learned: 10 },
    effectText: "解锁建筑「图书馆」，知识产出 +10%",
  },
  {
    id: "metallurgy",
    name: "冶金",
    desc: "解锁工坊（可安排工匠）",
    cost: { stone: 80, wood: 60, knowledge: 150 },
    requires: { tech: ["writing"], learned: 14 },
    effectText: "解锁建筑「工坊」，工坊可解锁职业「工匠」",
  },
  {
    id: "astronomy",
    name: "天文学",
    desc: "解锁观星台与发射台",
    cost: { knowledge: 300, alloy: 40 },
    requires: { tech: ["metallurgy"], learned: 20 },
    effectText: "解锁建筑「观星台」「发射台」",
  },
  {
    id: "starship",
    name: "星舰",
    desc: "解锁「文明跃迁」：重置文明进度，换取星尘",
    cost: { knowledge: 800, wood: 300, stone: 300, alloy: 200 },
    requires: { tech: ["astronomy"], building: { launchpad: 1 }, learned: 25, mastered: 3 },
    effectText: "可以执行文明跃迁，按本局知识总量与已掌握词数获得星尘",
  },
];

/** 按科技进度判定的时代（由高到低匹配）。 */
export const ERAS = [
  { id: 0, name: "原初之汤", tip: "从原始汤中苏醒，先分配人口采集资源" },
  { id: 1, name: "部落时代", tip: "研究石器工具或语言，迈出文明第一步" },
  { id: 2, name: "农耕文明", tip: "研究农业，建造农田以养活更多人口" },
  { id: 3, name: "城邦时代", tip: "研究文字，建造图书馆并坚持背单词" },
  { id: 4, name: "工业黎明", tip: "研究冶金，建造工坊并安排工匠冶炼合金" },
  { id: 5, name: "星辰观测", tip: "研究天文学，建造发射台准备星舰" },
  { id: 6, name: "星际文明", tip: "研究星舰后可以执行文明跃迁，获得永久星尘" },
];

/** 职业索引表（按 id 查找）。 */
export const JOB_BY_ID = Object.fromEntries(JOBS.map((job) => [job.id, job]));

/** 建筑索引表（按 id 查找）。 */
export const BUILDING_BY_ID = Object.fromEntries(BUILDINGS.map((item) => [item.id, item]));

/** 科技索引表（按 id 查找）。 */
export const TECH_BY_ID = Object.fromEntries(TECHS.map((item) => [item.id, item]));

/** 资源索引表（按 id 查找）。 */
export const RESOURCE_BY_ID = Object.fromEntries(RESOURCES.map((item) => [item.id, item]));
