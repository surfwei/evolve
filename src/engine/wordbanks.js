/**
 * 内置词库的加载与查询封装。
 * 词库数据由 scripts/build-wordbanks.mjs 从 ECDICT 生成。
 */

import raw from "../../data/wordbanks.json" with { type: "json" };

/** 词库原始数据：entries 为词条字典，banks 为各考试词表。 */
export const WORD_DATA = raw;

/** 所有可用词库的元数据与词表。 */
export const BANKS = raw.banks;

/** 词库 id 到词库对象的映射。 */
export const BANK_BY_ID = new Map(BANKS.map((bank) => [bank.id, bank]));

/** 默认词库 id（四级核心）。 */
export const DEFAULT_BANK_ID = BANK_BY_ID.has("cet4") ? "cet4" : BANKS[0].id;

/**
 * 按 id 获取词库，不存在时回退到默认词库。
 * @param {string} bankId 词库 id
 * @returns {{id:string,name:string,description:string,words:string[]}} 词库对象
 */
export function getBank(bankId) {
  return BANK_BY_ID.get(bankId) || BANK_BY_ID.get(DEFAULT_BANK_ID) || BANKS[0];
}

/**
 * 获取单词的词条数据。
 * @param {string} word 小写单词
 * @returns {{phonetic:string,meaning:string}|null} 词条，不存在时为 null
 */
export function getEntry(word) {
  return WORD_DATA.entries[word] || null;
}
