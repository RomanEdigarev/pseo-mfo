import { MfoCalculator } from '@/app/kalkulyator/pereplata-mfo/mfo-calculator';
import { EligibilityCheck } from '@/app/kalkulyator/proverka-545-fz/eligibility-check';
import { OverdueSimulator } from '@/components/mfo/overdue-simulator';
import { DocumentBuilder } from '@/components/tools/document-builder';
import { GuideCalculator } from '@/components/tools/guide-calculator';
import { LoanCardComparison } from '@/components/tools/loan-card-comparison';
import type { GuideCalculation } from '@/lib/finance/guide-calculations';
import { getMetrikaCounterId } from '@/lib/env';
import { loadPartnerOffers } from '@/lib/load-partner-offers';
import { loadMfoCatalog } from '@/lib/mfo/load-catalog';
import { calculatorPaths } from '@/lib/pseo/urls';
import { PseoTextLink } from './pseo-page';

const variants: Partial<Record<string, GuideCalculation>> = {
  'kalkulyator-refinansirovaniya': 'refinancing',
  'raschet-pdn': 'debtBurden',
  'kalkulyator-perioda-ohlazhdeniya': 'cooling',
  'kalkulyator-kreditnyh-kanikul': 'holidays',
  'kalkulyator-psk-mikrozayma': 'annualCost',
  'stoimost-prodleniya-mfo': 'extension',
};

export async function CalculatorTool({ slug, pageSlug }: { slug: string; pageSlug: string }) {
  const variant = variants[slug];
  if (variant) return <GuideCalculator kind={variant} />;
  const today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);

  switch (slug) {
    case 'mfo-ili-kreditnaya-karta':
    case 'kalkulyator-kreditnoy-karty': {
      const [mfoOffers, creditCards] = await Promise.all([loadMfoCatalog(), loadPartnerOffers(['credit_card'])]);
      return <LoanCardComparison mfoOffers={mfoOffers ?? []} creditCards={creditCards ?? []} pageSlug={pageSlug} metrikaCounterId={getMetrikaCounterId()} />;
    }
    case 'konstruktor-zayavleniy':
    case 'vozvrat-strahovki-mfo':
      return <DocumentBuilder />;
    case 'proverka-bazy-cb-161-fz':
    case 'proverka-samozapreta-i-ebs':
      return <div id="tool"><EligibilityCheck today={today} /></div>;
    case 'dlinnyi-zaim-il':
      return <div id="tool"><OverdueSimulator contractDate={today} termDays={90} zeroPercent={false} /></div>;
    case 'kalkulyator-limita-100-procentov':
    case 'kalkulyator-peni-i-neustoyki':
      return <div id="tool" className="mt-6"><MfoCalculator metrikaCounterId={null} /></div>;
    default:
      return <div id="tool"><PseoTextLink href={calculatorPaths.mfo_cap}>Открыть калькулятор переплаты</PseoTextLink></div>;
  }
}
