# Research Atlas

**See who researches what at any university.** Pick an institution, add up to six topics, and Research Atlas maps the people, trends and papers behind them, using live data from the open [OpenAlex](https://openalex.org) scholarly graph.

[![CI](https://github.com/vinpreet/research-atlas/actions/workflows/ci.yml/badge.svg)](https://github.com/vinpreet/research-atlas/actions/workflows/ci.yml)
[![Deploy](https://github.com/vinpreet/research-atlas/actions/workflows/pages.yml/badge.svg)](https://github.com/vinpreet/research-atlas/actions/workflows/pages.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-0f5e63)
![Bundle](https://img.shields.io/badge/JS-~26kB%20gzip-b4532a)
[![License: MIT](https://img.shields.io/badge/License-MIT-informational)](LICENSE)

### [Live demo → vinpreet.github.io/research-atlas](https://vinpreet.github.io/research-atlas/)

Try a shareable view: [MIT · robotics + soft materials](https://vinpreet.github.io/research-atlas/?inst=I63966007&kw=robotics&kw=soft+materials) · [University of Toronto · climate + hydrology](https://vinpreet.github.io/research-atlas/?inst=I185261750&kw=climate&kw=hydrology) · [TU Delft · biomimicry + water reuse + machine learning](https://vinpreet.github.io/research-atlas/?inst=I98358874&kw=biomimicry&kw=water+reuse&kw=machine+learning)

![Research Atlas results for MIT: robotics and soft materials](docs/results-mit.png)

---

## Why I built it

Research offices, grant teams, prospective grad students and industry partners keep asking the same question: _who at this university works on X?_ The answer usually sits in faculty pages that are out of date and organised by department rather than topic. I've built research dashboards before, and wanted a version that works for **any** institution, needs **no backend or API key**, and is honest about what the data can and can't say.

## Features

|                                |                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Researcher × topic heatmap** | Top affiliated researchers with matched-work counts per topic. Sortable columns (`aria-sort`), Top 10/25/50, include or exclude former affiliates. Colour-blind-safe Viridis scale, log-scaled per topic so a niche topic isn't washed out by a huge one. Click a cell to pull that researcher's papers.                                                                                                                       |
| **Where the expertise sits**   | Researchers grouped by **sub-unit** (labs, centres and institutes below the university in the OpenAlex hierarchy, e.g. CSAIL at MIT, or the Scarborough and Mississauga campuses at Toronto). When OpenAlex has no sub-units, the app says so and offers a **primary field** view instead of inventing departments.                                                                                                            |
| **Research footprint**         | Each researcher's top OpenAlex topics, plus the most frequent co-author pairs among the mapped researchers.                                                                                                                                                                                                                                                                                                                    |
| **Trend lines**                | Exact works-per-year counts per topic (hand-rolled SVG). Toggle **Relative** to rescale each topic to its own peak, or **Show table** for an accessible data table. The current, partial year is dashed.                                                                                                                                                                                                                       |
| **Publication list**           | Filter by topic, researcher, year range and open access. Links go to DOIs. Cursor-paginated **Load more** goes back to OpenAlex.                                                                                                                                                                                                                                                                                               |
| **CSV export**                 | Heatmap, filtered publications or trend series, with formula-injection-safe escaping and a UTF-8 BOM for Excel.                                                                                                                                                                                                                                                                                                                |
| **Shareable URLs**             | Institution, topics, sort, Top-N, filters and year range all live in the query string. Back/forward work.                                                                                                                                                                                                                                                                                                                      |
| **Polish**                     | An academic-atlas look: Source Serif 4 text, IBM Plex Sans controls, tabular figures, ink-on-paper palette with deep teal and terracotta, numbered figure captions and a faint graticule in the header. Light and dark themes (system preference plus a toggle, no flash on load), skeleton loaders, empty and error states, works down to 360 px wide, keyboard-navigable ARIA combobox, skip link, `prefers-reduced-motion`. |

<p>
  <img src="docs/results-toronto-dark.png" alt="Dark theme: University of Toronto, climate and hydrology" width="49%">
  <img src="docs/landing.png" alt="Landing page with example presets" width="49%">
</p>
<p>
  <img src="docs/trends-delft.png" alt="Relative trend lines for TU Delft" width="49%">
  <img src="docs/breakdown-delft.png" alt="Sub-unit breakdown for TU Delft" width="49%">
</p>
<p>
  <img src="docs/publications-toronto-dark.png" alt="Publication list filtered to one researcher and topic" width="70%">
  <img src="docs/mobile-heatmap.png" alt="Heatmap on a 360px-wide phone" width="25%">
</p>

_All screenshots were taken with headless Chromium against the live OpenAlex API (`scripts/screenshots.mjs`)._

## Architecture

```mermaid
flowchart LR
  subgraph UI["Preact UI (src/components)"]
    Search[InstitutionSearch<br/>ARIA combobox]
    Heat[Heatmap]
    Trend[TrendChart · SVG]
    Break[Breakdown / Footprint]
    Pubs[Publications]
  end
  URL[(URL query string<br/>lib/urlState)] <--> App
  Search --> App[app.tsx<br/>state + AbortController]
  App --> Loader[state/loader<br/>orchestration]
  Loader --> Client[api/openalex<br/>OpenAlexClient]
  Client --> Limiter[api/limit<br/>concurrency limiter]
  Limiter --> HTTP[api/http<br/>retry · backoff · Retry-After]
  HTTP --> OA[(api.openalex.org)]
  Client <--> Cache[(api/cache<br/>IndexedDB → localStorage → memory<br/>24h TTL)]
  Loader --> Agg[lib/aggregate<br/>pure functions]
  Agg --> Heat & Trend & Break & Pubs
  App --> CSV[lib/csv]
```

**One search issues, per topic:**

1. `group_by=authorships.author.id`: who publishes most on the topic (heatmap cells)
2. `group_by=publication_year`: exact yearly counts (trend lines)
3. `/works?cursor=*&sort=cited_by_count:desc&select=…`: the first page of most-cited works

Every filter is scoped with `authorships.institutions.lineage:<id>`, so works from sub-units count toward the parent institution. Then **one batched `/authors?filter=ids.openalex:A1|A2|…` request** (a plain filter, the cheapest request type) verifies who is actually affiliated and supplies sub-units, h-index and topics. Institution autocomplete uses the free `/autocomplete` endpoint.

```
src/
  api/        http.ts (retry/backoff), limit.ts, cache.ts, openalex.ts (client + normalisers), types.ts
  lib/        aggregate.ts (heatmap, breakdowns, trends, filters), urlState.ts, csv.ts, colors.ts, presets.ts
  state/      loader.ts (request orchestration), prefs.ts
  components/ Heatmap, TrendChart, Breakdown, Footprint, Publications, InstitutionSearch, KeywordInput, Chrome
tests/        79 Vitest tests covering the API client, retry, cache, aggregation, URL state, CSV and the loader
```

## Design decisions

- **No backend, no key, but a polite client.** OpenAlex is free, but an anonymous browser shares a small daily budget per IP, and searches cost more than plain filters. So the app is careful: 3 search requests per topic, plus one cheap batched author lookup per 50 people. Results are cached, and `mailto` and a personal API key can be set in **API settings** (stored only in that browser) or at build time via `VITE_OPENALEX_MAILTO` / `VITE_OPENALEX_API_KEY`. Both are empty by default. The header shows how much of today's budget remains, read from OpenAlex's `X-RateLimit-*` headers.
- **Caching.** A `TtlCache` (24 h) fronts a pluggable `KVStore`: IndexedDB when available, then localStorage, then memory. Every storage call sits in `try/catch`, because private mode, full quotas and disabled storage must degrade to "one more network request", never to a crash. Credentials are stripped from cache keys.
- **Pagination and concurrency.** Works use OpenAlex **cursor pagination** (`cursor=*` → `meta.next_cursor`), exposed both as a page-at-a-time "Load more" and as an async generator (`paginateWorks`). A shared limiter caps the client at 4 parallel requests no matter how many topics are searched.
- **Rate limits and errors.** `fetchJson` retries 408/429/5xx and network failures with exponential backoff and full jitter, honours `Retry-After` (seconds or HTTP date), and **fails fast** when the 429 says the daily budget is spent, with a message telling the user what to do. 4xx errors surface OpenAlex's own message.
- **Stale requests are aborted.** Each new search aborts the previous `AbortController`. So do the typeahead and the heatmap drill-down, so out-of-order responses never overwrite newer state.
- **Pure core, thin UI.** Everything that matters (aggregation, sorting, balanced Top-N selection, URL parsing, CSV) is plain functions with no DOM, which is why it is easy to test.
- **Charts are hand-rolled SVG.** That keeps the bundle around 26 kB gzipped: no chart library, no d3. Tick generation follows d3's "nice" 1-2-5 approach.

## Data caveats (read before quoting numbers)

- **Matching is lexical.** A work counts when the topic phrase appears in its title or abstract (`title_and_abstract.search`; multi-word topics are exact phrases). Synonyms are not merged.
- **Group-by counts every author of a matching paper**, including external collaborators. Research Atlas keeps only people whose OpenAlex profile lists the institution, currently (`last_known_institutions`) or formerly (`affiliations`). Former affiliates are badged and can be hidden.
- **Cut-off.** Each topic returns its top 200 authors. A hatched cell means "below that cut-off", not zero. When a topic has fewer than 200 authors, the list is complete and missing cells really are `0`.
- **Balanced Top-N.** Ranking by total lets one big topic crowd out a niche one, so the visible rows are chosen round-robin across topics, then sorted.
- **Departments aren't in OpenAlex.** Sub-units come from the institution hierarchy (labs, institutes, campuses, hospitals), not staff directories. Coverage varies a lot by institution.
- **Author disambiguation is imperfect.** One person can be split across profiles, or two people merged. Counts are indicative, not official.
- **The current year is partial**, and indexing lags publication.

## Local development

```bash
npm ci
npm run dev          # http://localhost:5173/research-atlas/
npm test             # Vitest (79 tests)
npm run lint         # ESLint flat config + typescript-eslint
npm run typecheck    # tsc --noEmit (strict, noUncheckedIndexedAccess)
npm run format       # Prettier
npm run build        # typecheck + production build to dist/
npm run preview      # serve dist/ at http://localhost:4173/research-atlas/
```

Optional `.env.local`:

```bash
VITE_OPENALEX_MAILTO=you@example.org
VITE_OPENALEX_API_KEY=            # leave empty for public deploys
```

Screenshots: `npm run build && npm run preview`, then in another terminal `npm i --no-save playwright && npx playwright install chromium && node scripts/screenshots.mjs`. All shots share one browser profile so repeat views come from the app cache; set `CACHE_DIR` to keep it between runs.

**CI/CD:** `.github/workflows/ci.yml` runs lint, format check, typecheck, tests and build on every push and PR. `.github/workflows/pages.yml` builds and deploys `dist/` to GitHub Pages (`upload-pages-artifact` + `deploy-pages`) on every push to `main`. Enable it under _Settings → Pages → Source: GitHub Actions_.

## Roadmap

- [ ] Synonym expansion per topic (OR-ed phrases, e.g. "water reuse" | "water reclamation")
- [ ] Compare two institutions side by side on the same topics
- [ ] Co-author network graph (force layout) for the mapped researchers
- [ ] Per-researcher drawer with yearly output and top venues
- [ ] Funder breakdown via OpenAlex `grants` / awards
- [ ] Playwright end-to-end tests in CI against recorded fixtures

## Data and attribution

All data comes from **[OpenAlex](https://openalex.org)**, released under **[CC0](https://creativecommons.org/publicdomain/zero/1.0/)**. Please cite: Priem, J., Piwowar, H., & Orr, R. (2022). _OpenAlex: A fully-open index of scholarly works, authors, venues, institutions, and concepts._ arXiv:2205.01833.

Research Atlas is an independent project and isn't affiliated with OpenAlex or any institution shown.

## License

[MIT](LICENSE) © 2026 Vinpreet Bagga
