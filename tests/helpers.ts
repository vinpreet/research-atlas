import { vi } from 'vitest';
import type { Author, Work } from '../src/api/types';

export function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

/** A fetch mock that routes by URL substring; unmatched URLs fail the test loudly. */
export function routedFetch(routes: Array<[(url: URL) => boolean, (url: URL) => Response]>) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    for (const [match, respond] of routes) if (match(url)) return respond(url);
    throw new Error(`Unexpected request: ${url}`);
  });
}

export const noSleep = vi.fn(async () => undefined);

export function makeAuthor(partial: Partial<Author> & { id: string }): Author {
  return {
    name: partial.id,
    orcid: null,
    worksCount: 10,
    citedBy: 100,
    hIndex: 5,
    lastKnown: [],
    affiliations: [],
    topics: [],
    ...partial,
  };
}

export function makeWork(partial: Partial<Work> & { id: string }): Work {
  return {
    doi: null,
    title: `Work ${partial.id}`,
    year: 2020,
    citedBy: 0,
    type: 'article',
    isOa: false,
    oaUrl: null,
    venue: null,
    landingUrl: null,
    authors: [],
    authorCount: 0,
    keywords: [],
    ...partial,
  };
}
