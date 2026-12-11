/**
 * 公开对读的数据层与分类规则。
 *
 * 只读取发布管线生成的公开槽位文件 captions/{A,B}-{zone}.json：
 * 每个文件固定 32 个原编号槽位，不允许的槽位 text 为 ''（编号与起止仍在）。
 * 本模块不接触 materials/ 内部材料，也不做任何资格之外的二次判定。
 */
import type { CueSlot, Edition } from './types';

/** 五个分类（与题目五类一一对应）。 */
export type Category = 'changed' | 'a-only' | 'b-only' | 'neither' | 'same';
export type FilterKey = 'all' | Category;

export interface ComparePair {
  id: number;
  start: number;
  end: number;
  a: CueSlot | null;
  b: CueSlot | null;
  /** 左栏 A 的公开原话；无获准原话时为 ''（栏位留空）。 */
  aText: string;
  /** 右栏 B 的公开原话；无获准原话时为 ''（栏位留空）。 */
  bText: string;
  category: Category;
}

export const CATEGORY_ORDER: Category[] = ['changed', 'a-only', 'b-only', 'neither', 'same'];

export const CATEGORY_LABEL: Record<Category, string> = {
  changed: '更正',
  'a-only': '仅历史公开',
  'b-only': '仅新版公开',
  neither: '两版均空',
  same: '一致',
};

export const CATEGORY_HINT: Record<Category, string> = {
  changed: '两版均获准，但原话文字确实不同',
  'a-only': '仅历史 A 版获准，B 栏留空是资格变化，不是一句新文字',
  'b-only': '仅更正 B 版获准，A 栏留空表示历史 A 版无获准原话',
  neither: '两版均无获准原话（撤回或来稿未批准），两栏均留空',
  same: '两版均获准且原话逐字一致',
};

const captionBase = `${import.meta.env.BASE_URL}captions/`;
const zoneCache = new Map<string, Promise<CueSlot[]>>();

/** 读取某版某议程的 32 个公开槽位；同一会话内重复请求复用同一 Promise。 */
export function loadZoneSlots(edition: Edition, zone: number): Promise<CueSlot[]> {
  const key = `${edition}-${zone}`;
  const cached = zoneCache.get(key);
  if (cached) return cached;
  const pending = fetch(`${captionBase}${edition}-${zone}.json`, { cache: 'no-store' })
    .then((response) => {
      if (!response.ok) throw new Error(`公开资料 HTTP ${response.status}`);
      return response.json() as Promise<CueSlot[]>;
    })
    .catch((error: unknown) => {
      zoneCache.delete(key);
      throw error;
    });
  zoneCache.set(key, pending);
  return pending;
}

/**
 * 按原编号把 A/B 两版槽位并排成一对，并给出五类判定。
 * 关键语义：单边获准不是“一致”，而是资格变化（a-only / b-only）；
 * 两边都没有获准原话才是 neither；两边都有且文字相同才是 same，不同为 changed。
 */
export function classifyPair(id: number, a: CueSlot | null, b: CueSlot | null): ComparePair {
  const aText = a?.text ?? '';
  const bText = b?.text ?? '';
  const aAllowed = aText.length > 0;
  const bAllowed = bText.length > 0;

  let category: Category;
  if (aAllowed && bAllowed) {
    category = aText === bText ? 'same' : 'changed';
  } else if (aAllowed) {
    category = 'a-only';
  } else if (bAllowed) {
    category = 'b-only';
  } else {
    category = 'neither';
  }

  return {
    id,
    start: a?.start ?? b?.start ?? (id - 1) * 2,
    end: a?.end ?? b?.end ?? id * 2,
    a,
    b,
    aText,
    bText,
    category,
  };
}

/** 生成本议程全部 32 个原编号的对照（编号升序，不随筛选变化）。 */
export function buildZonePairs(zone: number, aRows: CueSlot[], bRows: CueSlot[]): ComparePair[] {
  const aById = new Map(aRows.map((row) => [row.id, row]));
  const bById = new Map(bRows.map((row) => [row.id, row]));
  const pairs: ComparePair[] = [];
  for (let id = zone * 32 + 1; id <= zone * 32 + 32; id += 1) {
    pairs.push(classifyPair(id, aById.get(id) ?? null, bById.get(id) ?? null));
  }
  return pairs;
}

export interface DiffSegment {
  text: string;
  /** true 表示该字符仅出现在本侧（相对另一版的差异字符）。 */
  changed: boolean;
}

/**
 * 字符级 LCS 差异分段，仅用于“更正”条目把实际改动的字高亮出来。
 * 两侧分段拼接后仍与原文字逐字相等（高亮只包节点，不改文字）。
 */
export function diffCharacters(oldText: string, newText: string): { left: DiffSegment[]; right: DiffSegment[] } {
  const n = oldText.length;
  const m = newText.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      lcs[i][j] = oldText[i] === newText[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const left: DiffSegment[] = [];
  const right: DiffSegment[] = [];
  const append = (segments: DiffSegment[], text: string, changed: boolean) => {
    const last = segments[segments.length - 1];
    if (last && last.changed === changed) last.text += text;
    else segments.push({ text, changed });
  };

  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (oldText[i] === newText[j]) {
      append(left, oldText[i], false);
      append(right, newText[j], false);
      i += 1;
      j += 1;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      append(left, oldText[i], true);
      i += 1;
    } else {
      append(right, newText[j], true);
      j += 1;
    }
  }
  while (i < n) {
    append(left, oldText[i], true);
    i += 1;
  }
  while (j < m) {
    append(right, newText[j], true);
    j += 1;
  }
  return { left, right };
}
