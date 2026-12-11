# 公开听证字幕发行与 A/B 更正对读（React + TypeScript + Vite）

面向公众的听证字幕静态发行站，公开入口按本题（feature-5）拓扑组织：

- **`/`（`index.html`，本题主交付）= 修订后的公开对读**：按原编号**左栏 A、右栏 B 并排**，把每个原编号分为 **更正 / 仅历史公开 / 仅新版公开 / 两版均空 / 一致** 五类，支持「全部 + 五类」切换；同一议程的分类计数始终对应**全部 32 个原编号**，不随当前过滤缩小。`/compare.html` 是同一对读应用的别名入口。
- **`/publication.html`（已冻结的主任务入口）**：历史 **A 版**与当前 **B 版**的单版逐槽浏览，各含 **交通 / 照明 / 无障碍**三个议程，每议程 **32 个原编号时段**（全版 96 个），每条保留原编号与 2 秒起止区间；页头有「A/B 更正对读」链接回到对读。

发布管线依据内部来稿的 `public` 资格与现行公开策略生成公开目录，**未批准、被撤回的位置一律留空，内审标注及其子内容永不进入公开根目录**。

> 本题数据与 `/task-input/fixture.zip` 复现附件中的权威来稿一致：现行更正策略全局撤回第 17 条、仅 B 版收回第 35 条；B 版第 37 条来稿未批准；A 版第 38 条来稿未批准（故第 38 条仅 B 可读）；第 3 条获准原话含作为文字显示的 `<东厅>` 与 `A & B`。

## 1. 对读页五类语义与计数口径

| 分类 | 判定（按同一原编号的 A/B 公开槽位） | 左 A / 右 B 显示 |
| --- | --- | --- |
| 更正 `changed` | 两版均有获准原话，但文字逐字不同 | 两栏均显示原话，并对差异字符做红/绿高亮（`textContent` 仍是完整原话） |
| 仅历史公开 `a-only` | 仅 A 有获准原话 | A 显示原话；**B 栏留空**（空 `<p data-edition="B" data-blank="true">` + 可见留空说明），并注明这是资格变化、不是 B 的新文字 |
| 仅新版公开 `b-only` | 仅 B 有获准原话 | B 显示原话；A 栏留空并注明资格变化 |
| 两版均空 `neither` | 两版都无获准原话（撤回或来稿未批准） | 两栏均留空 |
| 一致 `same` | 两版均有且逐字相同 | 两栏显示同一句原话 |

更正策略下实测分类计数（脚本独立重算 + 浏览器 DOM 双重核对）：

| 议程 | 更正 | 仅历史公开 | 仅新版公开 | 两版均空 | 一致 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 照明（33–64，对读默认页） | 1（33） | 2（35、37） | 1（38） | 4（34、42、50、58） | 24 |
| 交通（1–32） | 0 | 0 | 0 | 5（2、10、17、18、26） | 27 |
| 无障碍（65–96） | 0 | 0 | 0 | 4（66、74、82、90） | 28 |

旧对读的两处错误已修订：① 旧判定 `a ? 'same' : b ? 'same' : 'neither'` 把单边获准计成「一致」（实测照明页「仅历史公开/仅新版公开」计数恒为 0，35/37/38 被错判一致，基线截图存 `docs/compare-verification/baseline/`）；② 分类计数改为由本议程全部 32 个原编号的完整对照计算，过滤后徽章与摘要计数不变。

## 2. 目录与数据流

```
materials/                     # 内部材料（保留内审原件，不发布、不打进 dist）
  transcripts.json             # 合成内部来稿：public 标记、staff 内审批注、draftHtml 原稿（与附件权威数据一致）
  policy.json                  # 初版策略（无撤回、无版次收回），用于两阶段复现
  policy-next.json             # 更正策略（默认）：withdrawn=[17]，B 版 editionDenied=[35]
prepare.mjs                    # 唯一发布管线：资格过滤 + 内审剥离 → public/captions/（每槽仅 {id,start,end,text}）
public/
  captions/*.json              # 生成产物（每次重建前清空），随 vite 构建拷入 dist/
  replay.wav                   # 听证录音（音轨，不计入字幕变更量）
index.html                     # 根入口 = 本题对读 → src/main.tsx → src/CompareApp.tsx
compare.html                   # 对读别名入口 → src/compare.tsx → src/CompareApp.tsx
publication.html               # 已冻结主入口（单版公开记录）→ src/publication.tsx → src/App.tsx
src/compare-data.ts            # 对读数据加载、五类判定、字符级差异分段（只读取公开 JSON）
src/compare.css                # 对读样式（820×700 下左右两栏并排，窄屏堆叠）
scripts/verify.mjs             # 主入口两阶段 Playwright 验收（820×700 空缓存，6 视图 × 两阶段）
scripts/compare-verify.mjs     # 对读走查验收（题目顺序 + 计数/资格/68KiB 预算/零泄露，46 项定点）
scripts/spotcheck.mjs          # 17/35 定点快速复核（initial | corrected）
docs/VERIFICATION.md           # 主入口验收记录（本次刷新）
docs/COMPARE_VERIFICATION.md   # 对读验收记录（走查、网络资料、等待、预算、泄露、旧缺陷复现）
docs/verification/             # 主入口 report.json、字节账目、12 张截图
docs/compare-verification/     # 对读 report.json、walkthrough.json、11 张截图、旧版基线
dist/                          # 独立静态托管的发布版（构建产物，含 index.html 与 compare.html）
```

公开数据布局（`dist/captions/`）：`layout.json` 为 `{"split":true,"zones":[0,1,2]}`；`A-0/A-1/A-2.json`、`B-0/B-1/B-2.json` 各含本议程 32 个槽位，元素严格为 `{id,start,end,text}`，不允许的槽位 `text:""`（编号与起止保留，不写任何理由）。

**资格规则**（`prepare.mjs` 实现，两个验收脚本独立重算）：槽位同时满足 ① 原件 `public===true`、② `id` 不在策略 `withdrawn`、③ `id` 不在该版 `editionDenied` 时才写入原话；否则 `text:""`。`staff`、`draftHtml`、`public` 标记等内部字段不出现在任何输出中。

## 3. 本地开发、构建与一键验证

要求 Node 22（随题环境为 `/opt/node-22`，npm 源已配 npmmirror）、Python 3.12（`serve.py` 仅用标准库）；浏览器用已缓存的 Playwright Chromium（chromium-1255）。

```bash
npm ci                       # 安装依赖（容器内可加 PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1，浏览器已预装）
npm run dev                  # 本地开发 http://127.0.0.1:5173/（根路径即对读）；单版主入口 /publication.html；对读别名 /compare.html
npm run typecheck            # TypeScript 严格检查（含 vite.config.ts）
npm run build                # 先跑 prepare.mjs（默认更正策略 policy-next）再 vite 多入口构建 → dist/
npm run serve:dist           # Python 静态服务器托管 dist/（http://127.0.0.1:8765）
```

策略选择（`prepare.mjs` 默认 `materials/policy-next.json`，可用环境变量覆盖）：

```bash
CAPTION_POLICY=materials/policy.json npm run build        # 初版空策略发行
CAPTION_POLICY=materials/policy-next.json npm run build    # 更正发行（默认）
# 或便捷脚本：npm run publish:initial / npm run publish:correction
```

**本题对读验证（推荐，一键复现题目走查）**：

```bash
npm run verify:compare
```

该命令自动构建更正版、起静态服务、以 **820×700 空缓存全新 Chromium 上下文**打开根路径 `/`（对读应用，`/compare.html` 同构），依次执行：照明全部 → 更正（33）→ 仅历史公开（35、37）→ 仅新版公开（38）→ 两版均空（34/42/50/58）→ 交通两版均空（2/10/17/18/26，含第 17 条撤回）→ 交通一致（27 条，含第 3 条 `<东厅>`、`A & B` 字面渲染）→ 无障碍 → 返回照明 → 经 `/publication.html` 链接往返；并记录每个字幕响应体字节（上限 **68 KiB**，实测最大 5867 B）、每次完整结果等待、24 条网络资料与 27 条两边共用原话，执行响应体/DOM 零泄露扫描与内部路径 404 复核。**本次实际运行退出码 0，46/46 定点核对通过，`failures: []`，零泄露**；明细见 `docs/COMPARE_VERIFICATION.md` 与 `docs/compare-verification/report.json`、`walkthrough.json`。

**主入口两阶段回归**：

```bash
npm run verify               # 初版/更正两次构建 + 各一个 820×700 空缓存会话走两版三区 6 视图
node scripts/spotcheck.mjs corrected   # 第 17/35 条定点快速复核（需先构建对应策略）
```

最近一次 `npm run verify` 实际结果：退出码 0、`failures: []`；初版公开 166 条（A 83 + B 83）/留空 26，更正后公开 163 条（A 82 + B 81）/留空 29；明细见 `docs/VERIFICATION.md`、`docs/verification/report.json`。

## 4. 更正流程（发布员操作）

1. 以新决定替换策略：`cp materials/policy-next.json materials/policy.json`（或直接用 `CAPTION_POLICY` 指定，二者等价）。
2. 在同一仓库执行 `npm run build`，**重建同一公开目录 `dist/`**；`prepare.mjs` 会先清空 `public/captions/` 再重新生成，旧文件不会残留。
3. 将 `dist/` 整体发布到静态主机；Nginx 配置对 `/captions/` 发送 `Cache-Control: no-store`，保证撤回立即生效。

本次更正的语义：

- 第 **17** 条被撤回 → A、B 两版交通议程槽位 17 留空（32–34 秒编号起止保留）。
- 第 **35** 条仅由 **B 版**收回 → B 版照明议程槽位 35 留空；历史 **A 版**槽位 35 仍以当时获准文字、编号（35）与起止（68–70 秒）服务——对读中即「仅历史公开」。
- 来稿自身资格差异：第 37 条 B 版未批准（A 版获准，A 栏带正常原话；其内部批注不发布）；第 38 条 A 版未批准（B 版获准）——分别构成 37 的「仅历史公开」与 38 的「仅新版公开」。

## 5. 字幕变更量账目（初版 → 更正，按变更后文件字节计）

| 文件 | 初版字节 | 更正后字节 | 是否变化 |
| --- | ---: | ---: | --- |
| A-0.json | 5664 | 5510 | 是（槽位 17 留空） |
| A-1.json | 5633 | 5633 | 否（A-35 保留；A-38 本就来稿未批准） |
| A-2.json | 5867 | 5867 | 否 |
| B-0.json | 5664 | 5510 | 是（槽位 17 留空） |
| B-1.json | 5639 | 5476 | 是（槽位 35 留空） |
| B-2.json | 5867 | 5867 | 否 |
| layout.json | 30 | 30 | 否 |

变化文件合计 5510 + 5510 + 5476 = **16 496 B = 16.11 KiB ≤ 30 KiB**（`docs/verification/report.json.changedTotalBytes`）。对读页单条字幕响应体预算另按题目要求 ≤ 68 KiB，实测最大 5867 B。

## 6. Docker 一键启动

```bash
# 更正版（Dockerfile 默认 CAPTION_POLICY=materials/policy-next.json）
docker compose up --build -d          # 对读（根路径）http://127.0.0.1:8765/ ；对读别名 /compare.html ；单版主入口 /publication.html

# 初版
CAPTION_POLICY=materials/policy.json docker compose up --build -d
# 或：docker build --build-arg CAPTION_POLICY=materials/policy.json -t hearing-caption .
```

多阶段构建：Node 阶段 `npm ci` 后 `npm run build` 生成含 `index.html`（对读）、`compare.html`（对读别名）与 `publication.html`（单版记录）的 `dist/`，Nginx 阶段仅托管静态文件（见 `Dockerfile`、`nginx.conf`、`docker-compose.yml`）。`nginx.conf` 对 `/captions/` 发送 `no-store` 且 `try_files $uri =404`；三个 HTML 均为构建产出的真实文件，由 `location /` 直接命中。

> 本任务执行容器内没有 Docker CLI/守护进程，未实际构建镜像；已用与镜像内相同的 `npm ci`（锁文件同步校验通过）、`npm run build` 与 `serve.py`（同样托管 `dist/`）完成全部浏览器验收。

## 7. 测试账号

无。本站为公开静态资料与公开对读，不需要登录，也没有任何测试账号。

## 8. 独立静态托管与安全说明

`dist/` 为纯静态产物（三个 HTML 入口 + 带哈希的 JS/CSS + JSON + WAV，相对路径 `base: './'`），可整体上传 Nginx、OSS、CDN 等任意静态主机；建议对 `/captions/` 配置 `no-store` 以便更正即时生效。

安全不变量按 **（版次，编号）槽位**判定资格，而非按字符串全局禁用：同一句话可能在一版获准、另一版收回（如第 35 条）。所有原话经 React 文本节点渲染（无 `dangerouslySetInnerHTML`），尖括号/`&` 自动转义；`materials/` 与旧命名 `captions/A.json`、`captions/B.json` 在公开根目录均返回 404；公开响应体与渲染 DOM 中均不含未批准/撤回原话及 `staff`、`draftHtml`、`data-audience`、`内审`、`未公开样本` 等内部标记（两个验收脚本均自动扫描）。
