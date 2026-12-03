import { describe, expect, it } from 'vitest';
import { LocalStorageStore, MemoryStore, TtlCache, type StorageLike } from '../src/api/cache';

class FakeStorage implements StorageLike {
  data = new Map<string, string>();
  throwOnSet = false;
  get length() {
    return this.data.size;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.throwOnSet) throw new DOMException('Quota exceeded', 'QuotaExceededError');
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

describe('TtlCache', () => {
  it('returns values until they expire', async () => {
    let now = 1_000;
    const cache = new TtlCache(new MemoryStore(), 100, () => now);
    await cache.set('k', { a: 1 });
    expect(await cache.get('k')).toEqual({ a: 1 });
    now = 1_101;
    expect(await cache.get('k')).toBeUndefined();
  });

  it('persists through the backing store across instances', async () => {
    const store = new MemoryStore();
    await new TtlCache(store, 1000).set('k', [1, 2, 3]);
    expect(await new TtlCache(store, 1000).get('k')).toEqual([1, 2, 3]);
  });

  it('treats corrupt entries as misses', async () => {
    const store = new MemoryStore();
    await store.set('k', '{not json');
    expect(await new TtlCache(store, 1000).get('k')).toBeUndefined();
  });

  it('drops expired entries from the persistent store', async () => {
    const store = new MemoryStore();
    let now = 0;
    await new TtlCache(store, 10, () => now).set('k', 'v');
    now = 50;
    expect(await new TtlCache(store, 10, () => now).get('k')).toBeUndefined();
    expect(await store.get('k')).toBeUndefined();
  });
});

describe('LocalStorageStore', () => {
  it('never throws when storage is full, and evicts its own entries', async () => {
    const fake = new FakeStorage();
    const store = new LocalStorageStore(fake);
    await store.set('a', '1');
    fake.data.set('other-app', 'keep me');
    fake.throwOnSet = true;
    await expect(store.set('b', '2')).resolves.toBeUndefined();
    expect(await store.get('a')).toBeUndefined();
    expect(fake.getItem('other-app')).toBe('keep me');
  });

  it('returns undefined when getItem throws (e.g. storage disabled)', async () => {
    const broken = new FakeStorage();
    broken.getItem = () => {
      throw new Error('SecurityError');
    };
    expect(await new LocalStorageStore(broken).get('x')).toBeUndefined();
  });
});
