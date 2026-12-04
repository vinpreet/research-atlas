import type { HeatRow, SortSpec } from '../lib/aggregate';
import { intensity, seriesColor, textOn, viridis } from '../lib/colors';
import { fmtNumber, openAlexHref } from '../lib/format';
import { TOP_OPTIONS } from '../lib/urlState';

interface Props {
  rows: HeatRow[];
  totalRows: number;
  keywords: string[];
  max: number;
  sort: SortSpec;
  top: number;
  includeFormer: boolean;
  selected: { author: string | null; keyword: string | null };
  groupLimit: number;
  onSort: (s: SortSpec) => void;
  onTop: (n: number) => void;
  onIncludeFormer: (v: boolean) => void;
  onCell: (authorId: string, keyword: string | null) => void;
}

function SortHeader({
  label,
  sortKey,
  sort,
  onSort,
  className,
  swatch,
}: {
  label: string;
  sortKey: SortSpec['key'];
  sort: SortSpec;
  onSort: (s: SortSpec) => void;
  className?: string;
  swatch?: string;
}) {
  const activeSort = sort.key === sortKey;
  const ariaSort = activeSort ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none';
  const next: SortSpec = {
    key: sortKey,
    dir: activeSort ? (sort.dir === 'desc' ? 'asc' : 'desc') : sortKey === 'name' ? 'asc' : 'desc',
  };
  return (
    <th scope="col" aria-sort={ariaSort} class={className}>
      <button
        type="button"
        class={`sort-btn${activeSort ? ' is-sorted' : ''}`}
        onClick={() => onSort(next)}
        title={`Sort by ${label}`}
      >
        {swatch && <span class="dot" style={{ background: swatch }} aria-hidden="true" />}
        <span class="sort-label">{label}</span>
        <span class="sort-arrow" aria-hidden="true">
          {activeSort ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}
        </span>
      </button>
    </th>
  );
}

export function Heatmap(p: Props) {
  // Each topic gets its own colour scale so a niche topic is not washed out by a huge one.
  const colMax = p.keywords.map((_, i) => Math.max(0, ...p.rows.map((r) => r.counts[i] ?? 0)));
  const legendStops = [0, 0.25, 0.5, 0.75, 1].map((t) => viridis(t)).join(', ');
  return (
    <section class="card card-wide" aria-labelledby="heatmap-title">
      <header class="card-head">
        <div>
          <h2 id="heatmap-title">Researcher × topic heatmap</h2>
          <p class="card-sub">
            Matched works per researcher and topic. Select a cell to list those papers below.
          </p>
        </div>
        <div class="controls">
          <label class="control">
            <span>Show</span>
            <select
              class="select"
              value={p.top}
              aria-label="Number of researchers to show"
              onChange={(e) => p.onTop(Number((e.target as HTMLSelectElement).value))}
            >
              {TOP_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  Top {n}
                </option>
              ))}
            </select>
          </label>
          <label class="control check">
            <input
              type="checkbox"
              checked={p.includeFormer}
              onChange={(e) => p.onIncludeFormer((e.target as HTMLInputElement).checked)}
            />
            <span>Include former affiliates</span>
          </label>
        </div>
      </header>

      {p.rows.length === 0 ? (
        <div class="empty">
          <p class="empty-title">No affiliated researchers found</p>
          <p>
            OpenAlex returned matching works, but none of the leading authors list this institution
            in their profile. Try broader topics
            {p.includeFormer ? '' : ' or include former affiliates'}.
          </p>
        </div>
      ) : (
        <div class="table-scroll" tabIndex={0} aria-label="Heatmap table, scrolls horizontally">
          <table class="heatmap">
            <caption class="sr-only">
              Works per researcher for each topic. {p.rows.length} of {p.totalRows} affiliated
              researchers shown.
            </caption>
            <thead>
              <tr>
                <SortHeader
                  label="Researcher"
                  sortKey="name"
                  sort={p.sort}
                  onSort={p.onSort}
                  className="col-name"
                />
                <SortHeader
                  label="h-index"
                  sortKey="h"
                  sort={p.sort}
                  onSort={p.onSort}
                  className="col-num"
                />
                {p.keywords.map((k, i) => (
                  <SortHeader
                    key={k}
                    label={k}
                    sortKey={`kw${i}`}
                    sort={p.sort}
                    onSort={p.onSort}
                    className="col-kw"
                    swatch={seriesColor(i)}
                  />
                ))}
                <SortHeader
                  label="Total"
                  sortKey="total"
                  sort={p.sort}
                  onSort={p.onSort}
                  className="col-total"
                />
              </tr>
            </thead>
            <tbody>
              {p.rows.map((r) => {
                const rowSelected = p.selected.author === r.id;
                return (
                  <tr key={r.id} class={rowSelected ? 'is-selected' : ''}>
                    <th scope="row" class="col-name">
                      <div class="who">
                        <a
                          href={openAlexHref(r.id)}
                          target="_blank"
                          rel="noopener noreferrer"
                          class="who-name"
                        >
                          {r.name}
                        </a>
                        <span class="who-meta">
                          {r.status === 'former' && <span class="badge badge-muted">former</span>}
                          {r.units[0] && (
                            <span class="unit" title={r.units.map((u) => u.name).join(', ')}>
                              {r.units[0].name}
                              {r.units.length > 1 ? ` +${r.units.length - 1}` : ''}
                            </span>
                          )}
                        </span>
                      </div>
                    </th>
                    <td class="col-num mono">{r.author?.hIndex ?? '–'}</td>
                    {r.counts.map((c, i) => {
                      const kw = p.keywords[i]!;
                      const isSel = rowSelected && p.selected.keyword === kw;
                      if (c == null) {
                        return (
                          <td key={kw} class="cell">
                            <span
                              class="cell-none"
                              title={`Not among the top ${p.groupLimit} authors for “${kw}”`}
                              aria-label={`${r.name}, ${kw}: below the top ${p.groupLimit} threshold`}
                            >
                              ·
                            </span>
                          </td>
                        );
                      }
                      if (c === 0) {
                        return (
                          <td key={kw} class="cell">
                            <span
                              class="cell-zero"
                              aria-label={`${r.name}, ${kw}: no matching works`}
                            >
                              0
                            </span>
                          </td>
                        );
                      }
                      const bg = viridis(intensity(c, colMax[i] ?? p.max));
                      return (
                        <td key={kw} class="cell">
                          <button
                            type="button"
                            class={`cell-btn${isSel ? ' is-selected' : ''}`}
                            style={{ background: bg, color: textOn(bg) }}
                            aria-pressed={isSel}
                            aria-label={`${r.name}: ${c} works on ${kw}. Show these works.`}
                            onClick={() => p.onCell(r.id, kw)}
                          >
                            {fmtNumber(c)}
                          </button>
                        </td>
                      );
                    })}
                    <td class="col-total">
                      <button
                        type="button"
                        class="total-btn"
                        aria-label={`${r.name}: ${r.total} matched works in total. Show all.`}
                        onClick={() => p.onCell(r.id, null)}
                      >
                        <span class="mono">{fmtNumber(r.total)}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <footer class="legend" aria-label="Colour legend">
        <span class="legend-label">Fewer</span>
        <span class="legend-bar" style={{ background: `linear-gradient(90deg, ${legendStops})` }} />
        <span class="legend-label">More works</span>
        <span class="legend-none">
          <span class="cell-none" aria-hidden="true">
            ·
          </span>{' '}
          below top-{p.groupLimit} cut-off
        </span>
        <span class="legend-note">Log scale per topic column · Viridis (colour-blind safe)</span>
      </footer>
      {p.rows.length > 0 && (
        <p class="fig-caption">
          <span class="fig-no">Fig. 1</span> Matched works per researcher and topic for{' '}
          {p.rows.length} of {p.totalRows} affiliated researchers.
        </p>
      )}
    </section>
  );
}
