import type { ReactNode } from 'react';
import Link from 'next/link';
import { CollapsibleIntro } from '@/components/mfo/collapsible-intro';
import { HybridComparisonTable } from '@/components/mfo/hybrid-comparison-table';
import { OverdueSimulator } from '@/components/mfo/overdue-simulator';
import { ContextualOfferStrip } from '@/components/monetization/contextual-offer-strip';
import { IntentComparisonMatrix } from '@/components/pseo/intent-comparison-matrix';
import { getMetrikaCounterId } from '@/lib/env';
import { loadPartnerOffers } from '@/lib/load-partner-offers';
import {
  resolveIntentMatrixKind,
  type IntentMatrixOfferInput,
} from '@/lib/mfo/card-terms-metadata';
import {
  getContextualOfferCopy,
  resolveScenarioOfferPreset,
} from '@/lib/monetization/contextual-offers';
import type { CreditOffer } from '@/lib/offer-publication';
import { loadContextualOffers } from '@/lib/monetization/load-contextual-offers';
import { loadCbrReferenceDirectory } from '@/lib/mfo/cbr-reference-directory';
import { getMfoDirectoryLastVerifiedAt } from '@/lib/mfo/directory-store';
import {
  getHybridCategoryShortTitle,
  getHybridReferenceMfo,
  isHybridCatalogSlug,
} from '@/lib/mfo/hybrid-catalog';
import { loadMfoCatalog } from '@/lib/mfo/load-catalog';
import { getMfoIntentPreset, targetsNonResidents } from '@/lib/mfo/intent';
import { formatVerifiedDate } from '@/lib/mfo/offer-match-facts';
import { BankruptcyAftermathGuide } from './bankruptcy-aftermath-guide';
import { CbrReferenceDirectory } from './cbr-reference-directory';
import {
  getAlternativeOfferCategories,
  LoanCollectionSchema,
  resolveCommercialNavChips,
  visibleIntentOffers,
} from './commercial-extras';
import { DualPrescoringTeaser } from './dual-prescoring-teaser';
import { ProvenanceBadge } from '@/components/provenance-badge';
import { ScoringPrivacyNote } from '@/components/scoring-privacy-note';
import { MFO_LEGAL_LIMITS } from '@/lib/finance/mfo-cap';
import type { CostExample, PageCluster, PublishedPage } from '@/lib/pseo/page-record';
import { clusterPaths, pseoPath } from '@/lib/pseo/urls';
import { LoanIntentTools, PageTool } from './page-tool';
import { SchemaArticle, SchemaBreadcrumbs, SchemaPage } from './schema-page';

const rub = new Intl.NumberFormat('ru-RU', {
  style: 'currency', currency: 'RUB', minimumFractionDigits: 0, maximumFractionDigits: 2,
});

function TextList({ heading, items, id }: { heading: string; items: string[]; id?: string }) {
  return (
    <section id={id} className="scroll-mt-20">
      <h2 className="text-2xl font-semibold">{heading}</h2>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-slate-700">
        {items.map((item, index) => <li key={index}>{item}</li>)}
      </ul>
    </section>
  );
}

function CityDetails({ city }: { city: NonNullable<PublishedPage['city']> }) {
  return (
    <section>
      <h2 className="text-2xl font-semibold">Арбитражный суд и прожиточный минимум</h2>
      <dl className="mt-3 grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 sm:p-6">
        <div>
          <dt className="font-semibold">Арбитражный суд</dt>
          <dd className="mt-1 text-slate-700">{city.arbitrationCourtName}<br />{city.arbitrationCourtAddress}</dd>
        </div>
        <div>
          <dt className="font-semibold">Региональный прожиточный минимум</dt>
          <dd className="mt-1 text-slate-700">{city.regionName} · {rub.format(city.livingWageRub)} по данным справочника</dd>
        </div>
      </dl>
    </section>
  );
}

function BflContent({ content }: { content: Extract<PublishedPage['contentJson'], { kind: 'bfl' }> }) {
  return (
    <>
      <TextList heading="Что важно знать" items={content.keyTakeaways} />
      <section aria-labelledby="bfl-comparison">
        <h2 id="bfl-comparison" className="text-2xl font-semibold">Банкротство через МФЦ и суд</h2>
        <table aria-labelledby="bfl-comparison" className="mt-3 w-full table-fixed border-collapse bg-white text-left text-sm sm:text-base">
          <thead className="bg-teal-50">
            <tr>
              <th scope="col" className="w-[33%] p-2 sm:p-3">Условие</th>
              <th scope="col" className="p-2 sm:p-3">МФЦ</th>
              <th scope="col" className="p-2 sm:p-3">Суд</th>
            </tr>
          </thead>
          <tbody>
            {content.comparisonRows.map(({ criterion, mfcOption, courtOption }, index) => (
              <tr key={index} className="border-t border-slate-200 align-top">
                <th scope="row" className="p-2 font-semibold sm:p-3">{criterion}</th>
                <td className="p-2 sm:p-3">{mfcOption}</td>
                <td className="p-2 sm:p-3">{courtOption}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <TextList heading="Ограничения и риски" items={content.pitfalls} />
    </>
  );
}

function MfoCostExample({ example }: { example: CostExample }) {
  const dailyRate = MFO_LEGAL_LIMITS.MAX_DAILY_RATE_PCT.toLocaleString('ru-RU');
  return (
    <section aria-labelledby="cost-example" className="rounded-2xl border border-teal-900/10 bg-[#e8efea] p-4 sm:p-6">
      <h2 id="cost-example" className="text-2xl font-semibold">Пример стоимости займа</h2>
      <p className="mt-2 text-slate-700">
        {rub.format(example.amountRub)} на {example.termDays} дн. с одним платежом в конце срока.
      </p>
      <dl className="mt-4 grid gap-4 sm:grid-cols-3">
        <div>
          <dt className="text-sm text-slate-700">По акции 0% при возврате в срок</dt>
          <dd className="mt-1 text-xl font-semibold">{rub.format(example.zeroPercentReturnRub)}</dd>
        </div>
        <div>
          <dt className="text-sm text-slate-700">В срок при {dailyRate}% в день</dt>
          <dd className="mt-1 text-xl font-semibold">{rub.format(example.standardRateReturnRub)}</dd>
        </div>
        <div>
          <dt className="text-sm text-slate-700">Предельная сумма с учётом основного долга</dt>
          <dd className="mt-1 text-xl font-semibold">{rub.format(example.legalMaxCapTotalRub)}</dd>
        </div>
      </dl>
      <p className="mt-4 text-sm leading-relaxed text-slate-700">
        Пример для обычного потребительского займа сроком не более года по договору с 1 апреля 2026 года.
        Ставка 0% действует при соблюдении условий акции кредитора.
      </p>
    </section>
  );
}

export function PseoTextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} prefetch={false} className="inline-flex min-h-11 items-center font-semibold text-teal-800 underline underline-offset-4">
      {children}
    </Link>
  );
}

export async function PseoPage({ page, routeSlug, loanIntent = false, relatedLinks, tool, contextLink, notice }: {
  page: PublishedPage;
  routeSlug?: string;
  loanIntent?: boolean;
  relatedLinks?: ReactNode;
  tool?: ReactNode;
  contextLink?: { href: string; label: string };
  notice?: ReactNode;
}) {
  const { title, description, h1, contentJson: content, city, filterRulesJson } = page;
  const locale = content.kind === 'mfo_intent' ? content.locale ?? 'ru' : 'ru';
  const guide = content.kind === 'scenario' || content.kind === 'calculator';
  const scoring = loanIntent || filterRulesJson.defaultCalculator === 'mfo_scoring';
  const showMfoCost = content.kind === 'mfo_intent' && filterRulesJson.categories.includes('mfo');
  const alternatives = loanIntent ? getAlternativeOfferCategories(page) : [];
  const catalog = loanIntent && showMfoCost
    ? await loadMfoCatalog(targetsNonResidents(filterRulesJson, page.slug)) : undefined;
  const isHybridPage = Boolean(
    loanIntent &&
      showMfoCost &&
      alternatives.length === 0 &&
      locale === 'ru' &&
      routeSlug &&
      isHybridCatalogSlug(routeSlug),
  );
  const isBankruptcyFlagship = routeSlug === 'posle-bankrotstva';
  const visiblePartners =
    isHybridPage && catalog ? visibleIntentOffers(page, catalog) : [];
  const hybridReferenceItems =
    isHybridPage && routeSlug
      ? getHybridReferenceMfo(routeSlug, visiblePartners)
      : [];
  const totalHybridCount = visiblePartners.length + hybridReferenceItems.length;
  const directoryVerifiedAt = getMfoDirectoryLastVerifiedAt();
  const formattedDirectoryDate = formatVerifiedDate(directoryVerifiedAt) ?? directoryVerifiedAt;
  const cbrReferenceDirectory =
    loanIntent && showMfoCost && alternatives.length === 0 && !isHybridPage
      ? await loadCbrReferenceDirectory({
          excludeInns: (catalog ?? []).map((offer) => offer.inn),
          limit: 24,
        })
      : null;
  const partnerOffers = loanIntent && alternatives.length > 0
    ? await loadPartnerOffers(alternatives) : undefined;
  const intentMatrixKind =
    loanIntent && locale === 'ru' ? resolveIntentMatrixKind(routeSlug) : null;
  const balanceTransferCards =
    intentMatrixKind === 'balance_transfer_refinance' && !alternatives.includes('credit_card')
      ? await loadPartnerOffers(['credit_card'])
      : null;
  const intentMatrixOffers: IntentMatrixOfferInput[] = (() => {
    if (!intentMatrixKind) return [];
    if (
      intentMatrixKind === 'cash_withdrawal_cards' ||
      intentMatrixKind === 'balance_transfer_refinance'
    ) {
      const combined = [...(balanceTransferCards ?? []), ...(partnerOffers ?? [])];
      return combined.filter(
        (offer): offer is CreditOffer =>
          offer.category === 'credit_card' || offer.category === 'refinance',
      );
    }
    if (intentMatrixKind === 'bankruptcy_and_unemployed') {
      const visible = catalog ? visibleIntentOffers(page, catalog) : [];
      return visible.length > 0 ? visible : (catalog ?? []);
    }
    return catalog ?? [];
  })();
  const navChips =
    loanIntent && routeSlug
      ? await resolveCommercialNavChips({ current: routeSlug, page })
      : [];
  const metrikaCounterId = loanIntent && locale === 'ru' ? getMetrikaCounterId() : null;
  const scenarioOfferPreset =
    content.kind === 'scenario'
      ? resolveScenarioOfferPreset(routeSlug ?? page.slug, filterRulesJson.categories)
      : null;
  const scenarioOffers = scenarioOfferPreset
    ? await loadContextualOffers(scenarioOfferPreset, 3)
    : [];
  const scenarioOfferCopy = scenarioOfferPreset
    ? getContextualOfferCopy(scenarioOfferPreset)
    : null;
  const scenarioMetrikaId = content.kind === 'scenario' ? getMetrikaCounterId() : null;
  const teaserPreset = loanIntent && locale === 'ru'
    ? getMfoIntentPreset(
        filterRulesJson,
        content.kind === 'mfo_intent' ? content.costExample : undefined,
      )
    : null;
  const bankruptcyGuideSlug =
    routeSlug === 'posle-bankrotstva' || routeSlug === 'kreditnye-karty-posle-bankrotstva'
      ? routeSlug
      : null;
  const clusterMap: Record<PublishedPage['contentJson']['kind'], { cluster: PageCluster; label: string }> = {
    mfo_intent: { cluster: 'mfo_intent', label: 'Займы' },
    bfl: { cluster: 'bfl_city', label: 'Банкротство' },
    scenario: { cluster: 'scenario', label: 'Инструкции' },
    calculator: { cluster: 'calculator', label: 'Инструменты' },
  };
  const { cluster, label: clusterLabel } = clusterMap[content.kind];
  const currentPath = routeSlug ? pseoPath(cluster, routeSlug) : undefined;
  const breadcrumbs = currentPath
    ? [
        { name: 'Главная', path: '/' },
        { name: clusterLabel, path: clusterPaths[cluster] },
        { name: h1, path: currentPath },
      ]
    : [];
  const latestOfferVerifiedAt = (catalog ?? partnerOffers ?? undefined)
    ?.map((offer) => offer.termsVerifiedAt)
    .filter((date): date is string => Boolean(date))
    .sort()
    .at(-1) ?? null;
  const provenanceCandidates = loanIntent
    ? [directoryVerifiedAt, latestOfferVerifiedAt, page.updatedAt ?? null]
    : [page.updatedAt ?? null];
  const provenanceDate =
    provenanceCandidates
      .filter((date): date is string => Boolean(date))
      .sort()
      .at(-1) ?? null;
  const showProvenance = loanIntent || guide;
  const flagshipPreset =
    isBankruptcyFlagship && content.kind === 'mfo_intent'
      ? getMfoIntentPreset(filterRulesJson, content.costExample)
      : null;
  const quickHeading = { ru: 'Главное за 15 секунд', uz: '15 soniyada asosiy ma’lumot', tg: 'Маълумоти асосӣ дар 15 сония', ky: '15 секундда негизги маалымат' }[locale];
  const sectionNames = {
    ru: ['Главное', 'Рекомендации', 'Частые вопросы'],
    uz: ['Asosiy ma’lumot', 'Tavsiyalar', 'Ko‘p so‘raladigan savollar'],
    tg: ['Маълумоти асосӣ', 'Тавсияҳо', 'Саволҳои зиёд додашаванда'],
    ky: ['Негизги маалымат', 'Сунуштар', 'Көп берилген суроолор'],
  }[locale] as [string, string, string];

  return (
    <main id="main" data-loan-intent={loanIntent || undefined} className={`page-container ${loanIntent ? 'pb-7 pt-3 sm:pb-10 md:pt-10' : 'py-7 sm:py-10'}`}>
      <SchemaPage title={title} description={description} faq={content.faq} locale={locale} />
      <SchemaBreadcrumbs items={breadcrumbs} />
      {content.kind === 'scenario' && currentPath && (
        <SchemaArticle
          headline={h1}
          description={description}
          path={currentPath}
          locale={locale}
          datePublished={page.createdAt}
          dateModified={page.updatedAt}
        />
      )}
      {loanIntent && (
        <LoanCollectionSchema
          page={page}
          catalog={catalog}
          partnerOffers={partnerOffers}
          hybridReferenceItems={hybridReferenceItems}
          routeSlug={routeSlug}
        />
      )}
      <header>
        <h1 lang={locale} className={`font-semibold tracking-tight ${loanIntent ? 'text-xl leading-tight md:text-5xl' : 'text-3xl sm:text-5xl'}`}>{h1}</h1>
        {isHybridPage && (
          <p
            data-hybrid-freshness-line
            className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm"
          >
            Сверено с реестром ЦБ РФ и BlackList: <strong>{formattedDirectoryDate}</strong> · В каталоге:{' '}
            <strong>{totalHybridCount} МФО</strong> (фильтры 545-ФЗ и жалоб ЦБ)
          </p>
        )}
        {loanIntent && (
          <CollapsibleIntro text={content.introLead} lang={locale} />
        )}
        {!scoring && !guide && !loanIntent && <p className="mt-3 max-w-3xl leading-relaxed text-slate-700">{content.introLead}</p>}
        {!guide && !loanIntent && <ScoringPrivacyNote className="mt-3" />}
      </header>
      {notice}
      {loanIntent ? (
        <LoanIntentTools
          page={page}
          catalog={catalog}
          partnerOffers={partnerOffers}
          hybridReferenceItems={hybridReferenceItems}
          navChips={navChips}
          isBankruptcyFlagship={isBankruptcyFlagship}
          deferOverdueSimulator={isBankruptcyFlagship}
        />
      ) : guide ? tool : <PageTool page={page} />}
      {intentMatrixKind && routeSlug && intentMatrixOffers.length > 0 && (
        <IntentComparisonMatrix
          kind={intentMatrixKind}
          routeSlug={routeSlug}
          pageSlug={page.slug}
          offers={intentMatrixOffers}
          metrikaCounterId={metrikaCounterId}
        />
      )}
      {isHybridPage && routeSlug && (
        <HybridComparisonTable
          categoryShortTitle={getHybridCategoryShortTitle(routeSlug, h1)}
          partnerOffers={visiblePartners}
          referenceItems={hybridReferenceItems}
          lastVerifiedAt={directoryVerifiedAt}
        />
      )}
      {loanIntent && locale === 'ru' && routeSlug && teaserPreset && (
        <DualPrescoringTeaser
          routeSlug={routeSlug}
          defaultAmountRub={teaserPreset.amountRub}
          defaultTermDays={teaserPreset.termDays}
          isCardOrRefinance={alternatives.length > 0}
          metrikaCounterId={metrikaCounterId}
        />
      )}
      {showProvenance && <ProvenanceBadge verifiedAt={provenanceDate} className="mt-4 max-w-3xl" />}
      {cbrReferenceDirectory && <CbrReferenceDirectory data={cbrReferenceDirectory} />}
      <div className="mt-8 grid min-w-0 gap-4 lg:grid-cols-[minmax(0,48rem)_minmax(10rem,1fr)] lg:gap-10" lang={locale}>
        {(loanIntent || guide) && (
          <nav aria-label={sectionNames[0]} className="sticky top-0 z-20 self-start rounded-lg border border-slate-200 bg-white px-2 lg:col-start-2 lg:row-start-1 lg:p-3">
            <ul className="flex flex-nowrap gap-3 overflow-x-auto lg:flex-col lg:gap-1">
              {['main-answer', 'recommendations', 'page-faq'].map((id, index) => <li key={id} className="shrink-0">
                <a href={`#${id}`} className="inline-flex min-h-11 items-center text-sm font-medium text-teal-900 hover:underline">{sectionNames[index]}</a>
              </li>)}
            </ul>
          </nav>
        )}
        <div className="min-w-0 max-w-3xl space-y-8 lg:col-start-1 lg:row-start-1">
          {isBankruptcyFlagship && bankruptcyGuideSlug && (
            <BankruptcyAftermathGuide routeSlug={bankruptcyGuideSlug} />
          )}
          {isBankruptcyFlagship && flagshipPreset && (
            <OverdueSimulator
              contractDate={new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10)}
              amountRub={flagshipPreset.amountRub}
              termDays={flagshipPreset.termDays}
              zeroPercent={flagshipPreset.zeroPercentOnly ?? false}
            />
          )}
          {(scoring || guide) && <section id="main-answer" className="scroll-mt-20 rounded-xl bg-teal-50 p-4">
            <h2 className="font-semibold text-teal-950">{quickHeading}</h2>
            <p className="mt-1 leading-relaxed text-slate-700">{content.introLead}</p>
          </section>}
          {showMfoCost && content.kind === 'mfo_intent' && <div lang="ru"><MfoCostExample example={content.costExample} /></div>}
          {city && <CityDetails city={city} />}
          {content.kind === 'bfl' && <BflContent content={content} />}
          {content.kind === 'mfo_intent' && <>
            <TextList id="recommendations" heading={sectionNames[1]} items={content.selectionCriteria} />
            {contextLink && <p lang="ru"><PseoTextLink href={contextLink.href}>{contextLink.label}</PseoTextLink></p>}
            <ul className="list-disc space-y-2 pl-5 text-slate-700">{content.borrowingPitfalls.map((item) => <li key={item}>{item}</li>)}</ul>
          </>}
          {guide && <>
            <section id="recommendations" className="scroll-mt-20">
              <h2 className="text-2xl font-semibold">Порядок действий</h2>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-slate-700">{content.steps.map((item) => <li key={item}>{item}</li>)}</ol>
            </section>
            {contextLink && <p><PseoTextLink href={contextLink.href}>{contextLink.label}</PseoTextLink></p>}
            {scenarioOfferCopy && scenarioOffers.length > 0 && (
              <ContextualOfferStrip
                offers={scenarioOffers}
                pageSlug={page.slug}
                calcSegment="scenario_guide"
                heading={scenarioOfferCopy.heading}
                subheading={scenarioOfferCopy.subheading}
                ctaHref={scenarioOfferCopy.ctaHref}
                ctaLabel={scenarioOfferCopy.ctaLabel}
                metrikaCounterId={scenarioMetrikaId}
                layout="stack"
              />
            )}
            <TextList heading="Что учесть" items={content.cautions} />
          </>}
          {!isBankruptcyFlagship && bankruptcyGuideSlug && (
            <BankruptcyAftermathGuide routeSlug={bankruptcyGuideSlug} />
          )}
          <section aria-labelledby="page-faq">
            <h2 id="page-faq" className="scroll-mt-20 text-2xl font-semibold">{sectionNames[2]}</h2>
            <div className="mt-3 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
              {content.faq.map(({ question, answer }, index) => (
                <details key={index} className="px-4 sm:px-6">
                  <summary className="min-h-11 cursor-pointer py-3 font-semibold text-teal-900">{question}</summary>
                  <p className="pb-4 leading-relaxed text-slate-700">{answer}</p>
                </details>
              ))}
            </div>
          </section>
        </div>
      </div>
      {relatedLinks}
    </main>
  );
}
