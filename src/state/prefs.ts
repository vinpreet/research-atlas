/** Safe wrappers around localStorage for small per-viewer preferences. */
export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage disabled or full: preference simply won't persist */
  }
}

/** Minimal observable value, used to surface rate-limit headers from the API layer. */
export function createSignal<T>(initial: T) {
  let value = initial;
  const subs = new Set<(v: T) => void>();
  return {
    get: () => value,
    set(v: T) {
      value = v;
      subs.forEach((s) => s(v));
    },
    subscribe(fn: (v: T) => void) {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
  };
}
