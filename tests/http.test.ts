import { describe, expect, it, vi } from 'vitest';
import {
  backoffDelay,
  fetchJson,
  HttpError,
  isRetryableStatus,
  NetworkError,
  parseRetryAfter,
  RateLimitError,
} from '../src/api/http';
import { jsonResponse } from './helpers';

const sleep = () => vi.fn(async (_ms: number) => undefined);

describe('parseRetryAfter', () => {
  it('parses delta-seconds', () => {
    expect(parseRetryAfter('3')).toBe(3000);
    expect(parseRetryAfter('0.5')).toBe(500);
  });
  it('parses an HTTP date relative to now', () => {
    const now = Date.parse('2026-01-01T00:00:00Z');
    expect(parseRetryAfter('Thu, 01 Jan 2026 00:00:10 GMT', now)).toBe(10_000);
  });
  it('returns null for missing or garbage values', () => {
    expect(parseRetryAfter(null)).toBeNull();
    expect(parseRetryAfter('soon')).toBeNull();
  });
});

describe('backoffDelay', () => {
  it('grows exponentially and is capped by maxDelay', () => {
    const top = () => 0.999999;
    expect(backoffDelay(0, 500, 10_000, top)).toBe(500);
    expect(backoffDelay(2, 500, 10_000, top)).toBe(2000);
    expect(backoffDelay(10, 500, 10_000, top)).toBe(10_000);
  });
  it('never drops below a quarter of the base delay (full jitter floor)', () => {
    expect(backoffDelay(3, 400, 10_000, () => 0)).toBe(100);
  });
});

describe('isRetryableStatus', () => {
  it('retries 429, 408 and 5xx only', () => {
    expect([429, 408, 500, 502, 503].every(isRetryableStatus)).toBe(true);
    expect([400, 401, 403, 404].some(isRetryableStatus)).toBe(false);
  });
});

describe('fetchJson', () => {
  it('returns parsed JSON on success', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: 1 }));
    await expect(fetchJson('https://x.test/a', { fetchImpl })).resolves.toEqual({ ok: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('retries 5xx with backoff, then succeeds', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({}, 503))
      .mockResolvedValueOnce(jsonResponse({}, 502))
      .mockResolvedValueOnce(jsonResponse({ done: true }));
    const s = sleep();
    const out = await fetchJson('https://x.test/a', {
      fetchImpl,
      sleep: s,
      random: () => 0.5,
      baseDelayMs: 100,
    });
    expect(out).toEqual({ done: true });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(s.mock.calls.map((c) => c[0])).toEqual([50, 100]);
  });

  it('honours Retry-After on 429', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({}, 429, { 'retry-after': '2' }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));
    const s = sleep();
    await fetchJson('https://x.test/a', { fetchImpl, sleep: s });
    expect(s).toHaveBeenCalledWith(2000, undefined);
  });

  it('fails fast with RateLimitError when the daily budget is exhausted', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({}, 429, { 'x-ratelimit-remaining-usd': '0', 'x-ratelimit-limit-usd': '0.1' }),
    );
    const err = await fetchJson('https://x.test/a', { fetchImpl, sleep: sleep() }).catch((e) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect((err as RateLimitError).budgetExhausted).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('gives up after the configured number of retries', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, 429));
    const err = await fetchJson('https://x.test/a', {
      fetchImpl,
      sleep: sleep(),
      retries: 2,
    }).catch((e) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('does not retry client errors and surfaces the API message', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ message: 'Invalid filter' }, 400));
    const err = await fetchJson('https://x.test/a', { fetchImpl, sleep: sleep() }).catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(400);
    expect((err as HttpError).message).toContain('Invalid filter');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('retries network failures, then throws NetworkError', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const err = await fetchJson('https://x.test/a', {
      fetchImpl,
      sleep: sleep(),
      retries: 1,
    }).catch((e) => e);
    expect(err).toBeInstanceOf(NetworkError);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('does not retry when the request is aborted', async () => {
    const ctrl = new AbortController();
    const fetchImpl = vi.fn(async () => {
      ctrl.abort();
      throw new DOMException('Aborted', 'AbortError');
    });
    const err = await fetchJson('https://x.test/a', {
      fetchImpl,
      signal: ctrl.signal,
      sleep: sleep(),
    }).catch((e) => e);
    expect((err as Error).name).toBe('AbortError');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('reports rate-limit headers to the observer', async () => {
    const onRateLimitInfo = vi.fn();
    const fetchImpl = vi.fn(async () =>
      jsonResponse({}, 200, {
        'x-ratelimit-remaining-usd': '0.05',
        'x-ratelimit-limit-usd': '0.1',
        'x-ratelimit-cost-usd': '0.001',
      }),
    );
    await fetchJson('https://x.test/a', { fetchImpl, onRateLimitInfo });
    expect(onRateLimitInfo).toHaveBeenCalledWith({
      remainingUsd: 0.05,
      limitUsd: 0.1,
      costUsd: 0.001,
    });
  });
});
