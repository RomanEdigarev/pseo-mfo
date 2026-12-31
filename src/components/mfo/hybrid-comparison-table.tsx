import Link from 'next/link';
import { CbrComplaintsBadge } from '@/components/mfo/cbr-complaints-badge';
import { normalizeInn } from '@/lib/cbr/normalize';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { formatMarketAgeLabel } from '@/lib/mfo/content';
import {
  getComplaintsSortWeight,
  type HybridReferenceMfoItem,
} from '@/lib/mfo/hybrid-catalog';
import { formatVerifiedDate, getOfferMatchFacts } from '@/lib/mfo/offer-match-facts';
import { sitePaths } from '@/lib/pseo/urls';

const intRub = new Intl.NumberFormat('ru-RU');

export interface HybridComparisonTableRow {
  key: string;
  kind: 'partner' | 'reference';
  name: string;
  legalEntity: string;
  dossierSlug: string | null;
  mfoTypeLabel: 'МФК' | 'МКК' | 'МФО';
  regNumber: string | null;
  tenureLabel: string | null;
  amountAndTermText: string;
  rateAndPskText: string;
  complaintsIndexValue: number | null;
  complaintsPeriodLabel: string;
  ebsLabel: string;
}

export function buildHybridComparisonRows(
  partnerOffers: readonly PublicMfoOffer[],
  referenceItems: readonly HybridReferenceMfoItem[],
  maxRows = 20,
): HybridComparisonTableRow[] {
  const rows: HybridComparisonTableRow[] = [];
  const seenInns = new Set<string>();
  const seenSlugs = new Set<string>();

  for (const offer of partnerOffers) {
    if (rows.length >= maxRows) break;
    const normInn = normalizeInn(offer.inn);
    if (normInn) seenInns.add(normInn);
    const dossierSlug = offer.cbrProfile?.dossierSlug ?? null;
    if (dossierSlug) seenSlugs.add(dossierSlug);

    const mfoTypeLabel =
      offer.cbrProfile?.mfoTypeLabel ??
      (/\bМФК\b/iu.test(offer.legalEntity) ? 'МФК' : 'МКК');
    const regNumber = offer.cbrProfile?.regNumber ?? offer.cbrRegistryNumber ?? null;
    const tenureLabel = offer.cbrProfile?.tenureLabel ?? null;
    const matchFacts = getOfferMatchFacts(offer);
    const complaintsIndexValue = matchFacts.cbrComplaintsBadge?.indexValue ?? null;
    const complaintsPeriodLabel = matchFacts.cbrComplaintsBadge?.periodLabel ?? '2025';
    const cleanPsk = offer.pskText.replace(/^(?:ПСК|полная стоимость кредита \(займа\))\s*[·:–-]?\s*/iu, '');
    const cleanRate = offer.isZeroPercentFirstLoan
      ? 'от 0%'
      : offer.rateText.replace(/^ставка\s+/iu, '');

    const ebsLabel =
      mfoTypeLabel === 'МФК' || offer.cbrProfile?.ebsPhase === 'mandatory_active'
        ? 'Обязательна (МФК)'
        : 'С 1 марта 2027 (МКК)';

    rows.push({
      key: `partner-${offer.id}`,
      kind: 'partner',
      name: offer.title,
      legalEntity: offer.legalEntity,
      dossierSlug,
      mfoTypeLabel,
      regNumber,
      tenureLabel,
      amountAndTermText: `до ${intRub.format(offer.maxAmountRub)} ₽ · до ${offer.maxTermDays} дн.`,
      rateAndPskText: `${cleanRate} · ПСК ${cleanPsk}`,
      complaintsIndexValue,
      complaintsPeriodLabel,
      ebsLabel,
    });
  }

  // Добираем до maxRows (15–20 строк) лучшими справочными МФО: приоритет unranked/green + wave === 1
  const prioritizedRefs = [...referenceItems].sort((a, b) => {
    const aClean = a.complaints.tier === 'unranked' || a.complaints.tier === 'green' ? 0 : 1;
    const bClean = b.complaints.tier === 'unranked' || b.complaints.tier === 'green' ? 0 : 1;
    if (aClean !== bClean) return aClean - bClean;
    if (a.wave !== b.wave) return a.wave - b.wave;
    const aWeight = getComplaintsSortWeight(a.complaints.indexValue);
    const bWeight = getComplaintsSortWeight(b.complaints.indexValue);
    if (aWeight !== bWeight) return aWeight - bWeight;
    return (b.marketAgeYears ?? -1) - (a.marketAgeYears ?? -1) || a.slug.localeCompare(b.slug);
  });

  for (const ref of prioritizedRefs) {
    if (rows.length >= maxRows) break;
    const normInn = normalizeInn(ref.inn);
    if (normInn && seenInns.has(normInn)) continue;
    if (seenSlugs.has(ref.slug)) continue;
    if (normInn) seenInns.add(normInn);
    seenSlugs.add(ref.slug);

    const mfoTypeLabel = ref.type === 'MFK' ? 'МФК' : 'МКК';
    rows.push({
      key: `ref-${ref.slug}`,
      kind: 'reference',
      name: ref.displayName,
      legalEntity: ref.legalName,
      dossierSlug: ref.slug,
      mfoTypeLabel,
      regNumber: ref.regNumber,
      tenureLabel: formatMarketAgeLabel(ref.marketAgeYears),
      amountAndTermText:
        ref.type === 'MFK'
          ? 'По правилам ЦБ (до 1 млн ₽ МФК)'
          : 'По правилам ЦБ (до 500 тыс. ₽ МКК)',
      rateAndPskText: 'Уточняется на сайте МФО (справочно)',
      complaintsIndexValue: ref.complaints.indexValue,
      complaintsPeriodLabel: ref.complaints.periodLabel,
      ebsLabel: ref.ebsRequiredNow ? 'Обязательна (МФК)' : 'С 1 марта 2027 (МКК)',
    });
  }

  return rows;
}

export function HybridComparisonTable({
  categoryShortTitle,
  partnerOffers,
  referenceItems,
  lastVerifiedAt,
  maxRows = 20,
}: {
  categoryShortTitle: string;
  partnerOffers: readonly PublicMfoOffer[];
  referenceItems: readonly HybridReferenceMfoItem[];
  lastVerifiedAt: string;
  maxRows?: number;
}) {
  const rows = buildHybridComparisonRows(partnerOffers, referenceItems, maxRows);
  if (rows.length === 0) return null;

  const formattedDate = formatVerifiedDate(lastVerifiedAt) ?? lastVerifiedAt;

  return (
    <section
      aria-labelledby="hybrid-comparison-table-heading"
      data-hybrid-comparison-section
      className="mt-8"
    >
      <h2
        id="hybrid-comparison-table-heading"
        className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl"
      >
        Сравнение условий и надёжности МФО в подборке «{categoryShortTitle}»
      </h2>

      <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
        <table
          data-hybrid-comparison-table
          className="w-full min-w-[780px] border-collapse text-left text-xs sm:text-sm"
        >
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
            <tr>
              <th scope="col" className="px-3.5 py-3 font-semibold">
                МФО
              </th>
              <th scope="col" className="px-3.5 py-3 font-semibold">
                Тип и реестр ЦБ
              </th>
              <th scope="col" className="px-3.5 py-3 font-semibold">
                Сумма и срок
              </th>
              <th scope="col" className="px-3.5 py-3 font-semibold">
                Ставка и ПСК
              </th>
              <th scope="col" className="px-3.5 py-3 font-semibold">
                Жалобы ЦБ РФ
              </th>
              <th scope="col" className="px-3.5 py-3 font-semibold">
                Биометрия ЕБС
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((row) => (
              <tr
                key={row.key}
                data-comparison-row-kind={row.kind}
                className="align-top transition hover:bg-slate-50/70"
              >
                <th scope="row" className="px-3.5 py-3 font-semibold text-slate-900">
                  {row.dossierSlug ? (
                    <Link
                      href={`/mfo/${row.dossierSlug}`}
                      className="text-teal-900 underline decoration-teal-700/30 underline-offset-2 hover:text-teal-700"
                    >
                      {row.name}
                    </Link>
                  ) : (
                    <span>{row.name}</span>
                  )}
                  <p className="mt-0.5 text-[11px] font-normal leading-snug text-slate-500">
                    {row.legalEntity}
                  </p>
                </th>
                <td className="px-3.5 py-3 text-slate-800">
                  <p className="font-semibold text-slate-900">{row.mfoTypeLabel}</p>
                  {row.regNumber && (
                    <p className="mt-0.5 font-mono text-[11px] text-slate-600">№{row.regNumber}</p>
                  )}
                  {row.tenureLabel && (
                    <p className="mt-0.5 text-[11px] text-slate-500">{row.tenureLabel}</p>
                  )}
                </td>
                <td className="px-3.5 py-3 text-slate-800">{row.amountAndTermText}</td>
                <td className="px-3.5 py-3 text-slate-800">{row.rateAndPskText}</td>
                <td className="px-3.5 py-3">
                  <CbrComplaintsBadge
                    indexValue={row.complaintsIndexValue}
                    periodLabel={row.complaintsPeriodLabel}
                    size="sm"
                  />
                </td>
                <td className="px-3.5 py-3 text-slate-800">{row.ebsLabel}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
        Таблица объединяет действующие МФО из Государственного реестра ЦБ РФ (сверено{' '}
        <strong>{formattedDate}</strong>). Партнёрские условия и справочные записи разделены в соответствии с{' '}
        <Link
          href={sitePaths.methodology}
          className="font-medium text-teal-800 underline underline-offset-2"
        >
          методологией отбора «Опоры»
        </Link>
        ; актуальную ПСК и график проверяйте на сайте кредитора.
      </p>
    </section>
  );
}
