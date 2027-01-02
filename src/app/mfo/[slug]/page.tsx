import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  ExternalLink,
  Info,
  Scale,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { CbrComplaintsBadge } from '@/components/mfo/cbr-complaints-badge';
import { MfoDirectoryFeedback } from '@/components/mfo/mfo-directory-feedback';
import { MfoOfferList } from '@/components/mfo-offer-list';
import { PartnerGoLink } from '@/components/partner-go-link';
import { JsonLd } from '@/components/pseo/schema-page';
import { normalizeInn } from '@/lib/cbr/normalize';
import { getMetrikaCounterId, getSiteOrigin } from '@/lib/env';
import {
  buildMfoAnalysisParagraphs,
  buildMfoContextualFaq,
  formatComplaintsSummary,
  formatMarketAgeLabel,
  getMfoDisplayName,
} from '@/lib/mfo/content';
import { buildMfoEntityJsonLdGraph } from '@/lib/mfo/directory-schema';
import {
  getMfoEntityBySlug,
  getMfoMarketMedianAgeYears,
  getRelatedMfoEntities,
  getStaticMfoParamSlugs,
} from '@/lib/mfo/directory-store';
import { loadMfoCatalog } from '@/lib/mfo/load-catalog';
import { isCisOnlyHomeOffer } from '@/lib/mfo/load-showcase-offers';
import { loadOfferFeedbackBySlugs } from '@/lib/mfo/offer-feedback';
import { formatVerifiedDate } from '@/lib/mfo/offer-match-facts';
import { computeOfferProfitScore } from '@/lib/mfo/offer-sorting';
import { listNewsForMfoSlug } from '@/lib/news/store';
import { formatRuDate } from '@/lib/news/utils';
import { partnerGoHref } from '@/lib/partner-tracking';
import {
  calculatorPaths,
  documentBuilderPath,
  documentBuilderPaths,
  newsArticlePath,
  newsHubPath,
  pseoPath,
} from '@/lib/pseo/urls';

export const revalidate = 86400;
export const dynamicParams = true;

const rubFmt = new Intl.NumberFormat('ru-RU');

type Props = {
  params: Promise<{ slug: string }>;
};

export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
  return getStaticMfoParamSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const entity = getMfoEntityBySlug(slug);
  if (!entity) return {};

  const origin = getSiteOrigin();
  const displayName = getMfoDisplayName(entity);
  const complaints = formatComplaintsSummary(entity);

  const title = entity.brandName
    ? `${entity.brandName} (${entity.legalName}) — проверка в реестре ЦБ РФ, жалобы и ЕБС | Опора`
    : `${entity.legalName} (ИНН ${entity.inn || 'н/д'}) — реестр ЦБ РФ, лицензия и жалобы | Опора`;

  const description = `Проверка ${displayName} в госреестре МФО ЦБ РФ (№ ${entity.regNumber}). ${complaints.shortMetaText}. Статус ЕБС-2027, официальные реквизиты, СРО и проверенные альтернативы.`;

  return {
    title,
    description,
    alternates: { canonical: `${origin}/mfo/${entity.slug}` },
    robots: { index: entity.indexable, follow: true },
  };
}

export default async function MfoEntityPage({ params }: Props) {
  const { slug } = await params;
  const entity = getMfoEntityBySlug(slug);
  if (!entity) notFound();

  const origin = getSiteOrigin();
  const metrikaCounterId = getMetrikaCounterId();
  const displayName = getMfoDisplayName(entity);
  const complaints = formatComplaintsSummary(entity);
  const ageLabel = formatMarketAgeLabel(entity.marketAgeYears);
  const medianAge = getMfoMarketMedianAgeYears();
  const analysisParagraphs = buildMfoAnalysisParagraphs(entity, medianAge);
  const faq = buildMfoContextualFaq(entity);
  const jsonLdGraph = buildMfoEntityJsonLdGraph(entity, faq, origin);
  const relatedEntities = getRelatedMfoEntities(entity, 6);

  const [catalog, feedbackMap, relatedNews] = await Promise.all([
    loadMfoCatalog(false),
    loadOfferFeedbackBySlugs([entity.slug]),
    listNewsForMfoSlug(entity.slug, 3),
  ]);

  const entityFeedback = feedbackMap.get(entity.slug) ?? null;
  const normalizedEntityInn = normalizeInn(entity.inn);
  const matchedCatalogOffer =
    entity.commercial.isPartner && entity.status === 'active' && catalog
      ? catalog.find(
          (o) =>
            (entity.commercial.offerSlug && o.slug === entity.commercial.offerSlug) ||
            (normalizedEntityInn && normalizeInn(o.inn) === normalizedEntityInn),
        ) ?? null
      : null;

  const alternativeCatalogOffers = (catalog ?? [])
    .filter(
      (o) =>
        (!normalizedEntityInn || normalizeInn(o.inn) !== normalizedEntityInn) &&
        !isCisOnlyHomeOffer(o),
    )
    .sort((a, b) => computeOfferProfitScore(b) - computeOfferProfitScore(a) || a.id - b.id)
    .slice(0, 4);

  const formattedVerifiedDate = formatVerifiedDate(entity.lastVerifiedAt) ?? entity.lastVerifiedAt;
  const formattedRegisteredDate = formatVerifiedDate(entity.registeredAt);
  const formattedExcludedDate = formatVerifiedDate(entity.excludedAt);
  const goOfferIdNum = entity.commercial.offerId ? Number.parseInt(entity.commercial.offerId, 10) : null;
  const rawPageSlug = `mfo-${entity.slug}`;
  const pageSlugAttr =
    rawPageSlug.length <= 100 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(rawPageSlug)
      ? rawPageSlug
      : 'mfo-directory';

  const statusBadgeClass =
    entity.status === 'active'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
      : 'border-rose-200 bg-rose-50 text-rose-950';

  const ebsBadgeClass =
    entity.regulation.ebsRequiredNow
      ? 'border-amber-200 bg-amber-50 text-amber-950'
      : 'border-sky-200 bg-sky-50 text-sky-950';

  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <JsonLd data={jsonLdGraph} />

      {/* 1. Breadcrumbs */}
      <nav aria-label="Хлебные крошки" className="text-xs text-slate-600 sm:text-sm">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-teal-800 hover:underline">
              Главная
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href="/mfo" className="hover:text-teal-800 hover:underline">
              Реестр МФО
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="font-medium text-slate-900">
            {displayName}
          </li>
        </ol>
      </nav>

      {/* 2. Hero & status bar */}
      <header className="mt-4 max-w-4xl">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
          {entity.brandName
            ? `${entity.brandName} — ${entity.legalName}`
            : `${entity.legalName}${entity.inn ? ` (ИНН ${entity.inn})` : ''}`}
        </h1>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 ${statusBadgeClass}`}>
            {entity.status === 'active' ? (
              <ShieldCheck aria-hidden="true" className="size-4 text-emerald-700" />
            ) : (
              <ShieldAlert aria-hidden="true" className="size-4 text-rose-700" />
            )}
            {entity.status === 'active'
              ? `Действующая ${entity.type === 'MFK' ? 'МФК' : 'МКК'} в реестре ЦБ РФ${ageLabel ? ` · ${ageLabel}` : ''}`
              : entity.status === 'blacklist'
                ? 'В предупредительном списке BlackList ЦБ РФ'
                : 'Исключена из реестра МФО ЦБ РФ'}
          </span>

          <CbrComplaintsBadge
            indexValue={entity.complaints.indexValue}
            periodLabel={entity.complaints.periodLabel}
            size="md"
          />

          <span className={`inline-flex items-center rounded-lg border px-2.5 py-1 ${ebsBadgeClass}`}>
            ЕБС-2027: {entity.regulation.ebsDeadline}
          </span>
        </div>

        <p className="mt-2.5 text-xs text-slate-500">
          Сверено с реестром ЦБ РФ и BlackList: <strong>{formattedVerifiedDate}</strong> · Рег. №{' '}
          <span className="font-mono">{entity.regNumber}</span>
        </p>

        {complaints.warningText && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-950"
          >
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-rose-700" />
            <p className="leading-relaxed">{complaints.warningText}</p>
          </div>
        )}
      </header>

      <div className="mt-6 max-w-4xl space-y-8">
        {/* 3. Hybrid Commercial / Reference / Danger Block */}
        {entity.status !== 'active' ? (
          <section aria-label="Предупреждение о статусе организации" className="space-y-4">
            <div
              role="alert"
              className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-4 text-rose-950 sm:p-5"
            >
              <div className="flex items-start gap-3">
                <ShieldAlert aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-rose-700" />
                <div>
                  <h2 className="text-lg font-bold text-rose-950">
                    {entity.status === 'blacklist'
                      ? 'Внимание: организация в предупредительном списке ЦБ РФ (BlackList)'
                      : 'Организация исключена из государственного реестра МФО ЦБ РФ'}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed">
                    Выдача новых потребительских займов от имени <strong>{displayName}</strong>{' '}
                    запрещена{formattedExcludedDate ? ` (исключена ${formattedExcludedDate})` : ''}. Не
                    переводите предоплату, не передавайте реквизиты банковской карты и не оформляйте
                    новые заявки на сторонних сайтах с этим названием.
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
              <h2 className="text-lg font-semibold text-slate-900">
                Проверенные легальные альтернативы из реестра ЦБ РФ
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Действующие МФО с подтверждённым статусом в реестре ЦБ и возможностью сравнения до 3
                предложений.
              </p>
              {alternativeCatalogOffers.length > 0 ? (
                <MfoOfferList
                  pageSlug={pageSlugAttr}
                  calcSegment="mfo_directory"
                  metrikaCounterId={metrikaCounterId}
                  loanIntent
                  items={alternativeCatalogOffers.map((offer, idx) => ({
                    offer,
                    position: idx + 1,
                    zeroPercentApplied: Boolean(offer.isZeroPercentFirstLoan),
                  }))}
                />
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link
                    href={pseoPath('mfo_intent', 'pod-0-procentov')}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-teal-800 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-900"
                  >
                    Смотреть легальные МФО под 0% <ArrowRight aria-hidden="true" className="size-4" />
                  </Link>
                  <Link
                    href={calculatorPaths.mfo_scoring}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:border-teal-700"
                  >
                    Подобрать займ по прескорингу
                  </Link>
                </div>
              )}
            </div>
          </section>
        ) : entity.commercial.isPartner ? (
          <section aria-label="Партнёрское предложение" className="space-y-3">
            {matchedCatalogOffer ? (
              <MfoOfferList
                pageSlug={pageSlugAttr}
                calcSegment="mfo_directory"
                pinnedOfferId={matchedCatalogOffer.id}
                metrikaCounterId={metrikaCounterId}
                loanIntent
                items={[
                  {
                    offer: matchedCatalogOffer,
                    position: 1,
                    zeroPercentApplied: Boolean(matchedCatalogOffer.isZeroPercentFirstLoan),
                  },
                  ...alternativeCatalogOffers.slice(0, 2).map((alt, idx) => ({
                    offer: alt,
                    position: idx + 2,
                    zeroPercentApplied: Boolean(alt.isZeroPercentFirstLoan),
                  })),
                ]}
              />
            ) : (
              <article className="overflow-hidden rounded-2xl border border-teal-800/20 bg-white shadow-xs">
                <p className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs text-slate-500">
                  Реклама · {entity.legalName} · ИНН {entity.inn}
                  {entity.commercial.erid ? ` · erid: ${entity.commercial.erid}` : ''}
                </p>
                <div className="grid gap-4 p-4 sm:grid-cols-[1fr_auto] sm:items-center sm:p-5">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      Условия займа в {displayName}
                    </h2>
                    <dl className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-sm">
                      <div>
                        <dt className="text-xs text-slate-500">Сумма</dt>
                        <dd className="font-semibold text-slate-900">
                          {entity.commercial.minAmount != null && entity.commercial.maxAmount != null
                            ? `${rubFmt.format(entity.commercial.minAmount)} – ${rubFmt.format(entity.commercial.maxAmount)} ₽`
                            : 'Уточняется в договоре'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Полная стоимость (ПСК)</dt>
                        <dd className="font-semibold text-slate-900">
                          {entity.commercial.pskRange ?? 'до 292% годовых'}
                        </dd>
                      </div>
                    </dl>
                  </div>
                  <div className="sm:w-56">
                    {goOfferIdNum && Number.isFinite(goOfferIdNum) ? (
                      <PartnerGoLink
                        href={partnerGoHref(goOfferIdNum, pageSlugAttr, 'mfo_directory', 1)}
                        metrikaCounterId={metrikaCounterId}
                        className="flex min-h-12 w-full items-center justify-center rounded-xl bg-teal-800 px-5 py-3 text-center text-sm font-semibold text-white hover:bg-teal-900"
                      >
                        Перейти к условиям →
                      </PartnerGoLink>
                    ) : (
                      <Link
                        href={calculatorPaths.mfo_scoring}
                        className="flex min-h-12 w-full items-center justify-center rounded-xl bg-teal-800 px-5 py-3 text-center text-sm font-semibold text-white hover:bg-teal-900"
                      >
                        Оценить шансы →
                      </Link>
                    )}
                  </div>
                </div>
                <p className="border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
                  Оценивайте свои финансовые возможности и риски. Изучите все условия кредита (займа) на официальном сайте кредитора.
                </p>
              </article>
            )}
          </section>
        ) : (
          <section aria-label="Справочный статус и проверенные альтернативы" className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">
              <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-800" />
              <p className="leading-relaxed">
                <strong>Справочная карточка из реестра ЦБ РФ</strong> (без партнёрского размещения и
                рекламы). Данные обновляются по официальному реестру Банка России и списку жалоб.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
              <h2 className="text-lg font-semibold text-slate-900">
                Проверенные альтернативы с онлайн-выдачей и низким уровнем жалоб ЦБ
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Действующие МФО из реестра ЦБ РФ с раскрытой ПСК и поддержкой сравнения до 3
                предложений.
              </p>
              {alternativeCatalogOffers.length > 0 ? (
                <MfoOfferList
                  pageSlug={pageSlugAttr}
                  calcSegment="mfo_directory"
                  metrikaCounterId={metrikaCounterId}
                  loanIntent
                  items={alternativeCatalogOffers.map((offer, idx) => ({
                    offer,
                    position: idx + 1,
                    zeroPercentApplied: Boolean(offer.isZeroPercentFirstLoan),
                  }))}
                />
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link
                    href={pseoPath('mfo_intent', 'pod-0-procentov')}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-teal-800 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-900"
                  >
                    Подобрать займ под 0% в МФО из реестра ЦБ{' '}
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </Link>
                  <Link
                    href={calculatorPaths.mfo_scoring}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:border-teal-700"
                  >
                    Анонимный прескоринг (МФО vs карты)
                  </Link>
                </div>
              )}
            </div>
          </section>
        )}

        {/* 4. Analytical reliability & 2026-2027 reform breakdown */}
        <section
          aria-labelledby="mfo-analysis-heading"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6"
        >
          <h2 id="mfo-analysis-heading" className="text-xl font-semibold text-slate-900">
            Разбор надёжности и реформы 2026–2027
          </h2>
          <div className="mt-3 space-y-3 text-sm leading-relaxed text-slate-700 sm:text-base">
            {analysisParagraphs.map((paragraph, idx) => (
              <p key={idx}>{paragraph}</p>
            ))}
          </div>
          <p className="mt-4 rounded-xl bg-teal-50/70 p-3 text-xs leading-relaxed text-teal-950">
            <strong>Законное ограничение переплаты:</strong> {entity.regulation.maxOverpaymentRule}.
          </p>
        </section>

        {/* 5. Official details semantic table */}
        <section
          aria-labelledby="mfo-details-heading"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6"
        >
          <div className="flex items-center gap-2">
            <Building2 aria-hidden="true" className="size-5 text-teal-800" />
            <h2 id="mfo-details-heading" className="text-xl font-semibold text-slate-900">
              Официальные реквизиты в реестре ЦБ РФ
            </h2>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <th scope="row" className="w-2/5 py-2.5 pr-4 font-semibold text-slate-700">
                    Полное наименование
                  </th>
                  <td className="py-2.5 text-slate-900">{entity.legalName}</td>
                </tr>
                <tr>
                  <th scope="row" className="py-2.5 pr-4 font-semibold text-slate-700">
                    Краткое наименование / бренд
                  </th>
                  <td className="py-2.5 text-slate-900">
                    {entity.brandName
                      ? `${entity.brandName}${entity.shortName ? ` (${entity.shortName})` : ''}`
                      : entity.shortName ?? '—'}
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="py-2.5 pr-4 font-semibold text-slate-700">
                    ИНН
                  </th>
                  <td className="py-2.5 font-mono text-slate-900">{entity.inn || 'Не указан'}</td>
                </tr>
                <tr>
                  <th scope="row" className="py-2.5 pr-4 font-semibold text-slate-700">
                    ОГРН
                  </th>
                  <td className="py-2.5 font-mono text-slate-900">
                    {/^\d{13,15}$/.test(entity.ogrn) ? entity.ogrn : 'Не указан'}
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="py-2.5 pr-4 font-semibold text-slate-700">
                    Рег. номер в реестре ЦБ РФ
                  </th>
                  <td className="py-2.5 font-mono font-semibold text-slate-900">
                    № {entity.regNumber}
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="py-2.5 pr-4 font-semibold text-slate-700">
                    Дата внесения в реестр
                  </th>
                  <td className="py-2.5 text-slate-900">
                    {formattedRegisteredDate ?? 'Не указана'}
                    {ageLabel && ` (${ageLabel})`}
                  </td>
                </tr>
                {formattedExcludedDate && (
                  <tr>
                    <th scope="row" className="py-2.5 pr-4 font-semibold text-rose-800">
                      Дата исключения из реестра
                    </th>
                    <td className="py-2.5 font-semibold text-rose-900">{formattedExcludedDate}</td>
                  </tr>
                )}
                <tr>
                  <th scope="row" className="py-2.5 pr-4 font-semibold text-slate-700">
                    Статус и вид организации
                  </th>
                  <td className="py-2.5 text-slate-900">
                    {entity.status === 'active'
                      ? 'Действующая'
                      : entity.status === 'blacklist'
                        ? 'В предупредительном списке BlackList ЦБ'
                        : 'Исключена из реестра'}{' '}
                    · {entity.type === 'MFK' ? 'МФК (микрофинансовая компания)' : 'МКК (микрокредитная компания)'}
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="py-2.5 pr-4 font-semibold text-slate-700">
                    Членство в СРО
                  </th>
                  <td className="py-2.5 text-slate-900">
                    {entity.sroName ??
                      'Уточняется в карточке ЦБ РФ (аккредитованные СРО МФО: СРО «МиР» / Союз «Микрофинансовый Альянс»)'}
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="py-2.5 pr-4 font-semibold text-slate-700">
                    Официальный сайт по реестру ЦБ
                  </th>
                  <td className="py-2.5 text-slate-900">
                    {entity.website ? (
                      <a
                        href={entity.website}
                        rel="nofollow noopener ugc"
                        target="_blank"
                        className="inline-flex items-center gap-1 font-mono text-teal-800 underline underline-offset-2"
                      >
                        {entity.website.replace(/^https?:\/\//, '')}
                        <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
                      </a>
                    ) : (
                      'Не указан в реестре ЦБ'
                    )}
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="py-2.5 pr-4 font-semibold text-slate-700">
                    Регион и юридический адрес
                  </th>
                  <td className="py-2.5 text-slate-900">
                    {entity.region && <span className="font-medium">{entity.region}. </span>}
                    {entity.legalAddress ?? 'Не указан'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* 6. Borrower rights & complaint steps */}
        <section
          aria-labelledby="mfo-protection-heading"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6"
        >
          <div className="flex items-center gap-2">
            <Scale aria-hidden="true" className="size-5 text-teal-800" />
            <h2 id="mfo-protection-heading" className="text-xl font-semibold text-slate-900">
              Защита прав заёмщика и куда жаловаться
            </h2>
          </div>

          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-700">
            <li>
              <strong>Претензия кредитору и СРО:</strong> направьте письменное заявление в{' '}
              {displayName} и копию в{' '}
              {entity.sroName
                ? entity.sroName
                : 'профильную СРО (СРО «МиР» или Союз «Микрофинансовый Альянс»)'}
              .
            </li>
            <li>
              <strong>Интернет-приёмная Банка России:</strong> при навязывании допуслуг, превышении
              потолка начислений или отказе в периоде охлаждения подайте жалобу на{' '}
              <span className="font-mono text-xs">cbr.ru/Reception</span>.
            </li>
            <li>
              <strong>Финансовый уполномоченный:</strong> имущественные споры до 500 000 ₽
              рассматриваются бесплатно до суда (<span className="font-mono text-xs">finombudsman.ru</span>).
            </li>
          </ol>

          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href={documentBuilderPaths['vozvrat-strahovki-mfo']}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-teal-800/20 bg-teal-50/70 px-3.5 py-2 text-xs font-semibold text-teal-950 hover:bg-teal-100/70 sm:text-sm"
            >
              Заявление на возврат страховки МФО →
            </Link>
            <Link
              href={calculatorPaths.mfo_cap}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:border-teal-700 sm:text-sm"
            >
              Калькулятор переплаты 353-ФЗ →
            </Link>
            <Link
              href={documentBuilderPath}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:border-teal-700 sm:text-sm"
            >
              Конструктор заявлений (.docx / .pdf) →
            </Link>
          </div>
        </section>

        {/* 7. Contextual FAQ (exact 4 items matching FAQPage JSON-LD) */}
        <section aria-labelledby="mfo-faq-heading">
          <h2 id="mfo-faq-heading" className="text-xl font-semibold text-slate-900 sm:text-2xl">
            Частые вопросы о {displayName}
          </h2>
          <div className="mt-3 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
            {faq.map(({ question, answer }) => (
              <details key={question} open className="px-4 sm:px-6">
                <summary className="min-h-11 cursor-pointer py-3 font-semibold text-teal-900">
                  {question}
                </summary>
                <p className="pb-4 text-sm leading-relaxed text-slate-700">{answer}</p>
              </details>
            ))}
          </div>
        </section>

        {/* 8. Zero-PII borrower experience (4 counters) */}
        <MfoDirectoryFeedback
          slug={entity.slug}
          ogrn={entity.ogrn}
          displayName={displayName}
          summary={entityFeedback}
          metrikaCounterId={metrikaCounterId}
        />

        {/* 8b. Связанные новости и сводки ЦБ РФ по этой МФО */}
        {relatedNews.length > 0 && (
          <section
            aria-labelledby="mfo-news-heading"
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="mfo-news-heading" className="text-lg font-semibold text-slate-900">
                Упоминания в новостях и сводках ЦБ РФ
              </h2>
              <Link
                href={newsHubPath}
                className="text-xs font-semibold text-teal-800 hover:underline sm:text-sm"
              >
                Все новости →
              </Link>
            </div>
            <ul className="mt-3 divide-y divide-slate-100">
              {relatedNews.map((item) => (
                <li key={item.slug} className="py-2.5 first:pt-0 last:pb-0">
                  <Link
                    href={newsArticlePath(item.slug)}
                    className="block text-sm font-semibold text-slate-900 hover:text-teal-800 hover:underline"
                  >
                    {item.h1}
                  </Link>
                  <p className="mt-1 text-xs text-slate-500">
                    {formatRuDate(item.publishedAt)} · {item.sourceLabel}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* 9. Cross-linking & related MFOs */}
        <section
          aria-labelledby="mfo-links-heading"
          className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6"
        >
          <div>
            <h2 id="mfo-links-heading" className="text-lg font-semibold text-slate-900">
              Подборки займов и калькуляторы «Опоры»
            </h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {[
                { href: pseoPath('mfo_intent', 'posle-bankrotstva'), label: 'Займы после банкротства' },
                { href: pseoPath('mfo_intent', 's-vysokim-odobreniem'), label: 'Займы с высоким одобрением' },
                { href: pseoPath('mfo_intent', 'pod-0-procentov'), label: 'Первый заём под 0%' },
                { href: calculatorPaths.mfo_eligibility, label: 'Проверка лимитов 545-ФЗ и ЕБС' },
                { href: calculatorPaths.mfo_scoring, label: 'Прескоринг и подбор займа (0 ПДн)' },
                { href: calculatorPaths.mfo_checker, label: 'Проверить любую МФО в реестре ЦБ' },
              ].map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm font-medium text-teal-900 hover:border-teal-700 hover:bg-teal-50/60"
                  >
                    <span>{item.label}</span>
                    <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-teal-800" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {relatedEntities.length > 0 && (
            <div className="border-t border-slate-200 pt-4">
              <h3 className="text-base font-semibold text-slate-900">
                Другие МФО {entity.region ? `из региона ${entity.region} и ` : ''}реестра ЦБ РФ
              </h3>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {relatedEntities.map((rel) => {
                  const relName = getMfoDisplayName(rel);
                  return (
                    <li key={rel.slug}>
                      <Link
                        href={`/mfo/${rel.slug}`}
                        className="flex min-h-11 flex-col justify-center rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm hover:border-teal-700 hover:bg-teal-50/40"
                      >
                        <span className="font-semibold text-slate-900">{relName}</span>
                        <span className="text-[11px] text-slate-500">
                          {rel.type === 'MFK' ? 'МФК' : 'МКК'} · №{rel.regNumber}
                          {rel.region ? ` · ${rel.region}` : ''}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
