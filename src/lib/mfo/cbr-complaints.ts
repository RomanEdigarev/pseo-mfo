export const complaintsReport = {
  year: 2025,
  url: 'https://www.cbr.ru/microfinance/rankings_mfo/',
};

// ИНН действующих кредиторов сверены с обеими таблицами отчёта 10.12.2026.
// null означает отсутствие ИНН в опубликованных таблицах за этот период.
const reviewedLenders: Readonly<Record<string, number | null>> = {
  '1215150103': null,
  '3812169006': null,
  '5260411315': null,
  '5262390614': 1.51761,
  '5262392883': null,
  '5408292849': 0.13963,
  '6318076517': null,
  '7325081622': 0.58233,
  '7704493556': 1.53018,
  '7715825027': 0.62219,
  '7717741446': null,
  '7723527345': null,
  '7733466363': null,
  '7810444350': null,
  '7838130191': null,
  '9701316383': null,
  '9714046582': null,
  '9714073258': 0.48916,
  '9731118371': null,
};

export function getCbrComplaintIndicator(inn: string) {
  const value = reviewedLenders[inn];
  if (value === undefined) return null;
  if (value === null) return { value, tone: 'green' as const };
  return { value, tone: value < 1 ? 'green' as const : value <= 5 ? 'amber' as const : 'red' as const };
}

export function getCbrComplaintsDataset() {
  return Object.entries(reviewedLenders)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([inn, value]) => ({
      inn,
      complaintsPer100k: value,
      tone: value === null ? ('green' as const) : value < 1 ? ('green' as const) : value <= 5 ? ('amber' as const) : ('red' as const),
      reportYear: complaintsReport.year,
      sourceUrl: complaintsReport.url,
      retrievedAt: '2026-12-10T00:00:00.000Z',
    }));
}
