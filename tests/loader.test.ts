import { describe, expect, it } from 'vitest';
import { OpenAlexClient } from '../src/api/openalex';
import { buildRows } from '../src/lib/aggregate';
import { loadAtlas, loadMoreWorks } from '../src/state/loader';
import { jsonResponse, noSleep, routedFetch } from './helpers';

const OA = 'https://openalex.org/';

function fakeApi() {
  return routedFetch([
    [
      (u) => u.searchParams.get('group_by') === 'authorships.author.id',
      (u) => {
        const robotics = u.searchParams.get('filter')!.includes('robotics');
        return jsonResponse({
          meta: { count: robotics ? 120 : 30 },
          group_by: robotics
            ? [
                { key: `${OA}A1`, key_display_name: 'Ada', count: 40 },
                { key: `${OA}A9`, key_display_name: 'Visitor', count: 25 },
              ]
            : [{ key: `${OA}A1`, key_display_name: 'Ada', count: 5 }],
        });
      },
    ],
    [
      (u) => u.searchParams.get('group_by') === 'publication_year',
      () =>
        jsonResponse({
          meta: { count: 3 },
          group_by: [{ key: '2024', key_display_name: '2024', count: 3 }],
        }),
    ],
    [
      (u) => u.pathname === '/works',
      (u) =>
        jsonResponse({
          meta: { count: 1, next_cursor: u.searchParams.get('cursor') === '*' ? 'next' : null },
          results: [
            {
              id: `${OA}W${u.searchParams.get('cursor') === '*' ? 1 : 2}`,
              doi: null,
              display_name: 'Paper',
              publication_year: 2024,
              cited_by_count: 1,
              authorships: [],
            },
          ],
        }),
    ],
    [
      (u) => u.pathname === '/authors',
      () =>
        jsonResponse({
          meta: { count: 2 },
          results: [
            {
              id: `${OA}A1`,
              display_name: 'Ada Lovelace',
              orcid: null,
              works_count: 10,
              cited_by_count: 10,
              last_known_institutions: [
                { id: `${OA}I1`, display_name: 'Uni', lineage: [`${OA}I1`] },
              ],
            },
            {
              id: `${OA}A9`,
              display_name: 'Visitor',
              orcid: null,
              works_count: 10,
              cited_by_count: 10,
              last_known_institutions: [
                { id: `${OA}I5`, display_name: 'Elsewhere', lineage: [`${OA}I5`] },
              ],
            },
          ],
        }),
    ],
  ]);
}

describe('loadAtlas', () => {
  it('runs 3 requests per keyword plus one author batch, and filters external co-authors', async () => {
    const fetchImpl = fakeApi();
    const client = new OpenAlexClient({ fetchImpl, sleep: noSleep });
    const progress: string[] = [];
    const data = await loadAtlas(client, 'I1', ['robotics', 'soft materials'], undefined, (p) =>
      progress.push(p.label),
    );
    expect(fetchImpl).toHaveBeenCalledTimes(7);
    expect(data.results.map((r) => r.total)).toEqual([1, 1]);
    const rows = buildRows(data.candidates, data.authors, 'I1', { includeFormer: true });
    expect(rows.map((r) => [r.name, r.counts])).toEqual([['Ada Lovelace', [40, 5]]]);
    expect(progress.at(-1)).toBe('Done');
  });

  it('loadMoreWorks follows each keyword cursor once', async () => {
    const fetchImpl = fakeApi();
    const client = new OpenAlexClient({ fetchImpl, sleep: noSleep });
    const data = await loadAtlas(client, 'I1', ['robotics']);
    const more = await loadMoreWorks(client, 'I1', data.results);
    expect(more[0]!.works.map((w) => w.id)).toEqual(['W1', 'W2']);
    expect(more[0]!.nextCursor).toBeNull();
  });

  it('aborts in-flight work when the signal fires', async () => {
    const client = new OpenAlexClient({ fetchImpl: fakeApi(), sleep: noSleep });
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(loadAtlas(client, 'I1', ['robotics'], ctrl.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});
