import { useEffect, useId, useRef, useState } from 'preact/hooks';
import type { OpenAlexClient } from '../api/openalex';
import { isAbortError } from '../api/http';
import type { InstitutionHit } from '../api/types';
import { fmtCompact } from '../lib/format';

interface Props {
  client: OpenAlexClient;
  value: { id: string; name: string } | null;
  onSelect: (hit: { id: string; name: string }) => void;
}

/**
 * Accessible combobox (WAI-ARIA 1.2 "list autocomplete" pattern): arrow keys move the active
 * option, Enter selects, Escape closes. Requests are debounced and stale ones aborted.
 */
export function InstitutionSearch({ client, value, onSelect }: Props) {
  const id = useId();
  const listId = `${id}-list`;
  const [query, setQuery] = useState(value?.name ?? '');
  const [hits, setHits] = useState<InstitutionHit[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const dirty = useRef(false);

  useEffect(() => {
    if (!dirty.current) setQuery(value?.name ?? '');
  }, [value?.id, value?.name]);

  useEffect(() => {
    if (!dirty.current) return;
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      setStatus('idle');
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setStatus('loading');
      client
        .autocompleteInstitutions(q, ctrl.signal)
        .then((r) => {
          setHits(r);
          setActive(r.length ? 0 : -1);
          setStatus('idle');
          setOpen(true);
        })
        .catch((err) => {
          if (!isAbortError(err)) setStatus('error');
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, client]);

  const choose = (hit: InstitutionHit) => {
    dirty.current = false;
    setQuery(hit.name);
    setOpen(false);
    setActive(-1);
    onSelect({ id: hit.id, name: hit.name });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open && hits.length) setOpen(true);
      setActive((a) => Math.min(hits.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      if (open && active >= 0 && hits[active]) {
        e.preventDefault();
        choose(hits[active]);
      }
    } else if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        setOpen(false);
      }
    } else if (e.key === 'Home' && open) {
      setActive(0);
    } else if (e.key === 'End' && open) {
      setActive(hits.length - 1);
    }
  };

  const expanded = open && (hits.length > 0 || status !== 'loading');
  const showList = expanded && query.trim().length >= 2;

  return (
    <div class="combo">
      <label class="field-label" for={`${id}-input`}>
        Institution
      </label>
      <div class="combo-input-wrap">
        <svg class="combo-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 10 12 4l9 6M5 10v8m4-8v8m6-8v8m4-8v8M3 20h18" />
        </svg>
        <input
          id={`${id}-input`}
          class="input combo-input"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showList}
          aria-controls={listId}
          aria-activedescendant={showList && active >= 0 ? `${id}-opt-${active}` : undefined}
          placeholder="Search any university or institute…"
          autocomplete="off"
          spellcheck={false}
          value={query}
          onInput={(e) => {
            dirty.current = true;
            setQuery((e.target as HTMLInputElement).value);
          }}
          onFocus={() => hits.length && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
        />
        {status === 'loading' && <span class="spinner" aria-hidden="true" />}
      </div>
      <span class="sr-only" aria-live="polite">
        {showList ? `${hits.length} institutions found` : ''}
      </span>
      {showList && (
        <ul class="combo-list" id={listId} role="listbox" aria-label="Institutions">
          {status === 'error' && <li class="combo-empty">Couldn’t reach OpenAlex. Try again.</li>}
          {status !== 'error' && hits.length === 0 && (
            <li class="combo-empty">No institutions match “{query.trim()}”.</li>
          )}
          {hits.map((h, i) => (
            <li
              key={h.id}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              class={`combo-option${i === active ? ' is-active' : ''}`}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(h);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <span class="combo-name">{h.name}</span>
              <span class="combo-hint">
                {h.hint}
                {h.worksCount ? ` · ${fmtCompact(h.worksCount)} works` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
