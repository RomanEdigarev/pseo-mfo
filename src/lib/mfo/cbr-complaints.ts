export const complaintsReport = {
  year: 2025,
  url: 'https://www.cbr.ru/microfinance/rankings_mfo/',
};

// ИНН действующих кредиторов сверены с обеими таблицами отчёта 07.12.2026.
// null означает отсутствие ИНН в опубликованных таблицах за этот период.
const reviewedLenders: Readonly<Record<string, number | null>> = {
  '1215150103': null,
  '3812169006': null,
  '5262390614': 1.51761,
  '5262392883': null,
  '6318076517': null,
  '7838130191': null,
  '9714073258': 0.48916,
};

export function getCbrComplaintIndicator(inn: string) {
  const value = reviewedLenders[inn];
  if (value === undefined) return null;
  if (value === null) return { value, tone: 'green' as const };
  return { value, tone: value < 1 ? 'green' as const : value <= 5 ? 'amber' as const : 'red' as const };
}
