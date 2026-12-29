import { listPublishedPages } from '@/lib/pseo/load-page';
import type { PublishedPage } from '@/lib/pseo/page-record';
import {
  calculatorPaths,
  clusterPaths,
  comparisonPath,
  documentBuilderPaths,
  pseoPath,
} from '@/lib/pseo/urls';
import { PseoTextLink } from './pseo-page';

const existingCalculators = [
  { href: calculatorPaths.bfl, label: 'Калькулятор банкротства' },
  { href: calculatorPaths.mfo_cap, label: 'Проверка переплаты' },
  { href: calculatorPaths.mfo_scoring, label: 'Подбор займа' },
  { href: calculatorPaths.mfo_eligibility, label: 'Проверка условий онлайн-займа по 545-ФЗ' },
  { href: calculatorPaths.fssp_pm, label: 'Калькулятор удержаний ФССП и сохранения ПМ (2027)' },
  { href: calculatorPaths.mfo_checker, label: 'Проверка МФО по реестру и чёрному списку ЦБ РФ' },
];

export async function guideContext(page: PublishedPage, cluster: 'scenario' | 'calculator' | 'mfo_intent', slug: string) {
  const [scenarios, calculators, intents] = await Promise.all([
    listPublishedPages('scenario'), listPublishedPages('calculator'), listPublishedPages('mfo_intent'),
  ]);
  const scenarioCalculator = page.contentJson.kind === 'scenario' ? page.contentJson.relatedCalculator : '';
  const hasCreditCards = page.filterRulesJson.categories.includes('credit_card');
  const comparison = calculators.find((item) => pseoPath('calculator', item.slug) === comparisonPath);
  const storedCalculator = calculators.find((item) => item.slug === scenarioCalculator);
  const guideLink = scenarioCalculator ? (
    storedCalculator ? { href: pseoPath('calculator', storedCalculator.slug), label: storedCalculator.page.h1 }
      : existingCalculators.find(({ href }) => href === pseoPath('calculator', scenarioCalculator))
  ) : undefined;
  const contextLink = cluster === 'scenario' ? guideLink ?? existingCalculators[1]
    : cluster === 'mfo_intent' && comparison
      ? { href: comparisonPath, label: 'Сравнить переплату по займу и кредитной карте' }
      : cluster === 'calculator' && page.contentJson.kind === 'calculator' ? { href: '#tool', label: 'Перейти к расчёту или инструменту' }
        : undefined;

  const relatedScenarios = scenarios.filter((item) => item.slug !== slug && item.page.contentJson.kind === 'scenario' &&
    item.page.contentJson.relatedCalculator === (scenarioCalculator || slug));
  const cardIntents = intents.filter((item) => item.slug !== slug && item.page.filterRulesJson.categories.includes('credit_card'));
  const scenarioItems = [...relatedScenarios, ...scenarios.filter((item) => item.slug !== slug && !relatedScenarios.includes(item))];
  const primaryScenarios = cluster === 'mfo_intent' && /prosrochk|dolgi/u.test(slug)
    ? scenarioItems.sort((a, b) => Number(/kollektor|kanikul|limita/u.test(b.slug)) - Number(/kollektor|kanikul|limita/u.test(a.slug)))
    : scenarioItems;
  const showMfoCheckerLink =
    cluster === 'scenario' &&
    /ebs|biometr|nelegal|moshenn|mfo|broker|kreditor/u.test(slug) &&
    contextLink?.href !== calculatorPaths.mfo_checker;

  const contextualDocLinks: Array<{ href: string; label: string }> = [];
  if (cluster === 'scenario') {
    if (/fssp|pristav|prikaz|st-46|arest|prozhitochn/u.test(slug)) {
      contextualDocLinks.push(
        {
          href: documentBuilderPaths['otmena-sudebnogo-prikaza'],
          label: 'Возражение об отмене судебного приказа (Word / PDF)',
        },
        {
          href: documentBuilderPaths['sohranenie-pm-cherez-sud'],
          label: 'Заявление в суд о сохранении ПМ с иждивенцами (Word / PDF)',
        },
      );
    }
    if (/kollektor|zvonk|sms|230-fz|ugroz/u.test(slug)) {
      contextualDocLinks.push({
        href: documentBuilderPaths['otkaz-ot-zvonkov-kollektorov'],
        label: 'Заявление об отказе от звонков коллекторов и 3-м лицам (Word / PDF)',
      });
    }
  }

  const showPrescoringLink =
    cluster === 'calculator' &&
    (slug === 'raschet-pdn' ||
      slug === 'proverka-samozapreta-i-ebs' ||
      slug === 'proverka-bazy-cb-161-fz');

  const links = [
    ...(showPrescoringLink
      ? [{ href: calculatorPaths.mfo_scoring, label: 'Подбор займа и онлайн-прескоринг шансов (без паспорта и БКИ)' }]
      : []),
    ...(showMfoCheckerLink
      ? [{ href: calculatorPaths.mfo_checker, label: 'Проверить МФО по реестру и чёрному списку ЦБ РФ' }]
      : []),
    ...contextualDocLinks,
    ...primaryScenarios.slice(0, 3).map((item) => ({ href: pseoPath('scenario', item.slug), label: item.page.h1 })),
    ...cardIntents.slice(0, hasCreditCards ? 3 : 1).map((item) => ({ href: pseoPath('mfo_intent', item.slug), label: item.page.h1 })),
    ...(scenarios.length ? [{ href: clusterPaths.scenario, label: 'Все инструкции' }] : []),
    ...(calculators.length ? [{ href: clusterPaths.calculator, label: 'Все калькуляторы и инструменты' }] : []),
    ...(cluster !== 'mfo_intent' && intents.length ? [{ href: clusterPaths.mfo_intent, label: 'Подборки займов' }] : []),
  ];
  return {
    contextLink,
    links: links.length > 0 && (
      <nav aria-label="По теме" className="mt-8 border-t border-slate-200 pt-4">
        <h2 className="text-xl font-semibold">По теме</h2>
        <ul>{links.map(({ href, label }) => <li key={href}><PseoTextLink href={href}>{label}</PseoTextLink></li>)}</ul>
      </nav>
    ),
  };
}
