const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const full = new Intl.NumberFormat('en');

export const fmtCompact = (n: number): string => compact.format(n);
export const fmtNumber = (n: number): string => full.format(n);

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${fmtNumber(n)} ${n === 1 ? one : many}`;
}

export function doiHref(doi: string | null): string | null {
  if (!doi) return null;
  return doi.startsWith('http') ? doi : `https://doi.org/${doi}`;
}

export function openAlexHref(id: string): string {
  return `https://openalex.org/${id}`;
}

export function orcidHref(orcid: string | null): string | null {
  if (!orcid) return null;
  return orcid.startsWith('http') ? orcid : `https://orcid.org/${orcid}`;
}
