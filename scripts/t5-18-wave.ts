import type { ImportedPage } from './pseo-batch';
import { readSeedCatalog } from './seed-catalog';

export const t518Wave = 'T5-18';
export const t518PreviewFile = 'generated-t5-18-pages.json';

export function selectT518Wave() {
  const { intents, scenarios, calculators } = readSeedCatalog();
  // The roadmap expanded after the catalog was compiled. Pull these rows forward.
  const priorityIntents = new Set([
    'grazhdanam-belarusi', 'novye-mfo-po-sbp', 'novye-mfo-na-kartu-mir', '15000-novye-mfo',
    '30000-novye-mfo', 'kreditnye-karty-s-dostavkoy', 'kreditnye-karty-120-dney',
    'kreditnye-karty-s-besplatnym-obsluzhivaniem',
  ]);
  const priorityCalculators = new Set([
    'kalkulyator-psk-mikrozayma', 'kalkulyator-kreditnyh-kanikul', 'proverka-samozapreta-i-ebs',
    'kalkulyator-peni-i-neustoyki',
  ]);
  const priorityScenarios = new Set([
    'zakon-545-fz-o-mikrozaymah', 'obyazatelnaya-biometriya-ebs-mfo-2027', 'otkaz-po-ebs-prichiny-i-reshenie',
    'otkaz-iz-za-bazy-cb-fincert', 'kak-vyyti-iz-bazy-cb-161-fz', 'sravnenie-kreditki-i-dlinnogo-zayma-il',
  ]);
  const deferredScenarios = new Set([
    'kak-nayti-sudebnyy-prikaz-po-nomeru', 'zapis-na-priem-k-pristavu-gosuslugi', 'kakie-karty-i-banki-vidyat-pristavy',
    'kak-chasto-obnovlyaetsya-kreditnaya-istoriya', 'zakon-218-fz-o-kreditnyh-istoriyah', 'bankrotstvo-cherez-mfc-usloviya-2026',
  ]);
  const selectedScenarios = scenarios.filter((entry) =>
    priorityScenarios.has(entry.slug) || (entry.wave === t518Wave && !deferredScenarios.has(entry.slug)));
  return {
    intents: intents.filter((entry) => entry.wave === t518Wave || priorityIntents.has(entry.slug)),
    scenarios: selectedScenarios,
    calculators: calculators.filter((entry) => entry.wave === t518Wave || priorityCalculators.has(entry.slug)),
  };
}

export function t518Path(seed: { url: string }) {
  return seed.url.slice(1).replace('/', '-');
}

export function assertT518Wave(rows: ImportedPage[]) {
  const { intents, scenarios, calculators } = selectT518Wave();
  if (intents.length !== 80 || scenarios.length !== 30 || calculators.length !== 15) {
    throw new Error('Expected T5-18 seed counts of 80 loan intents, 30 scenarios and 15 calculators');
  }
  const expected = new Map([...intents, ...scenarios, ...calculators].map((seed) => [t518Path(seed), seed]));
  if (rows.length !== expected.size || rows.some((row) => expected.get(row.slug)?.cluster !== row.cluster)) {
    throw new Error('Incomplete or unexpected T5-18 batch. Expected exactly 125 selected URL slugs.');
  }
  for (const row of rows) {
    const seed = expected.get(row.slug);
    if (seed?.cluster === 'mfo_intent') {
      if (row.contentJson.kind !== 'mfo_intent' || (row.contentJson.locale ?? 'ru') !== seed.locale ||
        row.contentJson.translationOf !== seed.translationOf ||
        JSON.stringify(row.filterRulesJson.categories) !== JSON.stringify(seed.filterRules.categories) ||
        row.filterRulesJson.targetAmountRub !== seed.targetAmountRub || row.filterRulesJson.targetTermDays !== seed.targetTermDays ||
        (seed.intentTags.includes('non_resident') && !row.filterRulesJson.nonResidentOnly)) {
        throw new Error(`Intent differs from approved seed data: ${row.slug}`);
      }
    }
    if (seed?.cluster === 'scenario' && row.contentJson.kind === 'scenario' && row.contentJson.relatedCalculator !== seed.relatedCalculator) {
      throw new Error(`Scenario calculator differs from approved seed data: ${row.slug}`);
    }
  }
  return [...expected.values()].map(({ url }) => url).sort();
}
