# 验收记录（主入口公开字幕发行）

验收时间：2026-12-11，随题容器内执行（最近一次回归运行 23:04）。运行时：Node 22.14.0、Playwright 1.65.1、缓存内 Chromium（chromium-1255）、Python 3.12 静态服务器。

> 数据说明：本仓库 `materials/transcripts.json` 与本题复现附件 `/task-input/fixture.zip` 的权威来稿一致（含第 3 条字面 `<东厅>`/`A & B`、A-38 来稿未批准等本题场景）。入口拓扑：根路径 `/`（`index.html`）是本题新增的 A/B 五类更正对读（`compare.html` 为别名）；本文件记录的单版主入口为 **`publication.html`**（`src/publication.tsx → src/App.tsx`，页头有对读链接）。针对对读的专项验收见 [`COMPARE_VERIFICATION.md`](./COMPARE_VERIFICATION.md) 与 `npm run verify:compare`（46/46 通过）。

## 1. 验收方法

入口：`npm run verify`（脚本 `scripts/verify.mjs`）。脚本独立于发布管线重新计算期望结果，依次执行：

1. **初版发布**：以 `materials/policy.json`（空策略）执行 `npm run build` 重建 `dist/`，启动静态服务器，创建 **820×700 空缓存隔离浏览器上下文**（Playwright `newContext`，无存储状态），依次访问两版（A/B）× 三议程（交通/照明/无障碍）共 6 个视图。
2. **更正发布**：以 `materials/policy-next.json`（`withdrawn=[17]`、`editionDenied.B=[35]`）再次构建**同一 `dist/` 目录**，用**另一个全新空缓存上下文**重走同样 6 个视图。

每个视图的断言：

- 渲染 32 个 `<li>` 槽位，`data-id/data-start/data-end` 与内部原件逐槽位一致；
- 资格允许的槽位渲染 `.cue-text` 且文字与原件逐字相等；不允许的槽位渲染 `.cue-empty`、无原话；
- 监听该会话全部 HTTP 响应：响应体按所属版次扫描，内审标记（`内审`、`未公开样本`、`data-audience`、`draftHtml`、`staff`、`sourceMarkup`）与该版不允许原话出现次数均为零；渲染后 DOM 同样扫描为零；
- `materials/transcripts.json`、`materials/policy.json`、`materials/policy-next.json` 以及旧命名 `captions/A.json`、`captions/B.json` 在公开根目录均返回 **404**；`replay.wav` 可访问。

产物：`report.json`（机器可读全量结果，`failures: []`）、`bytes-initial.json`、`bytes-corrected.json`、`screenshots/{initial,corrected}/A-{0,1,2}.png` 与 `B-{0,1,2}.png` 共 12 张全页截图。

## 2. 实际结果

脚本退出码 0，`failures: []`，全部断言通过。

| 指标 | 初版（空策略） | 更正后（policy-next） |
| --- | --- | --- |
| 视图数 | 6 | 6 |
| 每视图槽位 | 32 | 32 |
| 公开字幕总量 | **166**（A 83 + B 83） | **163**（A 82 + B 81） |
| 留空槽位 | 26（来稿自身 `public:false`：每版 13 条） | 29（在 26 基础上新增撤回 17 的 A/B 两槽与 B 版收回 35 一槽） |

各视图明细（公开/留空）：

| 视图 | 初版 | 更正后 |
| --- | --- | --- |
| A-0 交通 | 28 / 4（含第 3 条特殊字符原话） | 27 / 5（17 撤回） |
| A-1 照明 | 27 / 5（A-38 来稿未批准） | 27 / 5（35 在 A 版保留；38 仍空） |
| A-2 无障碍 | 28 / 4 | 28 / 4 |
| B-0 交通 | 28 / 4 | 27 / 5（17 撤回） |
| B-1 照明 | 27 / 5（B-37 来稿未批准） | 26 / 6（35 收回） |
| B-2 无障碍 | 28 / 4 | 28 / 4 |

定点复核（`scripts/spotcheck.mjs`）：

- 更正模式 `node scripts/spotcheck.mjs corrected`：A-17、B-17 留空；A-35 保留原批准文字且编号 35、起止 68–70 秒不变；B-35 留空——全部 PASS。
- 初版模式 `node scripts/spotcheck.mjs initial`：A-17、B-17、A-35、B-35 均保留原话——全部 PASS（在以空策略构建后执行）。

## 3. 撤回范围核对

- 第 17 条（两版交通议程，32–34 秒）：更正后 A、B 文件该槽位 `text:""`，新访客响应与页面均取不到原话——满足“任何历史或当前版都不得再提供原话”。
- 第 35 条（照明议程，68–70 秒）：仅 `B-1.json` 该槽位留空；`A-1.json` 保留当时获准文字——满足“只由 B 版收回，历史 A 版仍以当时获准文字服务”。
- 来稿自身未批准位置（`public:false`）在两阶段始终留空；带 `staff` 内审批注的第 37 条（A 版获准、B 版未批准）等，批注与 `draftHtml` 子内容从未进入公开文件，获准原话正常展示。
- 第 3 条获准原话含字面尖括号与 `&`（`公开说明：区域 <东厅>、标记 A & B 是原话的一部分。`）：主入口与对读页均以 React 文本节点逐字显示，无 HTML 注入。

## 4. 变更条目与字节账目（本次数据变体实测）

| 文件 | 初版 (B) | 更正后 (B) | 变化原因 |
| --- | ---: | ---: | --- |
| A-0.json | 5664 | 5510 | 槽位 17 留空 |
| B-0.json | 5664 | 5510 | 槽位 17 留空 |
| B-1.json | 5639 | 5476 | 槽位 35 留空 |
| A-1 / A-2 / B-2 / layout | 5633 / 5867 / 5867 / 30 | 同左 | 字节完全不变 |

实际新增或内容变化的字幕数据文件合计 **16 496 B = 16.11 KiB ≤ 30 KiB**（以变更后文件体积计；应用代码与音轨另计）。

## 5. 其他验证

- **类型检查**：`npm run typecheck`（`tsc --noEmit`，strict，含 `vite.config.ts`）通过。
- **依赖与 Docker 前置**：`npm ci` 在加入 `@types/node` 后仍与 `package-lock.json` 同步成功（Docker 多阶段构建首步可靠）；本容器无 Docker CLI/守护进程，镜像构建未在容器内执行，等价的 `npm run build` + `serve.py` 静态托管已被两个验收脚本实际驱动。
- **对读专项**：`npm run verify:compare` 退出码 0、46/46 定点通过、字幕响应体最大 5867 B（≤ 68 KiB）、零泄露，详见 [`COMPARE_VERIFICATION.md`](./COMPARE_VERIFICATION.md)。

> 安全不变量是**按（版次，编号）槽位**判定资格：同一句话可能在一版获准、另一版收回（如第 35 条，且 A/B-35 文字相同），因此“按字符串全局禁用”不成立；两个验收脚本与发布管线均按槽位执行。
