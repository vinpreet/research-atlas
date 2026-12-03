import { render } from 'preact';
import { App, type RateSignal } from './app';
import { createBrowserStore, TtlCache } from './api/cache';
import type { RateLimitSnapshot } from './api/http';
import { OpenAlexClient } from './api/openalex';
import { defaultConfig } from './config';
import { createSignal, readJson } from './state/prefs';
import './styles.css';

const saved = readJson<{ mailto?: string; apiKey?: string }>('ra:settings', {});
const cache = new TtlCache(createBrowserStore(), defaultConfig.cacheTtlMs);
const rateSignal: RateSignal = createSignal<RateLimitSnapshot | null>(null);

const client = new OpenAlexClient({
  cache,
  config: {
    mailto: saved.mailto ?? defaultConfig.mailto,
    apiKey: saved.apiKey ?? defaultConfig.apiKey,
  },
  onRateLimitInfo: (info) => rateSignal.set(info),
});

render(
  <App client={client} clearCache={() => cache.clear()} rateSignal={rateSignal} />,
  document.getElementById('app')!,
);
