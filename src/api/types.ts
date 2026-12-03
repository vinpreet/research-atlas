/* Raw OpenAlex response shapes (only the fields this app reads). */

export interface OAMeta {
  count: number;
  per_page?: number;
  next_cursor?: string | null;
  groups_count?: number | null;
}

export interface OAList<T> {
  meta: OAMeta;
  results: T[];
}

export interface OAGroup {
  key: string;
  key_display_name: string;
  count: number;
}

export interface OAGroupResponse {
  meta: OAMeta;
  group_by: OAGroup[];
}

export interface OADehydratedInstitution {
  id: string;
  display_name: string;
  ror?: string | null;
  country_code?: string | null;
  type?: string | null;
  lineage?: string[];
}

export interface OAAutocompleteHit {
  id: string;
  display_name: string;
  hint?: string | null;
  works_count?: number;
  cited_by_count?: number;
  external_id?: string | null;
}

export interface OAInstitution {
  id: string;
  display_name: string;
  country_code?: string | null;
  type?: string | null;
  ror?: string | null;
  homepage_url?: string | null;
  works_count?: number;
  cited_by_count?: number;
  geo?: { city?: string | null; country?: string | null } | null;
}

export interface OAAuthorship {
  author_position?: string;
  author: { id: string | null; display_name: string; orcid?: string | null };
  institutions: OADehydratedInstitution[];
}

export interface OAWork {
  id: string;
  doi: string | null;
  display_name: string | null;
  publication_year: number | null;
  cited_by_count: number;
  type?: string | null;
  open_access?: { is_oa: boolean; oa_status?: string | null; oa_url?: string | null } | null;
  primary_location?: {
    source?: { display_name?: string | null } | null;
    landing_page_url?: string | null;
  } | null;
  authorships: OAAuthorship[];
}

export interface OATopic {
  id: string;
  display_name: string;
  count: number;
  field?: { display_name: string } | null;
  subfield?: { display_name: string } | null;
}

export interface OAAuthor {
  id: string;
  display_name: string;
  orcid: string | null;
  works_count: number;
  cited_by_count: number;
  summary_stats?: { h_index?: number | null } | null;
  last_known_institutions?: OADehydratedInstitution[] | null;
  affiliations?: Array<{ institution: OADehydratedInstitution; years: number[] }> | null;
  topics?: OATopic[] | null;
}

/* App-level, normalised shapes. IDs are short form (e.g. "I63966007", "A5066830185"). */

export interface InstitutionHit {
  id: string;
  name: string;
  hint: string;
  worksCount: number;
}

export interface Institution {
  id: string;
  name: string;
  countryCode: string | null;
  type: string | null;
  ror: string | null;
  homepage: string | null;
  worksCount: number;
  city: string | null;
}

export interface GroupCount {
  id: string;
  name: string;
  count: number;
}

export interface WorkAuthor {
  id: string | null;
  name: string;
  atInstitution: boolean;
}

export interface Work {
  id: string;
  doi: string | null;
  title: string;
  year: number | null;
  citedBy: number;
  type: string | null;
  isOa: boolean;
  oaUrl: string | null;
  venue: string | null;
  landingUrl: string | null;
  authors: WorkAuthor[];
  /** Total authors before truncation (large collaborations can list thousands). */
  authorCount: number;
  /** Keywords (from the current search) this work matched. */
  keywords: string[];
}

export interface UnitRef {
  id: string;
  name: string;
  lineage: string[];
}

export interface Author {
  id: string;
  name: string;
  orcid: string | null;
  worksCount: number;
  citedBy: number;
  hIndex: number | null;
  lastKnown: UnitRef[];
  affiliations: Array<UnitRef & { years: number[] }>;
  topics: Array<{ name: string; count: number; field: string | null }>;
}

export interface KeywordResult {
  keyword: string;
  total: number;
  authorGroups: GroupCount[];
  yearGroups: GroupCount[];
  works: Work[];
  nextCursor: string | null;
}
