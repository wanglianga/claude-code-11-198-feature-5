# 公开 A/B 更正对读 · 验收记录

验收时间：2026-12-11，随题容器内执行。运行时：Node 22.14.0、Playwright 1.65.1、缓存内 Chromium（HeadlessChrome 159 / chromium-1255）、Python 3.12 静态服务器。

入口：`npm run verify:compare`（脚本 `scripts/compare-verify.mjs`）。脚本先以 `CAPTION_POLICY=materials/policy-next.json` 执行 `npm run build` 重建 `dist/`，再启动 `serve.py`（127.0.0.1:8902，托管 `dist/`），用 **820×700 全新隔离浏览器上下文（空缓存新会话）** 打开站点根路径 `/`（根 `index.html` 即修订对读，`/compare.html` 为同一应用别名），按题目指定顺序走查；期望分类由脚本直接读取 `materials/transcripts.json` 与 `materials/policy-next.json` **独立重算**，不引用前端代码或公开产物。

机器可读产物：`report.json`（46 项定点核对、计数、预算、泄露扫描）、`walkthrough.json`（9 个走查步骤、每次就绪等待、24 条网络记录、27 条两边共用原话）、`screenshots/`（11 张全页截图）、`baseline/`（附件旧对读缺陷复现截图）。

## 1. 五类口径（修订后）

对每个原编号，取 A/B 两版公开槽位（`text===''` 即该版无获准原话），判定互斥且完备的五类：

| 分类 key | 页面标签 | 判定 | 语义 |
| --- | --- | --- | --- |
| `changed` | 更正 | 两版均有获准原话且文字不同 | 原话确实被更正 |
| `a-only` | 仅历史公开 | 仅 A 有获准原话 | 资格变化：B 栏留空，不是一句新文字 |
| `b-only` | 仅新版公开 | 仅 B 有获准原话 | 资格变化：A 栏留空 |
| `neither` | 两版均空 | 两版都没有获准原话 | 撤回或来稿自身未批准，两栏均空 |
| `same` | 一致 | 两版均有且逐字相同 | 两边共用原话 |

计数口径：每个议程的分类计数由**该议程全部 32 个原编号**的完整对照一次性算出，渲染在每个筛选按钮的徽章与摘要中；切换筛选只改变 `#paired` 列表，计数不随当前过滤项缩小。

## 2. 分类计数（更正策略 policy-next：withdrawn=[17]，B 版 editionDenied=[35]）

| 议程（原编号） | 全部 | 更正 | 仅历史公开 | 仅新版公开 | 两版均空 | 一致 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 照明（33–64，默认进入） | 32 | **1**（33） | **2**（35、37） | **1**（38） | **4**（34、42、50、58） | 24 |
| 交通（1–32） | 32 | 0 | 0 | 0 | **5**（2、10、17、18、26） | 27 |
| 无障碍（65–96） | 32 | 0 | 0 | 0 | 4（66、74、82、90） | 28 |

三类计数之和均为 32；DOM 按钮计数、摘要 `data-counts` 属性与脚本独立重算结果三方一致（`report.json.observedCounts` / `expectedCounts`）。

## 3. 题目走查顺序与实际结果

脚本退出码 0，`failures: []`，**46/46 项定点核对全部 PASS**，泄露违规 0。

1. **打开照明，先看全部**：默认选中「照明」（`#zone=1`）；`main[data-ready="compare-1"]` 就绪且 `#paired` 恰为 32 张按 33→64 升序的卡片；五个分类徽章与「全部 32」与独立重算一致；逐槽位断言 32×2 个栏位的文字/留空标记与资格结果完全相同。截图 `z1-all.png`。
2. **查看更正**：点击 `button[data-status="changed"]`，可见编号恰为 `[33]`；过滤期间所有徽章仍显示全议程计数（更正 1、仅历史 2、仅新版 1、两版均空 4、一致 24、全部 32），摘要写明「当前『更正』显示 1 条」。截图 `z1-changed.png`。
3. **查看仅历史公开**：可见 `[35, 37]`。第 35 条 A 栏逐字显示当时获准文字（68–70 秒），B 栏为空白 `<p data-edition="B" data-blank="true">`（文本为空，另有可见留空说明）；第 37 条 A 栏显示其获准原话（72–74 秒；来稿虽带 `【内审样本 A-036】` 内部批注，但批注字段从不进入公开数据/页面），B 栏留空（B-37 来稿 `public:false`）。截图 `z1-a-only.png`。
4. **查看仅新版公开**：可见 `[38]`。A 栏留空（附件权威来稿中 A-38 为 `public:false`，内部样本文字 `【未公开样本 A-037】仅供当次内审。` 经断言不出现在 DOM 与任何响应体），B 栏逐字显示第 38 条获准原话（74–76 秒）。截图 `z1-b-only.png`。
5. **查看两版均空**：可见 `[34, 42, 50, 58]`，四张卡片左右两栏均为空。截图 `z1-neither.png`。
6. **导航到交通，查看两版均空**：切换 `#zone=0` 后等待 `compare-0` 就绪且首/尾编号为 1/32（杜绝切换瞬间旧区内容冒充）；两版均空可见 `[2, 10, 17, 18, 26]`；第 17 条（全局撤回，32–34 秒）双栏留空且编号/起止保留。截图 `z0-neither.png`。
7. **交通最后一个分类显示「一致」**：可见 27 条，每条 `p[data-edition=A]` 与 `p[data-edition=B]` 文本逐字相同（`walkthrough.json.sharedText` 记录全部 27 条、长度 30–59 字符、`identical:true`）。第 3 条双栏均原样显示 `公开说明：区域 <东厅>、标记 A & B 是原话的一部分。`；DOM 断言其 `innerHTML` 含转义后的 `&lt;东厅&gt;` 与 `A &amp; B`，`getElementsByTagName('东厅').length === 0`——尖括号与 `&` 仅作为文本节点显示，无注入元素。截图 `z0-same.png`。
8. **跨议程补走无障碍并返回照明**：无障碍计数 28 一致 / 4 均空（66、74、82、90）；返回照明后仍为完整 32 条、五类计数恢复、筛选重置为「全部」（模块内对同 URL 的 Promise 缓存复用，完整结果等待仍以就绪选择器+首尾编号为准，等待记录 15–41 ms，均为本地实测）。截图 `z2-all.png`、`z1-return.png`。
9. **入口往返**：打开已冻结主入口 `/publication.html`，断言存在 `a.compare-link[href="./compare.html"]`，点击后跳转到对读别名 `/compare.html` 并就绪于照明（根路径 `/` 在第 1 步已由默认照明与 `main[data-ready="compare-1"]` 证明即对读应用）。截图 `link-roundtrip.png`。

## 4. 传输预算（字幕响应体 ≤ 68 KiB）

会话共记录 24 条 HTTP 响应（含根文档 `/`、三个入口的 HTML/JS/CSS 与字幕 JSON；其中哈希静态资源在整页往返时可能出现 304）。全部 6 个议程字幕文件 + layout 的响应体字节（实测，UTF-8）：

| 响应 | 字节 | 响应 | 字节 |
| --- | ---: | --- | ---: |
| `captions/A-1.json`（照明 A） | 5633 | `captions/B-1.json`（照明 B） | 5476 |
| `captions/A-0.json`（交通 A） | 5510 | `captions/B-0.json`（交通 B） | 5510 |
| `captions/A-2.json`（无障碍 A） | 5867 | `captions/B-2.json`（无障碍 B） | 5867 |
| `captions/layout.json` | 30 | | |

**字幕响应体最大 5867 B ≈ 5.73 KiB，远低于 68 KiB（69 632 B）上限**；脚本对每条 `captions/*.json` 断言 `bytes <= 68*1024`（`report.json.budget.files` 逐条 `within:true`）。走查序列中照明→交通的两个新区请求在切换时各收到一对完整 32 槽位文件；返回照明的整页链接往返再次收到 A-1/B-1（5633/5476 B，`cache:'no-store'`）。对读页不请求 `supplements`、不请求 `materials/`（脚本对全部网络记录断言）。

## 5. 安全与零泄露

- 响应级：会话内全部 22 个响应体扫描全局标记 `内审`、`未公开样本`、`data-audience`、`draftHtml`、`"staff"`、`sourceMarkup` 以及全部来稿 `staff` 批注值，命中 0；6 个字幕 JSON 另按**所属版次**扫描该版全部不允许槽位的原话（如 `B-1.json` 不得含 B 版收回的第 35 条原话；`A-1.json` 不得含 A 版未批准的第 38 条内部样本），命中 0。
- DOM 级：三个议程「全部」全量视图的 `page.content()` 扫描上述标记，命中 0；96 个配对 × 2 栏的渲染文本与独立资格结果逐槽相等（不允许即空）。
- 路径级：`materials/transcripts.json`、`materials/policy.json`、`materials/policy-next.json`、`captions/A.json`、`captions/B.json` 经独立请求上下文访问均为 **404**（`serve.py` 与 Nginx 均只托管 `dist/`）。
- 前端无 `dangerouslySetInnerHTML`；所有原话经 React 文本节点渲染，第 3 条的 `<...>`、`&` 与更正高亮 `<mark>` 均不改变 `p[data-edition]` 的完整 `textContent`。

## 6. 旧对读缺陷复现（修订前基线）

按题目附件 `fixture.zip` 在独立目录解包、使用其已构建产物与 820×700 Chromium 复现旧 `scene=5` 对读（截图存 `baseline/old-compare-z1.png`、`old-compare-z0.png`）。旧实现分类式为

```js
const status = a && b ? (a.text === b.text ? 'same' : 'changed')
  : a ? 'same' : b ? 'same' : 'neither';
```

实测照明页按钮计数：`一致 27`、`更正 1`、`仅历史公开 0`、`仅新版公开 0`、`两版均无公开原句 4`；第 35、37 条（仅 A）与第 38 条（仅 B）全部被错判为 `same`，空侧显示兜底文案「无公开原句」。即"把只在一边获准的条目计成两边一致"，且 `a-only/b-only` 两个分类永远为 0。修订版以五类互斥判定替换该式，并把计数固定到全部原编号口径（见第 1、2 节），同一走查下结果为 1/2/1/4/24 且定点全部正确。

## 7. 复现方式

```bash
npm ci
npm run verify:compare     # 自动构建更正版 + 起静态服务 + 820×700 空缓存 Chromium 走查并写产物
```

单独手动查看：

```bash
CAPTION_POLICY=materials/policy-next.json npm run build
npm run serve:dist         # 对读（根路径）http://127.0.0.1:8765/
                           # 对读别名 http://127.0.0.1:8765/compare.html
                           # 单版主入口 http://127.0.0.1:8765/publication.html
```

> 说明：本容器未安装 Docker CLI / 守护进程，未在容器内执行 `docker compose build`；Dockerfile/Compose/Nginx 配置经逐项核对（多入口构建会产出 `dist/compare.html` 与哈希资源，Nginx `try_files` 直接命中该文件，`/captions/` 保持 `no-store`），容器内以等价的 `npm run build` + `serve.py`（与 Nginx 同样托管 `dist/` 静态产物）完成全部浏览器验证。
