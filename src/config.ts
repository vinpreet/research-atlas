/**
 * Runtime configuration.
 *
 * OpenAlex needs no key. Two optional knobs exist:
 *  - `mailto`: identifies the client in requests (good API citizenship). Empty by default.
 *  - `apiKey`: a personal OpenAlex key gives the viewer their own daily budget instead of
 *    sharing the anonymous per-IP budget. Never baked into the build by default.
 *
 * Both can be set at build time (VITE_OPENALEX_MAILTO / VITE_OPENALEX_API_KEY) or by the
 * viewer at runtime in the "API settings" dialog (stored only in their browser).
 */
export interface AtlasConfig {
  apiBase: string;
  mailto: string;
  apiKey: string;
  /** Cache lifetime for API responses. */
  cacheTtlMs: number;
  /** Max parallel requests to OpenAlex. */
  concurrency: number;
  /** Results per page for works lists (OpenAlex max is 200; 100 keeps payloads small). */
  worksPerPage: number;
  /** How many top author groups to request per keyword. */
  authorGroupsPerKeyword: number;
  /** Retry policy for 429 / 5xx / network errors. */
  retries: number;
  retryBaseDelayMs: number;
  retryMaxDelayMs: number;
}

const env = import.meta.env ?? {};

export const defaultConfig: AtlasConfig = {
  apiBase: 'https://api.openalex.org',
  mailto: (env.VITE_OPENALEX_MAILTO as string | undefined) ?? '',
  apiKey: (env.VITE_OPENALEX_API_KEY as string | undefined) ?? '',
  cacheTtlMs: 24 * 60 * 60 * 1000,
  concurrency: 4,
  worksPerPage: 100,
  authorGroupsPerKeyword: 200,
  retries: 4,
  retryBaseDelayMs: 600,
  retryMaxDelayMs: 10_000,
};

export const MAX_KEYWORDS = 6;
