# Evolve TUI 设计规范

更新：2026-12-26

## 方向

仿 lazygit 的终端三栏工作区（导航 / 主列表 / 详情）+ 顶部 HUD + 底部日志与上下文按键条；键盘优先、信息密集、不使用鼠标。（用户确认）

## 品牌资产（不动）

- 产品名 `EVOLVE TUI` 与五个分区名：概览、文明、科技、背单词、帮助。（用户确认）
- 词库数据来源与署名：ECDICT（MIT License）不得移除或替换。（Agent 推断）
- 核心文案语气简洁、客观，避免营销式夸张。（Agent 推断）

## 语义角色

变量定义在 `src/theme.js`；这里只写每个角色的用途，不抄取值。

- `src/theme.js` 的 primary 键：焦点面板边框、焦点面板标题、当前页强调与主操作文字；不用于大面积背景。（Agent 推断）
- `src/theme.js` 的 selectedBg / selectedFg 键：拥有焦点的面板里选中行的底色与文字；highlightBg 键：焦点离开后选中行保留的深色底。（用户确认）
- `src/theme.js` 的 accent 键：星尘、跃迁与学习奖励等稀缺/成长资源；success / warning / danger 键：仅用于状态、可负担性与告警。（Agent 推断）
- `src/theme.js` 的 KIND_COLOR 与 KIND_SYMBOL：日志与提示必须同时给出颜色和实心图标（`✔` `▲` `✘` `●`），不允许只靠颜色表达；`GLYPH` 统一维护行内实心符号。（Agent 推断）
- 字体：终端等宽字体，只用加粗区分标题、选中行与强调；不引入额外字体或字号。（Agent 推断）
- 形状：所有面板统一 `round` 圆角边框；焦点边框使用 primary，跃迁确认等告警态边框使用 warning，非焦点边框使用 border；不使用阴影与浮层。（Agent 推断）
- 密度：面板内不加额外内边距；列表每项占一行，长文本按宽度折行（选项最多 2 行、说明最多 2–3 行）；面板内容按可用行数硬裁剪。（Agent 推断）
- 动效：无动画；状态变化即时重绘，操作反馈用底部提示条与局部高亮完成。（Agent 推断）

## 可用组件

新界面先复用这些组件与工具，不另画一套。

- `src/ui/Panel.js`：所有面板容器的唯一入口，负责圆角边框、焦点/告警边框、标题行与行数硬裁剪；新页面不得自行绘制边框。（Agent 推断）
- `src/ui/helpers.js`：`box` / `text` / `span`（无 JSX 封装，OpenTUI 元素；把 `color` / `backgroundColor` / `bold` / `wrap` 映射为 OpenTUI 的 `fg` / `bg` / `attributes` / `wrapMode`，Box 默认横向排列以沿用 Ink 语义）、`makeBar`、`windowRows`、`rowPalette`、`stepIndex`、`clampIndex`、`wrapText` / `wrapElements`。选中行统一用 `rowPalette`；长文本统一用 `wrapText`（token 级折行、避头尾、不拆数字与百分比、链式标点不落行首）。（Agent 推断）
- `src/ui/Header.js`：顶部单行 HUD；宽度 `≥ 96` 显示品牌标题与 10 格专注条，`< 96` 隐藏标题并缩短进度条，`< 72` 隐藏时代名与进度条，`≥ 112` 才显示跃迁次数；任何宽度都优先保留星尘与「分心中」。（Agent 推断）
- `src/ui/NavPanel.js`、`src/ui/Footer.js`：左侧分区导航与状态徽标、底部上下文按键提示；导航内不写固定键位说明，键位说明只放在底部提示条与帮助页。（Agent 推断）
- 分区视图 `src/ui/Dashboard.js`、`src/ui/Civilization.js`、`src/ui/Research.js`、`src/ui/Study.js`、`src/ui/Help.js`：导出主面板/详情面板的纯行函数，每个元素必须是单行；`src/App.js` 负责组装进 `Panel` 并接线键位。（Agent 推断）
- 符号体系：导航分区使用 withicons 的 solid 风格图标（`src/icons.js` 的 `NAV_ICON_META`：gauge、landmark、flask-conical、book、help-circle），由 `scripts/build-icons.mjs` 经 `@withicons/core` 的 `toSvg` + `@resvg/resvg-js` 栅格化为 64px PNG（`assets/icons/<分区>-<muted|primary|selected>.png`，`pnpm build:icons` 重新生成），运行时用 OpenTUI 的 `<image>`（`width: 2` 列 × `height: 1` 行、`protocol: "auto"`）显示：Kitty 图形协议终端（winc 0.3.1030 已支持）按像素渲染，无图形协议时 OpenTUI 自动退化到字符块。行内 1 行高标记使用 `src/theme.js` 的 `GLYPH` 实心字形（`▶ → ✔ ✘ • ● ▲ ◆ ○ ★`）。不引入 Nerd Font 码位、emoji 或自绘点阵图。（用户确认）

## 样板页面

- `src/App.js` 与 `src/ui/`：五个分区均已按本规范完成；视觉与交互取值以这些代码和 `test/ui.test.js` 为准。（用户确认）

## 用户取舍

- 2026-12-26：布局仿 lazygit（导航 / 主面板 / 详情 + 底部状态与按键提示），操作使用 vim `hjkl` 与 `1-5` 直达分区；界面设计、改版与评审使用 `oil-ui-pro` 与 `modern-web-guidance`。（用户确认）
- 2026-12-26：用户选择把布局、焦点/选中态、折行与状态符号沉淀为 `DESIGN.md`，供后续界面沿用。（用户确认）
- 2026-12-26：焦点态与选中态必须同时有非颜色标记（焦点面板标题与选中行使用实心三角 `▶`、不可负担成本使用 `✘`）；不能只靠底色区分。（Agent 推断）
- 2026-12-26：选择题中 `A-D` 作答优先，词库快捷键统一为 `Ctrl+B`；拼写输入时字母与数字都进入输入框（数字被忽略），`Ctrl+C` 在任何状态都保存退出。（Agent 推断）
- 2026-12-26：终端宽度 `≥ 100` 列显示三栏，`< 100` 列把紧凑详情折叠进主面板；列表被裁剪时显示 `列表 x-y/n` 范围。（Agent 推断）
- 2026-12-26：清单式扩展到全部页面：文明/科技/背单词反馈与帮助正文每条带实心圆点项目符号，学习统计使用固定标签列；资源名只在面板标题出现一次；离线日志拆成汇总行 + 逐项变化。（用户确认）
- 2026-12-26：Ink 换为 OpenTUI（`@opentui/core` + `@opentui/react` 渲染器，Node 下需 `--experimental-ffi`）；导航图标改用 withicons 的 solid 风格 SVG，经构建脚本栅格化为 PNG 后由 OpenTUI `<image>` 显示（winc 支持 Kitty 图形协议）；行内标记仍用实心字形 `GLYPH`。（用户确认）

## 不要做

- 不引入 JSX 编译步骤、TypeScript 或浏览器打包流程；组件继续用 `box` / `text` 与 `React.createElement`。（Agent 推断）
- 不直接内联 SVG 或使用 Nerd Font 码位；导航图标只通过 `src/icons.js` + `assets/icons` 的 withicons 栅格化 PNG 显示，行内标记只用 `GLYPH` 实心字形。（Agent 推断）
- 不使用 emoji 图标、浮层/模态弹窗、鼠标交互；阻断式确认（如文明跃迁）使用详情面板 + 底部 y / n 提示。（Agent 推断）
- 不让面板内容超出终端高度或宽度；新增视图必须通过 `Panel` 行数裁剪，并覆盖 80×24、100×24 与窄屏测试。（Agent 推断）
- 不让状态只靠颜色表达；新增状态必须带实心字形或文字说明。（Agent 推断）
- 不在拼写输入时响应单键快捷键；不在输入态用数字键切换分区。（Agent 推断）
- 不重复展示同一条信息（例如概览同时展示两处日志、确认提示同时占三处）。（Agent 推断）

## 待迁移

- 无；当前五个分区均已按本规范完成。（Agent 推断）
