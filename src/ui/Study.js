/**
 * 背单词页：主面板为答题卡片/词库选择，详情面板为学习统计、间隔重复与最近学习。
 */

import XE from "xe-utils";
import { BANKS, getBank } from "../engine/wordbanks.js";
import { STUDY_RULES, GAME_RULES } from "../engine/content.js";
import { getStudySummary } from "../engine/study.js";
import { formatAmount, formatDueIn } from "../engine/format.js";
import { GLYPH, THEME } from "../theme.js";
import {
  box,
  bulletLines,
  clampIndex,
  labeledRow,
  POINTER,
  POINTER_BLANK,
  rowPalette,
  text,
  windowRows,
  wrapText,
} from "./helpers.js";

/** 题型来源的展示名称。 */
const TYPE_LABELS = {
  new: "新词",
  due: "复习",
  practice: "抽查练习",
};

/** 选项字母表。 */
const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

/**
 * 计算当日正确率百分比。
 * @param {object} active 当前词库统计
 * @returns {number} 正确率（0-100）
 */
function accuracyOf(active) {
  return active.dailyReviewed > 0
    ? XE.round((active.dailyCorrect / active.dailyReviewed) * 100)
    : 0;
}

/**
 * 生成主面板顶部的一到两行摘要。
 * @param {object} active 当前词库统计
 * @param {object} state 游戏状态
 * @param {number} retryCount 本次会话待重现词数
 * @param {boolean} showDetail 是否有独立详情面板
 * @returns {Array<React.ReactElement>} 摘要行
 */
function renderSummaryLines(active, state, retryCount, showDetail) {
  const game = state.game;
  const lines = [
    text(
      { key: "summary-1", wrap: "truncate-end" },
      text({ color: THEME.muted }, "今日 "),
      text({ color: THEME.success }, `${active.dailyCorrect}/${active.dailyReviewed}`),
      text(
        { color: THEME.muted },
        `${active.dailyReviewed > 0 ? `（${accuracyOf(active)}%）` : ""} · 连击 `,
      ),
      text(
        { color: game.combo > 0 ? THEME.warning : THEME.muted, bold: game.combo > 0 },
        `x${game.combo}`,
      ),
      text({ color: THEME.muted }, " · 专注 "),
      text({ color: THEME.text }, `${XE.floor(game.focus)}%`),
      retryCount > 0 ? text({ color: THEME.warning }, ` · 待重现 ${retryCount}`) : null,
    ),
  ];
  if (!showDetail) {
    lines.push(
      text(
        { key: "summary-2", wrap: "truncate-end" },
        text({ color: THEME.muted }, "本库待复习 "),
        text({ color: active.due > 0 ? THEME.warning : THEME.muted }, String(active.due)),
        text(
          { color: THEME.muted },
          ` · 新词 ${active.newIntroduced}/${STUDY_RULES.dailyNewLimit}`,
        ),
        text({ color: THEME.muted }, ` · 未学 ${active.newCount}`),
      ),
    );
  }
  return lines;
}

/**
 * 渲染词库选择列表。
 * @param {object} props 组件属性
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
function renderBankRows({ width, height, bankIndex, summary, focused }) {
  const safeIndex = clampIndex(bankIndex, BANKS.length);
  const title = text(
    { key: "banks-title", color: THEME.primary, bold: true, wrap: "truncate-end" },
    "选择词库（Enter 确定 · Esc/b 返回）",
  );
  const capacity = XE.max([1, height - 3]);
  const { start, slice } = windowRows(summary.banks, safeIndex, capacity);
  const lines = [title];
  slice.forEach((item, offset) => {
    const idx = start + offset;
    const isSelected = idx === safeIndex;
    const palette = rowPalette(isSelected, focused);
    lines.push(
      box(
        {
          key: `bank-${item.bank.id}`,
          flexDirection: "row",
          width,
          height: 1,
          backgroundColor: palette.bg,
        },
        box(
          { width: 14 },
          text(
            {
              color: palette.fg,
              bold: isSelected,
              backgroundColor: palette.bg,
              wrap: "truncate-end",
            },
            `${isSelected ? POINTER : POINTER_BLANK} ${item.bank.name}`,
          ),
        ),
        box(
          { width: 8, justifyContent: "flex-end" },
          text(
            { color: isSelected ? palette.fg : THEME.muted, backgroundColor: palette.bg },
            `${item.total} 词`,
          ),
        ),
        box(
          { width: XE.max([4, width - 22]) },
          text(
            {
              color: isSelected ? palette.fg : THEME.muted,
              backgroundColor: palette.bg,
              wrap: "truncate-end",
            },
            ` 待复习 ${item.due} · 未学 ${item.newCount}`,
          ),
        ),
      ),
    );
  });
  const selectedStats =
    summary.banks.find((item) => item.bank.id === BANKS[safeIndex].id) || summary.banks[0];
  lines.push(
    text(
      { key: "banks-desc", color: THEME.muted, wrap: "truncate-end" },
      `${GLYPH.bullet} 说明：${selectedStats.bank.description}`,
    ),
  );
  lines.push(
    text(
      { key: "banks-stats", color: THEME.muted, wrap: "truncate-end" },
      `${GLYPH.bullet} 当前：已学 ${selectedStats.learned} · 掌握 ${selectedStats.mastered} · 待复习 ${selectedStats.due}`,
    ),
  );
  return lines.slice(0, height);
}

/**
 * 渲染答题反馈行。
 * @param {object} feedback 反馈数据
 * @param {number} now 当前时间
 * @param {number} width 可用宽度
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
function renderFeedbackLines(feedback, now, width) {
  const { question, result, yourAnswer } = feedback;
  const typeLabel = TYPE_LABELS[question.type] || question.type;
  const lines = [
    text(
      { key: "fb-word", wrap: "truncate-end" },
      text({ bold: true, color: THEME.primary }, question.word),
      question.phonetic ? text({ color: THEME.muted }, `  /${question.phonetic}/`) : null,
    ),
    ...bulletLines("fb-type", `类型：${typeLabel}`, width, THEME.muted, 1),
  ];
  if (result.correct) {
    lines.push(
      text(
        { key: "fb-result", color: THEME.success, bold: true, wrap: "truncate-end" },
        `${GLYPH.check} 回答正确！`,
      ),
    );
    lines.push(
      ...bulletLines(
        "fb-reward",
        `奖励：知识 +${formatAmount(result.reward)}`,
        width,
        THEME.text,
        1,
      ),
    );
    lines.push(
      ...bulletLines(
        "fb-status",
        `状态：专注 ${XE.floor(result.focus)}% · 连击 x${result.combo}`,
        width,
        THEME.muted,
        2,
      ),
    );
    lines.push(
      ...bulletLines(
        "fb-review",
        question.type === "practice"
          ? "复习：抽查练习不改变复习计划"
          : `复习：下次复习 ${formatDueIn(now, result.due)}（盒 ${result.box}${result.mastered ? " · 已掌握" : ""}）`,
        width,
        THEME.muted,
        2,
      ),
    );
  } else {
    lines.push(
      text(
        { key: "fb-result", color: THEME.danger, bold: true, wrap: "truncate-end" },
        `${GLYPH.close} 回答错误`,
      ),
    );
    lines.push(...bulletLines("fb-answer", `正确答案：${question.answer}`, width, THEME.text, 1));
    lines.push(...bulletLines("fb-meaning", `释义：${question.meaning}`, width, THEME.muted, 2));
    if (yourAnswer) {
      lines.push(...bulletLines("fb-yours", `你的答案：${yourAnswer}`, width, THEME.muted, 1));
    }
    lines.push(
      ...bulletLines(
        "fb-impact",
        `影响：专注 ${XE.floor(result.focus)}% · 分心 ${XE.round(GAME_RULES.distractionMs / 1000)} 秒（产出 ×${GAME_RULES.distractionMult}）`,
        width,
        THEME.muted,
        2,
      ),
    );
    lines.push(
      ...bulletLines(
        "fb-todo",
        question.type === "practice"
          ? "待办：抽查不影响复习计划"
          : `待办：该词约 ${STUDY_RULES.wrongDelayMinutes} 分钟后到期，本次会话稍后重现`,
        width,
        THEME.warning,
        2,
      ),
    );
  }
  lines.push(
    ...bulletLines("fb-next", "继续：按 Enter 继续下一题（片刻后自动跳转）", width, THEME.muted, 2),
  );
  return lines;
}

/**
 * 渲染看词选义的选项行，长释义最多折成两行。
 * @param {Array<string>} options 选项释义
 * @param {number} safeChoice 当前选中项下标
 * @param {boolean} focused 主面板是否拥有焦点
 * @param {number} width 可用宽度
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
function renderChoiceOptions(options, safeChoice, focused, width) {
  const lines = [];
  const textWidth = XE.max([8, width - 6]);
  options.forEach((option, idx) => {
    const isSelected = idx === safeChoice;
    const palette = rowPalette(isSelected, focused);
    const wrapped = wrapText(option, textWidth, 2);
    const marker = isSelected ? POINTER : POINTER_BLANK;
    wrapped.forEach((piece, lineIndex) => {
      const prefix = lineIndex === 0 ? `${marker} ${OPTION_LETTERS[idx] || idx + 1}. ` : "     ";
      lines.push(
        box(
          {
            key: `opt-${idx}-${lineIndex}`,
            flexDirection: "row",
            width,
            height: 1,
            backgroundColor: palette.bg,
          },
          text(
            {
              color: isSelected ? palette.fg : THEME.text,
              bold: isSelected && lineIndex === 0,
              backgroundColor: palette.bg,
              wrap: "truncate-end",
            },
            `${prefix}${piece}`,
          ),
        ),
      );
    });
  });
  return lines;
}

/**
 * 渲染背单词主面板内容行。
 * @param {object} props 组件属性
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
export function StudyMain({
  state,
  now,
  width,
  height,
  view,
  question,
  feedback,
  inputText,
  choiceIndex,
  bankIndex,
  summary,
  retryCount = 0,
  focused = false,
  showDetail = true,
}) {
  const resolvedSummary = summary || getStudySummary(state, now);
  const active = resolvedSummary.active;
  const bank = getBank(state.vocab.activeBank);
  const summaryLines = renderSummaryLines(active, state, retryCount, showDetail);
  const lines = [...summaryLines];

  if (view === "banks") {
    lines.push(
      ...renderBankRows({
        width,
        height: height - lines.length,
        bankIndex,
        summary: resolvedSummary,
        focused,
      }),
    );
    return lines.slice(0, height);
  }

  if (feedback) {
    lines.push(...renderFeedbackLines(feedback, now, width));
    return lines.slice(0, height);
  }

  if (question) {
    const typeLabel = TYPE_LABELS[question.type] || question.type;
    const typeColor =
      question.type === "new"
        ? THEME.warning
        : question.type === "due"
          ? THEME.primary
          : THEME.accent;
    if (question.mode === "spell") {
      lines.push(
        text(
          { key: "q-type", wrap: "truncate-end" },
          text({ color: typeColor, bold: true }, `【${typeLabel}】`),
          text({ color: THEME.text }, " 根据释义拼写英文单词"),
        ),
      );
      lines.push(...bulletLines("q-meaning", `释义：${question.meaning}`, width, THEME.text, 3));
      lines.push(
        ...bulletLines(
          "q-hint",
          `提示：首字母「${question.firstLetter}」，共 ${question.length} 个字母`,
          width,
          THEME.muted,
          2,
        ),
      );
      lines.push(
        box(
          { key: "q-input", flexDirection: "row", width, height: 1 },
          text({ color: THEME.muted }, "> "),
          text(
            { color: THEME.primary, bold: true, wrap: "truncate-end" },
            inputText.length > 0 ? inputText : " ",
          ),
          text({ color: THEME.primary }, "▌"),
        ),
      );
      lines.push(
        ...bulletLines(
          "q-tip",
          focused
            ? "操作：Enter 提交 · Esc 清空/返回 · 字母直接输入"
            : "提示：焦点在导航，按 l 或 Tab 返回答题",
          width,
          focused ? THEME.muted : THEME.warning,
          2,
        ),
      );
      return lines.slice(0, height);
    }

    const options = question.options || [];
    const safeChoice = options.length > 0 ? clampIndex(choiceIndex, options.length) : 0;
    lines.push(
      text(
        { key: "q-type", wrap: "truncate-end" },
        text({ color: typeColor, bold: true }, `【${typeLabel}】`),
        text({ color: THEME.text }, " 选择正确的中文释义"),
      ),
    );
    lines.push(
      text(
        { key: "q-word", wrap: "truncate-end" },
        text({ color: THEME.muted }, `${GLYPH.bullet} 单词：`),
        text({ color: THEME.primary, bold: true }, question.word),
        text({ color: THEME.muted }, `  /${question.phonetic}/`),
      ),
    );
    lines.push(...renderChoiceOptions(options, safeChoice, focused, width));
    lines.push(
      text(
        { key: "q-tip", color: focused ? THEME.muted : THEME.warning, wrap: "truncate-end" },
        focused
          ? "j/k 选项 · Enter/A-D · m 题型 · Ctrl+B 词库"
          : "焦点在导航：按 l 或 Tab 返回答题",
      ),
    );
    return lines.slice(0, height);
  }

  // 没有到期或新词
  lines.push(text({ key: "done-title", color: THEME.success, bold: true }, "本词库暂无可学内容"));
  if (active.newRemaining <= 0 && active.newCount > 0) {
    lines.push(
      ...bulletLines(
        "done-reason-0",
        `原因：今日新词额度已用完（${active.newIntroduced}/${STUDY_RULES.dailyNewLimit}）`,
        width,
        THEME.text,
        2,
      ),
    );
    lines.push(
      ...bulletLines("done-advice", "建议：明天再来，或按 b 切换其他词库", width, THEME.text, 2),
    );
  } else if (active.newCount === 0) {
    lines.push(
      ...bulletLines(
        "done-reason-0",
        "原因：这个词库的所有单词都已进入复习计划",
        width,
        THEME.text,
        2,
      ),
    );
    lines.push(...bulletLines("done-advice", "建议：按计划到期复习即可", width, THEME.text, 2));
  }
  lines.push(...bulletLines("done-bank", `词库：${bank.name}`, width, THEME.muted, 1));
  lines.push(...bulletLines("done-due", `待复习：${active.due}`, width, THEME.muted, 1));
  lines.push(
    ...bulletLines(
      "done-next",
      `下次到期：${formatDueIn(now, active.nextDue)}`,
      width,
      THEME.muted,
      1,
    ),
  );
  lines.push(
    ...bulletLines(
      "done-new",
      `今日新词：${active.newIntroduced}/${STUDY_RULES.dailyNewLimit}`,
      width,
      THEME.muted,
      1,
    ),
  );
  lines.push(
    ...bulletLines("done-tip", "操作：f 抽查 · b 词库 · m 题型 · h 导航", width, THEME.muted, 2),
  );
  return lines.slice(0, height);
}

/**
 * 渲染背单词详情面板内容行。
 * @param {object} props 组件属性
 * @returns {Array<React.ReactElement>} 单行元素数组
 */
export function StudyDetail({ state, now, width, height, summary }) {
  const resolvedSummary = summary || getStudySummary(state, now);
  const active = resolvedSummary.active;
  const totals = resolvedSummary.totals;
  const lines = [];

  lines.push(text({ key: "sd-progress-title", color: THEME.primary, bold: true }, "学习进度"));
  lines.push(
    labeledRow("sd-bank", "词库", [text({ color: THEME.text, bold: true }, active.bank.name)]),
  );
  lines.push(
    labeledRow("sd-totals", "词汇", [
      text({ color: THEME.muted }, "已学习 "),
      text({ color: THEME.text }, String(totals.learned)),
      text({ color: THEME.muted }, " · 已掌握 "),
      text({ color: THEME.success }, String(totals.mastered)),
    ]),
  );
  lines.push(
    labeledRow("sd-today", "今日", [
      text({ color: THEME.muted }, "答题 "),
      text({ color: THEME.text }, String(active.dailyReviewed)),
      text({ color: THEME.muted }, " · 正确 "),
      text({ color: THEME.text }, String(active.dailyCorrect)),
      active.dailyReviewed > 0 ? text({ color: THEME.muted }, `（${accuracyOf(active)}%）`) : null,
    ]),
  );
  lines.push(
    labeledRow("sd-new-1", "新词", [
      text({ color: THEME.text }, `${active.newIntroduced}/${STUDY_RULES.dailyNewLimit}`),
      text({ color: THEME.muted }, " · 待复习 "),
      text({ color: active.due > 0 ? THEME.warning : THEME.muted }, String(active.due)),
    ]),
  );
  lines.push(
    labeledRow("sd-new-2", "未学", [text({ color: THEME.muted }, String(active.newCount))]),
  );
  lines.push(
    labeledRow("sd-due", "到期", [text({ color: THEME.muted }, formatDueIn(now, active.nextDue))]),
  );

  lines.push(text({ key: "sd-recent-title", color: THEME.primary, bold: true }, "最近学习"));
  const recent = Object.entries(state.vocab.words)
    .filter(([, progress]) => progress.lastSeen > 0)
    .sort((a, b) => b[1].lastSeen - a[1].lastSeen)
    .slice(0, 4);
  if (recent.length === 0) {
    lines.push(text({ key: "sd-recent-empty", color: THEME.dim }, "还没有学习记录"));
  } else {
    recent.forEach(([word, progress], recentIndex) => {
      const mastered = progress.box >= 5;
      const boxColor = mastered ? THEME.success : progress.box === 0 ? THEME.warning : THEME.muted;
      lines.push(
        box(
          { key: `sd-recent-${recentIndex}`, flexDirection: "row", width, height: 1 },
          box(
            { width: 12 },
            text({ color: THEME.text, bold: mastered, wrap: "truncate-end" }, word),
          ),
          box(
            { width: XE.max([4, width - 12]) },
            text(
              { color: boxColor, wrap: "truncate-end" },
              `盒${progress.box}${mastered ? ` ${GLYPH.mastered}` : ""} · 对${progress.correct}/错${progress.wrong}`,
            ),
          ),
        ),
      );
    });
  }

  lines.push(text({ key: "sd-srs-title", color: THEME.primary, bold: true }, "间隔重复"));
  lines.push(
    text(
      { key: "sd-srs-1", color: THEME.muted, wrap: "truncate-end" },
      "  盒1 5分 盒2 20分 盒3 1时",
    ),
  );
  lines.push(
    text(
      { key: "sd-srs-2", color: THEME.muted, wrap: "truncate-end" },
      `  盒4 6时 盒5 1天${GLYPH.mastered}`,
    ),
  );
  lines.push(
    text({ key: "sd-srs-3", color: THEME.muted, wrap: "truncate-end" }, "  盒6 3天 盒7 7天"),
  );

  return lines.slice(0, height);
}
