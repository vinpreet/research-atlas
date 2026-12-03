import { describe, expect, it } from 'vitest';
import {
  affiliationStatus,
  buildCandidates,
  buildRows,
  coauthorLinks,
  EMPTY_FILTERS,
  fieldBreakdown,
  filterWorks,
  maxCount,
  mergeWorks,
  selectBalanced,
  NO_UNIT,
  sortRows,
  subUnits,
  trendSeries,
} from '../src/lib/aggregate';
import { makeAuthor, makeWork } from './helpers';

const INST = 'I1';
const at = (id: string, name: string, lineage = [id]) => ({ id, name, lineage });

const authors = new Map(
  [
    makeAuthor({
      id: 'A1',
      name: 'Ada',
      hIndex: 40,
      lastKnown: [at('I1', 'Uni')],
      topics: [{ name: 'Robots', count: 9, field: 'Engineering' }],
    }),
    makeAuthor({
      id: 'A2',
      name: 'Bo',
      hIndex: 12,
      lastKnown: [at('I9', 'Lab', ['I9', 'I1'])],
      topics: [{ name: 'Gels', count: 3, field: 'Materials Science' }],
    }),
    makeAuthor({
      id: 'A3',
      name: 'Cy',
      lastKnown: [at('I7', 'Other')],
      affiliations: [{ ...at('I1', 'Uni'), years: [2010] }],
    }),
    makeAuthor({ id: 'A4', name: 'Di', lastKnown: [at('I7', 'Other')] }),
  ].map((a) => [a.id, a]),
);

const candidates = buildCandidates([
  [
    { id: 'A1', name: 'Ada', count: 10 },
    { id: 'A2', name: 'Bo', count: 4 },
    { id: 'A4', name: 'Di', count: 50 },
  ],
  [
    { id: 'A2', name: 'Bo', count: 7 },
    { id: 'A3', name: 'Cy', count: 2 },
  ],
]);

describe('buildCandidates', () => {
  it('merges keyword groups, keeps nulls for missing cells and ranks by total', () => {
    expect(candidates.map((c) => [c.id, c.counts, c.total])).toEqual([
      ['A4', [50, null], 50],
      ['A2', [4, 7], 11],
      ['A1', [10, null], 10],
      ['A3', [null, 2], 2],
    ]);
  });
});

describe('buildCandidates with complete keywords', () => {
  it('turns missing cells into true zeros when a keyword returned every author', () => {
    const c = buildCandidates(
      [[{ id: 'A1', name: 'Ada', count: 3 }], [{ id: 'A2', name: 'Bo', count: 1 }]],
      [true, false],
    );
    expect(c.find((x) => x.id === 'A2')!.counts).toEqual([0, 1]);
    expect(c.find((x) => x.id === 'A1')!.counts).toEqual([3, null]);
  });
});

describe('selectBalanced', () => {
  it('keeps a niche keyword represented next to a dominant one', () => {
    const big = Array.from({ length: 10 }, (_, i) => ({
      id: `B${i}`,
      name: `B${i}`,
      counts: [100 - i, 0],
      total: 100 - i,
    }));
    const niche = { id: 'N1', name: 'N1', counts: [0, 2], total: 2 };
    const picked = selectBalanced([...big, niche], 4).map((x) => x.id);
    expect(picked).toContain('N1');
    expect(picked).toHaveLength(4);
    expect(picked.slice(0, 3)).toEqual(['B0', 'B1', 'B2']);
  });
  it('is a plain top-n for a single keyword', () => {
    expect(
      selectBalanced(
        candidates.slice(0, 3).map((c) => ({ ...c, counts: [c.total] })),
        2,
      ),
    ).toHaveLength(2);
  });
});

describe('affiliation', () => {
  it('classifies current, former and external authors via lineage', () => {
    expect(affiliationStatus(authors.get('A1')!, INST)).toBe('current');
    expect(affiliationStatus(authors.get('A2')!, INST)).toBe('current');
    expect(affiliationStatus(authors.get('A3')!, INST)).toBe('former');
    expect(affiliationStatus(authors.get('A4')!, INST)).toBeNull();
  });

  it('finds sub-units below the institution but not the institution itself', () => {
    expect(subUnits(authors.get('A2')!, INST)).toEqual([{ id: 'I9', name: 'Lab' }]);
    expect(subUnits(authors.get('A1')!, INST)).toEqual([]);
  });

  it('buildRows drops external co-authors and optionally former affiliates', () => {
    const all = buildRows(candidates, authors, INST, { includeFormer: true });
    expect(all.map((r) => r.id)).toEqual(['A2', 'A1', 'A3']);
    const current = buildRows(candidates, authors, INST, { includeFormer: false });
    expect(current.map((r) => r.id)).toEqual(['A2', 'A1']);
  });
});

describe('sortRows', () => {
  const rows = buildRows(candidates, authors, INST, { includeFormer: true });
  it('sorts by keyword column, treating missing cells as lowest', () => {
    expect(sortRows(rows, { key: 'kw0', dir: 'desc' }).map((r) => r.id)).toEqual([
      'A1',
      'A2',
      'A3',
    ]);
    expect(sortRows(rows, { key: 'kw1', dir: 'asc' }).map((r) => r.id)).toEqual(['A1', 'A3', 'A2']);
  });
  it('sorts by name and h-index', () => {
    expect(sortRows(rows, { key: 'name', dir: 'asc' }).map((r) => r.name)).toEqual([
      'Ada',
      'Bo',
      'Cy',
    ]);
    expect(sortRows(rows, { key: 'h', dir: 'desc' }).map((r) => r.id)).toEqual(['A1', 'A2', 'A3']);
  });
  it('does not mutate the input and maxCount reads the largest cell', () => {
    const before = rows.map((r) => r.id);
    sortRows(rows, { key: 'name', dir: 'desc' });
    expect(rows.map((r) => r.id)).toEqual(before);
    expect(maxCount(rows)).toBe(10);
  });
});

describe('breakdowns', () => {
  const rows = buildRows(candidates, authors, INST, { includeFormer: true });
  it('groups researchers into sub-units with an honest "no sub-unit" bucket last', async () => {
    const { unitBreakdown } = await import('../src/lib/aggregate');
    const { buckets, hasUnits } = unitBreakdown(rows);
    expect(hasUnits).toBe(true);
    expect(buckets[0]).toMatchObject({ name: 'Lab', researchers: 1, works: 11 });
    expect(buckets.at(-1)).toMatchObject({ name: NO_UNIT, researchers: 2, synthetic: true });
  });
  it('groups by primary topic field', () => {
    expect(
      fieldBreakdown(rows)
        .map((b) => b.name)
        .sort(),
    ).toEqual(['Engineering', 'Materials Science', 'Unclassified'].sort());
  });
});

describe('trendSeries', () => {
  it('fills missing years with zeros inside the window', () => {
    const t = trendSeries(
      [
        {
          keyword: 'a',
          yearGroups: [
            { id: '2020', name: '2020', count: 4 },
            { id: '2022', name: '2022', count: 1 },
            { id: '1999', name: '1999', count: 99 },
          ],
        },
        { keyword: 'b', yearGroups: [] },
      ],
      { from: 2020, to: 2023 },
    );
    expect(t.years).toEqual([2020, 2021, 2022, 2023]);
    expect(t.series[0]).toEqual({ keyword: 'a', values: [4, 0, 1, 0], total: 5 });
    expect(t.series[1]!.values).toEqual([0, 0, 0, 0]);
    expect(t.max).toBe(4);
  });
});

describe('works', () => {
  const w1 = makeWork({
    id: 'W1',
    year: 2015,
    citedBy: 5,
    isOa: true,
    keywords: ['a'],
    authors: [{ id: 'A1', name: 'Ada', atInstitution: true }],
  });
  const w2 = makeWork({
    id: 'W2',
    year: 2021,
    citedBy: 50,
    keywords: ['b'],
    authors: [
      { id: 'A2', name: 'Bo', atInstitution: true },
      { id: 'A1', name: 'Ada', atInstitution: true },
    ],
  });
  const w3 = makeWork({ id: 'W3', year: null, citedBy: 1, keywords: ['a'] });

  it('mergeWorks unions the keywords of duplicate works', () => {
    const pool = mergeWorks(new Map(), [w1, w2]);
    const merged = mergeWorks(pool, [{ ...w1, keywords: ['b'] }]);
    expect(merged.get('W1')!.keywords).toEqual(['a', 'b']);
    expect(merged.size).toBe(2);
    expect(pool.get('W1')!.keywords).toEqual(['a']);
  });

  it('filterWorks applies keyword, author, year and OA filters, most-cited first', () => {
    const all = [w1, w2, w3];
    expect(filterWorks(all, EMPTY_FILTERS).map((w) => w.id)).toEqual(['W2', 'W1', 'W3']);
    expect(filterWorks(all, { ...EMPTY_FILTERS, keyword: 'a' }).map((w) => w.id)).toEqual([
      'W1',
      'W3',
    ]);
    expect(filterWorks(all, { ...EMPTY_FILTERS, author: 'A1' }).map((w) => w.id)).toEqual([
      'W2',
      'W1',
    ]);
    expect(filterWorks(all, { ...EMPTY_FILTERS, yearFrom: 2016 }).map((w) => w.id)).toEqual(['W2']);
    expect(filterWorks(all, { ...EMPTY_FILTERS, oaOnly: true }).map((w) => w.id)).toEqual(['W1']);
  });

  it('coauthorLinks counts shared papers among mapped researchers only', () => {
    expect(coauthorLinks([w1, w2], new Set(['A1', 'A2']))).toEqual([
      { a: 'A1', b: 'A2', weight: 1 },
    ]);
    expect(coauthorLinks([w2], new Set(['A1']))).toEqual([]);
  });
});
