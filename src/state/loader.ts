import { keywordFilter, type OpenAlexClient, type WorksPage } from '../api/openalex';
import type { Author, KeywordResult } from '../api/types';
import { buildCandidates, selectBalanced, type Candidate } from '../lib/aggregate';

/** How many top candidates (across keywords) get a profile lookup to verify affiliation. */
export const CANDIDATE_LOOKUP_LIMIT = 150;

export interface AtlasData {
  institutionId: string;
  results: KeywordResult[];
  candidates: Candidate[];
  authors: Map<string, Author>;
}

export type Progress = { done: number; total: number; label: string };

/**
 * Per keyword we issue three requests (all scoped to the institution's lineage):
 *  1. group_by author  -> who publishes most on this keyword (heatmap cells)
 *  2. group_by year    -> exact yearly counts (trend lines)
 *  3. first works page -> the most-cited matching works (publication list)
 * Then one cheap batched /authors lookup verifies affiliation and supplies sub-units/topics.
 */
export async function loadKeyword(
  client: OpenAlexClient,
  institutionId: string,
  keyword: string,
  signal?: AbortSignal,
): Promise<KeywordResult> {
  const filter = keywordFilter(institutionId, keyword);
  const [authors, years, page] = await Promise.all([
    client.groupWorks(
      filter,
      'authorships.author.id',
      signal,
      client.config.authorGroupsPerKeyword,
    ),
    client.groupWorks(filter, 'publication_year', signal),
    client.worksPage(filter, institutionId, keyword, '*', signal),
  ]);
  return {
    keyword,
    total: page.total,
    authorGroups: authors.groups,
    yearGroups: years.groups,
    works: page.works,
    nextCursor: page.nextCursor,
  };
}

export async function loadAtlas(
  client: OpenAlexClient,
  institutionId: string,
  keywords: string[],
  signal?: AbortSignal,
  onProgress?: (p: Progress) => void,
): Promise<AtlasData> {
  const total = keywords.length + 1;
  let done = 0;
  onProgress?.({ done, total, label: 'Searching works' });
  const results = await Promise.all(
    keywords.map(async (k) => {
      const r = await loadKeyword(client, institutionId, k, signal);
      onProgress?.({ done: ++done, total, label: `Loaded “${k}”` });
      return r;
    }),
  );
  const limit = client.config.authorGroupsPerKeyword;
  const candidates = buildCandidates(
    results.map((r) => r.authorGroups),
    results.map((r) => r.authorGroups.length < limit),
  );
  onProgress?.({ done, total, label: 'Verifying researcher affiliations' });
  const lookup = selectBalanced(candidates, CANDIDATE_LOOKUP_LIMIT).map((c) => c.id);
  const authorList = await client.authorsByIds(lookup, signal);
  onProgress?.({ done: total, total, label: 'Done' });
  return {
    institutionId,
    results,
    candidates,
    authors: new Map(authorList.map((a) => [a.id, a])),
  };
}

/** Next page of works for every keyword that still has a cursor. */
export async function loadMoreWorks(
  client: OpenAlexClient,
  institutionId: string,
  results: KeywordResult[],
  signal?: AbortSignal,
): Promise<KeywordResult[]> {
  return Promise.all(
    results.map(async (r) => {
      if (!r.nextCursor) return r;
      const page: WorksPage = await client.worksPage(
        keywordFilter(institutionId, r.keyword),
        institutionId,
        r.keyword,
        r.nextCursor,
        signal,
      );
      return { ...r, works: [...r.works, ...page.works], nextCursor: page.nextCursor };
    }),
  );
}

/** Drill-down for a heatmap cell: this researcher's works on this keyword (first page). */
export async function loadAuthorWorks(
  client: OpenAlexClient,
  institutionId: string,
  keyword: string,
  authorId: string,
  signal?: AbortSignal,
): Promise<WorksPage> {
  return client.worksPage(
    keywordFilter(institutionId, keyword, [`authorships.author.id:${authorId}`]),
    institutionId,
    keyword,
    '*',
    signal,
  );
}
