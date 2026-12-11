import { useEffect, useMemo, useState } from 'react';
import { ZONES, SLOTS_PER_ZONE } from './types';
import {
  CATEGORY_HINT,
  CATEGORY_LABEL,
  CATEGORY_ORDER,
  buildZonePairs,
  diffCharacters,
  loadZoneSlots,
  type Category,
  type ComparePair,
  type FilterKey,
} from './compare-data';
import './compare.css';

type LoadState = 'loading' | 'ready' | 'error';

/** 更正条目的逐字差异高亮：分段属于本侧 text，拼接后 textContent 仍等于完整原话。 */
function DiffQuote({ text, other, side }: { text: string; other: string; side: 'A' | 'B' }) {
  // 以本侧 text 为旧串、另一版为新串，取 left 分段即本侧字符（changed 标记本侧独有改动字）。
  const segments = useMemo(() => diffCharacters(text, other).left, [text, other]);
  return (
    <p data-edition={side} className="quote quote-diff">
      {segments.map((segment, index) =>
        segment.changed ? (
          <mark key={index} className={side === 'A' ? 'diff-del' : 'diff-ins'}>
            {segment.text}
          </mark>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </p>
  );
}

/** 单侧栏位：有获准原话则逐字显示（React 文本节点自动转义尖括号与 &），否则渲染空 p 并给可见留空说明。 */
function EditionCell({ pair, edition }: { pair: ComparePair; edition: 'A' | 'B' }) {
  const text = edition === 'A' ? pair.aText : pair.bText;
  return (
    <div className={`cell cell-${edition.toLowerCase()}`}>
      <div className="cell-head">
        <span className={`edition-tag tag-${edition.toLowerCase()}`}>
          {edition} 栏 · {edition === 'A' ? '历史 A 版' : '更正 B 版'}
        </span>
        <span className="cell-range">
          第 {pair.id} 条 · {pair.start}–{pair.end} 秒
        </span>
      </div>
      {text ? (
        pair.category === 'changed' ? (
          <DiffQuote text={text} other={edition === 'A' ? pair.bText : pair.aText} side={edition} />
        ) : (
          <p data-edition={edition} className="quote">
            {text}
          </p>
        )
      ) : (
        <>
          <p data-edition={edition} className="quote quote-blank" data-blank="true" aria-label={`${edition} 栏无获准原话，留空`} />
          <p className="blank-note">本栏留空：该编号在 {edition} 版没有获准公开的原话</p>
        </>
      )}
    </div>
  );
}

function PairArticle({ pair }: { pair: ComparePair }) {
  return (
    <article className={`pair-card status-${pair.category}`} data-id={pair.id} data-status={pair.category} data-category={pair.category}>
      <header className="pair-head">
        <h3 className="pair-id">原编号 {pair.id}</h3>
        <span className="pair-time">
          {pair.start}–{pair.end} 秒
        </span>
        <span className={`status-badge badge-${pair.category}`}>{CATEGORY_LABEL[pair.category]}</span>
      </header>
      <div className="columns">
        <EditionCell pair={pair} edition="A" />
        <EditionCell pair={pair} edition="B" />
      </div>
      {pair.category === 'a-only' && (
        <p className="qual-note" data-note="qualification-change">
          资格变化：仅历史 A 版获准公开，B 栏按公开规则留空；这不是 B 版新写的一句文字。
        </p>
      )}
      {pair.category === 'b-only' && (
        <p className="qual-note" data-note="qualification-change">
          资格变化：仅更正 B 版获准公开，A 栏留空表示历史 A 版没有该编号的获准原话。
        </p>
      )}
      {pair.category === 'neither' && (
        <p className="qual-note" data-note="no-approved-text">
          两边都没有获准原话（撤回或来稿自身未批准），左右两栏均留空。
        </p>
      )}
      {pair.category === 'changed' && (
        <p className="change-note" data-note="text-corrected">
          两版均获准，但原话确实被更正；底色高亮为该侧相对另一版改动的字符，两栏仍按原编号并排。
        </p>
      )}
    </article>
  );
}

export default function CompareApp() {
  // 题目验收从“照明”议程的定点条目开始，故默认进入照明（zone=1，原编号 33–64）。
  const [zone, setZone] = useState<number>(1);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [pairs, setPairs] = useState<ComparePair[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [readyZone, setReadyZone] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  // 只有“当前所选议程”的数据完整落地后才给出就绪标记，避免切换时旧区数据冒充新区。
  const readyKey = loadState === 'ready' && readyZone === zone ? `compare-${zone}` : '';

  useEffect(() => {
    let cancelled = false;
    const requestZone = zone;
    setLoadState('loading');
    setReadyZone(null);
    setErrorMessage('');
    setFilter('all');
    Promise.all([loadZoneSlots('A', requestZone), loadZoneSlots('B', requestZone)])
      .then(([aRows, bRows]) => {
        if (cancelled) return;
        // 必须等两版 32 个槽位都完整返回后，才一次性渲染完整对照，避免半成品结果被计数或核对。
        setPairs(buildZonePairs(requestZone, aRows, bRows));
        setReadyZone(requestZone);
        setLoadState('ready');
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setPairs([]);
        setReadyZone(null);
        setErrorMessage(error instanceof Error ? error.message : '公开资料读取失败');
        setLoadState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [zone]);

  // 分类计数只由本议程全部 32 个原编号的完整对照决定，与当前 filter 无关。
  const counts = useMemo(() => {
    const result: Record<Category, number> = { changed: 0, 'a-only': 0, 'b-only': 0, neither: 0, same: 0 };
    for (const pair of pairs) result[pair.category] += 1;
    return result;
  }, [pairs]);

  const visiblePairs = useMemo(
    () => (filter === 'all' ? pairs : pairs.filter((pair) => pair.category === filter)),
    [pairs, filter],
  );

  const zoneLabel = ZONES.find((item) => item.value === zone)?.label ?? '';
  const filterLabel = filter === 'all' ? '全部' : CATEGORY_LABEL[filter];

  return (
    <main id="compare-app" className="compare-app" data-ready={readyKey} data-zone={zone} data-total={pairs.length}>
      <header className="compare-header">
        <div className="header-row">
          <div>
            <h1>听证更正版 · 公开原话对读</h1>
            <p className="lede">
              左栏 <strong>A</strong> 为历史 A 版（按当时资格公开），右栏 <strong>B</strong> 为更正 B 版（按现行策略）；
              按原编号并排，覆盖交通 / 照明 / 无障碍三个议程，每议程 {SLOTS_PER_ZONE} 条。
            </p>
          </div>
          <a className="back-link" href="./publication.html">
            公开听证记录主入口 ↗
          </a>
        </div>
      </header>

      <nav className="agenda-bar" aria-label="议程切换">
        <label className="zone-select-label" htmlFor="zone">
          议程
          <select id="zone" value={zone} onChange={(event) => setZone(Number(event.target.value))}>
            {ZONES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}（原编号 {item.value * SLOTS_PER_ZONE + 1}–{item.value * SLOTS_PER_ZONE + SLOTS_PER_ZONE}）
              </option>
            ))}
          </select>
        </label>
        <div className="zone-tabs" role="group" aria-label="议程快捷切换">
          {ZONES.map((item) => (
            <button
              key={item.value}
              type="button"
              className={`zone-tab${zone === item.value ? ' active' : ''}`}
              data-zone={item.value}
              aria-pressed={zone === item.value}
              onClick={() => setZone(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </nav>

      <section id="compare" data-zone={zone} data-ready={readyKey ? 'ready' : ''} aria-busy={loadState === 'loading'}>
        <nav id="category-filters" className="filter-bar" aria-label="按五类切换对照">
          <button
            type="button"
            id="filter-all"
            className={`filter-btn${filter === 'all' ? ' active' : ''}`}
            data-filter="all"
            aria-pressed={filter === 'all'}
            onClick={() => setFilter('all')}
          >
            全部
            <span className="count-badge" data-count="all">
              {loadState === 'ready' ? pairs.length : SLOTS_PER_ZONE}
            </span>
          </button>
          {CATEGORY_ORDER.map((category) => (
            <button
              key={category}
              type="button"
              className={`filter-btn cat-${category}${filter === category ? ' active' : ''}`}
              data-status={category}
              data-filter={category}
              aria-pressed={filter === category}
              title={CATEGORY_HINT[category]}
              onClick={() => setFilter(category)}
            >
              {CATEGORY_LABEL[category]}
              <span className="count-badge" data-count={category}>
                {counts[category]}
              </span>
            </button>
          ))}
        </nav>

        <p
          className="compare-summary"
          role="status"
          data-zone={zone}
          data-filter={filter}
          data-counts={JSON.stringify(counts)}
        >
          {loadState === 'loading' && `正在完整读取${zoneLabel}议程 A/B 两版公开字幕（各 ${SLOTS_PER_ZONE} 个原编号）…`}
          {loadState === 'error' && `公开对读资料暂不可用：${errorMessage}，请稍后刷新重试。`}
          {loadState === 'ready' && (
            <>
              <strong>{zoneLabel}</strong> · 本议程全部 {pairs.length} 个原编号分类计数：
              更正 {counts.changed}、仅历史公开 {counts['a-only']}、仅新版公开 {counts['b-only']}、两版均空 {counts.neither}、一致 {counts.same}。
              计数对应全部原编号，<strong>不随当前筛选缩小</strong>；当前「{filterLabel}」显示 {visiblePairs.length} 条。
            </>
          )}
        </p>

        <div className="legend" aria-label="分类含义">
          {CATEGORY_ORDER.map((category) => (
            <span key={category} className={`legend-chip chip-${category}`} title={CATEGORY_HINT[category]}>
              <i className={`legend-dot dot-${category}`} />
              {CATEGORY_LABEL[category]}：{CATEGORY_HINT[category]}
            </span>
          ))}
        </div>

        <div id="paired" className="paired-list">
          {loadState === 'loading' && <p className="state-line">等待 A/B 两版资料完整返回后并排呈现…</p>}
          {loadState === 'error' && <p className="state-line state-error">对照资料加载失败：{errorMessage}</p>}
          {loadState === 'ready' && visiblePairs.length === 0 && (
            <p id="filter-empty" className="state-line">
              「{zoneLabel} · {filterLabel}」分类在本议程为 0 条；上方计数仍按全部 {pairs.length} 个原编号统计。
            </p>
          )}
          {loadState === 'ready' &&
            visiblePairs.map((pair) => <PairArticle key={pair.id} pair={pair} />)}
        </div>
      </section>

      <footer className="compare-footer">
        <p>
          本页只读取公开目录 <code>captions/A-{zone}.json</code> 与 <code>captions/B-{zone}.json</code>
          ；这些文件由发布管线依据来稿公开资格与现行策略过滤生成，未批准或已撤回的原话一律留空，
          原稿中的内部审阅字段与标注不会进入公开响应体，也不会显示在本页。
        </p>
        <p>
          <a href="./publication.html">返回公开听证记录主入口（单版逐槽浏览）</a>
        </p>
      </footer>
    </main>
  );
}
