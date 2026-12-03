import { describe, expect, it } from 'vitest';
import type { HeatRow } from '../src/lib/aggregate';
import { csvFilename, escapeCell, heatmapCsv, toCsv, trendsCsv, worksCsv } from '../src/lib/csv';
import { makeAuthor, makeWork } from './helpers';

describe('escapeCell', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(escapeCell('a,b')).toBe('"a,b"');
    expect(escapeCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCell('line\nbreak')).toBe('"line\nbreak"');
  });
  it('neutralises spreadsheet formulas but leaves numbers alone', () => {
    expect(escapeCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(escapeCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(escapeCell(-5)).toBe('-5');
  });
  it('renders empty values, booleans and non-finite numbers safely', () => {
    expect([null, undefined, true, false, NaN].map(escapeCell)).toEqual([
      '',
      '',
      'true',
      'false',
      '',
    ]);
  });
});

describe('CSV builders', () => {
  it('toCsv uses CRLF line endings with a trailing newline', () => {
    expect(toCsv(['a', 'b'], [[1, 'x']])).toBe('a,b\r\n1,x\r\n');
  });

  it('heatmapCsv writes one column per keyword and blanks for below-cut-off cells', () => {
    const row: HeatRow = {
      id: 'A1',
      name: 'Ada, PhD',
      counts: [3, null],
      total: 3,
      author: makeAuthor({ id: 'A1', orcid: 'https://orcid.org/0000', hIndex: 7 }),
      status: 'current',
      units: [{ id: 'I9', name: 'Lab' }],
    };
    const lines = heatmapCsv([row], ['robotics', 'soft materials']).trim().split('\r\n');
    expect(lines[0]).toBe(
      'researcher,openalex_id,orcid,affiliation_status,sub_units,h_index,works: robotics,works: soft materials,total_matched_works',
    );
    expect(lines[1]).toBe('"Ada, PhD",A1,https://orcid.org/0000,current,Lab,7,3,,3');
  });

  it('worksCsv marks truncated author lists', () => {
    const w = makeWork({
      id: 'W1',
      title: 'T',
      authors: [{ id: 'A1', name: 'Ada', atInstitution: true }],
      authorCount: 40,
      keywords: ['a', 'b'],
    });
    expect(worksCsv([w]).split('\r\n')[1]).toBe('T,2020,,,W1,0,false,a; b,Ada; et al.');
  });

  it('trendsCsv pivots years into rows', () => {
    const csv = trendsCsv({
      years: [2020, 2021],
      series: [{ keyword: 'a', values: [1, 2], total: 3 }],
      max: 2,
    });
    expect(csv).toBe('year,a\r\n2020,1\r\n2021,2\r\n');
  });

  it('csvFilename slugs the context and stamps the date', () => {
    expect(
      csvFilename(['Université de Montréal', 'AI'], 'heatmap', new Date('2026-03-04T10:00:00Z')),
    ).toBe('research-atlas_universit-de-montr-al-ai_heatmap_2026-03-04.csv');
  });
});
