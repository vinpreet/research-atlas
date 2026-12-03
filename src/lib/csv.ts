import type { Work } from '../api/types';
import type { HeatRow, TrendSeries } from './aggregate';

export type Cell = string | number | boolean | null | undefined;

/**
 * RFC 4180 field escaping, plus protection against CSV formula injection: text starting with
 * = + - @ (or tab / CR) is prefixed with an apostrophe so spreadsheets treat it as text.
 * Plain numbers are left untouched.
 */
export function escapeCell(value: Cell): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  let s = value;
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(headers: string[], rows: Cell[][]): string {
  return [headers, ...rows].map((r) => r.map(escapeCell).join(',')).join('\r\n') + '\r\n';
}

export function heatmapCsv(rows: HeatRow[], keywords: string[]): string {
  return toCsv(
    [
      'researcher',
      'openalex_id',
      'orcid',
      'affiliation_status',
      'sub_units',
      'h_index',
      ...keywords.map((k) => `works: ${k}`),
      'total_matched_works',
    ],
    rows.map((r) => [
      r.name,
      r.id,
      r.author?.orcid ?? '',
      r.status,
      r.units.map((u) => u.name).join('; '),
      r.author?.hIndex ?? '',
      ...r.counts.map((c) => c ?? ''),
      r.total,
    ]),
  );
}

export function worksCsv(works: Work[]): string {
  return toCsv(
    [
      'title',
      'year',
      'venue',
      'doi',
      'openalex_id',
      'cited_by',
      'open_access',
      'matched_keywords',
      'authors',
    ],
    works.map((w) => [
      w.title,
      w.year,
      w.venue,
      w.doi,
      w.id,
      w.citedBy,
      w.isOa,
      w.keywords.join('; '),
      w.authors.map((a) => a.name).join('; ') +
        (w.authorCount > w.authors.length ? '; et al.' : ''),
    ]),
  );
}

export function trendsCsv(t: TrendSeries): string {
  return toCsv(
    ['year', ...t.series.map((s) => s.keyword)],
    t.years.map((y, i) => [y, ...t.series.map((s) => s.values[i] ?? 0)]),
  );
}

export function csvFilename(parts: string[], kind: string, date = new Date()): string {
  const slug = parts
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `research-atlas_${slug || 'export'}_${kind}_${date.toISOString().slice(0, 10)}.csv`;
}

/** Triggers a browser download. Adds a UTF-8 BOM so Excel renders accents correctly. */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
