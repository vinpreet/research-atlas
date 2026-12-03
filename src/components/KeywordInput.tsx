import { useId, useState } from 'preact/hooks';
import { MAX_KEYWORDS } from '../config';
import { normalizeKeywords } from '../lib/urlState';

interface Props {
  keywords: string[];
  onChange: (keywords: string[]) => void;
  onSubmit: () => void;
}

export function KeywordInput({ keywords, onChange, onSubmit }: Props) {
  const id = useId();
  const [draft, setDraft] = useState('');
  const full = keywords.length >= MAX_KEYWORDS;

  const commit = (text: string) => {
    const next = normalizeKeywords([...keywords, ...text.split(',')]);
    onChange(next);
    setDraft('');
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (draft.trim()) commit(draft);
      else onSubmit();
    } else if (e.key === ',') {
      e.preventDefault();
      if (draft.trim()) commit(draft);
    } else if (e.key === 'Backspace' && !draft && keywords.length) {
      onChange(keywords.slice(0, -1));
    }
  };

  return (
    <div class="keywords">
      <label class="field-label" for={`${id}-kw`}>
        Topics{' '}
        <span class="muted">
          ({keywords.length}/{MAX_KEYWORDS})
        </span>
      </label>
      <div class="chip-input" onClick={() => document.getElementById(`${id}-kw`)?.focus()}>
        <ul class="chips" aria-label="Selected topics">
          {keywords.map((k) => (
            <li class="chip" key={k}>
              <span>{k}</span>
              <button
                type="button"
                class="chip-x"
                aria-label={`Remove topic ${k}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(keywords.filter((x) => x !== k));
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        <input
          id={`${id}-kw`}
          class="chip-field"
          type="text"
          value={draft}
          disabled={full}
          placeholder={
            full
              ? 'Topic limit reached'
              : keywords.length
                ? 'Add another…'
                : 'e.g. water reuse, then Enter'
          }
          aria-describedby={`${id}-help`}
          onInput={(e) => setDraft((e.target as HTMLInputElement).value)}
          onKeyDown={onKeyDown}
          onBlur={() => draft.trim() && commit(draft)}
        />
      </div>
      <p class="help" id={`${id}-help`}>
        Press Enter or comma to add. Multi-word topics are matched as exact phrases in titles and
        abstracts.
      </p>
    </div>
  );
}
