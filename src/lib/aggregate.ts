import type { Author, GroupCount, KeywordResult, Work } from '../api/types';

export type AffiliationStatus = 'current' | 'former' | 'unknown';

export interface Candidate {
  id: string;
  name: string;
  /** Per-keyword matched work counts; null = not among the top author groups for that keyword. */
  counts: Array<number | null>;
  total: number;
}

export interface HeatRow extends Candidate {
  author: Author | null;
  status: AffiliationStatus;
  units: Array<{ id: string; name: string }>;
}

export type SortKey = 'total' | 'name' | 'h' | `kw${number}`;
export interface SortSpec {
  key: SortKey;
  dir: 'asc' | 'desc';
}

/**
 * Merge per-keyword author groups into one candidate list, ranked by total matched works.
 * `complete[k]` means keyword k returned *every* author (fewer groups than the page limit), so
 * a missing cell is a true zero rather than "below the cut-off".
 */
export function buildCandidates(
  groupsByKeyword: GroupCount[][],
  complete: boolean[] = [],
): Candidate[] {
  const map = new Map<string, Candidate>();
  groupsByKeyword.forEach((groups, k) => {
    for (const g of groups) {
      let c = map.get(g.id);
      if (!c) {
        c = {
          id: g.id,
          name: g.name,
          counts: groupsByKeyword.map((_, i) => (complete[i] ? 0 : null)),
          total: 0,
        };
        map.set(g.id, c);
      }
      c.counts[k] = (c.counts[k] ?? 0) + g.count;
      c.total += g.count;
    }
  });
  return [...map.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

/**
 * Picks up to `n` items so that every keyword is represented: round-robin over keywords, each
 * time taking that keyword's strongest not-yet-picked item. Ranking purely by total would let
 * one big topic (e.g. "machine learning") crowd out a niche one (e.g. "biomimicry").
 */
export function selectBalanced<T extends Candidate>(items: T[], n: number): T[] {
  const k = items[0]?.counts.length ?? 0;
  if (k <= 1 || items.length <= n) return items.slice(0, n);
  const queues = Array.from({ length: k }, (_, i) =>
    items
      .filter((it) => (it.counts[i] ?? 0) > 0)
      .sort((a, b) => (b.counts[i] ?? 0) - (a.counts[i] ?? 0) || b.total - a.total),
  );
  const picked = new Set<T>();
  const cursors = new Array<number>(k).fill(0);
  let progressed = true;
  while (picked.size < n && progressed) {
    progressed = false;
    for (let i = 0; i < k && picked.size < n; i++) {
      const q = queues[i]!;
      while (cursors[i]! < q.length && picked.has(q[cursors[i]!]!)) cursors[i]!++;
      const next = q[cursors[i]!];
      if (next) {
        picked.add(next);
        progressed = true;
      }
    }
  }
  return items.filter((it) => picked.has(it));
}

function inLineage(lineage: string[], institutionId: string): boolean {
  return lineage.includes(institutionId);
}

/**
 * Group-by on works counts *every* author of a matching paper, including external co-authors.
 * We keep only people whose OpenAlex profile ties them to the institution.
 */
export function affiliationStatus(author: Author, institutionId: string): AffiliationStatus | null {
  if (author.lastKnown.some((u) => inLineage(u.lineage, institutionId))) return 'current';
  if (author.affiliations.some((u) => inLineage(u.lineage, institutionId))) return 'former';
  if (author.lastKnown.length === 0 && author.affiliations.length === 0) return 'unknown';
  return null;
}

/** Sub-units (labs, centres, hospitals…) below the institution in the OpenAlex hierarchy. */
export function subUnits(
  author: Author,
  institutionId: string,
): Array<{ id: string; name: string }> {
  const seen = new Set<string>();
  const out: Array<{ id: string; name: string }> = [];
  for (const u of [...author.lastKnown, ...author.affiliations]) {
    if (u.id !== institutionId && inLineage(u.lineage, institutionId) && !seen.has(u.id)) {
      seen.add(u.id);
      out.push({ id: u.id, name: u.name });
    }
  }
  return out;
}

export function buildRows(
  candidates: Candidate[],
  authors: Map<string, Author>,
  institutionId: string,
  opts: { includeFormer: boolean },
): HeatRow[] {
  const rows: HeatRow[] = [];
  for (const c of candidates) {
    const author = authors.get(c.id) ?? null;
    if (!author) continue;
    const status = affiliationStatus(author, institutionId);
    if (status === null) continue;
    if (status === 'former' && !opts.includeFormer) continue;
    rows.push({
      ...c,
      name: author.name || c.name,
      author,
      status,
      units: subUnits(author, institutionId),
    });
  }
  return rows;
}

export function sortRows(rows: HeatRow[], sort: SortSpec): HeatRow[] {
  const sign = sort.dir === 'asc' ? 1 : -1;
  const value = (r: HeatRow): number | string => {
    if (sort.key === 'total') return r.total;
    if (sort.key === 'name') return r.name.toLocaleLowerCase();
    if (sort.key === 'h') return r.author?.hIndex ?? -1;
    const idx = Number(sort.key.slice(2));
    return r.counts[idx] ?? -1;
  };
  return [...rows].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    const cmp =
      typeof va === 'string' && typeof vb === 'string'
        ? va.localeCompare(vb)
        : (va as number) - (vb as number);
    return cmp !== 0 ? cmp * sign : b.total - a.total || a.name.localeCompare(b.name);
  });
}

export function maxCount(rows: HeatRow[]): number {
  let max = 0;
  for (const r of rows) for (const c of r.counts) if (c != null && c > max) max = c;
  return max;
}

export interface Bucket {
  name: string;
  researchers: number;
  works: number;
  /** Synthetic buckets ("no sub-unit recorded") are drawn differently. */
  synthetic?: boolean;
}

export const NO_UNIT = 'Institution-level only (no sub-unit in OpenAlex)';

export function unitBreakdown(rows: HeatRow[]): { buckets: Bucket[]; hasUnits: boolean } {
  const map = new Map<string, Bucket>();
  const add = (name: string, works: number, synthetic = false) => {
    const b = map.get(name) ?? { name, researchers: 0, works: 0, synthetic };
    b.researchers++;
    b.works += works;
    map.set(name, b);
  };
  for (const r of rows) {
    if (r.units.length === 0) add(NO_UNIT, r.total, true);
    else r.units.forEach((u) => add(u.name, r.total));
  }
  const buckets = [...map.values()].sort(
    (a, b) =>
      Number(a.synthetic ?? false) - Number(b.synthetic ?? false) ||
      b.researchers - a.researchers ||
      b.works - a.works,
  );
  return { buckets, hasUnits: buckets.some((b) => !b.synthetic) };
}

/** Researchers grouped by the OpenAlex field of their most frequent topic. */
export function fieldBreakdown(rows: HeatRow[]): Bucket[] {
  const map = new Map<string, Bucket>();
  for (const r of rows) {
    const field = r.author?.topics[0]?.field ?? 'Unclassified';
    const b = map.get(field) ?? {
      name: field,
      researchers: 0,
      works: 0,
      synthetic: field === 'Unclassified',
    };
    b.researchers++;
    b.works += r.total;
    map.set(field, b);
  }
  return [...map.values()].sort((a, b) => b.researchers - a.researchers || b.works - a.works);
}

export interface TrendSeries {
  years: number[];
  series: Array<{ keyword: string; values: number[]; total: number }>;
  max: number;
}

export function trendSeries(
  results: Pick<KeywordResult, 'keyword' | 'yearGroups'>[],
  window: { from: number; to: number },
): TrendSeries {
  const years: number[] = [];
  for (let y = window.from; y <= window.to; y++) years.push(y);
  let max = 0;
  const series = results.map((r) => {
    const byYear = new Map(r.yearGroups.map((g) => [Number(g.id || g.name), g.count]));
    const values = years.map((y) => byYear.get(y) ?? 0);
    values.forEach((v) => (max = Math.max(max, v)));
    return { keyword: r.keyword, values, total: values.reduce((s, v) => s + v, 0) };
  });
  return { years, series, max };
}

export interface WorkFilters {
  keyword: string | null;
  author: string | null;
  yearFrom: number | null;
  yearTo: number | null;
  oaOnly: boolean;
}

export const EMPTY_FILTERS: WorkFilters = {
  keyword: null,
  author: null,
  yearFrom: null,
  yearTo: null,
  oaOnly: false,
};

/** Merges works into a pool keyed by id, unioning the keywords each work matched. */
export function mergeWorks(pool: Map<string, Work>, works: Work[]): Map<string, Work> {
  const next = new Map(pool);
  for (const w of works) {
    const existing = next.get(w.id);
    if (existing) {
      const kws = [...new Set([...existing.keywords, ...w.keywords])];
      next.set(w.id, { ...existing, keywords: kws });
    } else {
      next.set(w.id, w);
    }
  }
  return next;
}

export function filterWorks(works: Iterable<Work>, f: WorkFilters): Work[] {
  const out: Work[] = [];
  for (const w of works) {
    if (f.keyword && !w.keywords.includes(f.keyword)) continue;
    if (f.author && !w.authors.some((a) => a.id === f.author)) continue;
    if (f.yearFrom != null && (w.year == null || w.year < f.yearFrom)) continue;
    if (f.yearTo != null && (w.year == null || w.year > f.yearTo)) continue;
    if (f.oaOnly && !w.isOa) continue;
    out.push(w);
  }
  return out.sort((a, b) => b.citedBy - a.citedBy || (b.year ?? 0) - (a.year ?? 0));
}

export interface ResearcherLink {
  a: string;
  b: string;
  weight: number;
}

/** Co-authorship links among the given researchers, counted over the loaded works. */
export function coauthorLinks(works: Iterable<Work>, researcherIds: Set<string>): ResearcherLink[] {
  const map = new Map<string, ResearcherLink>();
  for (const w of works) {
    const ids = [
      ...new Set(
        w.authors.map((a) => a.id).filter((id): id is string => !!id && researcherIds.has(id)),
      ),
    ].sort();
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const key = `${ids[i]}|${ids[j]}`;
        const link = map.get(key) ?? { a: ids[i]!, b: ids[j]!, weight: 0 };
        link.weight++;
        map.set(key, link);
      }
    }
  }
  return [...map.values()].sort((x, y) => y.weight - x.weight);
}
