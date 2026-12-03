import { MAX_KEYWORDS } from '../config';
import { sanitizeKeyword } from '../api/openalex';
import { EMPTY_FILTERS, type SortSpec, type WorkFilters } from './aggregate';

/**
 * Everything needed to reproduce a view lives in the query string, so any view can be shared
 * as a link. Defaults are omitted to keep URLs short.
 *
 *   ?inst=I63966007&kw=robotics&kw=soft+materials&sort=kw1.desc&top=25&fkw=robotics
 *    &fa=A5066830185&y0=2015&y1=2024&oa=1&former=0
 */
export interface AtlasState {
  inst: string | null;
  keywords: string[];
  sort: SortSpec;
  top: number;
  includeFormer: boolean;
  filters: WorkFilters;
}

export const TOP_OPTIONS = [10, 25, 50] as const;

export const DEFAULT_STATE: AtlasState = {
  inst: null,
  keywords: [],
  sort: { key: 'total', dir: 'desc' },
  top: 25,
  includeFormer: true,
  filters: EMPTY_FILTERS,
};

const INST_RE = /^I\d{1,15}$/;
const AUTHOR_RE = /^A\d{1,15}$/;
const MIN_YEAR = 1800;
const MAX_YEAR = 2100;

export function normalizeKeywords(raw: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of raw) {
    const k = sanitizeKeyword(r).toLocaleLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(k);
    if (out.length >= MAX_KEYWORDS) break;
  }
  return out;
}

function parseYear(v: string | null): number | null {
  if (v == null || !/^\d{4}$/.test(v)) return null;
  const n = Number(v);
  return n >= MIN_YEAR && n <= MAX_YEAR ? n : null;
}

function parseSort(v: string | null, keywordCount: number): SortSpec {
  if (!v) return DEFAULT_STATE.sort;
  const m = /^(total|name|h|kw(\d))\.(asc|desc)$/.exec(v);
  if (!m) return DEFAULT_STATE.sort;
  if (m[2] !== undefined && Number(m[2]) >= keywordCount) return DEFAULT_STATE.sort;
  return { key: m[1] as SortSpec['key'], dir: m[3] as SortSpec['dir'] };
}

export function parseState(search: string): AtlasState {
  const p = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const inst = p.get('inst')?.trim().toUpperCase() ?? null;
  // Accept both repeated `kw` params and a single comma-separated value.
  const keywords = normalizeKeywords(p.getAll('kw').flatMap((k) => k.split(',')));
  let yearFrom = parseYear(p.get('y0'));
  let yearTo = parseYear(p.get('y1'));
  if (yearFrom != null && yearTo != null && yearFrom > yearTo)
    [yearFrom, yearTo] = [yearTo, yearFrom];
  const fkw = p.get('fkw');
  const fa = p.get('fa')?.trim().toUpperCase() ?? null;
  const top = Number(p.get('top'));
  return {
    inst: inst && INST_RE.test(inst) ? inst : null,
    keywords,
    sort: parseSort(p.get('sort'), keywords.length),
    top: (TOP_OPTIONS as readonly number[]).includes(top) ? top : DEFAULT_STATE.top,
    includeFormer: p.get('former') !== '0',
    filters: {
      keyword: fkw && keywords.includes(fkw.toLocaleLowerCase()) ? fkw.toLocaleLowerCase() : null,
      author: fa && AUTHOR_RE.test(fa) ? fa : null,
      yearFrom,
      yearTo,
      oaOnly: p.get('oa') === '1',
    },
  };
}

export function serializeState(s: AtlasState): string {
  const p = new URLSearchParams();
  if (s.inst) p.set('inst', s.inst);
  s.keywords.forEach((k) => p.append('kw', k));
  if (s.sort.key !== DEFAULT_STATE.sort.key || s.sort.dir !== DEFAULT_STATE.sort.dir) {
    p.set('sort', `${s.sort.key}.${s.sort.dir}`);
  }
  if (s.top !== DEFAULT_STATE.top) p.set('top', String(s.top));
  if (!s.includeFormer) p.set('former', '0');
  const f = s.filters;
  if (f.keyword) p.set('fkw', f.keyword);
  if (f.author) p.set('fa', f.author);
  if (f.yearFrom != null) p.set('y0', String(f.yearFrom));
  if (f.yearTo != null) p.set('y1', String(f.yearTo));
  if (f.oaOnly) p.set('oa', '1');
  return p.toString();
}

/** Builds a full shareable URL for a state on top of the current location. */
export function shareUrl(s: AtlasState, location: { origin: string; pathname: string }): string {
  const qs = serializeState(s);
  return `${location.origin}${location.pathname}${qs ? `?${qs}` : ''}`;
}
