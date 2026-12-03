import { useEffect, useState } from 'preact/hooks';
import type { Work } from '../api/types';
import type { HeatRow, WorkFilters } from '../lib/aggregate';
import { seriesColor } from '../lib/colors';
import { doiHref, fmtNumber, openAlexHref } from '../lib/format';

const PAGE = 15;

interface Props {
  works: Work[];
  loadedCount: number;
  keywords: string[];
  rows: HeatRow[];
  filters: WorkFilters;
  canLoadMore: boolean;
  loadingMore: boolean;
  drilldown: 'idle' | 'loading' | 'error';
  onFilters: (f: WorkFilters) => void;
  onLoadMore: () => void;
}

function yearValue(v: string): number | null {
  return /^\d{4}$/.test(v) ? Number(v) : null;
}

export function Publications(p: Props) {
  const [shown, setShown] = useState(PAGE);
  const f = p.filters;
  useEffect(() => setShown(PAGE), [f.keyword, f.author, f.yearFrom, f.yearTo, f.oaOnly]);
  const set = (patch: Partial<WorkFilters>) => p.onFilters({ ...f, ...patch });
  const active = f.keyword || f.author || f.yearFrom != null || f.yearTo != null || f.oaOnly;
  const authorOptions = [...p.rows].sort((a, b) => a.name.localeCompare(b.name));
  const authorMissing = f.author && !authorOptions.some((r) => r.id === f.author);

  return (
    <section class="card card-wide" aria-labelledby="pubs-title">
      <header class="card-head">
        <div>
          <h2 id="pubs-title">Publications</h2>
          <p class="card-sub" aria-live="polite">
            {fmtNumber(p.works.length)} of {fmtNumber(p.loadedCount)} loaded works match the filters
            · most cited first
          </p>
        </div>
      </header>

      <form class="filters" onSubmit={(e) => e.preventDefault()} aria-label="Publication filters">
        <label class="control">
          <span>Topic</span>
          <select
            class="select"
            value={f.keyword ?? ''}
            onChange={(e) => set({ keyword: (e.target as HTMLSelectElement).value || null })}
          >
            <option value="">All topics</option>
            {p.keywords.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
        <label class="control">
          <span>Researcher</span>
          <select
            class="select"
            value={f.author ?? ''}
            onChange={(e) => set({ author: (e.target as HTMLSelectElement).value || null })}
          >
            <option value="">Anyone</option>
            {authorMissing && <option value={f.author!}>{f.author}</option>}
            {authorOptions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label class="control control-year">
          <span>From</span>
          <input
            class="input input-sm mono"
            type="number"
            inputMode="numeric"
            min={1900}
            max={2100}
            placeholder="1990"
            value={f.yearFrom ?? ''}
            onChange={(e) => set({ yearFrom: yearValue((e.target as HTMLInputElement).value) })}
          />
        </label>
        <label class="control control-year">
          <span>To</span>
          <input
            class="input input-sm mono"
            type="number"
            inputMode="numeric"
            min={1900}
            max={2100}
            placeholder={String(new Date().getFullYear())}
            value={f.yearTo ?? ''}
            onChange={(e) => set({ yearTo: yearValue((e.target as HTMLInputElement).value) })}
          />
        </label>
        <label class="control check">
          <input
            type="checkbox"
            checked={f.oaOnly}
            onChange={(e) => set({ oaOnly: (e.target as HTMLInputElement).checked })}
          />
          <span>Open access only</span>
        </label>
        {active && (
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            onClick={() =>
              p.onFilters({
                keyword: null,
                author: null,
                yearFrom: null,
                yearTo: null,
                oaOnly: false,
              })
            }
          >
            Clear filters
          </button>
        )}
      </form>

      {p.drilldown === 'loading' && (
        <p class="note" role="status">
          <span class="spinner" aria-hidden="true" /> Fetching this researcher’s papers from
          OpenAlex…
        </p>
      )}
      {p.drilldown === 'error' && (
        <p class="note note-warn">
          Couldn’t fetch this researcher’s papers; showing what is already loaded.
        </p>
      )}

      {p.works.length === 0 ? (
        <div class="empty">
          <p class="empty-title">No works match these filters</p>
          <p>Loosen the filters, or load more works from OpenAlex.</p>
        </div>
      ) : (
        <ol class="pubs">
          {p.works.slice(0, shown).map((w) => {
            const href = doiHref(w.doi) ?? w.landingUrl ?? openAlexHref(w.id);
            return (
              <li class="pub" key={w.id}>
                <div class="pub-main">
                  <a class="pub-title" href={href} target="_blank" rel="noopener noreferrer">
                    {w.title}
                  </a>
                  <p class="pub-authors">
                    {(() => {
                      // Always show the filtered researcher, even deep in a long author list.
                      const shownAuthors = w.authors.slice(0, 8);
                      const focus = f.author ? w.authors.find((a) => a.id === f.author) : undefined;
                      const extra = focus && !shownAuthors.includes(focus) ? focus : null;
                      const hidden = w.authorCount - shownAuthors.length - (extra ? 1 : 0);
                      return (
                        <>
                          {shownAuthors.map((a, i) => (
                            <span
                              key={`${a.id}-${i}`}
                              class={`${a.atInstitution ? 'is-local' : ''}${a.id === f.author ? ' is-focus' : ''}`}
                            >
                              {a.name}
                              {i < shownAuthors.length - 1 ? ', ' : ''}
                            </span>
                          ))}
                          {extra && (
                            <>
                              {' … '}
                              <span class="is-local is-focus">{extra.name}</span>
                            </>
                          )}
                          {hidden > 0 ? ` +${fmtNumber(hidden)} more` : ''}
                        </>
                      );
                    })()}
                  </p>
                  <p class="pub-meta">
                    <span class="mono">{w.year ?? 'n.d.'}</span>
                    {w.venue && <span class="pub-venue">{w.venue}</span>}
                    {w.doi && (
                      <span class="mono pub-doi">{w.doi.replace('https://doi.org/', 'doi:')}</span>
                    )}
                  </p>
                </div>
                <div class="pub-side">
                  <span class="cites" title="Citations (OpenAlex)">
                    <span class="mono">{fmtNumber(w.citedBy)}</span> cites
                  </span>
                  {w.isOa && (
                    <a
                      class="badge badge-oa"
                      href={w.oaUrl ?? href}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open access
                    </a>
                  )}
                  <span class="pub-kws">
                    {w.keywords.map((k) => (
                      <span class="kw-tag" key={k}>
                        <span
                          class="dot"
                          style={{ background: seriesColor(p.keywords.indexOf(k)) }}
                          aria-hidden="true"
                        />
                        {k}
                      </span>
                    ))}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <div class="pubs-foot">
        {shown < p.works.length && (
          <button type="button" class="btn btn-ghost" onClick={() => setShown((s) => s + PAGE)}>
            Show {Math.min(PAGE, p.works.length - shown)} more
          </button>
        )}
        {p.canLoadMore && (
          <button
            type="button"
            class="btn btn-secondary"
            disabled={p.loadingMore}
            onClick={p.onLoadMore}
          >
            {p.loadingMore ? 'Loading…' : 'Load more works from OpenAlex'}
          </button>
        )}
      </div>
    </section>
  );
}
