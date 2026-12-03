/**
 * Response cache with TTL. IndexedDB is preferred (large quota, async); localStorage is the
 * fallback; an in-memory Map fronts both. Every storage call is wrapped in try/catch because
 * private browsing, quota limits and disabled storage all throw in different ways — a cache
 * failure must never break the app, it just means another network request.
 */

export interface KVStore {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
}

interface Envelope<T> {
  v: T;
  exp: number;
}

const PREFIX = 'ra:v1:';

export class MemoryStore implements KVStore {
  private map = new Map<string, string>();
  async get(key: string) {
    return this.map.get(key);
  }
  async set(key: string, value: string) {
    this.map.set(key, value);
  }
  async delete(key: string) {
    this.map.delete(key);
  }
  async clear() {
    this.map.clear();
  }
}

/** Storage-like interface so tests can inject a fake without jsdom. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(index: number): string | null;
  readonly length: number;
}

export class LocalStorageStore implements KVStore {
  constructor(private storage: StorageLike) {}
  async get(key: string) {
    try {
      return this.storage.getItem(PREFIX + key) ?? undefined;
    } catch {
      return undefined;
    }
  }
  async set(key: string, value: string) {
    try {
      this.storage.setItem(PREFIX + key, value);
    } catch {
      // Quota exceeded: evict our own entries and give up on this one.
      await this.clear();
    }
  }
  async delete(key: string) {
    try {
      this.storage.removeItem(PREFIX + key);
    } catch {
      /* ignore */
    }
  }
  async clear() {
    try {
      const doomed: string[] = [];
      for (let i = 0; i < this.storage.length; i++) {
        const k = this.storage.key(i);
        if (k?.startsWith(PREFIX)) doomed.push(k);
      }
      doomed.forEach((k) => this.storage.removeItem(k));
    } catch {
      /* ignore */
    }
  }
}

export class IndexedDbStore implements KVStore {
  private dbPromise: Promise<IDBDatabase> | null = null;
  constructor(
    private factory: IDBFactory,
    private dbName = 'research-atlas',
    private storeName = 'responses',
  ) {}

  private db(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        try {
          const req = this.factory.open(this.dbName, 1);
          req.onupgradeneeded = () => req.result.createObjectStore(this.storeName);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
          req.onblocked = () => reject(new Error('IndexedDB blocked'));
        } catch (err) {
          reject(err);
        }
      });
    }
    return this.dbPromise;
  }

  private async run<T>(
    mode: IDBTransactionMode,
    op: (s: IDBObjectStore) => IDBRequest,
  ): Promise<T> {
    const db = await this.db();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(this.storeName, mode);
      const req = op(tx.objectStore(this.storeName));
      req.onsuccess = () => resolve(req.result as T);
      req.onerror = () => reject(req.error);
    });
  }

  async get(key: string) {
    try {
      return await this.run<string | undefined>('readonly', (s) => s.get(key));
    } catch {
      return undefined;
    }
  }
  async set(key: string, value: string) {
    try {
      await this.run('readwrite', (s) => s.put(value, key));
    } catch {
      /* ignore */
    }
  }
  async delete(key: string) {
    try {
      await this.run('readwrite', (s) => s.delete(key));
    } catch {
      /* ignore */
    }
  }
  async clear() {
    try {
      await this.run('readwrite', (s) => s.clear());
    } catch {
      /* ignore */
    }
  }
}

export class TtlCache {
  private memory = new Map<string, Envelope<unknown>>();

  constructor(
    private store: KVStore,
    private defaultTtlMs: number,
    private now: () => number = Date.now,
  ) {}

  async get<T>(key: string): Promise<T | undefined> {
    const mem = this.memory.get(key);
    if (mem) {
      if (mem.exp > this.now()) return mem.v as T;
      this.memory.delete(key);
    }
    try {
      const raw = await this.store.get(key);
      if (raw === undefined) return undefined;
      const env = JSON.parse(raw) as Envelope<T>;
      if (typeof env !== 'object' || env === null || typeof env.exp !== 'number') {
        await this.store.delete(key);
        return undefined;
      }
      if (env.exp <= this.now()) {
        await this.store.delete(key);
        return undefined;
      }
      this.memory.set(key, env);
      return env.v;
    } catch {
      return undefined;
    }
  }

  async set<T>(key: string, value: T, ttlMs: number = this.defaultTtlMs): Promise<void> {
    const env: Envelope<T> = { v: value, exp: this.now() + ttlMs };
    this.memory.set(key, env);
    try {
      await this.store.set(key, JSON.stringify(env));
    } catch {
      /* memory copy still serves this session */
    }
  }

  async clear(): Promise<void> {
    this.memory.clear();
    try {
      await this.store.clear();
    } catch {
      /* ignore */
    }
  }
}

/** Picks the best available persistent store for the current environment. */
export function createBrowserStore(): KVStore {
  try {
    if (typeof indexedDB !== 'undefined' && indexedDB) return new IndexedDbStore(indexedDB);
  } catch {
    /* fall through */
  }
  try {
    if (typeof localStorage !== 'undefined' && localStorage) {
      return new LocalStorageStore(localStorage);
    }
  } catch {
    /* fall through */
  }
  return new MemoryStore();
}
