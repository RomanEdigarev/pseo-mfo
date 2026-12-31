import type { ReactNode } from 'react';
import { CardVitrinaShowcase } from '@/components/mfo/card-vitrina-showcase';
import type { VitrinaNavChip } from '@/components/mfo/vitrina-filter-bar';
import { MfoOfferList } from '@/components/mfo-offer-list';
import { loadMfoCatalog } from '@/lib/mfo/load-catalog';
import { BankruptcyQuiz } from '@/app/kalkulyator/bankrotstvo/bankruptcy-quiz';
import { MfoCalculator } from '@/app/kalkulyator/pereplata-mfo/mfo-calculator';
import { MfoScoringTool } from '@/app/kalkulyator/podbor-zaima/mfo-scoring-tool';
import { OverdueSimulator } from '@/components/mfo/overdue-simulator';
import { getMetrikaCounterId } from '@/lib/env';
import { loadPartnerOffers } from '@/lib/load-partner-offers';
import type { HybridReferenceMfoItem } from '@/lib/mfo/hybrid-catalog';
import { filterIntentCatalog, getMfoIntentPreset, targetsNonResidents, usesPaymentSchedule } from '@/lib/mfo/intent';
import type { PublicOffer } from '@/lib/offer-publication';
import type { PublishedPage } from '@/lib/pseo/page-record';
import { getAlternativeOfferCategories, visiblePartnerOffers } from './commercial-extras';
import { EmptyOffersFallback, type EmptyOffersLocale } from './empty-offers-fallback';

function pageLocale(page: PublishedPage): EmptyOffersLocale {
  return page.contentJson.kind === 'mfo_intent' ? page.contentJson.locale ?? 'ru' : 'ru';
}

function PresetScoring({
  page,
  metrikaCounterId,
  compactOnMobile,
  afterOffers,
  catalog,
  emptyContext,
  hybridReferenceItems = [],
  navChips = [],
  isBankruptcyFlagship = false,
}: {
  page: PublishedPage;
  metrikaCounterId: number | null;
  compactOnMobile?: boolean;
  afterOffers?: ReactNode;
  catalog?: Awaited<ReturnType<typeof loadMfoCatalog>>;
  emptyContext?: 'non_resident' | null;
  hybridReferenceItems?: readonly HybridReferenceMfoItem[];
  navChips?: readonly VitrinaNavChip[];
  isBankruptcyFlagship?: boolean;
}) {
  const { slug, contentJson, filterRulesJson: rules } = page;
  const example = contentJson.kind === 'mfo_intent' ? contentJson.costExample : undefined;
  const context = emptyContext === undefined
    ? (targetsNonResidents(rules, slug) ? 'non_resident' : undefined)
    : emptyContext ?? undefined;
  return (
    <MfoScoringTool
      pageSlug={slug}
      preset={getMfoIntentPreset(rules, example)}
      showOffers={rules.categories.includes('mfo')}
      metrikaCounterId={metrikaCounterId}
      compactOnMobile={compactOnMobile}
      afterOffers={afterOffers}
      preparedCatalog={catalog}
      locale={pageLocale(page)}
      emptyContext={context}
      hybridReferenceItems={hybridReferenceItems}
      navChips={navChips}
      isBankruptcyFlagship={isBankruptcyFlagship}
    />
  );
}

export async function LoanIntentTools({
  page,
  afterOffers,
  catalog,
  partnerOffers,
  hybridReferenceItems = [],
  navChips = [],
  isBankruptcyFlagship = false,
  deferOverdueSimulator = false,
}: {
  page: PublishedPage;
  afterOffers?: ReactNode;
  catalog?: Awaited<ReturnType<typeof loadMfoCatalog>>;
  partnerOffers?: readonly PublicOffer[] | null;
  hybridReferenceItems?: readonly HybridReferenceMfoItem[];
  navChips?: readonly VitrinaNavChip[];
  isBankruptcyFlagship?: boolean;
  deferOverdueSimulator?: boolean;
}) {
  const { defaultCalculator } = page.filterRulesJson;
  const preset = getMfoIntentPreset(page.filterRulesJson, page.contentJson.kind === 'mfo_intent' ? page.contentJson.costExample : undefined);
  const metrikaCounterId = getMetrikaCounterId();
  const alternatives = getAlternativeOfferCategories(page);
  if (alternatives.length) {
    const loaded = partnerOffers === undefined ? await loadPartnerOffers(alternatives) : partnerOffers;
    const offers = loaded === null ? null : visiblePartnerOffers(page, loaded);
    const contexts = (['credit_card', 'refinance'] as const).filter((category) => alternatives.includes(category));
    return (
      <section className="mt-3 min-w-0 space-y-3">
        <h2 className="sr-only">Подходящие предложения</h2>
        {offers === null && <p className="text-sm text-slate-700">Подборка временно недоступна.</p>}
        {offers !== null && offers.length === 0 && contexts.map((context) => (
          <EmptyOffersFallback key={context} context={context} />
        ))}
        {offers && offers.length > 0 && (
          <CardVitrinaShowcase
            offers={offers}
            pageSlug={page.slug}
            metrikaCounterId={metrikaCounterId}
            navChips={navChips}
          />
        )}
        {afterOffers}
      </section>
    );
  }
  const nonResident = targetsNonResidents(preset, page.slug);
  const installmentOffers = catalog && nonResident
    ? filterIntentCatalog(catalog, preset, page.slug).filter(usesPaymentSchedule) : [];
  return (
    <>
      <PresetScoring
        page={page}
        metrikaCounterId={metrikaCounterId}
        catalog={catalog}
        afterOffers={afterOffers}
        compactOnMobile
        emptyContext={nonResident && installmentOffers.length === 0 ? 'non_resident' : null}
        hybridReferenceItems={hybridReferenceItems}
        navChips={navChips}
        isBankruptcyFlagship={isBankruptcyFlagship}
      />
      {installmentOffers.length > 0 && (
        <section className="mt-4 min-w-0" aria-labelledby="installment-offers-title">
          <h2 id="installment-offers-title" className="text-xl font-semibold">Займы с платежами по графику</h2>
          <p className="mt-1 text-sm text-slate-700">Сумму каждого платежа уточняйте в графике кредитора.</p>
          <MfoOfferList pageSlug={page.slug} calcSegment="direct" metrikaCounterId={metrikaCounterId} loanIntent
            items={installmentOffers.map((offer, index) => ({ offer, position: index + 1, zeroPercentApplied: false }))} />
        </section>
      )}
      {!deferOverdueSimulator && (
        <OverdueSimulator contractDate={new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10)}
          amountRub={preset.amountRub} termDays={preset.termDays} zeroPercent={preset.zeroPercentOnly ?? false} />
      )}
      {defaultCalculator !== 'mfo_scoring' && (
        <details className="mt-6 min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
          <summary className="min-h-11 cursor-pointer py-2 text-xl font-semibold text-teal-900">
            {defaultCalculator === 'mfo_cap' ? 'Проверить переплату по договору' : 'Проверить варианты решения по долгам'}
          </summary>
          <PageTool page={page} />
        </details>
      )}
    </>
  );
}

export async function PageTool({ page }: { page: PublishedPage }) {
  const { slug, filterRulesJson: rules } = page;
  const metrikaCounterId = getMetrikaCounterId();

  switch (rules.defaultCalculator) {
    case 'bfl': {
      const partners = await loadPartnerOffers(rules.categories.filter((category) => category !== 'mfo'));
      return <div className="mt-6 max-w-3xl"><BankruptcyQuiz partners={partners} metrikaCounterId={metrikaCounterId} pageSlug={slug} /></div>;
    }
    case 'mfo_cap':
      return <div className="mt-6"><MfoCalculator metrikaCounterId={metrikaCounterId} /></div>;
    case 'mfo_scoring':
      return <PresetScoring page={page} metrikaCounterId={metrikaCounterId} />;
  }
}
