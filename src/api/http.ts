/**
 * Small, dependency-free HTTP layer: JSON GET with retry + exponential backoff (full jitter),
 * Retry-After support, abort propagation and typed errors.
 */

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly url: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export class RateLimitError extends HttpError {
  constructor(
    url: string,
    /** True when the daily budget is spent, so retrying today will not help. */
    public readonly budgetExhausted: boolean,
    public readonly retryAfterMs: number | null,
  ) {
    super(
      429,
      budgetExhausted
        ? 'The free OpenAlex daily budget for this network is used up. Add your own free API key in settings, or try again after midnight UTC.'
        : 'OpenAlex is rate-limiting requests. Please wait a moment and try again.',
      url,
    );
    this.name = 'RateLimitError';
  }
}

export class NetworkError extends Error {
  constructor(
    message: string,
    public readonly url: string,
  ) {
    super(message);
    this.name = 'NetworkError';
  }
}

export function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name: string }).name === 'AbortError'
  );
}

export interface RateLimitSnapshot {
  remainingUsd: number | null;
  limitUsd: number | null;
  costUsd: number | null;
}

export interface FetchJsonOptions {
  signal?: AbortSignal;
  retries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  random?: () => number;
  onRateLimitInfo?: (info: RateLimitSnapshot) => void;
}

export function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 408 || (status >= 500 && status <= 599);
}

/** Parses a Retry-After header (delta-seconds or HTTP-date) into milliseconds. */
export function parseRetryAfter(value: string | null, now: number = Date.now()): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Math.round(Number(trimmed) * 1000);
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return null;
  return Math.max(0, date - now);
}

/** Exponential backoff with "full jitter": random in [0, min(max, base * 2^attempt)]. */
export function backoffDelay(
  attempt: number,
  baseDelayMs: number,
  maxDelayMs: number,
  random: () => number = Math.random,
): number {
  const ceiling = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
  // Keep a small floor so retries never hammer the server back-to-back.
  return Math.max(Math.round(baseDelayMs / 4), Math.round(random() * ceiling));
}

export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function num(headers: Headers, name: string): number | null {
  const v = headers.get(name);
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function readRateLimit(headers: Headers): RateLimitSnapshot {
  return {
    remainingUsd: num(headers, 'x-ratelimit-remaining-usd'),
    limitUsd: num(headers, 'x-ratelimit-limit-usd'),
    costUsd: num(headers, 'x-ratelimit-cost-usd'),
  };
}

export async function fetchJson<T>(url: string, opts: FetchJsonOptions = {}): Promise<T> {
  const {
    signal,
    retries = 4,
    baseDelayMs = 600,
    maxDelayMs = 10_000,
    fetchImpl = globalThis.fetch.bind(globalThis),
    sleep = abortableSleep,
    random = Math.random,
    onRateLimitInfo,
  } = opts;

  let attempt = 0;
  for (;;) {
    let res: Response;
    try {
      res = await fetchImpl(url, { signal, headers: { Accept: 'application/json' } });
    } catch (err) {
      if (isAbortError(err) || signal?.aborted) throw err;
      if (attempt >= retries) {
        throw new NetworkError('Could not reach OpenAlex. Check your connection.', url);
      }
      await sleep(backoffDelay(attempt, baseDelayMs, maxDelayMs, random), signal);
      attempt++;
      continue;
    }

    const info = readRateLimit(res.headers);
    if (onRateLimitInfo && (info.remainingUsd != null || info.limitUsd != null)) {
      onRateLimitInfo(info);
    }

    if (res.ok) return (await res.json()) as T;

    const retryAfterMs = parseRetryAfter(res.headers.get('retry-after'));
    if (res.status === 429) {
      const budgetExhausted = info.remainingUsd != null && info.remainingUsd <= 0;
      // A spent daily budget will not recover in seconds: fail fast with a clear message.
      if (budgetExhausted || attempt >= retries || (retryAfterMs ?? 0) > maxDelayMs * 3) {
        throw new RateLimitError(url, budgetExhausted, retryAfterMs);
      }
    } else if (!isRetryableStatus(res.status) || attempt >= retries) {
      let detail = '';
      try {
        const body = (await res.json()) as { message?: string; error?: string };
        detail = body.message ?? body.error ?? '';
      } catch {
        /* body was not JSON */
      }
      throw new HttpError(
        res.status,
        `OpenAlex returned ${res.status}${detail ? `: ${detail}` : ''}`,
        url,
      );
    }

    const delay = Math.min(
      maxDelayMs,
      retryAfterMs ?? backoffDelay(attempt, baseDelayMs, maxDelayMs, random),
    );
    await sleep(delay, signal);
    attempt++;
  }
}
