import type { ReactNode } from 'react';
import { MfoOfferList } from '@/components/mfo-offer-list';
import { OfferCard } from '@/components/offer-card';
import { loadMfoCatalog } from '@/lib/mfo/load-catalog';
import { BankruptcyQuiz } from '@/app/kalkulyator/bankrotstvo/bankruptcy-quiz';
import { MfoCalculator } from '@/app/kalkulyator/pereplata-mfo/mfo-calculator';
import { MfoScoringTool } from '@/app/kalkulyator/podbor-zaima/mfo-scoring-tool';
import { OverdueSimulator } from '@/components/mfo/overdue-simulator';
import { getMetrikaCounterId } from '@/lib/env';
import { loadPartnerOffers } from '@/lib/load-partner-offers';
import { filterIntentCatalog, getMfoIntentPreset, targetsNonResidents, usesPaymentSchedule } from '@/lib/mfo/intent';
import type { PublishedPage } from '@/lib/pseo/page-record';

function PresetScoring({ page, metrikaCounterId, compactOnMobile, afterOffers, catalog }: {
  page: PublishedPage;
  metrikaCounterId: number | null;
  compactOnMobile?: boolean;
  afterOffers?: ReactNode;
  catalog?: Awaited<ReturnType<typeof loadMfoCatalog>>;
}) {
  const { slug, contentJson, filterRulesJson: rules } = page;
  const example = contentJson.kind === 'mfo_intent' ? contentJson.costExample : undefined;
  return (
    <MfoScoringTool
      pageSlug={slug}
      preset={getMfoIntentPreset(rules, example)}
      showOffers={rules.categories.includes('mfo')}
      metrikaCounterId={metrikaCounterId}
      compactOnMobile={compactOnMobile}
      afterOffers={afterOffers}
      preparedCatalog={catalog}
    />
  );
}

export async function LoanIntentTools({ page, afterOffers, catalog }: {
  page: PublishedPage; afterOffers?: ReactNode; catalog?: Awaited<ReturnType<typeof loadMfoCatalog>>;
}) {
  const { defaultCalculator } = page.filterRulesJson;
  const preset = getMfoIntentPreset(page.filterRulesJson, page.contentJson.kind === 'mfo_intent' ? page.contentJson.costExample : undefined);
  const metrikaCounterId = getMetrikaCounterId();
  const alternatives = page.filterRulesJson.categories.flatMap((category) =>
    category === 'credit_card' || category === 'refinance' ? [category] : []);
  if (!page.filterRulesJson.categories.includes('mfo') && alternatives.length) {
    const offers = (await loadPartnerOffers(alternatives) ?? []).filter(({ minAmountRub, maxAmountRub }) =>
      preset.amountRub >= minAmountRub && preset.amountRub <= maxAmountRub).slice(0, 6);
    return (
      <section className="mt-3 min-w-0 space-y-3">
        <h2 className="text-xl font-semibold">Подходящие предложения</h2>
        {offers.length ? offers.map((offer, index) => (
          <OfferCard key={offer.id} offer={offer} pageSlug={page.slug} position={index + 1} calcSegment="direct" metrikaCounterId={metrikaCounterId} />
        )) : <p className="text-sm text-slate-700">Сейчас нет проверенных предложений на указанную сумму.</p>}
        {afterOffers}
      </section>
    );
  }
  const installmentOffers = catalog && targetsNonResidents(preset, page.slug)
    ? filterIntentCatalog(catalog, preset, page.slug).filter(usesPaymentSchedule) : [];
  return (
    <>
      <PresetScoring page={page} metrikaCounterId={metrikaCounterId} catalog={catalog} afterOffers={afterOffers} compactOnMobile />
      {installmentOffers.length > 0 && (
        <section className="mt-4 min-w-0" aria-labelledby="installment-offers-title">
          <h2 id="installment-offers-title" className="text-xl font-semibold">Займы с платежами по графику</h2>
          <p className="mt-1 text-sm text-slate-700">Сумму каждого платежа уточняйте в графике кредитора.</p>
          <MfoOfferList pageSlug={page.slug} calcSegment="direct" metrikaCounterId={metrikaCounterId} loanIntent
            items={installmentOffers.map((offer, index) => ({ offer, position: index + 1, zeroPercentApplied: false }))} />
        </section>
      )}
      <OverdueSimulator contractDate={new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10)}
        amountRub={preset.amountRub} termDays={preset.termDays} zeroPercent={preset.zeroPercentOnly ?? false} />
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
