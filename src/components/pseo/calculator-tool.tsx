import Link from 'next/link';
import { MfoCalculator } from '@/app/kalkulyator/pereplata-mfo/mfo-calculator';
import { EligibilityCheck } from '@/app/kalkulyator/proverka-545-fz/eligibility-check';
import { CardPrescoring } from '@/components/calculators/card-prescoring';
import { OverdueSimulator } from '@/components/mfo/overdue-simulator';
import { DocumentBuilder } from '@/components/tools/document-builder';
import { GuideCalculator } from '@/components/tools/guide-calculator';
import { LoanCardComparison } from '@/components/tools/loan-card-comparison';
import { loadPrescoringOfferCatalog } from '@/lib/calculators/load-prescoring-offers';
import type { GuideCalculation } from '@/lib/finance/guide-calculations';
import { getMetrikaCounterId } from '@/lib/env';
import { loadPartnerOffers } from '@/lib/load-partner-offers';
import { loadMfoCatalog } from '@/lib/mfo/load-catalog';
import { calculatorPaths, documentBuilderPaths } from '@/lib/pseo/urls';
import { PseoTextLink } from './pseo-page';
import { SchemaWebApplication } from './schema-page';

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
    case 'mfo-ili-kreditnaya-karta': {
      const [mfoOffers, creditCards] = await Promise.all([loadMfoCatalog(), loadPartnerOffers(['credit_card'])]);
      return <LoanCardComparison mfoOffers={mfoOffers} creditCards={creditCards} pageSlug={pageSlug} metrikaCounterId={getMetrikaCounterId()} />;
    }
    case 'kalkulyator-kreditnoy-karty': {
      const [offers, mfoOffers, creditCards] = await Promise.all([
        loadPrescoringOfferCatalog(),
        loadMfoCatalog(),
        loadPartnerOffers(['credit_card']),
      ]);
      const metrikaCounterId = getMetrikaCounterId();
      return (
        <div className="space-y-6">
          <SchemaWebApplication
            name="Калькулятор кредитной карты и онлайн-прескоринг лимита"
            description="Бесплатная оценка шансов на одобрение кредитной карты по ПДН (5% от лимитов), двойная шкала МФО vs карты и расчёт процентов."
            path="/kalkulyator/kalkulyator-kreditnoy-karty"
          />
          <CardPrescoring
            todayIso={today}
            metrikaCounterId={metrikaCounterId}
            pageSlug={pageSlug}
            offers={offers}
          />
          <details className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            <summary className="min-h-11 cursor-pointer py-1 text-lg font-semibold text-teal-900">
              Калькулятор процентов и сравнение переплаты (кредитная карта vs МФО)
            </summary>
            <LoanCardComparison
              mfoOffers={mfoOffers}
              creditCards={creditCards}
              pageSlug={pageSlug}
              metrikaCounterId={metrikaCounterId}
            />
          </details>
        </div>
      );
    }
    case 'konstruktor-zayavleniy':
      return <DocumentBuilder />;
    case 'vozvrat-strahovki-mfo':
      return (
        <div className="space-y-4">
          <div className="mt-6 max-w-3xl rounded-2xl border border-teal-200 bg-teal-50/70 p-4 text-sm text-teal-950">
            <p className="font-semibold">Нужен готовый файл Word (.docx) или PDF с авторасчётом 30 дней охлаждения?</p>
            <p className="mt-1 text-slate-700">
              Откройте интерактивный конструктор — форма подставит статьи ФЗ № 353-ФЗ и ст. 32 ЗоЗПП и соберёт файл прямо в браузере без отправки ПДн.
            </p>
            <Link
              href={documentBuilderPaths['vozvrat-strahovki-mfo']}
              className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white hover:bg-teal-900"
            >
              Собрать заявление на возврат страховки (Word / PDF)
            </Link>
          </div>
          <DocumentBuilder />
        </div>
      );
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
