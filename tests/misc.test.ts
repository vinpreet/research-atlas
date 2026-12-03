import { describe, expect, it } from 'vitest';
import { MemoryStore, TtlCache } from '../src/api/cache';
import { doiHref, orcidHref, plural } from '../src/lib/format';
import { PRESETS } from '../src/lib/presets';
import { normalizeKeywords, parseState, serializeState, DEFAULT_STATE } from '../src/lib/urlState';
import { MAX_KEYWORDS } from '../src/config';

describe('presets', () => {
  it('are valid, distinct institutions whose URLs round-trip', () => {
    expect(new Set(PRESETS.map((p) => p.institutionId)).size).toBe(PRESETS.length);
    for (const p of PRESETS) {
      expect(p.keywords.length).toBeGreaterThan(0);
      expect(p.keywords.length).toBeLessThanOrEqual(MAX_KEYWORDS);
      expect(normalizeKeywords(p.keywords)).toEqual(p.keywords);
      const qs = serializeState({ ...DEFAULT_STATE, inst: p.institutionId, keywords: p.keywords });
      expect(parseState(qs).inst).toBe(p.institutionId);
    }
  });
});

describe('format helpers', () => {
  it('builds DOI and ORCID links from bare or full identifiers', () => {
    expect(doiHref('10.1/x')).toBe('https://doi.org/10.1/x');
    expect(doiHref('https://doi.org/10.1/x')).toBe('https://doi.org/10.1/x');
    expect(doiHref(null)).toBeNull();
    expect(orcidHref('0000-0001')).toBe('https://orcid.org/0000-0001');
  });
  it('pluralises with thousands separators', () => {
    expect(plural(1, 'work')).toBe('1 work');
    expect(plural(1200, 'work')).toBe('1,200 works');
  });
});

describe('TtlCache.clear', () => {
  it('empties both the memory layer and the persistent store', async () => {
    const store = new MemoryStore();
    const cache = new TtlCache(store, 1000);
    await cache.set('a', 1);
    await cache.clear();
    expect(await cache.get('a')).toBeUndefined();
    expect(await store.get('a')).toBeUndefined();
  });
});
