import { useMemo, useState } from 'preact/hooks';
import type { TrendSeries } from '../lib/aggregate';
import { seriesColor } from '../lib/colors';
import { fmtCompact, fmtNumber } from '../lib/format';

const W = 640;
const H = 280;
const M = { top: 16, right: 16, bottom: 30, left: 44 };

/** "Nice" axis ticks (1, 2, 5 × 10^n) — a hand-rolled version of d3's tick logic. */
export function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const err = raw / mag;
  const step = mag * (err >= 7.07 ? 10 : err >= 3.16 ? 5 : err >= 1.41 ? 2 : 1);
  const ticks: number[] = [];
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(Math.round(v));
  if (ticks[ticks.length - 1]! < max) ticks.push(ticks[ticks.length - 1]! + step);
  return ticks;
}

interface Props {
  trend: TrendSeries;
  currentYear: number;
}

export function TrendChart({ trend, currentYear }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  // "Relative" rescales each topic to its own peak year (= 100) so a niche topic's shape is
  // visible next to a very large one.
  const [relative, setRelative] = useState(false);
  const plotted = useMemo(
    () =>
      trend.series.map((s) => {
        if (!relative) return s.values;
        const m = Math.max(1, ...s.values);
        return s.values.map((v) => (v / m) * 100);
      }),
    [trend, relative],
  );
  const ticks = useMemo(() => niceTicks(relative ? 100 : trend.max), [trend.max, relative]);
  const yMax = ticks[ticks.length - 1] || 1;
  const n = trend.years.length;
  const iw = W - M.left - M.right;
  const ih = H - M.top - M.bottom;
  const x = (i: number) => M.left + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v: number) => M.top + ih - (v / yMax) * ih;
  const partialIdx = trend.years.indexOf(currentYear);
  const labelEvery = Math.max(1, Math.ceil(n / 8));

  const path = (vals: number[], from: number, to: number) =>
    vals
      .slice(from, to + 1)
      .map((v, j) => `${j === 0 ? 'M' : 'L'}${x(from + j).toFixed(1)},${y(v).toFixed(1)}`)
      .join('');

  const onMove = (e: PointerEvent) => {
    const svg = e.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const i = Math.round(((px - M.left) / iw) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, i)));
  };

  const empty = trend.series.every((s) => s.total === 0);
  const fullEnd = partialIdx > 0 ? partialIdx - 1 : n - 1;

  return (
    <section class="card" aria-labelledby="trend-title">
      <header class="card-head">
        <div>
          <h2 id="trend-title">Trend lines</h2>
          <p class="card-sub">
            {relative ? 'Relative to each topic’s peak year (= 100)' : 'Matching works per year'},{' '}
            {trend.years[0]}–{trend.years[n - 1]}
          </p>
        </div>
        <div class="row-gap">
          {!showTable && trend.series.length > 1 && (
            <button
              type="button"
              class="btn btn-ghost btn-sm"
              aria-pressed={relative}
              onClick={() => setRelative((v) => !v)}
              title="Rescale each topic to its own peak so small topics are visible"
            >
              {relative ? 'Absolute' : 'Relative'}
            </button>
          )}
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            aria-pressed={showTable}
            onClick={() => setShowTable((v) => !v)}
          >
            {showTable ? 'Show chart' : 'Show table'}
          </button>
        </div>
      </header>

      <ul class="series-legend" aria-label="Topics">
        {trend.series.map((s, i) => (
          <li key={s.keyword}>
            <span class="swatch-line" style={{ background: seriesColor(i) }} aria-hidden="true" />
            {s.keyword} <span class="muted mono">{fmtCompact(s.total)}</span>
          </li>
        ))}
      </ul>

      {empty ? (
        <div class="empty">
          <p>No dated works in this window.</p>
        </div>
      ) : showTable ? (
        <div class="table-scroll" tabIndex={0}>
          <table class="data-table">
            <caption class="sr-only">Works per year for each topic</caption>
            <thead>
              <tr>
                <th scope="col">Year</th>
                {trend.series.map((s) => (
                  <th scope="col" key={s.keyword}>
                    {s.keyword}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {trend.years.map((yr, i) => (
                <tr key={yr}>
                  <th scope="row">
                    {yr}
                    {yr === currentYear ? '*' : ''}
                  </th>
                  {trend.series.map((s) => (
                    <td class="mono" key={s.keyword}>
                      {fmtNumber(s.values[i] ?? 0)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div class="chart-wrap">
          <svg
            class="trend-svg"
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label={`Line chart of works per year for ${trend.series.map((s) => s.keyword).join(', ')}. Use “Show table” for exact values.`}
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line class="grid" x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} />
                <text class="axis" x={M.left - 8} y={y(t)} dy="0.32em" text-anchor="end">
                  {fmtCompact(t)}
                </text>
              </g>
            ))}
            {trend.years.map((yr, i) =>
              i % labelEvery === 0 || i === n - 1 ? (
                <text key={yr} class="axis" x={x(i)} y={H - 8} text-anchor="middle">
                  {yr}
                </text>
              ) : null,
            )}
            {trend.series.map((s, i) => (
              <g key={s.keyword}>
                <path d={path(plotted[i]!, 0, fullEnd)} class="line" stroke={seriesColor(i)} />
                {partialIdx > 0 && (
                  <path
                    d={path(plotted[i]!, partialIdx - 1, partialIdx)}
                    class="line line-partial"
                    stroke={seriesColor(i)}
                  />
                )}
              </g>
            ))}
            {hover != null && (
              <g>
                <line class="guide" x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + ih} />
                {trend.series.map((s, i) => (
                  <circle
                    key={s.keyword}
                    cx={x(hover)}
                    cy={y(plotted[i]![hover] ?? 0)}
                    r={4}
                    fill={seriesColor(i)}
                    class="pt"
                  />
                ))}
              </g>
            )}
          </svg>
          {hover != null && (
            <div class="tooltip" style={{ left: `${(x(hover) / W) * 100}%` }} role="status">
              <strong>
                {trend.years[hover]}
                {trend.years[hover] === currentYear ? ' (partial)' : ''}
              </strong>
              {trend.series.map((s, i) => (
                <div key={s.keyword} class="tt-row">
                  <span class="dot" style={{ background: seriesColor(i) }} />
                  {s.keyword}
                  <span class="mono">{fmtNumber(s.values[hover] ?? 0)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <p class="fig-caption">
        <span class="fig-no">Fig. 2</span>{' '}
        {relative
          ? 'Works per year by topic, indexed to each topic’s peak'
          : 'Works per year by topic'}
        , {trend.years[0]}–{trend.years[n - 1]}.
      </p>
      {partialIdx >= 0 && (
        <p class="footnote">Dashed segment: {currentYear} is still being indexed.</p>
      )}
    </section>
  );
}
