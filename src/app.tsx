import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { isAbortError, type RateLimitSnapshot } from './api/http';
import type { OpenAlexClient } from './api/openalex';
import type { Institution, Work } from './api/types';
import { Breakdown } from './components/Breakdown';
import {
  ErrorState,
  Header,
  HowItWorks,
  Presets,
  SettingsDialog,
  Skeleton,
  type Theme,
} from './components/Chrome';
import { Footprint } from './components/Footprint';
import { Heatmap } from './components/Heatmap';
import { InstitutionSearch } from './components/InstitutionSearch';
import { KeywordInput } from './components/KeywordInput';
import { Publications } from './components/Publications';
import { TrendChart } from './components/TrendChart';
import {
  buildRows,
  coauthorLinks,
  EMPTY_FILTERS,
  filterWorks,
  maxCount,
  mergeWorks,
  selectBalanced,
  sortRows,
  trendSeries,
  type WorkFilters,
} from './lib/aggregate';
import { csvFilename, downloadCsv, heatmapCsv, trendsCsv, worksCsv } from './lib/csv';
import { fmtCompact, fmtNumber } from './lib/format';
import { PRESETS, type Preset } from './lib/presets';
import { seriesColor } from './lib/colors';
import { DEFAULT_STATE, parseState, serializeState, type AtlasState } from './lib/urlState';
import {
  loadAtlas,
  loadAuthorWorks,
  loadMoreWorks,
  type AtlasData,
  type Progress,
} from './state/loader';
import type { createSignal } from './state/prefs';
import { readJson, writeJson } from './state/prefs';

type Status = 'idle' | 'loading' | 'ready' | 'error';
const TREND_YEARS = 25;

export interface Settings {
  mailto: string;
  apiKey: string;
}

function initialTheme(): Theme {
  const stored = readJson<Theme | null>('ra:theme', null);
  if (stored === 'light' || stored === 'dark') return stored;
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

interface AppProps {
  client: OpenAlexClient;
  clearCache: () => Promise<void>;
  rateSignal: RateSignal;
}

export type RateSignal = ReturnType<typeof createSignal<RateLimitSnapshot | null>>;

export function App({ client, clearCache, rateSignal }: AppProps) {
  const [atlas, setAtlasRaw] = useState<AtlasState>(() => parseState(location.search));
  const [draftInst, setDraftInst] = useState<{ id: string; name: string } | null>(
    atlas.inst ? { id: atlas.inst, name: '' } : null,
  );
  const [draftKeywords, setDraftKeywords] = useState<string[]>(atlas.keywords);
  const [institution, setInstitution] = useState<Institution | null>(null);
  const [data, setData] = useState<AtlasData | null>(null);
  const [pool, setPool] = useState<Map<string, Work>>(new Map());
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [drilldown, setDrilldown] = useState<'idle' | 'loading' | 'error'>('idle');
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<Settings>(() => ({
    mailto: client.config.mailto,
    apiKey: client.config.apiKey,
  }));
  const [rate, setRate] = useState<RateLimitSnapshot | null>(rateSignal.get());
  const [copied, setCopied] = useState(false);
  const loadCtrl = useRef<AbortController | null>(null);
  const drillCtrl = useRef<AbortController | null>(null);
  const pubsRef = useRef<HTMLDivElement>(null);
  const pushNext = useRef(false);

  useEffect(() => rateSignal.subscribe(setRate), [rateSignal]);

  // ---- theme ----
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const changeTheme = (t: Theme) => {
    setTheme(t);
    writeJson('ra:theme', t);
  };

  // ---- URL state ----
  const setAtlas = useCallback(
    (next: AtlasState | ((s: AtlasState) => AtlasState), push = false) => {
      pushNext.current = pushNext.current || push;
      setAtlasRaw(next);
    },
    [],
  );

  useEffect(() => {
    const qs = serializeState(atlas);
    const url = `${location.pathname}${qs ? `?${qs}` : ''}`;
    if (url !== `${location.pathname}${location.search}`) {
      if (pushNext.current) history.pushState(null, '', url);
      else history.replaceState(null, '', url);
    }
    pushNext.current = false;
  }, [atlas]);

  useEffect(() => {
    const onPop = () => {
      const s = parseState(location.search);
      setAtlasRaw(s);
      setDraftKeywords(s.keywords);
      setDraftInst(s.inst ? { id: s.inst, name: '' } : null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // ---- data loading (aborts any stale load) ----
  const kwKey = atlas.keywords.join('\u0000');
  useEffect(() => {
    loadCtrl.current?.abort();
    drillCtrl.current?.abort();
    if (!atlas.inst || atlas.keywords.length === 0) {
      setStatus('idle');
      setData(null);
      setPool(new Map());
      if (atlas.inst) {
        client
          .getInstitution(atlas.inst)
          .then((inst) => {
            setInstitution(inst);
            setDraftInst((d) =>
              d && d.id === inst.id && !d.name ? { id: inst.id, name: inst.name } : d,
            );
          })
          .catch(() => undefined);
      }
      return;
    }
    const ctrl = new AbortController();
    loadCtrl.current = ctrl;
    const instId = atlas.inst;
    const keywords = atlas.keywords;
    setStatus('loading');
    setError('');
    setProgress(null);
    setDrilldown('idle');
    (async () => {
      try {
        const [inst, result] = await Promise.all([
          client.getInstitution(instId, ctrl.signal),
          loadAtlas(
            client,
            instId,
            keywords,
            ctrl.signal,
            (p) => !ctrl.signal.aborted && setProgress(p),
          ),
        ]);
        if (ctrl.signal.aborted) return;
        setInstitution(inst);
        setDraftInst((d) => (d && d.id === inst.id ? { id: inst.id, name: inst.name } : d));
        setData(result);
        setPool(
          mergeWorks(
            new Map(),
            result.results.flatMap((r) => r.works),
          ),
        );
        setStatus('ready');
      } catch (err) {
        if (isAbortError(err) || ctrl.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Unexpected error.');
        setStatus('error');
      }
    })();
    return () => ctrl.abort();
  }, [atlas.inst, kwKey, reloadToken, client]);

  // ---- derived view model ----
  const allRows = useMemo(
    () =>
      data
        ? buildRows(data.candidates, data.authors, data.institutionId, {
            includeFormer: atlas.includeFormer,
          })
        : [],
    [data, atlas.includeFormer],
  );
  const sortedRows = useMemo(() => sortRows(allRows, atlas.sort), [allRows, atlas.sort]);
  const visibleRows = useMemo(
    () => sortRows(selectBalanced(allRows, atlas.top), atlas.sort),
    [allRows, atlas.top, atlas.sort],
  );
  const max = useMemo(() => maxCount(visibleRows), [visibleRows]);
  const currentYear = new Date().getFullYear();
  const trend = useMemo(() => {
    if (!data) return null;
    const years = data.results
      .flatMap((r) => r.yearGroups.map((g) => Number(g.id)))
      .filter((y) => y > 1900);
    const minYear = years.length ? Math.min(...years) : currentYear - TREND_YEARS + 1;
    return trendSeries(data.results, {
      from: Math.max(minYear, currentYear - TREND_YEARS + 1),
      to: currentYear,
    });
  }, [data, currentYear]);
  const filteredWorks = useMemo(
    () => filterWorks(pool.values(), atlas.filters),
    [pool, atlas.filters],
  );
  const names = useMemo(() => new Map(allRows.map((r) => [r.id, r.name])), [allRows]);
  const links = useMemo(
    () => coauthorLinks(pool.values(), new Set(visibleRows.map((r) => r.id))),
    [pool, visibleRows],
  );

  // ---- actions ----
  const runSearch = (inst: { id: string; name: string } | null, keywords: string[]) => {
    if (!inst || keywords.length === 0) return;
    setAtlas({ ...DEFAULT_STATE, inst: inst.id, keywords, filters: EMPTY_FILTERS }, true);
  };

  const pickPreset = (p: Preset) => {
    const inst = { id: p.institutionId, name: p.institutionName };
    setDraftInst(inst);
    setDraftKeywords(p.keywords);
    runSearch(inst, p.keywords);
  };

  const goHome = () => {
    loadCtrl.current?.abort();
    setAtlas(DEFAULT_STATE, true);
    setDraftInst(null);
    setDraftKeywords([]);
    setInstitution(null);
  };

  const setFilters = (filters: WorkFilters) => setAtlas((s) => ({ ...s, filters }));

  const onCell = (authorId: string, keyword: string | null) => {
    if (!data) return;
    setFilters({ ...atlas.filters, author: authorId, keyword });
    pubsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const row = allRows.find((r) => r.id === authorId);
    if (!row) return;
    // Fetch the researcher's works for keywords where we hold fewer than the cell count.
    const targets = data.results
      .map((r, i) => ({ keyword: r.keyword, count: row.counts[i] }))
      .filter((t) => (keyword ? t.keyword === keyword : true))
      .filter((t) => {
        if (!t.count) return false;
        let have = 0;
        for (const w of pool.values())
          if (w.keywords.includes(t.keyword) && w.authors.some((a) => a.id === authorId)) have++;
        return have < Math.min(t.count, client.config.worksPerPage);
      });
    if (targets.length === 0) return;
    drillCtrl.current?.abort();
    const ctrl = new AbortController();
    drillCtrl.current = ctrl;
    setDrilldown('loading');
    Promise.all(
      targets.map((t) =>
        loadAuthorWorks(client, data.institutionId, t.keyword, authorId, ctrl.signal),
      ),
    )
      .then((pages) => {
        if (ctrl.signal.aborted) return;
        setPool((p) =>
          mergeWorks(
            p,
            pages.flatMap((pg) => pg.works),
          ),
        );
        setDrilldown('idle');
      })
      .catch((err) => {
        if (!isAbortError(err) && !ctrl.signal.aborted) setDrilldown('error');
      });
  };

  const onLoadMore = async () => {
    if (!data) return;
    setLoadingMore(true);
    const signal = loadCtrl.current?.signal;
    try {
      const results = await loadMoreWorks(client, data.institutionId, data.results, signal);
      if (signal?.aborted) return;
      setData({ ...data, results });
      setPool((p) =>
        mergeWorks(
          p,
          results.flatMap((r) => r.works),
        ),
      );
    } catch (err) {
      if (!isAbortError(err))
        setError(err instanceof Error ? err.message : 'Could not load more works.');
    } finally {
      setLoadingMore(false);
    }
  };

  const exportName = (kind: string) =>
    csvFilename([institution?.name ?? atlas.inst ?? '', ...atlas.keywords], kind);

  const share = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt('Copy this link', location.href);
    }
  };

  const saveSettings = (mailto: string, apiKey: string) => {
    client.setCredentials(mailto, apiKey);
    const next = { mailto: client.config.mailto, apiKey: client.config.apiKey };
    setSettings(next);
    writeJson('ra:settings', next);
    setSettingsOpen(false);
    if (status === 'error') setReloadToken((t) => t + 1);
  };

  const hasQuery = Boolean(atlas.inst && atlas.keywords.length);
  const canSubmit = Boolean(draftInst && draftKeywords.length);
  const loadedWorks = pool.size;
  const canLoadMore = Boolean(data?.results.some((r) => r.nextCursor));

  return (
    <>
      <a class="skip-link" href="#main">
        Skip to content
      </a>
      <div class="bg-glow" aria-hidden="true" />
      <Header
        theme={theme}
        onTheme={changeTheme}
        onSettings={() => setSettingsOpen(true)}
        onHome={goHome}
        rate={rate}
      />
      <main id="main" class="container">
        <section class={`hero${hasQuery ? ' is-compact' : ''}`}>
          {!hasQuery && (
            <div class="hero-copy">
              <p class="eyebrow">Open research intelligence</p>
              <h1>
                See <span class="grad-text">who researches what</span> at any university.
              </h1>
              <p class="lede">
                Pick an institution and a few topics. Research Atlas maps the people, trends and
                papers behind them using the open OpenAlex scholarly graph.
              </p>
            </div>
          )}
          <form
            class="search-card card"
            role="search"
            aria-label="Map an institution’s research"
            onSubmit={(e) => {
              e.preventDefault();
              runSearch(draftInst, draftKeywords);
            }}
          >
            <InstitutionSearch client={client} value={draftInst} onSelect={setDraftInst} />
            <KeywordInput
              keywords={draftKeywords}
              onChange={setDraftKeywords}
              onSubmit={() => runSearch(draftInst, draftKeywords)}
            />
            <div class="search-actions">
              <button
                type="submit"
                class="btn btn-primary btn-lg"
                disabled={!canSubmit || status === 'loading'}
              >
                {status === 'loading' ? 'Mapping…' : 'Map research'}
              </button>
            </div>
          </form>
        </section>

        {!hasQuery && (
          <>
            <Presets presets={PRESETS} onPick={pickPreset} />
            <HowItWorks />
          </>
        )}

        {hasQuery && status === 'loading' && (
          <>
            <p class="progress" role="status" aria-live="polite">
              <span class="spinner" aria-hidden="true" />
              {progress
                ? `${progress.label} (${progress.done}/${progress.total})`
                : 'Contacting OpenAlex…'}
            </p>
            <Skeleton />
          </>
        )}

        {hasQuery && status === 'error' && (
          <ErrorState
            message={error}
            onRetry={() => setReloadToken((t) => t + 1)}
            onSettings={() => setSettingsOpen(true)}
          />
        )}

        {hasQuery && status === 'ready' && data && trend && (
          <div class="results">
            <section class="summary card card-wide" aria-label="Summary">
              <div class="summary-head">
                <div>
                  <p class="eyebrow">
                    {[institution?.city, institution?.countryCode].filter(Boolean).join(', ') ||
                      'Institution'}
                  </p>
                  <h1 class="summary-title">{institution?.name ?? atlas.inst}</h1>
                  <p class="card-sub">
                    {institution
                      ? `${fmtCompact(institution.worksCount)} works indexed in OpenAlex · `
                      : ''}
                    {fmtNumber(allRows.length)} affiliated researchers matched
                  </p>
                </div>
                <div class="summary-actions">
                  <button type="button" class="btn btn-secondary btn-sm" onClick={share}>
                    {copied ? 'Link copied ✓' : 'Copy share link'}
                  </button>
                  <details class="menu">
                    <summary class="btn btn-secondary btn-sm">Export CSV</summary>
                    <div class="menu-pop" role="menu">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() =>
                          downloadCsv(
                            exportName('heatmap'),
                            heatmapCsv(visibleRows, atlas.keywords),
                          )
                        }
                      >
                        Heatmap ({visibleRows.length} researchers)
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() =>
                          downloadCsv(exportName('publications'), worksCsv(filteredWorks))
                        }
                      >
                        Publications ({filteredWorks.length} filtered)
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => downloadCsv(exportName('trends'), trendsCsv(trend))}
                      >
                        Trend lines ({trend.years.length} years)
                      </button>
                    </div>
                  </details>
                </div>
              </div>
              <ul class="stats">
                {data.results.map((r, i) => (
                  <li key={r.keyword} class="stat">
                    <span class="stat-label">
                      <span class="dot" style={{ background: seriesColor(i) }} aria-hidden="true" />
                      {r.keyword}
                    </span>
                    <span class="stat-value mono">{fmtNumber(r.total)}</span>
                    <span class="stat-note">matching works</span>
                  </li>
                ))}
              </ul>
            </section>

            <Heatmap
              rows={visibleRows}
              totalRows={allRows.length}
              keywords={atlas.keywords}
              max={max}
              sort={atlas.sort}
              top={atlas.top}
              includeFormer={atlas.includeFormer}
              selected={{ author: atlas.filters.author, keyword: atlas.filters.keyword }}
              groupLimit={client.config.authorGroupsPerKeyword}
              onSort={(sort) => setAtlas((s) => ({ ...s, sort }))}
              onTop={(top) => setAtlas((s) => ({ ...s, top }))}
              onIncludeFormer={(includeFormer) => setAtlas((s) => ({ ...s, includeFormer }))}
              onCell={onCell}
            />

            <TrendChart trend={trend} currentYear={currentYear} />
            <Breakdown rows={allRows} institutionName={institution?.name ?? 'this institution'} />
            <Footprint
              rows={visibleRows}
              links={links}
              names={names}
              onPick={(id) => onCell(id, null)}
            />
            <DataNotes />

            <div ref={pubsRef} class="card-wide anchor">
              <Publications
                works={filteredWorks}
                loadedCount={loadedWorks}
                keywords={atlas.keywords}
                rows={sortedRows}
                filters={atlas.filters}
                canLoadMore={canLoadMore}
                loadingMore={loadingMore}
                drilldown={drilldown}
                onFilters={setFilters}
                onLoadMore={onLoadMore}
              />
            </div>
          </div>
        )}
      </main>
      <footer class="site-footer container">
        <p>
          Data from <a href="https://openalex.org">OpenAlex</a> (CC0). Counts reflect OpenAlex’s
          author disambiguation and affiliation matching, so treat them as indicative.
        </p>
        <p>
          Built by <a href="https://github.com/vinpreet">Vinpreet Bagga</a> ·{' '}
          <a href="https://github.com/vinpreet/research-atlas">Source</a>
        </p>
      </footer>
      <SettingsDialog
        open={settingsOpen}
        mailto={settings.mailto}
        apiKey={settings.apiKey}
        onClose={() => setSettingsOpen(false)}
        onSave={saveSettings}
        onClearCache={clearCache}
      />
    </>
  );
}

function DataNotes() {
  return (
    <section class="card notes" aria-labelledby="notes-title">
      <header class="card-head">
        <h2 id="notes-title">Reading this map</h2>
      </header>
      <ul class="note-list">
        <li>
          <strong>Matching.</strong> A work counts for a topic when the phrase appears in its title
          or abstract and at least one author is affiliated with the institution or one of its
          sub-units.
        </li>
        <li>
          <strong>Researchers.</strong> Only authors whose OpenAlex profile lists the institution
          (currently or formerly) appear; external co-authors are filtered out.
        </li>
        <li>
          <strong>Cut-off.</strong> Each topic ranks its top authors; a dot means the person fell
          below that cut-off, not necessarily zero.
        </li>
        <li>
          <strong>Publications.</strong> The list starts with the most-cited matching works; load
          more or click a heatmap cell to pull a researcher’s papers.
        </li>
      </ul>
    </section>
  );
}
