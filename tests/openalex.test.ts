import { describe, expect, it, vi } from 'vitest';
import { MemoryStore, TtlCache } from '../src/api/cache';
import {
  keywordFilter,
  normalizeWork,
  OpenAlexClient,
  sanitizeKeyword,
  shortId,
} from '../src/api/openalex';
import type { OAWork } from '../src/api/types';
import { jsonResponse, noSleep, routedFetch } from './helpers';

const work = (id: string, extra: Partial<OAWork> = {}): OAWork => ({
  id: `https://openalex.org/${id}`,
  doi: `https://doi.org/10.1/${id}`,
  display_name: `Title ${id}`,
  publication_year: 2021,
  cited_by_count: 3,
  open_access: { is_oa: true, oa_url: 'https://oa.test' },
  primary_location: { source: { display_name: 'Journal' } },
  authorships: [
    {
      author: { id: 'https://openalex.org/A1', display_name: 'Ada' },
      institutions: [
        {
          id: 'https://openalex.org/I999',
          display_name: 'Lab',
          lineage: ['https://openalex.org/I999', 'https://openalex.org/I1'],
        },
      ],
    },
    {
      author: { id: 'https://openalex.org/A2', display_name: 'Bo' },
      institutions: [{ id: 'https://openalex.org/I7', display_name: 'Elsewhere' }],
    },
  ],
  ...extra,
});

function client(fetchImpl: typeof fetch, config = {}) {
  return new OpenAlexClient({ fetchImpl, sleep: noSleep, config });
}

describe('helpers', () => {
  it('shortId strips the OpenAlex URL prefix', () => {
    expect(shortId('https://openalex.org/I63966007')).toBe('I63966007');
    expect(shortId('A5')).toBe('A5');
    expect(shortId(null)).toBe('');
  });

  it('sanitizeKeyword removes filter-grammar characters', () => {
    expect(sanitizeKeyword('  water, reuse | "x":y  ')).toBe('water reuse x y');
  });

  it('keywordFilter scopes to lineage and quotes multi-word phrases', () => {
    expect(keywordFilter('I1', 'robotics')).toBe(
      'authorships.institutions.lineage:I1,title_and_abstract.search:robotics',
    );
    expect(keywordFilter('I1', 'soft materials', ['authorships.author.id:A9'])).toBe(
      'authorships.institutions.lineage:I1,title_and_abstract.search:"soft materials",authorships.author.id:A9',
    );
  });

  it('normalizeWork flags authors affiliated via sub-unit lineage', () => {
    const w = normalizeWork(work('W1'), 'I1', 'robotics');
    expect(w.id).toBe('W1');
    expect(w.authors.map((a) => a.atInstitution)).toEqual([true, false]);
    expect(w.keywords).toEqual(['robotics']);
    expect(w.venue).toBe('Journal');
    expect(w.isOa).toBe(true);
  });
});

describe('OpenAlexClient', () => {
  it('adds mailto and api_key only when configured, and strips them from cache keys', () => {
    const plain = client(vi.fn());
    expect(plain.buildUrl('/works', { filter: 'x' })).not.toMatch(/mailto|api_key/);
    const withCreds = client(vi.fn(), { mailto: 'me@x.org', apiKey: 'secret' });
    const url = withCreds.buildUrl('/works', { filter: 'x' });
    expect(url).toContain('mailto=me%40x.org');
    expect(url).toContain('api_key=secret');
    expect(OpenAlexClient.cacheKey(url)).toBe('https://api.openalex.org/works?filter=x');
  });

  it('maps group_by results and drops the "unknown" bucket', async () => {
    const fetchImpl = routedFetch([
      [
        (u) => u.searchParams.get('group_by') === 'authorships.author.id',
        () =>
          jsonResponse({
            meta: { count: 42 },
            group_by: [
              { key: 'https://openalex.org/A1', key_display_name: 'Ada', count: 9 },
              { key: 'unknown', key_display_name: 'unknown', count: 3 },
            ],
          }),
      ],
    ]);
    const res = await client(fetchImpl).groupWorks('f', 'authorships.author.id');
    expect(res).toEqual({ total: 42, groups: [{ id: 'A1', name: 'Ada', count: 9 }] });
  });

  it('serves repeated requests from the cache', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ meta: { count: 0 }, group_by: [] }));
    const c = new OpenAlexClient({
      fetchImpl,
      cache: new TtlCache(new MemoryStore(), 60_000),
    });
    await c.groupWorks('f', 'publication_year');
    await c.groupWorks('f', 'publication_year');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(c.requestCount).toBe(1);
  });

  it('walks cursor pagination until next_cursor is null', async () => {
    const pages: Record<string, { results: OAWork[]; next: string | null }> = {
      '*': { results: [work('W1'), work('W2')], next: 'c2' },
      c2: { results: [work('W3')], next: null },
    };
    const fetchImpl = routedFetch([
      [
        (u) => u.pathname === '/works',
        (u) => {
          const p = pages[u.searchParams.get('cursor')!]!;
          return jsonResponse({ meta: { count: 3, next_cursor: p.next }, results: p.results });
        },
      ],
    ]);
    const seen: string[] = [];
    for await (const page of client(fetchImpl).paginateWorks('f', 'I1', 'k', { maxPages: 10 })) {
      seen.push(...page.works.map((w) => w.id));
    }
    expect(seen).toEqual(['W1', 'W2', 'W3']);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('stops pagination at maxPages', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ meta: { count: 999, next_cursor: 'more' }, results: [work('W1')] }),
    );
    let pages = 0;
    for await (const page of client(fetchImpl).paginateWorks('f', 'I1', undefined, {
      maxPages: 3,
    })) {
      pages += page.works.length;
    }
    expect(pages).toBe(3);
  });

  it('requests sorted, field-selected works pages', async () => {
    const fetchImpl = vi.fn(async (_url: string) =>
      jsonResponse({ meta: { count: 0 }, results: [] }),
    );
    await client(fetchImpl as unknown as typeof fetch).worksPage('f', 'I1', 'k');
    const url = new URL(String(fetchImpl.mock.calls[0]![0]));
    expect(url.searchParams.get('sort')).toBe('cited_by_count:desc');
    expect(url.searchParams.get('cursor')).toBe('*');
    expect(url.searchParams.get('select')).toContain('authorships');
  });

  it('batches author lookups into OR filters', async () => {
    const fetchImpl = routedFetch([
      [
        (u) => u.pathname === '/authors',
        (u) => {
          const ids = u.searchParams.get('filter')!.replace('ids.openalex:', '').split('|');
          return jsonResponse({
            meta: { count: ids.length },
            results: ids.map((id) => ({
              id: `https://openalex.org/${id}`,
              display_name: id,
              orcid: null,
              works_count: 1,
              cited_by_count: 1,
            })),
          });
        },
      ],
    ]);
    const ids = Array.from({ length: 5 }, (_, i) => `A${i}`);
    const authors = await client(fetchImpl).authorsByIds([...ids, 'A0'], undefined, 2);
    expect(authors.map((a) => a.id)).toEqual(ids);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('caps concurrent network requests at config.concurrency', async () => {
    let active = 0;
    let peak = 0;
    const fetchImpl = vi.fn(async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return jsonResponse({ meta: { count: 0 }, group_by: [] });
    });
    const c = client(fetchImpl, { concurrency: 2 });
    await Promise.all(
      Array.from({ length: 6 }, (_, i) => c.groupWorks(`f${i}`, 'publication_year')),
    );
    expect(peak).toBe(2);
  });
});
