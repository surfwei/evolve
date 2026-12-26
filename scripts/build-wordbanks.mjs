#!/usr/bin/env node
/**
 * 从 ECDICT 的 ecdict.csv 生成内置词库 data/wordbanks.json。
 *
 * 用法：
 *   node scripts/build-wordbanks.mjs [ecdict.csv 路径]
 *
 * ECDICT 项目：https://github.com/skywind3000/ECDICT （MIT License）
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_CSV = "/tmp/ecdict.csv";
const OUTPUT_FILE = path.join(ROOT, "data", "wordbanks.json");

/** 词库定义：按学习阶段从易到难排列。 */
const BANK_DEFS = [
  { id: "zk", tag: "zk", name: "中考基础", description: "初中阶段核心词汇" },
  { id: "gk", tag: "gk", name: "高考必备", description: "高中阶段必备词汇" },
  { id: "cet4", tag: "cet4", name: "四级核心", description: "大学英语四级核心词汇" },
  { id: "cet6", tag: "cet6", name: "六级进阶", description: "大学英语六级进阶词汇" },
  { id: "ky", tag: "ky", name: "考研词汇", description: "考研英语大纲词汇" },
  { id: "ielts", tag: "ielts", name: "雅思词汇", description: "雅思考试常用词汇" },
  { id: "toefl", tag: "toefl", name: "托福词汇", description: "托福考试核心词汇" },
  { id: "gre", tag: "gre", name: "GRE 词汇", description: "GRE 高阶词汇" },
];

/**
 * 解析 CSV 文本，支持带引号字段、转义引号与字段内换行。
 * @param {string} text CSV 原文
 * @returns {string[][]} 行与字段组成的二维数组
 */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/**
 * 把 ECDICT 的多行释义压缩成适合单选题的单行中文释义。
 * @param {string} raw ECDICT translation 字段
 * @returns {string} 清理后的释义，没有可用中文时返回空串
 */
function cleanTranslation(raw) {
  if (!raw) return "";
  // ECDICT 的 translation 字段里既有真实换行，也有字面量 "\n"，统一拆成行。
  const lines = raw
    .replace(/\\r\\n/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  // 去掉 [网络]、[医]、[计] 等专业领域补充行，优先保留通用释义。
  const general = lines.filter((line) => !line.startsWith("["));
  const picked = general.length > 0 ? general : lines;
  let text = picked
    .map((line) => line.replace(/,\s*/g, "，").replace(/;\s*/g, "；").trim())
    .join("；")
    .replace(/[。.；;，,\s]+$/u, "");
  if (!/[\u4e00-\u9fff]/u.test(text)) return "";
  if (text.length > 68) {
    const cut = text.slice(0, 68);
    const lastStop = Math.max(cut.lastIndexOf("；"), cut.lastIndexOf("，"));
    text = `${(lastStop > 20 ? cut.slice(0, lastStop) : cut).replace(/[，；]+$/u, "")}…`;
  }
  return text;
}

/**
 * 规范化音标文本。
 * @param {string} raw ECDICT phonetic 字段
 * @returns {string} 去掉首尾空白与斜杠的音标
 */
function normalizePhonetic(raw) {
  if (!raw) return "";
  return raw
    .trim()
    .replace(/^\/+|\/+$/g, "")
    .replace(/ә/g, "ə")
    .replace(/ɡ/g, "g");
}

/**
 * 判断是否为适合拼写测试的单词。
 * @param {string} word 小写候选词
 * @returns {boolean} 是否保留
 */
function isUsableWord(word) {
  if (!/^[a-z][a-z'-]{1,34}$/u.test(word)) return false;
  if (word.includes("--")) return false;
  return true;
}

/**
 * 主流程：读取 ECDICT，筛选并写出词库 JSON。
 */
function main() {
  const csvPath = process.argv[2] || DEFAULT_CSV;
  if (!fs.existsSync(csvPath)) {
    console.error(`找不到 ECDICT CSV：${csvPath}`);
    console.error("请先从 https://github.com/skywind3000/ECDICT 下载 ecdict.csv 并传入路径。");
    process.exit(1);
  }

  const startedAt = Date.now();
  const rows = parseCsv(fs.readFileSync(csvPath, "utf8"));
  const header = rows[0];
  const col = Object.fromEntries(header.map((name, index) => [name, index]));
  const entries = new Map();
  const bankWords = new Map(BANK_DEFS.map((def) => [def.id, new Map()]));

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const word = (row[col.word] || "").trim().toLowerCase();
    if (!isUsableWord(word)) continue;
    const meaning = cleanTranslation(row[col.translation]);
    if (!meaning) continue;
    const tags = (row[col.tag] || "").split(" ").filter(Boolean);
    if (tags.length === 0) continue;
    const frq = Number(row[col.frq]) || 0;
    const bnc = Number(row[col.bnc]) || 0;
    // frq/bnc 越小越常用；缺失时排在后面。
    const rank = frq > 0 ? frq : bnc > 0 ? bnc + 100000 : Number.MAX_SAFE_INTEGER;
    const phonetic = normalizePhonetic(row[col.phonetic]);

    if (!entries.has(word)) {
      entries.set(word, { phonetic, meaning });
    }
    for (const def of BANK_DEFS) {
      if (!tags.includes(def.tag)) continue;
      const bucket = bankWords.get(def.id);
      const existing = bucket.get(word);
      if (existing === undefined || rank < existing) {
        bucket.set(word, rank);
      }
    }
  }

  const banks = BANK_DEFS.map((def) => {
    const bucket = bankWords.get(def.id);
    const words = [...bucket.entries()]
      .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
      .map(([word]) => word);
    return {
      id: def.id,
      name: def.name,
      description: def.description,
      words,
    };
  }).filter((bank) => bank.words.length > 0);

  const sortedEntries = {};
  for (const word of [...entries.keys()].sort()) {
    sortedEntries[word] = entries.get(word);
  }

  const output = {
    source: "ECDICT (https://github.com/skywind3000/ECDICT) — MIT License",
    generatedAt: new Date().toISOString(),
    entries: sortedEntries,
    banks,
  };

  fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(output));
  const sizeMb = (fs.statSync(OUTPUT_FILE).size / 1024 / 1024).toFixed(2);
  console.log(`词条总数：${Object.keys(sortedEntries).length}`);
  for (const bank of banks) {
    console.log(`  ${bank.id.padEnd(6)} ${bank.name}：${bank.words.length} 词`);
  }
  console.log(
    `已写入 ${path.relative(ROOT, OUTPUT_FILE)}（${sizeMb} MB），用时 ${Date.now() - startedAt} ms`,
  );
}

main();
