import Link from 'next/link';
import { classifyIntentCohort, getRelatedIntents, type IntentCohort } from '@/lib/mfo/related-intents';
import { listPublishedPages } from '@/lib/pseo/load-page';
import type { PublishedPage } from '@/lib/pseo/page-record';
import { calculatorPaths, clusterPaths, comparisonPath, documentBuilderPath, pseoPath } from '@/lib/pseo/urls';

const links = 'inline-flex min-h-11 items-center py-2 font-medium text-teal-800 underline underline-offset-4 hover:text-teal-950';

const COHORT_GROUP_TITLES: Record<Exclude<IntentCohort, 'mfo_core'>, string> = {
  cis: 'Другие подборки для граждан СНГ',
  credit_card: 'Другие подборки кредитных карт',
  refinance: 'Подборки по рефинансированию и кредитам',
  pensioner: 'Займы пенсионерам и на карту МИР',
};

export async function LoanIntentLinks({
  page,
  slug,
  candidates,
}: {
  page: PublishedPage;
  slug: string;
  candidates?: ReadonlyArray<{ slug: string; page: PublishedPage }>;
}) {
  const cohort = classifyIntentCohort(page.filterRulesJson, slug);
  const pool = candidates ?? await listPublishedPages('mfo_intent');
  const { amounts, methods } = getRelatedIntents({ page, slug }, pool);
  const groups = cohort === 'mfo_core'
    ? [
        { title: 'Займы на близкую сумму', items: amounts },
        { title: 'Займы по способу получения', items: methods },
      ]
    : [{ title: COHORT_GROUP_TITLES[cohort], items: amounts }];

  const showComparison = cohort === 'credit_card' || cohort === 'refinance';
  const showFsspCalculator = /fssp|prosrochk|bankrotstv/u.test(slug);
  const showPrescoring = /plohoy-ki|bez-otkaza|prosrochk|bankrotstv/u.test(slug);
  const isBankruptcyLoans = slug === 'posle-bankrotstva';

  return (
    <nav aria-label="Связанные страницы" className="mt-10 max-w-3xl space-y-6 border-t border-slate-200 pt-6">
      <Link href={clusterPaths.mfo_intent} className={links}>Все подборки займов</Link>
      {groups.filter(({ items }) => items.length > 0).map(({ title, items }) => (
        <section key={title}>
          <h2 className="text-xl font-semibold">{title}</h2>
          <ul className="mt-1">
            {items.map(({ slug: targetSlug, h1 }) => (
              <li key={targetSlug}><Link href={pseoPath('mfo_intent', targetSlug)} className={links}>{h1}</Link></li>
            ))}
          </ul>
        </section>
      ))}
      <section>
        <h2 className="text-xl font-semibold">Калькуляторы и инструменты</h2>
        <ul className="mt-1">
          <li><Link href={calculatorPaths.mfo_eligibility} className={links}>Проверить лимиты 545-ФЗ и биометрию ЕБС</Link></li>
          {showPrescoring && (
            <li><Link href={calculatorPaths.mfo_scoring} className={links}>Оценить шансы на одобрение (прескоринг без БКИ)</Link></li>
          )}
          <li><Link href={calculatorPaths.mfo_cap} className={links}>Проверить переплату по микрозайму</Link></li>
          {showFsspCalculator && (
            <li><Link href={calculatorPaths.fssp_pm} className={links}>Рассчитать удержание ФССП и сохранение ПМ (2027)</Link></li>
          )}
          <li><Link href={documentBuilderPath} className={links}>Конструктор заявлений в МФО и ЦБ РФ</Link></li>
          <li><Link href={calculatorPaths.bfl} className={links}>Проверить основания для банкротства</Link></li>
          {isBankruptcyLoans && (
            <>
              <li><Link href={pseoPath('mfo_intent', 'kreditnye-karty-posle-bankrotstva')} className={links}>Кредитные карты после банкротства</Link></li>
              <li><Link href={pseoPath('mfo_intent', 's-vysokim-odobreniem')} className={links}>Займы с высоким одобрением</Link></li>
              <li><Link href="/mfo/bez-zhalob" className={links}>Справочник МФО без жалоб в ЦБ РФ</Link></li>
              <li><Link href="/mfo/mkk" className={links}>Реестр МКК без обязательной ЕБС до 2027</Link></li>
            </>
          )}
          {showComparison && (
            <li><Link href={comparisonPath} className={links}>Сравнить микрозайм и кредитную карту</Link></li>
          )}
        </ul>
      </section>
    </nav>
  );
}
