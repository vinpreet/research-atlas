import { useState } from 'preact/hooks';
import { fieldBreakdown, unitBreakdown, type Bucket, type HeatRow } from '../lib/aggregate';
import { fmtNumber } from '../lib/format';

function Bars({ buckets, label }: { buckets: Bucket[]; label: string }) {
  const max = Math.max(1, ...buckets.map((b) => b.researchers));
  return (
    <ol class="bars" aria-label={label}>
      {buckets.slice(0, 10).map((b) => (
        <li key={b.name} class={b.synthetic ? 'is-synthetic' : ''}>
          <div class="bar-label">
            <span class="bar-name" title={b.name}>
              {b.name}
            </span>
            <span class="bar-val mono">
              {b.researchers} <span class="muted">· {fmtNumber(b.works)} works</span>
            </span>
          </div>
          <div class="bar-track" aria-hidden="true">
            <div class="bar-fill" style={{ width: `${(b.researchers / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

export function Breakdown({ rows, institutionName }: { rows: HeatRow[]; institutionName: string }) {
  const units = unitBreakdown(rows);
  const [tab, setTab] = useState<'units' | 'fields'>(units.hasUnits ? 'units' : 'fields');
  const fields = fieldBreakdown(rows);

  return (
    <section class="card" aria-labelledby="breakdown-title">
      <header class="card-head">
        <div>
          <h2 id="breakdown-title">Where the expertise sits</h2>
          <p class="card-sub">All {rows.length} matched researchers, grouped two ways.</p>
        </div>
      </header>
      <div class="tabs" role="tablist" aria-label="Breakdown type">
        <button
          type="button"
          role="tab"
          id="tab-units"
          aria-controls="panel-breakdown"
          aria-selected={tab === 'units'}
          class={`tab${tab === 'units' ? ' is-active' : ''}`}
          onClick={() => setTab('units')}
        >
          Sub-units
        </button>
        <button
          type="button"
          role="tab"
          id="tab-fields"
          aria-controls="panel-breakdown"
          aria-selected={tab === 'fields'}
          class={`tab${tab === 'fields' ? ' is-active' : ''}`}
          onClick={() => setTab('fields')}
        >
          Primary field
        </button>
      </div>
      <div
        id="panel-breakdown"
        role="tabpanel"
        aria-labelledby={tab === 'units' ? 'tab-units' : 'tab-fields'}
      >
        {tab === 'units' ? (
          <>
            {!units.hasUnits && (
              <p class="note">
                OpenAlex records no labs, centres or departments under {institutionName} for these
                researchers, so everyone sits at the institution level. See “Primary field” for a
                discipline view.
              </p>
            )}
            <Bars buckets={units.buckets} label="Researchers by sub-unit" />
            <p class="fig-caption">
              <span class="fig-no">Fig. 3</span> Researchers by sub-unit.
            </p>
            <p class="footnote">
              Sub-units come from the OpenAlex institution hierarchy (lineage), not from staff
              directories. Researchers can belong to several.
            </p>
          </>
        ) : (
          <>
            <Bars buckets={fields} label="Researchers by primary field" />
            <p class="fig-caption">
              <span class="fig-no">Fig. 3</span> Researchers by primary field.
            </p>
            <p class="footnote">
              Field of each researcher’s most frequent OpenAlex topic: a proxy for discipline, not
              an official department.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
