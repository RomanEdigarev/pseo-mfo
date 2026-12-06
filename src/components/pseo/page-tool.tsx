import { BankruptcyQuiz } from '@/app/kalkulyator/bankrotstvo/bankruptcy-quiz';
import { MfoCalculator } from '@/app/kalkulyator/pereplata-mfo/mfo-calculator';
import { MfoScoringTool } from '@/app/kalkulyator/podbor-zaima/mfo-scoring-tool';
import { OverdueSimulator } from '@/components/mfo/overdue-simulator';
import { getMetrikaCounterId } from '@/lib/env';
import { loadPartnerOffers } from '@/lib/load-partner-offers';
import { getMfoIntentPreset } from '@/lib/mfo/intent';
import type { PublishedPage } from '@/lib/pseo/page-record';

function PresetScoring({ page, metrikaCounterId, compactOnMobile }: {
  page: PublishedPage;
  metrikaCounterId: number | null;
  compactOnMobile?: boolean;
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
    />
  );
}

export function LoanIntentTools({ page }: { page: PublishedPage }) {
  const { defaultCalculator } = page.filterRulesJson;
  const preset = getMfoIntentPreset(page.filterRulesJson, page.contentJson.kind === 'mfo_intent' ? page.contentJson.costExample : undefined);
  const metrikaCounterId = getMetrikaCounterId();
  return (
    <>
      <PresetScoring page={page} metrikaCounterId={metrikaCounterId} compactOnMobile />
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
