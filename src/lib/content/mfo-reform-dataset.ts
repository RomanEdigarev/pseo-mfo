import { LEGAL_EVIDENCE_REGISTRY, type EvidenceFact } from '@/lib/content/evidence';
import { getCbrComplaintsDataset } from '@/lib/mfo/cbr-complaints';

export const REFORM_RESEARCH_ATTRIBUTION = 'https://opora-dolg.ru/issledovaniya/reforma-mfo-2026-2027';

export interface ReformDataset {
  attribution: string;
  generatedFrom: string;
  facts: readonly EvidenceFact[];
  cbrComplaints: ReturnType<typeof getCbrComplaintsDataset>;
}

export function buildMfoReformDataset(): ReformDataset {
  return {
    attribution: REFORM_RESEARCH_ATTRIBUTION,
    generatedFrom: 'src/lib/content/evidence.ts & src/lib/mfo/cbr-complaints.ts',
    facts: LEGAL_EVIDENCE_REGISTRY,
    cbrComplaints: getCbrComplaintsDataset(),
  };
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function toReformDatasetCsv(dataset: ReformDataset): string {
  const header = [
    'recordType',
    'idOrInn',
    'value',
    'unit',
    'lawReference',
    'validFrom',
    'validTo',
    'sourceType',
    'sourceUrl',
    'retrievedAt',
    'summary',
    'attribution',
  ];

  const rows: string[][] = [header];

  for (const f of dataset.facts) {
    rows.push([
      'legal_fact',
      f.id,
      String(f.value),
      f.unit,
      f.lawReference ?? '',
      f.validFrom,
      f.validTo ?? '',
      f.sourceType,
      f.sourceUrl,
      f.retrievedAt,
      f.summary,
      dataset.attribution,
    ]);
  }

  for (const c of dataset.cbrComplaints) {
    rows.push([
      'cbr_complaint',
      c.inn,
      c.complaintsPer100k === null ? 'not_in_table' : String(c.complaintsPer100k),
      'complaints_per_100k',
      `Отчёт ЦБ РФ за ${c.reportYear} год`,
      `${c.reportYear}-01-01`,
      `${c.reportYear}-12-31`,
      'CBR_COMPLAINTS',
      c.sourceUrl,
      c.retrievedAt,
      `Тон показателя: ${c.tone}`,
      dataset.attribution,
    ]);
  }

  return `\uFEFF${rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n')}\r\n`;
}
