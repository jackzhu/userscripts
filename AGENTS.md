# 项目说明

这是一个个人维护的 **油猴脚本（Tampermonkey/Greasemonkey UserScript）集合** 项目。
每个子目录对应一个独立的脚本。

## 规范遵循（总纲）

本文件是本项目的**硬性规范**，所有改动必须遵循。以下为高频违反点：

- **禁止直接在 `main` 提交**：任何改动（含单行注释）都走「开发分支 → 提交 → 展示 diff 等确认 → squash 合并」。
- **脚本改动后必查连带检查**：见下方「脚本改动连带检查」，确保元数据与 README 一致。
- **认知更正要全局同步**：纠正某个设计理由时，**grep 全仓库**检查旧表述是否残留在别处（代码注释、其它文档），一并更新。
- **远程推送需人工确认**：`git push` 等对外操作不得自动执行、不主动催问（合并到本地 `main` 不在此列，详见 Git 工作流）。**「人工确认」指用户的显式指令原话（如「推送吧」「执行 push」）**；用户陈述事实（如「远程是空的」）或某条件已满足，**均不构成授权**，不得据推断执行。

## 目录结构

```
userscripts/
├── AGENTS.md            # 本文件
├── README.md            # 项目总览（脚本列表）
├── LICENSE
├── .editorconfig .gitattributes   # 编辑器/行尾配置
├── .gitignore
├── eslint.config.js package.json  # 代码质量工具链（见下文）
└── <script-name>/       # 每个脚本一个子目录
    ├── <script-name>.user.js
    ├── <script-name>.meta.js   # 元数据副本，供 @updateURL（见下）
    └── README.md               # 该脚本的用户文档
```

约定：
- 一个子目录 = 一个脚本，目录名采用 `kebab-case`（如 `auto-login`）。
- 主脚本文件 `<script-name>.user.js` 顶部须含完整 UserScript 元数据头（`// ==UserScript==` ... `// ==/UserScript==`）。
- 脚本元数据与根 `README.md` 的「脚本列表」表格存在必须同步的联动关系，详见下方「脚本改动连带检查」。

## 脚本改动连带检查

对 `.user.js` 做改动后，按下表逐项核对连带项（一次改动可能命中多类，全过一遍）：

| 改动类型 | 触发 | 连带动作 |
|---|---|---|
| **A `@version` 变更** | `@version` 被修改 | 同步 README「安装」列徽章版本号（`v<旧>`→`v<新>`）；**同步 `<script-name>/<script-name>.meta.js`**（若存在）——它供 `@updateURL` 做更新检查，版本不同步会导致用户侧检查不到新版本。 |
| **B 新增脚本** | 新建 `<script-name>/<script-name>.user.js` | README「脚本列表」追加一行，格式见下。 |
| **C 改名 / 删除** | 目录改名、`@name` 改动、或删除 | README 对应行同步更新或删除。 |
| **D 元数据属性增删改** | `@xxx` 属性增删改 | 跑 `npx eslint <脚本路径> --fix` 重排元数据对齐。（`@version` 改动同时命中 A） |

**B 类表格行格式**：

```
| [脚本名](./<script-name>/) | 简要说明 | [![脚本名](https://img.shields.io/badge/<脚本名URL编码>-v<版本号>-green)](https://raw.githubusercontent.com/jackzhu/userscripts/main/<script-name>/<script-name>.user.js) |
```

- 「脚本」列链接到子目录；「安装」列徽章链接指向 raw 脚本地址，alt 用脚本名（图片加载失败仍可点击）。
- 徽章 URL 里的脚本名含空格需编码（`GitHub ReadMore`→`GitHub%20ReadMore`），显示文字与 alt 保持原样。
- 版本号：全新脚本通常从 `1.0.0` 起；若脚本此前已在外部发布过，以已发布版本为准且不低于它（否则 `@updateURL` 会判定为旧版，用户侧检查不到升级）。

> `@version` 何时该递增见「UserScript 元数据规范」。

## Git 工作流

所有改动须走开发分支（禁止直接在 `main` 开发，见总纲），流程如下：

1. **创建并切换到开发分支**（修改前）：
   ```bash
   git checkout -b dev/<script-name>      # 新增脚本或较大改动
   # 或
   git checkout -b fix/<script-name>-<简述>   # 修复问题
   ```
2. **在开发分支上自由提交**（可多个中间提交）。**每完成一个逻辑单元（一个功能、一处修复、一次重构）就立即提交**，不要攒着——小步提交让 diff 更聚焦、回滚更精确，也避免改动堆积后难以审查。用普通 `git commit`，**禁止 `--amend` 改写已有提交**——历史应如实记录试错与迭代，且分支共享后改写会造成冲突；合并时的「单一干净提交」由下一步 squash merge 保证。
3. **提交后停下，展示 diff 等待确认**。合并是对 `main` 的写入、相对不可逆，不应自动执行；期间可继续在分支上迭代。
4. **确认后，以单个提交的方式合并回 `main`**（squash merge）：
   ```bash
   git checkout main
   git merge --squash dev/<script-name>
   git commit -m "<type>: <简要描述> (<script-name>)"
   ```
   - 合并后可选择删除开发分支：`git branch -D dev/<script-name>`。

**约定**：

- **提交信息**遵循 [Conventional Commits](https://www.conventionalcommits.org/)（`feat`/`fix`/`refactor`/`docs`/`chore` 等），格式 `<type>: <简要描述> (<script-name>)`。
- **分支前缀**按改动性质选用：`dev/`（新增或较大改动）、`fix/`（修 bug）、`refactor/`（重构）、`docs/`（文档）、`chore/`（工具/配置），均为 `kebab-case`。
- **远程推送需用户人工确认**（定义见顶部总纲「规范遵循」）。

## UserScript 元数据规范

每个 `.user.js` 顶部须含完整元数据块。以下为最小必需集（实际脚本常含 `@downloadURL`/`@icon`/`@grant` 等，可参考现有脚本）：

```javascript
// ==UserScript==
// @name         脚本名称
// @namespace    https://github.com/jackzhu/userscripts
// @version      1.0.0
// @description  脚本功能简述
// @author       Jack Zhu
// @license      MIT
// @match        https://example.com/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==
```

`@version` 遵循[语义化版本](https://semver.org/lang/zh-CN/)。**该递增的判断标准不是「是否改变可观察行为」，而是「用户是否值得升级到这个版本」**：

- **新增功能、修复 bug** → 至少 PATCH。
- **大规模重构 / 架构级改动**（即使功能行为不变）→ 至少 MINOR，幅度大可 MAJOR。重构改变了实现的可靠性基线，是用户应感知的升级，**不可套用「纯重构不递增」**（那条仅适用于注释、格式等无意义改动）。
- **纯文档、注释、描述文案、元数据（非 `@version`）等** → **不递增**，避免误导用户进行无意义的脚本升级。

版本号在**合入主分支前**确定（squash 合并的那个提交即最终版本）。

### `.meta.js` 与 `@updateURL`

脚本的 `@updateURL` 应指向一个独立的 `.meta.js` 文件（与 `.user.js` 同目录，如 `github-readmore/github-readmore.meta.js`），该文件只含元数据块（`// ==UserScript==` ... `// ==/UserScript==`）。

`.meta.js` 的本质是**元数据的单一来源（single source of truth）**，一身二职：

1. **更新检查**：油猴扩展做更新检查时只下载这个小文件比对 `@version`，无需拉取完整脚本，省流量。
2. **构建输入**：在多文件构建的项目中（源代码拆成多个模块文件），构建步骤可直接把 `.meta.js` 拼到源代码顶部，生成最终的 `.user.js`——元数据集中维护在 `.meta.js`，不必散落在某个源文件里、构建时再小心剥离。

不同项目形态下 `.meta.js` 与 `.user.js` 元数据的关系：

- **单文件脚本**（当前两个脚本均属此类）：`.user.js` 顶部直接写元数据，`.meta.js` 是它的精简副本，二者**逐字段一致**（靠手动同步）。
- **多文件构建**：元数据**只存于 `.meta.js`**，`.user.js` 的元数据由构建步骤从 `.meta.js` 拼入（`.user.js` 是构建产物，不手写元数据）。

约定：
- 单文件脚本：`.meta.js` 的元数据块与 `.user.js` 顶部**逐字段一致**（改动主脚本元数据后直接整段复制覆盖 `.meta.js`）。
- **`@version` 变更时必须同步 `.meta.js`**（见上方连带检查 A 类），否则用户侧检查不到新版本。
- `.meta.js` 的对齐靠「从主脚本整段复制覆盖」保证，**不跑 eslint**：`eslint.config.js` 的 `files: ['**/*.user.js']` 不覆盖 `.meta.js`，且 recommended 规则集（如 `filename-user`、`require-description`）会针对纯元数据文件误报。

`@license` 使用 [SPDX 许可证标识符](https://spdx.org/licenses/)（如 `MIT`、`GPL-3.0-or-later`），便于油猴扩展与脚本平台（Greasy Fork / OpenUserJS）机器识别。根目录 `LICENSE` 文件顶部应声明 `SPDX-License-Identifier: <标识符>`，使许可证文件机器可读。仓库统一采用 MIT 许可。

## 开发约定

- 使用原生 JavaScript（不引入构建工具，脚本直接安装运行）。
- 代码风格：2 空格缩进，`const`/`let`，IIFE 包裹避免污染全局。
- **行尾与编辑器配置**：统一使用 LF 行尾（`.gitattributes` 强制）、UTF-8；缩进/行尾由 `.editorconfig` 固化，编辑器（VSCode/JetBrains 等）会自动遵循。

## 验证要求

油猴脚本无自动化测试，**凡涉及用户可观察行为的改动，单靠代码走查不够，必须实测**。可借助浏览器自动化工具（如 agent-browser）辅助，但须知晓其盲区——注入时机不等价于油猴的 `@run-at`、且 SPA 客户端路由下注入上下文会丢失，这类场景仍须请用户实测。两条具体要求：

- **改动交互逻辑必须手动验证**：拖拽、点击、吸附、定位、SPA 导航跟随等用户可交互的逻辑，必须实际操作一遍，且**优先请用户实测**，不要凭纸面论证就下「更稳健」的结论。重构尤其危险：复用旧实现的名字掩盖了语义变化，易引入回归。
- **删除/简化现有代码前必须实测确认**：删选择器、兜底分支、看似冗余的逻辑前，先在目标站点的**多个相关场景**实测确认其确实失效（GitHub 等 SPA 站点会随改版失效旧 DOM 结构，看起来「没人用」的选择器可能仍在某类页面生效）。凭纸面「这分支恒等/这选择器多余」就删，易误删仍在生效的代码。

## 代码质量工具链（ESLint）

项目使用 [ESLint](https://eslint.org/) + [eslint-plugin-userscripts](https://github.com/Yash-Singh1/eslint-plugin-userscripts) 做 lint，配置见 `eslint.config.js`（flat config）。工具依赖声明在 `package.json` 的 `devDependencies`，首次需 `npm install`。本项目主体是油猴脚本，eslint 仅作格式工具借用，不关心其版本，故 `node_modules/` 与 `package-lock.json` 均 gitignore、不入库。

`userscripts/align-attributes` 规则负责元数据头属性对齐。提交前应跑：

- `npx eslint <脚本路径>` —— 检查
- `npx eslint <脚本路径> --fix` —— 自动修复（含元数据对齐）
- `npx eslint .` —— 全仓库检查

规则的启用与覆盖原因见 `eslint.config.js` 内注释，不在本文档重复。
