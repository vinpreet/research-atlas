import { useEffect, useRef, useState } from 'preact/hooks';
import type { RateLimitSnapshot } from '../api/http';
import type { Preset } from '../lib/presets';

export type Theme = 'light' | 'dark';

/** Wordmark glyph: a graticule globe with a compass needle. */
export function Logo() {
  return (
    <svg class="logo" viewBox="0 0 32 32" aria-hidden="true">
      <g fill="none" stroke="currentColor" stroke-width="1.5">
        <circle cx="16" cy="16" r="13" />
        <ellipse cx="16" cy="16" rx="6" ry="13" stroke-width="1" />
        <path d="M3 16h26M5 9.5h22M5 22.5h22" stroke-width="1" />
      </g>
      <path d="M16 6.5 18.6 16h-5.2Z" fill="var(--accent-2)" />
      <path d="M13.4 16h5.2L16 25.5Z" fill="currentColor" />
    </svg>
  );
}

// Faint contour lines and a graticule behind the header, generated once at load.
const CONTOURS = [1, 2, 3, 4, 5, 6, 7].map((k) => {
  const pts: string[] = [];
  for (let i = 0; i <= 48; i++) {
    const t = (i / 48) * Math.PI * 2;
    const r = k * 20 * (1 + 0.14 * Math.sin(3 * t + k * 0.7) + 0.06 * Math.cos(5 * t - k));
    pts.push(
      `${(560 + r * 1.7 * Math.cos(t)).toFixed(1)},${(30 + r * 0.6 * Math.sin(t)).toFixed(1)}`,
    );
  }
  return `M${pts.join('L')}Z`;
});
const MERIDIANS = Array.from({ length: 16 }, (_, i) => {
  const x = i * 48;
  return `M${x} 0Q${x + 10} 32 ${x} 64`;
}).join('');

function Graticule() {
  return (
    <svg
      class="graticule"
      viewBox="0 0 720 64"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <path d={`${MERIDIANS}M0 21.5H720M0 42.5H720`} stroke-dasharray="2 4" />
      {CONTOURS.map((d) => (
        <path d={d} key={d} />
      ))}
    </svg>
  );
}

interface HeaderProps {
  theme: Theme;
  onTheme: (t: Theme) => void;
  onSettings: () => void;
  onHome: () => void;
  rate: RateLimitSnapshot | null;
}

export function Header({ theme, onTheme, onSettings, onHome, rate }: HeaderProps) {
  const pct =
    rate?.remainingUsd != null && rate.limitUsd
      ? Math.round((rate.remainingUsd / rate.limitUsd) * 100)
      : null;
  return (
    <header class="topbar">
      <Graticule />
      <a
        href="./"
        class="brand"
        onClick={(e) => {
          e.preventDefault();
          onHome();
        }}
      >
        <Logo />
        <span class="brand-name">Research Atlas</span>
      </a>
      <nav class="topbar-actions" aria-label="App">
        {pct != null && (
          <span
            class={`budget${pct < 20 ? ' is-low' : ''}`}
            title="Share of today’s OpenAlex API budget left for this connection (resets at midnight UTC)"
          >
            <span class="budget-bar" aria-hidden="true">
              <span style={{ width: `${pct}%` }} />
            </span>
            <span class="mono">{pct}%</span>
            <span class="sr-only">of today’s API budget left</span>
          </span>
        )}
        <button
          type="button"
          class="icon-btn"
          aria-label="API settings"
          title="API settings"
          onClick={onSettings}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
          </svg>
        </button>
        <button
          type="button"
          class="icon-btn"
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title="Toggle theme"
          onClick={() => onTheme(theme === 'dark' ? 'light' : 'dark')}
        >
          {theme === 'dark' ? (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
            </svg>
          )}
        </button>
        <a
          class="icon-btn"
          href="https://github.com/vinpreet/research-atlas"
          aria-label="Source code on GitHub"
          title="Source on GitHub"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" class="filled">
            <path d="M12 .5a11.5 11.5 0 0 0-3.6 22.4c.6.1.8-.3.8-.6v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.4 11.4 0 0 1 6 0C17.7 4.9 18.7 5.2 18.7 5.2c.6 1.7.2 2.9.1 3.2.8.8 1.2 1.8 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.2c0 .3.2.7.8.6A11.5 11.5 0 0 0 12 .5Z" />
          </svg>
        </a>
      </nav>
    </header>
  );
}

export function Presets({ presets, onPick }: { presets: Preset[]; onPick: (p: Preset) => void }) {
  return (
    <section class="presets" aria-labelledby="presets-title">
      <h2 id="presets-title" class="section-title">
        Try an example
      </h2>
      <div class="preset-grid">
        {presets.map((p, i) => (
          <button
            type="button"
            class="preset"
            key={p.title}
            onClick={() => onPick(p)}
            style={{ '--i': i }}
          >
            <span class="preset-kicker">
              <span>{p.place}</span>
              <span class="preset-no">RA·{String(i + 1).padStart(3, '0')}</span>
            </span>
            <span class="preset-title">{p.title}</span>
            <span class="preset-inst">{p.institutionName}</span>
            <span class="preset-blurb">{p.blurb}</span>
            <span class="preset-kws">
              {p.keywords.map((k) => (
                <span class="chip chip-static" key={k}>
                  {k}
                </span>
              ))}
            </span>
            <span class="preset-go" aria-hidden="true">
              Map it →
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function HowItWorks() {
  const steps = [
    ['Pick an institution', 'Any university or research institute indexed by OpenAlex (100k+).'],
    ['Add up to six topics', 'Matched against titles and abstracts of works affiliated with it.'],
    [
      'Explore and share',
      'Heatmap, trends and papers. The URL captures the view, so links are shareable.',
    ],
  ];
  return (
    <ol class="how" aria-label="How it works">
      {steps.map(([t, d], i) => (
        <li key={t}>
          <span class="how-n mono">{String(i + 1).padStart(2, '0')}</span>
          <strong>{t}</strong>
          <span>{d}</span>
        </li>
      ))}
    </ol>
  );
}

export function Skeleton() {
  return (
    <div class="results" aria-busy="true" aria-label="Loading results">
      <div class="card card-wide skel-card">
        <div class="skel skel-title" />
        <div class="skel-grid">
          {Array.from({ length: 48 }, (_, i) => (
            <div class="skel skel-cell" key={i} style={{ animationDelay: `${(i % 8) * 60}ms` }} />
          ))}
        </div>
      </div>
      <div class="card skel-card">
        <div class="skel skel-title" />
        <div class="skel skel-chart" />
      </div>
      <div class="card skel-card">
        <div class="skel skel-title" />
        {Array.from({ length: 5 }, (_, i) => (
          <div class="skel skel-line" key={i} />
        ))}
      </div>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  onSettings,
}: {
  message: string;
  onRetry: () => void;
  onSettings: () => void;
}) {
  return (
    <div class="card card-wide error-card" role="alert">
      <svg viewBox="0 0 24 24" class="error-icon" aria-hidden="true">
        <path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
      </svg>
      <div>
        <h2>Something went wrong</h2>
        <p>{message}</p>
        <div class="row-gap">
          <button type="button" class="btn btn-primary" onClick={onRetry}>
            Try again
          </button>
          <button type="button" class="btn btn-ghost" onClick={onSettings}>
            API settings
          </button>
        </div>
      </div>
    </div>
  );
}

interface SettingsProps {
  open: boolean;
  mailto: string;
  apiKey: string;
  onClose: () => void;
  onSave: (mailto: string, apiKey: string) => void;
  onClearCache: () => Promise<void>;
}

export function SettingsDialog({
  open,
  mailto,
  apiKey,
  onClose,
  onSave,
  onClearCache,
}: SettingsProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [m, setM] = useState(mailto);
  const [k, setK] = useState(apiKey);
  const [cleared, setCleared] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setM(mailto);
      setK(apiKey);
      setCleared(false);
      d.showModal?.();
    } else if (!open && d.open) d.close();
  }, [open, mailto, apiKey]);

  return (
    <dialog
      ref={ref}
      class="dialog"
      aria-labelledby="settings-title"
      onClose={onClose}
      onCancel={onClose}
    >
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(m, k);
        }}
      >
        <h2 id="settings-title">API settings</h2>
        <p class="muted small">
          OpenAlex works without a key. Without one, all anonymous visitors on your network share a
          small daily budget. A free personal key gives you your own. Values are stored only in this
          browser.
        </p>
        <label class="field">
          <span class="field-label">Contact email (mailto, optional)</span>
          <input
            class="input"
            type="email"
            value={m}
            placeholder="you@example.org"
            onInput={(e) => setM((e.target as HTMLInputElement).value)}
          />
        </label>
        <label class="field">
          <span class="field-label">OpenAlex API key (optional)</span>
          <input
            class="input mono"
            type="password"
            autocomplete="off"
            value={k}
            placeholder="Paste a key from openalex.org/settings/api"
            onInput={(e) => setK((e.target as HTMLInputElement).value)}
          />
        </label>
        <div class="dialog-actions">
          <button
            type="button"
            class="btn btn-ghost"
            onClick={async () => {
              await onClearCache();
              setCleared(true);
            }}
          >
            {cleared ? 'Cache cleared' : 'Clear cached responses'}
          </button>
          <span class="spacer" />
          <button type="button" class="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" class="btn btn-primary">
            Save
          </button>
        </div>
      </form>
    </dialog>
  );
}
