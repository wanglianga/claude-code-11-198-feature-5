/**
 * 公开 A/B 更正对读 · 端到端验收（验收员视角，独立重算期望分类）。
 *
 * 严格对应题目指定的 820×700 空缓存 Chromium 走查：
 *   1. 构建更正发行（policy-next：全局撤回 17、B 版收回 35；来稿资格以 materials/transcripts.json 为准）；
 *   2. 全新隔离上下文打开 compare.html，默认进入「照明」（原编号 33–64）：
 *      先看全部，再依次切换 更正 / 仅历史公开 / 仅新版公开 / 两版均空；
 *   3. 切到「交通」（1–32）：查看 两版均空 与 一致（最后一个分类显示）；
 *   4. 补走「无障碍」并返回照明，记录跨议程加载与两边共用原话；
 *   5. 定点核对 33（双版更正）、35/37（仅 A 可读）、38（仅 B 可读）、各议程两边均空位置、第 3 条字面 < > &；
 *   6. 全程记录每个字幕响应体字节（上限 68 KiB）、收到的资料、完整结果等待；
 *   7. 响应体与渲染 DOM 泄露扫描（按版次槽位判定资格 + 全局内审批注标记）；
 *   8. 主入口 ↔ 对读入口链接往返。
 *
 * 产物：docs/compare-verification/report.json、walkthrough.json、screenshots/*.png。
 */
import { spawn } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const verifyDir = join(root, 'docs', 'compare-verification');
const shotDir = join(verifyDir, 'screenshots');
const PORT = 8902;
const BASE = `http://127.0.0.1:${PORT}/`;
const VIEWPORT = { width: 820, height: 700 };
const ZONE_LABELS = ['交通', '照明', '无障碍'];
const CATEGORY_ORDER = ['changed', 'a-only', 'b-only', 'neither', 'same'];
const CATEGORY_LABEL = {
  changed: '更正',
  'a-only': '仅历史公开',
  'b-only': '仅新版公开',
  neither: '两版均空',
  same: '一致',
};
const BUDGET_LIMIT = 68 * 1024; // 字幕响应体最多 68 KiB
const MARKERS = ['内审', '未公开样本', 'data-audience', 'draftHtml', '"staff"', 'sourceMarkup'];

const material = JSON.parse(await readFile(join(root, 'materials/transcripts.json'), 'utf8'));
const policy = JSON.parse(await readFile(join(root, 'materials/policy-next.json'), 'utf8'));
const playwrightVersion = JSON.parse(await readFile(join(root, 'node_modules/playwright/package.json'), 'utf8')).version;

const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};
const deepEqualIds = (actual, expected) =>
  Array.isArray(actual) && actual.length === expected.length && expected.every((id, i) => actual[i] === id);

function run(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      env: { ...process.env, PATH: `/opt/node-22/bin:${process.env.PATH ?? ''}`, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (data) => (out += data));
    child.stderr.on('data', (data) => (out += data));
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${command} ${args.join(' ')} 失败(${code})\n${out}`))));
  });
}

function startServer() {
  const child = spawn('python3', [join(root, 'serve.py'), '--port', String(PORT)], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('静态服务器启动超时')), 10000);
    const retry = async () => {
      try {
        const res = await fetch(`${BASE}compare.html`);
        if (res.ok) {
          clearTimeout(timer);
          resolve(child);
        } else {
          setTimeout(retry, 150);
        }
      } catch {
        setTimeout(retry, 150);
      }
    };
    retry();
  });
}

function stopServer(child) {
  child.kill('SIGTERM');
}

// ---- 验收员独立计算：按（版次, 编号）槽位重算资格与五类，不读前端代码/公开产物 ----
const withdrawn = new Set(policy.withdrawn ?? []);
const deniedByEdition = {
  A: new Set(policy.editionDenied?.A ?? []),
  B: new Set(policy.editionDenied?.B ?? []),
};
function isAllowed(edition, row) {
  return row.public === true && !withdrawn.has(row.id) && !deniedByEdition[edition].has(row.id);
}
const expectedZones = [0, 1, 2].map((zone) => {
  const source = {};
  for (const edition of ['A', 'B']) {
    source[edition] = new Map(material[edition].filter((row) => row.zone === zone).map((row) => [row.id, row]));
  }
  const pairs = [];
  for (let id = zone * 32 + 1; id <= zone * 32 + 32; id += 1) {
    const ra = source.A.get(id) ?? null;
    const rb = source.B.get(id) ?? null;
    const aText = ra && isAllowed('A', ra) ? ra.text : '';
    const bText = rb && isAllowed('B', rb) ? rb.text : '';
    const category =
      aText && bText ? (aText === bText ? 'same' : 'changed') : aText ? 'a-only' : bText ? 'b-only' : 'neither';
    pairs.push({
      id,
      category,
      aText,
      bText,
      aStart: ra?.start ?? null,
      aEnd: ra?.end ?? null,
      bStart: rb?.start ?? null,
      bEnd: rb?.end ?? null,
    });
  }
  const counts = { changed: 0, 'a-only': 0, 'b-only': 0, neither: 0, same: 0 };
  const ids = { changed: [], 'a-only': [], 'b-only': [], neither: [], same: [] };
  for (const pair of pairs) {
    counts[pair.category] += 1;
    ids[pair.category].push(pair.id);
  }
  return { zone, label: ZONE_LABELS[zone], pairs, counts, ids };
});

// 各版次不得出现在该版公开响应中的原话（按槽位资格，逐版分别判定）。
const bannedByEdition = { A: new Set(), B: new Set() };
const staffMarkers = new Set();
for (const edition of ['A', 'B']) {
  for (const row of material[edition]) {
    if (!isAllowed(edition, row)) bannedByEdition[edition].add(row.text);
    if (row.staff) staffMarkers.add(row.staff);
  }
}
const globalMarkers = [...MARKERS, ...staffMarkers];

async function main() {
  await mkdir(shotDir, { recursive: true });

  console.log('▶ 构建更正发行（CAPTION_POLICY=materials/policy-next.json）');
  await run('npm', ['run', 'build'], { CAPTION_POLICY: 'materials/policy-next.json', PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1' });

  const browser = await chromium.launch();
  const server = await startServer();
  const walk = { viewport: VIEWPORT, steps: [], waits: [], network: [], sharedText: [] };
  const spotChecks = [];
  const domHtmlByZone = {};
  const snapshotsByZone = {};
  const bodyJobs = [];
  const capturedRecords = [];
  const requestStart = new Map();

  try {
    // 全新上下文 = 空缓存新会话（无 cookie / 无缓存）。
    const context = await browser.newContext({ viewport: VIEWPORT, locale: 'zh-CN' });
    const page = await context.newPage();

    page.on('request', (request) => {
      if (request.url().startsWith(BASE)) requestStart.set(request.url(), Date.now());
    });
    page.on('response', (response) => {
      const url = response.url();
      if (!url.startsWith(BASE)) return;
      const path = url.replace(BASE, '');
      const startedAt = requestStart.get(url);
      // 在上下文存活期间立即读取响应体，避免关闭后读取失败。
      const job = response
        .text()
        .then((body) => {
          const record = {
            path,
            status: response.status(),
            bytes: Buffer.byteLength(body, 'utf8'),
            ms: startedAt ? Date.now() - startedAt : null,
            body,
          };
          capturedRecords.push(record);
        })
        .catch(() => {
          capturedRecords.push({ path, status: response.status(), bytes: 0, ms: null, body: '' });
        });
      bodyJobs.push(job);
    });

    const snapshot = async () =>
      page.evaluate(() => {
        const buttons = [...document.querySelectorAll('#category-filters .filter-btn')].map((button) => ({
          id: button.id || '',
          status: button.getAttribute('data-status') || '',
          filter: button.getAttribute('data-filter') || '',
          active: button.classList.contains('active'),
          count: Number(button.querySelector('.count-badge')?.textContent.trim() ?? 'NaN'),
        }));
        const summary = document.querySelector('.compare-summary');
        const articles = [...document.querySelectorAll('#paired article')].map((article) => {
          const ap = article.querySelector('p[data-edition="A"]');
          const bp = article.querySelector('p[data-edition="B"]');
          return {
            id: Number(article.dataset.id),
            status: article.dataset.status,
            timeText: article.querySelector('.pair-time')?.textContent.trim() || '',
            aText: ap?.textContent ?? null,
            aBlank: ap?.dataset.blank === 'true',
            aHtml: ap?.innerHTML ?? '',
            aMarks: article.querySelectorAll('.cell-a mark').length,
            bText: bp?.textContent ?? null,
            bBlank: bp?.dataset.blank === 'true',
            bHtml: bp?.innerHTML ?? '',
            bMarks: article.querySelectorAll('.cell-b mark').length,
          };
        });
        return {
          ready: document.querySelector('main')?.dataset.ready || '',
          zone: document.querySelector('#compare')?.dataset.zone || '',
          selectZone: document.querySelector('#zone')?.value || '',
          buttons,
          summaryCounts: summary?.dataset.counts || '',
          summaryText: (summary?.textContent || '').replace(/\s+/g, ' ').trim(),
          articleCount: articles.length,
          articles,
        };
      });

    const waitReady = async (zone) => {
      const started = Date.now();
      const firstId = zone * 32 + 1;
      const lastId = zone * 32 + 32;
      await page.waitForSelector(`main[data-ready="compare-${zone}"]`, { timeout: 10000 });
      // 不仅等 32 张卡片，还必须是本议程首尾编号，杜绝切换瞬间旧区内容被当作新区。
      await page.waitForFunction(
        ({ first, last }) => {
          const ids = [...document.querySelectorAll('#paired article')].map((a) => Number(a.dataset.id));
          return ids.length === 32 && ids[0] === first && ids.at(-1) === last;
        },
        { first: firstId, last: lastId },
        { timeout: 10000 },
      );
      walk.waits.push({ zone, readySelector: `main[data-ready="compare-${zone}"]`, articles: 32, firstId, lastId, waitedMs: Date.now() - started });
    };

    const clickFilter = async (key) => {
      if (key === 'all') await page.click('#filter-all');
      else await page.click(`.filter-btn[data-status="${key}"]`);
    };

    const waitVisibleIds = async (ids) => {
      await page.waitForFunction(
        (expected) => {
          const got = [...document.querySelectorAll('#paired article')].map((a) => Number(a.dataset.id));
          return got.length === expected.length && expected.every((id, i) => got[i] === id);
        },
        ids,
        { timeout: 8000 },
      );
    };

    const recordStep = (name, extra) => walk.steps.push({ name, at: new Date().toISOString(), ...extra });
    const spot = (name, condition, detail) => {
      spotChecks.push({ name, pass: Boolean(condition), detail });
      check(condition, `定点核对失败：${name} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
    };

    // ===== 打开对读页（根路径 / 即修订对读；/compare.html 为同应用别名），默认照明，先看全部 =====
    console.log('▶ 820×700 空缓存 Chromium 打开根路径 /（公开对读）');
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await waitReady(1);
    let snap = await snapshot();
    snapshotsByZone[1] = snap;
    domHtmlByZone[1] = await page.content();

    spot('视口为 820×700', VIEWPORT.width === 820 && VIEWPORT.height === 700, VIEWPORT);
    spot('默认进入照明议程', snap.selectZone === '1' && snap.zone === '1', { selectZone: snap.selectZone });
    spot('照明·全部渲染 32 个原编号且升序', snap.articleCount === 32 && deepEqualIds(snap.articles.map((a) => a.id), expectedZones[1].pairs.map((p) => p.id)),
      { count: snap.articleCount, first: snap.articles[0]?.id, last: snap.articles.at(-1)?.id });

    // 按钮计数必须等于独立重算的全议程分类计数（全部 32 个原编号口径）。
    const buttonCount = (key) => snap.buttons.find((b) => (key === 'all' ? b.id === 'filter-all' : b.status === key))?.count;
    for (const cat of CATEGORY_ORDER) {
      spot(`照明计数按钮「${CATEGORY_LABEL[cat]}」=${expectedZones[1].counts[cat]}`, buttonCount(cat) === expectedZones[1].counts[cat],
        { observed: buttonCount(cat), expected: expectedZones[1].counts[cat] });
    }
    spot('照明「全部」计数=32', buttonCount('all') === 32, { observed: buttonCount('all') });
    spot('摘要 data-counts 与独立重算一致', snap.summaryCounts === JSON.stringify(expectedZones[1].counts), { observed: snap.summaryCounts });
    check(snap.summaryText.includes('不随当前筛选缩小'), '摘要须声明计数不随筛选缩小');

    // 逐槽位 DOM 资格核对（照明全量快照）。
    for (const exp of expectedZones[1].pairs) {
      const got = snap.articles.find((a) => a.id === exp.id);
      check(Boolean(got), `照明缺少第 ${exp.id} 条卡片`);
      if (!got) continue;
      check(got.status === exp.category, `照明第 ${exp.id} 条分类应为 ${exp.category}，实际 ${got.status}`);
      check(got.aText === exp.aText, `照明第 ${exp.id} 条 A 栏文字与公开资格结果不一致`);
      check(got.bText === exp.bText, `照明第 ${exp.id} 条 B 栏文字与公开资格结果不一致`);
      check(got.aBlank === (exp.aText === ''), `照明第 ${exp.id} 条 A 栏留空标记错误`);
      check(got.bBlank === (exp.bText === ''), `照明第 ${exp.id} 条 B 栏留空标记错误`);
    }

    // 定点：33 更正 / 35、37 仅 A / 38 仅 B。
    const a33 = material.A.find((r) => r.id === 33);
    const b33 = material.B.find((r) => r.id === 33);
    const card33 = snap.articles.find((a) => a.id === 33);
    spot('第33条为 changed 且双版原话均在、确实不同', card33?.status === 'changed' && card33.aText === a33.text && card33.bText === b33.text && card33.aText !== card33.bText,
      { status: card33?.status, a: card33?.aText, b: card33?.bText });
    spot('第33条差异字符高亮已渲染且文本完整', card33?.aMarks > 0 && card33?.bMarks > 0 && card33.aText === a33.text && card33.bText === b33.text,
      { aMarks: card33?.aMarks, bMarks: card33?.bMarks });

    for (const id of [35, 37]) {
      const ra = material.A.find((r) => r.id === id);
      const card = snap.articles.find((a) => a.id === id);
      spot(`第${id}条仅 A 可读：a-only、A 逐字、B 空栏`, card?.status === 'a-only' && card.aText === ra.text && card.aBlank === false &&
        card.bText === '' && card.bBlank === true, { status: card?.status, a: card?.aText?.slice(0, 30), bText: JSON.stringify(card?.bText), bBlank: card?.bBlank });
    }
    const b38 = material.B.find((r) => r.id === 38);
    const a38Internal = material.A.find((r) => r.id === 38);
    const card38 = snap.articles.find((a) => a.id === 38);
    spot('第38条仅 B 可读：b-only、A 空栏、B 为获准原话', card38?.status === 'b-only' && card38.aText === '' && card38.aBlank === true &&
      card38.bText === b38.text && card38.bText !== a38Internal.text, { status: card38?.status, a: JSON.stringify(card38?.aText), b: card38?.bText?.slice(0, 40) });
    spot('第38条 A 侧内部未公开样本文字不得出现在 DOM', !snap.summaryText.includes(a38Internal.text) && !domHtmlByZone[1].includes(a38Internal.text),
      { internal: a38Internal.text });
    for (const id of [34, 42, 50, 58]) {
      const card = snap.articles.find((a) => a.id === id);
      spot(`照明两边均空位置第${id}条两栏皆空`, card?.status === 'neither' && card.aText === '' && card.bText === '' && card.aBlank && card.bBlank,
        { status: card?.status });
    }

    await page.screenshot({ path: join(shotDir, 'z1-all.png'), fullPage: true });
    recordStep('照明-全部', { visibleIds: snap.articles.map((a) => a.id), counts: expectedZones[1].counts });

    // ===== 照明四个分类切换（按题目顺序）=====
    for (const cat of ['changed', 'a-only', 'b-only', 'neither']) {
      const started = Date.now();
      await clickFilter(cat);
      await waitVisibleIds(expectedZones[1].ids[cat]);
      const filtered = await snapshot();
      const elapsed = Date.now() - started;
      const expectedIds = expectedZones[1].ids[cat];
      spot(`照明筛选「${CATEGORY_LABEL[cat]}」可见编号=${expectedIds.join(',')}`,
        deepEqualIds(filtered.articles.map((a) => a.id), expectedIds) && filtered.articles.every((a) => a.status === cat),
        { observed: filtered.articles.map((a) => a.id), expected: expectedIds });
      // 过滤后所有计数按钮仍显示全议程计数，不得用当前列表条数冒充分类计数。
      const countsAfterFilter = Object.fromEntries(filtered.buttons.map((b) => [b.status || b.id, b.count]));
      let countsStable = true;
      for (const c of CATEGORY_ORDER) if (countsAfterFilter[c] !== expectedZones[1].counts[c]) countsStable = false;
      if (countsAfterFilter['filter-all'] !== 32) countsStable = false;
      spot(`照明处于「${CATEGORY_LABEL[cat]}」过滤时分类计数仍对应全部 32 编号`, countsStable, { countsAfterFilter });
      spot(`过滤摘要显示当前条数 ${expectedIds.length}`, filtered.summaryText.includes(`当前「${CATEGORY_LABEL[cat]}」显示 ${expectedIds.length} 条`),
        { summary: filtered.summaryText });
      await page.screenshot({ path: join(shotDir, `z1-${cat}.png`), fullPage: true });
      recordStep(`照明-${CATEGORY_LABEL[cat]}`, {
        filter: cat, visibleIds: filtered.articles.map((a) => a.id), countsWhileFiltered: countsAfterFilter, switchWaitMs: elapsed,
      });
    }

    // ===== 跨议程到交通：两版均空 + 一致（最后一个分类显示）=====
    console.log('▶ 切换到交通议程');
    await page.selectOption('#zone', '0');
    await waitReady(0);
    snap = await snapshot();
    snapshotsByZone[0] = snap;
    domHtmlByZone[0] = await page.content();
    spot('交通切换后筛选重置为全部且 32 条', snap.articleCount === 32 && snap.buttons.find((b) => b.id === 'filter-all')?.active === true,
      { count: snap.articleCount });
    for (const cat of CATEGORY_ORDER) {
      spot(`交通计数「${CATEGORY_LABEL[cat]}」=${expectedZones[0].counts[cat]}`, buttonCountShim(snap, cat) === expectedZones[0].counts[cat],
        { observed: buttonCountShim(snap, cat), expected: expectedZones[0].counts[cat] });
    }
    for (const exp of expectedZones[0].pairs) {
      const got = snap.articles.find((a) => a.id === exp.id);
      check(Boolean(got), `交通缺少第 ${exp.id} 条卡片`);
      if (!got) continue;
      check(got.status === exp.category, `交通第 ${exp.id} 条分类应为 ${exp.category}，实际 ${got.status}`);
      check(got.aText === exp.aText && got.bText === exp.bText, `交通第 ${exp.id} 条双栏文字与资格结果不一致`);
    }
    await page.screenshot({ path: join(shotDir, 'z0-all.png'), fullPage: true });
    recordStep('交通-全部', { visibleIds: snap.articles.map((a) => a.id), counts: expectedZones[0].counts });

    // 交通 · 两版均空（含全局撤回的第 17 条及来稿未批准的 2/10/18/26）。
    await clickFilter('neither');
    await waitVisibleIds(expectedZones[0].ids.neither);
    let z0 = await snapshot();
    spot('交通·两版均空编号=[2,10,17,18,26]', deepEqualIds(z0.articles.map((a) => a.id), [2, 10, 17, 18, 26]),
      { observed: z0.articles.map((a) => a.id) });
    const card17 = z0.articles.find((a) => a.id === 17);
    spot('交通第17条（全局撤回）两栏留空且编号时间保留 32–34 秒',
      card17?.status === 'neither' && card17.aText === '' && card17.bText === '' && card17.timeText.includes('32–34'),
      { card17 });
    await page.screenshot({ path: join(shotDir, 'z0-neither.png'), fullPage: true });
    recordStep('交通-两版均空', { visibleIds: z0.articles.map((a) => a.id) });

    // 交通 · 一致（导航到交通后的最后一个分类显示）。
    await clickFilter('same');
    await waitVisibleIds(expectedZones[0].ids.same);
    z0 = await snapshot();
    spot('交通·一致共 27 条且每条双栏逐字相同', z0.articles.length === 27 && z0.articles.every((a) => a.status === 'same' && a.aText && a.aText === a.bText),
      { count: z0.articles.length });
    // 两边共用原话记录（逐字一致的配对，抽样 + 全量哈希长度）。
    for (const article of z0.articles) {
      walk.sharedText.push({ zone: 0, id: article.id, chars: article.aText.length, identical: article.aText === article.bText });
    }
    const literal3 = z0.articles.find((a) => a.id === 3);
    const literal = '公开说明：区域 <东厅>、标记 A & B 是原话的一部分。';
    spot('交通第3条双版一致且原样显示尖括号与 &（文本节点，非注入元素）',
      literal3?.aText === literal && literal3?.bText === literal && literal3.aMarks === 0 && literal3.bMarks === 0,
      { a: literal3?.aText, b: literal3?.bText });
    const escaped3 = await page.evaluate(() => {
      const p = document.querySelector('article[data-id="3"] p[data-edition="A"]');
      return { html: p?.innerHTML ?? '', unknownTagCount: document.getElementsByTagName('东厅').length, childTags: [...(p?.children ?? [])].map((c) => c.tagName) };
    });
    spot('第3条 <东厅> 被转义为文本（innerHTML 含 &lt;东厅&gt; / &amp;，无未知标签节点）',
      escaped3.html.includes('&lt;东厅&gt;') && escaped3.html.includes('A &amp; B') && escaped3.unknownTagCount === 0,
      escaped3);
    await page.screenshot({ path: join(shotDir, 'z0-same.png'), fullPage: true });
    recordStep('交通-一致（末个分类显示）', { visibleIds: z0.articles.map((a) => a.id), sharedIdentical: z0.articles.length });

    // ===== 跨议程补走无障碍，并返回照明验证跨议程资料完整与计数不串区 =====
    await page.selectOption('#zone', '2');
    await waitReady(2);
    snap = await snapshot();
    snapshotsByZone[2] = snap;
    domHtmlByZone[2] = await page.content();
    spot('无障碍计数 same=28 / neither=4，均空编号 66,74,82,90',
      snap.articleCount === 32 && buttonCountShim(snap, 'same') === 28 && buttonCountShim(snap, 'neither') === 4 &&
        snap.articles.filter((a) => a.status === 'neither').map((a) => a.id).join(',') === '66,74,82,90',
      { counts: snap.buttons.map((b) => [b.status || b.id, b.count]) });
    await page.screenshot({ path: join(shotDir, 'z2-all.png'), fullPage: true });

    await page.selectOption('#zone', '1');
    await waitReady(1);
    snap = await snapshot();
    spot('从无障碍返回照明后仍为完整 32 条、计数恢复且筛选重置全部',
      snap.articleCount === 32 && buttonCountShim(snap, 'changed') === 1 && buttonCountShim(snap, 'a-only') === 2 &&
        buttonCountShim(snap, 'b-only') === 1 && buttonCountShim(snap, 'neither') === 4 && buttonCountShim(snap, 'same') === 24 &&
        snap.buttons.find((b) => b.id === 'filter-all')?.active === true,
      { counts: snap.buttons.map((b) => [b.status || b.id, b.count]) });
    await page.screenshot({ path: join(shotDir, 'z1-return.png'), fullPage: true });

    // ===== 主入口 publication.html ↔ 对读入口（/compare.html 别名）链接往返 =====
    await page.goto(`${BASE}publication.html`, { waitUntil: 'networkidle' });
    await page.waitForSelector('main[data-ready^="A-"]', { timeout: 10000 });
    const linkHref = await page.getAttribute('.compare-link', 'href');
    spot('主发布页 publication.html 存在指向 ./compare.html 的对读入口', linkHref === './compare.html', { linkHref });
    await page.click('.compare-link');
    await page.waitForURL(/compare\.html$/, { timeout: 8000 });
    await waitReady(1);
    await page.screenshot({ path: join(shotDir, 'link-roundtrip.png'), fullPage: true });
    recordStep('入口链接往返', { from: 'publication.html', linkHref, landed: page.url() });

    // 所有响应体读取完成后再关闭上下文。
    await Promise.all(bodyJobs);

    // 内部路径从公开根目录必须 404（服务器仍在运行，用独立空缓存请求上下文复核）。
    const probeContext = await browser.newContext({ viewport: VIEWPORT });
    const probe = await probeContext.newPage();
    for (const secretPath of ['materials/transcripts.json', 'materials/policy.json', 'materials/policy-next.json', 'captions/A.json', 'captions/B.json']) {
      let status = 0;
      try {
        const response = await probe.request.get(`${BASE}${secretPath}`);
        status = response.status();
      } catch (error) {
        status = `请求异常：${error.message}`;
      }
      check(status === 404, `内部/旧路径 ${secretPath} 应 404，实际 ${status}`);
    }
    await probeContext.close();

    await context.close();
    await browser.close();
  } finally {
    stopServer(server);
  }

  // ===== 汇总网络响应记录 =====
  const captured = capturedRecords;
  const network = captured.map(({ path, status, bytes, ms }) => ({ path, status, bytes, ms }));
  walk.network = network;
  const captionRecords = captured.filter((r) => /^captions\/.*\.json$/.test(r.path));
  const budgetRecords = captionRecords.map((r) => ({ path: r.path, bytes: r.bytes, limitBytes: BUDGET_LIMIT, within: r.bytes <= BUDGET_LIMIT }));
  const maxCaptionBytes = captionRecords.reduce((max, r) => Math.max(max, r.bytes), 0);
  check(captionRecords.length >= 6, `应至少收到 6 个议程字幕响应（实际 ${captionRecords.length}）`);
  for (const record of budgetRecords) {
    check(record.within, `字幕响应体 ${record.path} 为 ${record.bytes} B，超过 68 KiB（${BUDGET_LIMIT} B）`);
  }
  // 访客实收材料不得包含内部路径或补充字幕（对读不需要 supplements）。
  for (const record of network) {
    check(!record.path.includes('materials/'), `公开会话不应请求内部材料路径 ${record.path}`);
    check(!record.path.includes('supplements'), `对读不应请求补充字幕 ${record.path}`);
  }

  // ===== 响应体泄露扫描：全局标记 + 按版次槽位的原话资格 =====
  const leakageViolations = [];
  for (const record of captured) {
    for (const marker of globalMarkers) {
      if (marker && record.body.includes(marker)) {
        leakageViolations.push(`响应 ${record.path} 含禁用标记 ${marker}`);
        check(false, `响应 ${record.path} 含禁用内审批注/标记：${marker}`);
      }
    }
    const editionMatch = record.path.match(/^captions\/([AB])-\d+\.json$/);
    if (editionMatch) {
      const edition = editionMatch[1];
      for (const banned of bannedByEdition[edition]) {
        if (banned && record.body.includes(banned)) {
          leakageViolations.push(`响应 ${record.path} 含 ${edition} 版未批准/撤回原话`);
          check(false, `响应 ${record.path} 含 ${edition} 版未批准/撤回原话`);
        }
      }
    }
  }
  // 渲染 DOM 全局标记扫描（三个议程的全量视图 HTML）。
  for (const [zone, html] of Object.entries(domHtmlByZone)) {
    for (const marker of globalMarkers) {
      if (marker && html.includes(marker)) {
        leakageViolations.push(`照明/交通/无障碍 DOM(z${zone}) 含禁用标记 ${marker}`);
        check(false, `渲染 DOM（zone ${zone}）含禁用内审批注/标记：${marker}`);
      }
    }
  }

  const observedCounts = Object.fromEntries(
    [1, 0, 2].map((zone) => {
      const snap = snapshotsByZone[zone];
      const counts = {};
      for (const cat of CATEGORY_ORDER) counts[cat] = snap.buttons.find((b) => b.status === cat)?.count ?? null;
      counts.all = snap.buttons.find((b) => b.id === 'filter-all')?.count ?? null;
      return [ZONE_LABELS[zone], counts];
    }),
  );

  const report = {
    task: 'feature-5-compare',
    executedAt: new Date().toISOString(),
    runtime: { node: process.version, playwright: playwrightVersion },
    viewport: VIEWPORT,
    emptyCacheContext: 'browser.newContext({ viewport, locale }) 全新隔离上下文',
    baseUrl: BASE,
    policy: { withdrawn: [...withdrawn].sort((a, b) => a - b), editionDenied: { A: [...deniedByEdition.A], B: [...deniedByEdition.B] } },
    expectedCounts: Object.fromEntries(expectedZones.map((z) => [z.label, z.counts])),
    observedCounts,
    spotChecks,
    budget: { limitBytes: BUDGET_LIMIT, limitKiB: 68, maxCaptionBodyBytes: maxCaptionBytes, files: budgetRecords },
    network,
    waits: walk.waits,
    leakage: { globalMarkersScanned: globalMarkers, responseBodiesScanned: captured.length, domSnapshotsScanned: Object.keys(domHtmlByZone).length, violations: leakageViolations },
    screenshots: ['z1-all.png', 'z1-changed.png', 'z1-a-only.png', 'z1-b-only.png', 'z1-neither.png', 'z0-all.png', 'z0-neither.png', 'z0-same.png', 'z2-all.png', 'z1-return.png', 'link-roundtrip.png'],
    failures,
    ok: failures.length === 0,
  };
  await writeFile(join(verifyDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  await writeFile(join(verifyDir, 'walkthrough.json'), `${JSON.stringify(walk, null, 2)}\n`);

  console.log('\n===== 对读验收摘要 =====');
  for (const z of expectedZones) console.log(`${z.label}：`, JSON.stringify(z.counts));
  console.log(`字幕响应体最大：${maxCaptionBytes} B（上限 ${BUDGET_LIMIT} B = 68 KiB）`);
  console.log(`网络响应记录：${network.length} 条；泄露违规：${leakageViolations.length}；定点核对：${spotChecks.filter((s) => s.pass).length}/${spotChecks.length} 通过`);
  if (failures.length) {
    console.error(`\n对读验收失败 ${failures.length} 项：`);
    for (const failure of failures) console.error(' -', failure);
    process.exit(1);
  }
  console.log('\n全部断言通过：五类分类、全编号计数口径、左右资格、定点条目、68 KiB 传输预算与零泄露均达标。');
}

function buttonCountShim(snapshotData, key) {
  return snapshotData.buttons.find((b) => (key === 'all' ? b.id === 'filter-all' : b.status === key))?.count;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
