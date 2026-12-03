import type { HeatRow, ResearcherLink } from '../lib/aggregate';

interface Props {
  rows: HeatRow[];
  links: ResearcherLink[];
  names: Map<string, string>;
  onPick: (authorId: string) => void;
}

/** Top topics per researcher plus the strongest co-author pairs among mapped researchers. */
export function Footprint({ rows, links, names, onPick }: Props) {
  const top = rows.slice(0, 8);
  return (
    <section class="card" aria-labelledby="footprint-title">
      <header class="card-head">
        <div>
          <h2 id="footprint-title">Research footprint</h2>
          <p class="card-sub">
            Each researcher’s most frequent OpenAlex topics, across all their work.
          </p>
        </div>
      </header>
      <ul class="footprint">
        {top.map((r) => (
          <li key={r.id}>
            <button type="button" class="link-btn" onClick={() => onPick(r.id)}>
              {r.name}
            </button>
            <div class="topic-chips">
              {(r.author?.topics ?? []).slice(0, 3).map((t) => (
                <span class="topic" key={t.name} title={t.field ?? undefined}>
                  {t.name}
                </span>
              ))}
              {(r.author?.topics.length ?? 0) === 0 && (
                <span class="muted">No topics recorded</span>
              )}
            </div>
          </li>
        ))}
      </ul>
      <h3 class="subhead">Frequent collaborators in this map</h3>
      {links.length === 0 ? (
        <p class="muted small">
          No co-authored papers among these researchers in the loaded works.
        </p>
      ) : (
        <ul class="collab">
          {links.slice(0, 5).map((l) => (
            <li key={`${l.a}-${l.b}`}>
              <span>{names.get(l.a) ?? l.a}</span>
              <span class="collab-join" aria-hidden="true">
                ⟷
              </span>
              <span class="sr-only">and</span>
              <span>{names.get(l.b) ?? l.b}</span>
              <span class="badge mono">{l.weight} papers</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
