import { defaultConfig, type AtlasConfig } from '../config';
import { MemoryStore, TtlCache } from './cache';
import { fetchJson, type FetchJsonOptions, type RateLimitSnapshot } from './http';
import { createLimiter, mapLimit, type Limiter } from './limit';
import type {
  Author,
  GroupCount,
  Institution,
  InstitutionHit,
  OAAuthor,
  OAAutocompleteHit,
  OAGroupResponse,
  OAInstitution,
  OAList,
  OAWork,
  UnitRef,
  Work,
} from './types';

const OA_PREFIX = 'https://openalex.org/';

/** "https://openalex.org/I63966007" -> "I63966007" */
export function shortId(id: string | null | undefined): string {
  if (!id) return '';
  return id.startsWith(OA_PREFIX) ? id.slice(OA_PREFIX.length) : id.replace(/^.*\//, '');
}

/**
 * OpenAlex filter values are comma-separated and `|` means OR, so those characters (and a few
 * others with meaning in the filter grammar) are stripped from user keywords.
 */
export function sanitizeKeyword(raw: string): string {
  return raw
    .replace(/[,|:"'()!\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

/** Title + abstract search for a keyword; multi-word keywords become an exact phrase. */
export function keywordSearchFilter(keyword: string): string {
  const k = sanitizeKeyword(keyword);
  return k.includes(' ') ? `title_and_abstract.search:"${k}"` : `title_and_abstract.search:${k}`;
}

export function keywordFilter(
  institutionId: string,
  keyword: string,
  extra: string[] = [],
): string {
  return [
    `authorships.institutions.lineage:${institutionId}`,
    keywordSearchFilter(keyword),
    ...extra,
  ].join(',');
}

const WORK_FIELDS = [
  'id',
  'doi',
  'display_name',
  'publication_year',
  'cited_by_count',
  'type',
  'open_access',
  'primary_location',
  'authorships',
].join(',');

const AUTHOR_FIELDS = [
  'id',
  'display_name',
  'orcid',
  'works_count',
  'cited_by_count',
  'summary_stats',
  'last_known_institutions',
  'affiliations',
  'topics',
].join(',');

const MAX_AUTHORS_PER_WORK = 25;

function unitRef(i: { id: string; display_name: string; lineage?: string[] }): UnitRef {
  return {
    id: shortId(i.id),
    name: i.display_name,
    lineage: (i.lineage ?? [i.id]).map(shortId),
  };
}

export function normalizeWork(w: OAWork, institutionId: string, keyword?: string): Work {
  const authorships = w.authorships ?? [];
  const authors = authorships.slice(0, MAX_AUTHORS_PER_WORK).map((a) => ({
    id: a.author?.id ? shortId(a.author.id) : null,
    name: a.author?.display_name ?? 'Unknown author',
    atInstitution: (a.institutions ?? []).some(
      (inst) =>
        shortId(inst.id) === institutionId ||
        (inst.lineage ?? []).some((l) => shortId(l) === institutionId),
    ),
  }));
  return {
    id: shortId(w.id),
    doi: w.doi ?? null,
    title: (w.display_name ?? '').trim() || 'Untitled work',
    year: w.publication_year ?? null,
    citedBy: w.cited_by_count ?? 0,
    type: w.type ?? null,
    isOa: Boolean(w.open_access?.is_oa),
    oaUrl: w.open_access?.oa_url ?? null,
    venue: w.primary_location?.source?.display_name ?? null,
    landingUrl: w.primary_location?.landing_page_url ?? null,
    authors,
    authorCount: authorships.length,
    keywords: keyword ? [keyword] : [],
  };
}

export function normalizeAuthor(a: OAAuthor): Author {
  return {
    id: shortId(a.id),
    name: a.display_name,
    orcid: a.orcid ?? null,
    worksCount: a.works_count ?? 0,
    citedBy: a.cited_by_count ?? 0,
    hIndex: a.summary_stats?.h_index ?? null,
    lastKnown: (a.last_known_institutions ?? []).map(unitRef),
    affiliations: (a.affiliations ?? []).map((af) => ({
      ...unitRef(af.institution),
      years: af.years ?? [],
    })),
    topics: (a.topics ?? []).slice(0, 5).map((t) => ({
      name: t.display_name,
      count: t.count,
      field: t.field?.display_name ?? null,
    })),
  };
}

function normalizeGroups(res: OAGroupResponse): GroupCount[] {
  return (res.group_by ?? [])
    .filter((g) => g.key && g.key !== 'unknown')
    .map((g) => ({ id: shortId(g.key), name: g.key_display_name, count: g.count }));
}

export interface ClientDeps {
  config?: Partial<AtlasConfig>;
  cache?: TtlCache;
  fetchImpl?: typeof fetch;
  sleep?: FetchJsonOptions['sleep'];
  random?: () => number;
  onRateLimitInfo?: (info: RateLimitSnapshot) => void;
}

export interface WorksPage {
  works: Work[];
  total: number;
  nextCursor: string | null;
}

export class OpenAlexClient {
  readonly config: AtlasConfig;
  private cache: TtlCache;
  private deps: ClientDeps;
  /** Shared limiter: every network call from this client respects `config.concurrency`. */
  private limit: Limiter;
  /** Number of network requests actually sent (cache misses). Handy for tests and the UI. */
  requestCount = 0;

  constructor(deps: ClientDeps = {}) {
    this.deps = deps;
    this.config = { ...defaultConfig, ...deps.config };
    this.cache = deps.cache ?? new TtlCache(new MemoryStore(), this.config.cacheTtlMs);
    this.limit = createLimiter(this.config.concurrency);
  }

  setCredentials(mailto: string, apiKey: string) {
    this.config.mailto = mailto.trim();
    this.config.apiKey = apiKey.trim();
  }

  /** Builds a request URL. Credentials are appended last so they can be stripped for cache keys. */
  buildUrl(path: string, params: Record<string, string | number | undefined>): string {
    const url = new URL(path, this.config.apiBase);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
    }
    if (this.config.mailto) url.searchParams.set('mailto', this.config.mailto);
    if (this.config.apiKey) url.searchParams.set('api_key', this.config.apiKey);
    return url.toString();
  }

  static cacheKey(url: string): string {
    const u = new URL(url);
    u.searchParams.delete('mailto');
    u.searchParams.delete('api_key');
    return u.toString();
  }

  async get<T>(
    path: string,
    params: Record<string, string | number | undefined>,
    signal?: AbortSignal,
    useCache = true,
  ): Promise<T> {
    const url = this.buildUrl(path, params);
    const key = OpenAlexClient.cacheKey(url);
    if (useCache) {
      const hit = await this.cache.get<T>(key);
      if (hit !== undefined) return hit;
    }
    const data = await this.limit(() => {
      if (signal?.aborted) {
        return Promise.reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
      }
      this.requestCount++;
      return fetchJson<T>(url, {
        signal,
        retries: this.config.retries,
        baseDelayMs: this.config.retryBaseDelayMs,
        maxDelayMs: this.config.retryMaxDelayMs,
        fetchImpl: this.deps.fetchImpl,
        sleep: this.deps.sleep,
        random: this.deps.random,
        onRateLimitInfo: this.deps.onRateLimitInfo,
      });
    });
    if (useCache) await this.cache.set(key, data);
    return data;
  }

  /** Free, fast typeahead endpoint. */
  async autocompleteInstitutions(query: string, signal?: AbortSignal): Promise<InstitutionHit[]> {
    const q = query.trim();
    if (q.length < 2) return [];
    const res = await this.get<OAList<OAAutocompleteHit>>(
      '/autocomplete/institutions',
      { q },
      signal,
    );
    return res.results.map((r) => ({
      id: shortId(r.id),
      name: r.display_name,
      hint: r.hint ?? '',
      worksCount: r.works_count ?? 0,
    }));
  }

  async getInstitution(id: string, signal?: AbortSignal): Promise<Institution> {
    const r = await this.get<OAInstitution>(`/institutions/${encodeURIComponent(id)}`, {}, signal);
    return {
      id: shortId(r.id),
      name: r.display_name,
      countryCode: r.country_code ?? null,
      type: r.type ?? null,
      ror: r.ror ?? null,
      homepage: r.homepage_url ?? null,
      worksCount: r.works_count ?? 0,
      city: r.geo?.city ?? null,
    };
  }

  async groupWorks(
    filter: string,
    groupBy: string,
    signal?: AbortSignal,
    perPage?: number,
  ): Promise<{ total: number; groups: GroupCount[] }> {
    const res = await this.get<OAGroupResponse>(
      '/works',
      { filter, group_by: groupBy, per_page: perPage },
      signal,
    );
    return { total: res.meta.count, groups: normalizeGroups(res) };
  }

  /** One page of works using cursor pagination (`cursor=*` starts a new walk). */
  async worksPage(
    filter: string,
    institutionId: string,
    keyword: string | undefined,
    cursor: string = '*',
    signal?: AbortSignal,
  ): Promise<WorksPage> {
    const res = await this.get<OAList<OAWork>>(
      '/works',
      {
        filter,
        sort: 'cited_by_count:desc',
        per_page: this.config.worksPerPage,
        cursor,
        select: WORK_FIELDS,
      },
      signal,
    );
    return {
      works: res.results.map((w) => normalizeWork(w, institutionId, keyword)),
      total: res.meta.count,
      nextCursor: res.meta.next_cursor ?? null,
    };
  }

  /** Walks a cursor-paginated result set, yielding page by page, up to `maxPages`. */
  async *paginateWorks(
    filter: string,
    institutionId: string,
    keyword: string | undefined,
    opts: { maxPages: number; signal?: AbortSignal; startCursor?: string },
  ): AsyncGenerator<WorksPage> {
    let cursor: string | null = opts.startCursor ?? '*';
    for (let page = 0; page < opts.maxPages && cursor; page++) {
      const result: WorksPage = await this.worksPage(
        filter,
        institutionId,
        keyword,
        cursor,
        opts.signal,
      );
      yield result;
      if (result.works.length === 0) break;
      cursor = result.nextCursor;
    }
  }

  /** Batch author lookup (a plain filter, so it is the cheapest kind of OpenAlex request). */
  async authorsByIds(ids: string[], signal?: AbortSignal, batchSize = 50): Promise<Author[]> {
    const unique = [...new Set(ids.filter(Boolean))];
    const batches: string[][] = [];
    for (let i = 0; i < unique.length; i += batchSize) batches.push(unique.slice(i, i + batchSize));
    const pages = await mapLimit(batches, batches.length || 1, (batch) =>
      this.get<OAList<OAAuthor>>(
        '/authors',
        {
          filter: `ids.openalex:${batch.join('|')}`,
          per_page: batch.length,
          select: AUTHOR_FIELDS,
        },
        signal,
      ),
    );
    return pages.flatMap((p) => p.results.map(normalizeAuthor));
  }
}
