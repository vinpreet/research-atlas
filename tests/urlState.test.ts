import { describe, expect, it } from 'vitest';
import {
  DEFAULT_STATE,
  normalizeKeywords,
  parseState,
  serializeState,
  shareUrl,
} from '../src/lib/urlState';

describe('URL state', () => {
  it('round-trips a full state', () => {
    const state = {
      inst: 'I63966007',
      keywords: ['robotics', 'soft materials'],
      sort: { key: 'kw1' as const, dir: 'asc' as const },
      top: 50,
      includeFormer: false,
      filters: {
        keyword: 'robotics',
        author: 'A5066830185',
        yearFrom: 2015,
        yearTo: 2024,
        oaOnly: true,
      },
    };
    expect(parseState(serializeState(state))).toEqual(state);
  });

  it('omits defaults so links stay short', () => {
    expect(serializeState(DEFAULT_STATE)).toBe('');
    expect(serializeState({ ...DEFAULT_STATE, inst: 'I1', keywords: ['a b'] })).toBe(
      'inst=I1&kw=a+b',
    );
  });

  it('rejects malformed ids, sorts and sizes', () => {
    const s = parseState('?inst=<script>&kw=x&sort=kw4.desc&top=9999&fa=robert');
    expect(s.inst).toBeNull();
    expect(s.sort).toEqual(DEFAULT_STATE.sort);
    expect(s.top).toBe(25);
    expect(s.filters.author).toBeNull();
  });

  it('accepts comma-separated keywords, dedupes case-insensitively and caps at six', () => {
    const s = parseState('kw=Robotics,robotics&kw=a&kw=b,c,d,e,f');
    expect(s.keywords).toEqual(['robotics', 'a', 'b', 'c', 'd', 'e']);
    expect(normalizeKeywords(['  ', 'x|y'])).toEqual(['x y']);
  });

  it('swaps inverted year ranges and ignores invalid years', () => {
    const s = parseState('y0=2024&y1=2010');
    expect([s.filters.yearFrom, s.filters.yearTo]).toEqual([2010, 2024]);
    expect(parseState('y0=20x4').filters.yearFrom).toBeNull();
  });

  it('drops a keyword filter that is not one of the searched keywords', () => {
    expect(parseState('kw=a&fkw=zzz').filters.keyword).toBeNull();
  });

  it('builds a shareable absolute URL', () => {
    expect(
      shareUrl(
        { ...DEFAULT_STATE, inst: 'I1', keywords: ['k'] },
        { origin: 'https://vinpreet.github.io', pathname: '/research-atlas/' },
      ),
    ).toBe('https://vinpreet.github.io/research-atlas/?inst=I1&kw=k');
  });
});
