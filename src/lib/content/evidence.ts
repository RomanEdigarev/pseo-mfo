import { createHash } from 'node:crypto';
import { z } from 'zod';

export const EVIDENCE_SOURCE_TYPES = [
  'CBR_REGISTRY',
  'CBR_COMPLAINTS',
  'LENDER_TERMS',
  'LAW_PRIMARY_SOURCE',
  'PARTNER_FEED',
] as const;

export const EvidenceSourceTypeSchema = z.enum(EVIDENCE_SOURCE_TYPES);
export type EvidenceSourceType = z.infer<typeof EvidenceSourceTypeSchema>;

export const EvidenceFactSchema = z.object({
  id: z.string().min(1),
  value: z.union([z.number(), z.string(), z.boolean()]),
  unit: z.string().min(1),
  sourceType: EvidenceSourceTypeSchema,
  sourceUrl: z.string().url(),
  retrievedAt: z.string().datetime(),
  validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  validTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  ttlDays: z.number().int().positive(),
  checksum: z.string().regex(/^[a-f0-9]{64}$/),
  lawReference: z.string().optional(),
  summary: z.string().min(1),
});

export type EvidenceFact = z.infer<typeof EvidenceFactSchema>;

type EvidenceFactSeed = Omit<EvidenceFact, 'checksum'>;

export function computeEvidenceChecksum(fact: EvidenceFactSeed): string {
  const payload = JSON.stringify({
    id: fact.id,
    value: fact.value,
    unit: fact.unit,
    sourceType: fact.sourceType,
    sourceUrl: fact.sourceUrl,
    validFrom: fact.validFrom,
    validTo: fact.validTo ?? null,
  });
  return createHash('sha256').update(payload).digest('hex');
}

function buildFact(seed: EvidenceFactSeed): EvidenceFact {
  return EvidenceFactSchema.parse({
    ...seed,
    checksum: computeEvidenceChecksum(seed),
  });
}

const DEFAULT_RETRIEVED_AT = '2026-12-09T00:00:00.000Z';

export const LEGAL_EVIDENCE_REGISTRY: readonly EvidenceFact[] = [
  buildFact({
    id: 'law_545fz_cap_100',
    value: 100,
    unit: 'percent',
    sourceType: 'LAW_PRIMARY_SOURCE',
    sourceUrl: 'http://publication.pravo.gov.ru/',
    retrievedAt: DEFAULT_RETRIEVED_AT,
    validFrom: '2026-04-01',
    ttlDays: 90,
    lawReference: '545-ФЗ от 29.12.2025, ч. 24 ст. 5 353-ФЗ',
    summary: 'Предел начислений по новым обычным займам до года с 01.04.2026 составляет 100% от суммы займа.',
  }),
  buildFact({
    id: 'law_545fz_max_2_loans_200',
    value: 2,
    unit: 'loans',
    sourceType: 'LAW_PRIMARY_SOURCE',
    sourceUrl: 'http://publication.pravo.gov.ru/',
    retrievedAt: DEFAULT_RETRIEVED_AT,
    validFrom: '2026-10-01',
    validTo: '2027-03-31',
    ttlDays: 90,
    lawReference: '545-ФЗ от 29.12.2025',
    summary: 'С 01.10.2026 по 31.03.2027 допускается не более 2 действующих займов с ПСК свыше 200% годовых.',
  }),
  buildFact({
    id: 'law_545fz_max_1_loan_100',
    value: 1,
    unit: 'loan',
    sourceType: 'LAW_PRIMARY_SOURCE',
    sourceUrl: 'http://publication.pravo.gov.ru/',
    retrievedAt: DEFAULT_RETRIEVED_AT,
    validFrom: '2027-04-01',
    ttlDays: 90,
    lawReference: '545-ФЗ от 29.12.2025',
    summary: 'С 01.04.2027 допускается не более 1 действующего займа с ПСК свыше 100% годовых.',
  }),
  buildFact({
    id: 'law_545fz_cooling_days',
    value: 3,
    unit: 'days',
    sourceType: 'LAW_PRIMARY_SOURCE',
    sourceUrl: 'http://publication.pravo.gov.ru/',
    retrievedAt: DEFAULT_RETRIEVED_AT,
    validFrom: '2027-04-01',
    ttlDays: 90,
    lawReference: '545-ФЗ от 29.12.2025',
    summary: 'С 01.04.2027 действует трёхдневный период охлаждения: оформление нового займа с ПСК >100% возможно не ранее 4-го календарного дня после полного погашения предыдущего.',
  }),
  buildFact({
    id: 'law_41fz_ebs_mfc',
    value: '2026-03-01',
    unit: 'date',
    sourceType: 'LAW_PRIMARY_SOURCE',
    sourceUrl: 'http://publication.pravo.gov.ru/',
    retrievedAt: DEFAULT_RETRIEVED_AT,
    validFrom: '2026-03-01',
    ttlDays: 90,
    lawReference: '41-ФЗ от 01.04.2025',
    summary: 'Обязательная идентификация через ЕБС для дистанционных займов МФК с 01.03.2026.',
  }),
  buildFact({
    id: 'law_41fz_ebs_mcc',
    value: '2027-03-01',
    unit: 'date',
    sourceType: 'LAW_PRIMARY_SOURCE',
    sourceUrl: 'http://publication.pravo.gov.ru/',
    retrievedAt: DEFAULT_RETRIEVED_AT,
    validFrom: '2027-03-01',
    ttlDays: 90,
    lawReference: '41-ФЗ от 01.04.2025',
    summary: 'Обязательная идентификация через ЕБС для дистанционных займов МКК с 01.03.2027.',
  }),
  buildFact({
    id: 'law_9fz_pause_4h',
    value: 4,
    unit: 'hours',
    sourceType: 'LAW_PRIMARY_SOURCE',
    sourceUrl: 'https://www.cbr.ru/faq/information_security/cooling-off_period/',
    retrievedAt: DEFAULT_RETRIEVED_AT,
    validFrom: '2025-09-01',
    ttlDays: 90,
    lawReference: '9-ФЗ от 13.02.2025',
    summary: 'Период охлаждения при выдаче 4 часа для сумм от 50 000 до 200 000 ₽ включительно.',
  }),
  buildFact({
    id: 'law_9fz_pause_48h',
    value: 48,
    unit: 'hours',
    sourceType: 'LAW_PRIMARY_SOURCE',
    sourceUrl: 'https://www.cbr.ru/faq/information_security/cooling-off_period/',
    retrievedAt: DEFAULT_RETRIEVED_AT,
    validFrom: '2025-09-01',
    ttlDays: 90,
    lawReference: '9-ФЗ от 13.02.2025',
    summary: 'Период охлаждения при выдаче 48 часов для сумм свыше 200 000 ₽.',
  }),
  buildFact({
    id: 'law_161fz_fincert_fields',
    value: 6,
    unit: 'fields',
    sourceType: 'LAW_PRIMARY_SOURCE',
    sourceUrl: 'https://www.cbr.ru/protection_rights/rassmotrenie-obrascheniy-potrebiteley-finansovykh-uslug/',
    retrievedAt: DEFAULT_RETRIEVED_AT,
    validFrom: '2024-07-25',
    ttlDays: 90,
    lawReference: '161-ФЗ (база ФинЦЕРТ)',
    summary: 'Проверка по 6 идентификаторам: СБП, ИНН, паспорт, телефон, СНИЛС, банковский счёт.',
  }),
  buildFact({
    id: 'law_353fz_max_daily_rate',
    value: 0.8,
    unit: 'percent_per_day',
    sourceType: 'LAW_PRIMARY_SOURCE',
    sourceUrl: 'https://www.cbr.ru/microfinance/',
    retrievedAt: DEFAULT_RETRIEVED_AT,
    validFrom: '2023-07-01',
    ttlDays: 90,
    lawReference: 'ст. 5 353-ФЗ (613-ФЗ)',
    summary: 'Предельная ежедневная процентная ставка по потребительскому займу — 0,8% в день.',
  }),
  buildFact({
    id: 'law_353fz_addon_cooling_days',
    value: 30,
    unit: 'days',
    sourceType: 'LAW_PRIMARY_SOURCE',
    sourceUrl: 'https://www.cbr.ru/microfinance/',
    retrievedAt: DEFAULT_RETRIEVED_AT,
    validFrom: '2024-01-21',
    ttlDays: 90,
    lawReference: 'ст. 7 353-ФЗ',
    summary: 'Базовый срок отказа от дополнительных услуг по новым договорам — 30 календарных дней со дня согласия.',
  }),
];

export function verifyEvidenceChecksum(fact: EvidenceFact): boolean {
  return computeEvidenceChecksum(fact) === fact.checksum;
}

export function isEvidenceExpired(fact: Pick<EvidenceFact, 'retrievedAt' | 'ttlDays'>, now: Date = new Date()): boolean {
  const retrievedMs = new Date(fact.retrievedAt).getTime();
  if (Number.isNaN(retrievedMs)) return true;
  return retrievedMs + fact.ttlDays * 86_400_000 < now.getTime();
}

export function formatEvidenceVerifiedDate(retrievedAt: string | null | undefined): string {
  if (!retrievedAt) return 'Дата сверки не указана';
  const parsed = new Date(retrievedAt);
  if (Number.isNaN(parsed.getTime())) return 'Дата сверки не указана';
  const dd = String(parsed.getUTCDate()).padStart(2, '0');
  const mm = String(parsed.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = parsed.getUTCFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

export function serializeEvidenceContext(facts: readonly EvidenceFact[] = LEGAL_EVIDENCE_REGISTRY): string {
  return JSON.stringify(
    facts.map((f) => ({
      id: f.id,
      value: f.value,
      unit: f.unit,
      lawReference: f.lawReference ?? null,
      validFrom: f.validFrom,
      validTo: f.validTo ?? null,
      retrievedAt: f.retrievedAt,
      summary: f.summary,
    })),
  );
}
