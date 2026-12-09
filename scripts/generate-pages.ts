import '../src/lib/load-env';
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { getEnv } from '../src/lib/env';
import { z } from 'zod';
import cities from '../src/db/seed-cities.json';
import rawIntents from '../src/db/seed-mfo-intents.json';
import { intentSeed } from './seed-catalog';
import { generateStructured, type StructuredCallParams } from '../src/lib/llm';
import { LEGAL_EVIDENCE_REGISTRY } from '../src/lib/content/evidence';
import { validateClaimsAgainstEvidence, type FactGuardOfferPromo } from '../src/lib/content/fact-guard';
import { assertNoBlockedBrands, isMisleadingPromiseText } from '../src/lib/firewall-guard';
import { estimateNewStandardMfoRepayment } from '../src/lib/finance/mfo-cap';
import {
  PseoPageContentSchema,
  MfoIntentPageSchema,
  GuidePageSchema,
  buildGuidePrompt,
  buildCityBflPrompt,
  buildMfoIntentPrompt,
  mfoAccrualCapDescription,
} from '../src/lib/schemas/pseo-page';
import { pageFilterRulesSchema } from '../src/lib/pseo/page-record';
import { cityPreviewFile, mfoPreviewFile, parsePageBatch, previewPath, validatePseoData,
  cityPreviewSchema, mfoPreviewSchema, guidePreviewSchema, type CityPreview, type MfoPreview, type GuidePreview } from './pseo-batch';
import { selectT518Wave, t518PreviewFile, t518Wave } from './t5-18-wave';
import { guideFacts } from './guide-facts';
import { assertUniqueCopy } from './pseo-uniqueness';

function collectAllTextBlocks(parsed: Record<string, unknown>): string[] {
  const blocks: string[] = [];
  const stringArrayFields = [
    'keyTakeaways',
    'pitfalls',
    'selectionCriteria',
    'borrowingPitfalls',
    'steps',
    'cautions',
  ] as const;

  for (const field of stringArrayFields) {
    const val = parsed[field];
    if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string') blocks.push(item);
      }
    }
  }

  if (Array.isArray(parsed.comparisonRows)) {
    for (const row of parsed.comparisonRows) {
      if (row && typeof row === 'object') {
        const r = row as { criterion?: unknown; mfcOption?: unknown; courtOption?: unknown };
        blocks.push(String(r.criterion ?? ''), String(r.mfcOption ?? ''), String(r.courtOption ?? ''));
      }
    }
  }

  if (Array.isArray(parsed.faq)) {
    for (const f of parsed.faq) {
      if (f && typeof f === 'object') {
        const item = f as { question?: unknown; answer?: unknown };
        blocks.push(String(item.question ?? ''), String(item.answer ?? ''));
      }
    }
  }

  return blocks;
}

async function generatePage<T extends z.ZodType>(
  slug: string,
  params: StructuredCallParams<T>,
  guardContext?: { activePromos?: readonly FactGuardOfferPromo[]; expectedH1?: string },
): Promise<z.infer<T>> {
  try {
    const parsed = await generateStructured(params) as Record<string, unknown>;
    const title = typeof parsed.title === 'string' ? parsed.title : '';
    const description = typeof parsed.description === 'string' ? parsed.description : '';
    const h1 = guardContext?.expectedH1 ?? (typeof parsed.h1 === 'string' ? parsed.h1 : '');
    const introLead = typeof parsed.introLead === 'string' ? parsed.introLead : '';

    const guard = validateClaimsAgainstEvidence({
      canonicalPath: `/${slug}`,
      title,
      description,
      h1,
      introLead,
      allTextBlocks: collectAllTextBlocks(parsed),
      activePromos: guardContext?.activePromos ?? [],
    });
    if (!guard.valid) {
      throw new Error(`Fact guard violation for ${slug}: ${guard.violations.join('; ')}`);
    }
    if (guard.warnings.length > 0) {
      console.warn(`[fact-guard] ${slug}: ${guard.warnings.join('; ')}`);
    }
    return parsed as z.infer<T>;
  } catch (error) {
    if (error instanceof z.ZodError) {
      const fields = error.issues.map((issue) => issue.path.join('.') || 'record');
      throw new Error(`Invalid generated content for ${slug}: ${fields.join(', ')}`);
    }
    throw error;
  }
}

type CallOptions = Pick<StructuredCallParams<z.ZodType>, 'maxCompletionTokens' | 'onUsage'> & {
  feedback?: string;
  activePromos?: readonly FactGuardOfferPromo[];
};

const cityFocus = [
  'проверка возможности внесудебной подачи по материалам исполнительного производства',
  'поиск нужного суда и подготовка описи документов перед судебной подачей',
  'долг перед несколькими кредиторами и составление полного списка обязательств',
  'оценка доступных денег на процедуру и расходов на публикации',
  'выбор маршрута при недостаточности имущества и нестабильном доходе',
  'проверка документов до подачи, когда размер долга находится у границы диапазона МФЦ',
  'действия после возврата заявления и повторная проверка условий подачи',
  'документы о доходе и иждивенцах, подготовка бюджета на время процедуры',
  'сопоставление долга из кредитной истории и сведений исполнительного производства',
];

async function generateCity(city: (typeof cities)[number], options: CallOptions): Promise<CityPreview> {
  const slug = `bankrotstvo-${city.slug}`;
  const focus = city.slug === 'zlatoust'
    ? 'разбор записей об одном долге у банка и коллекторской компании перед подачей, сверка уведомления об уступке и описи приложений'
    : cityFocus[cities.indexOf(city) % cityFocus.length];
  const { system, user } = buildCityBflPrompt(city, focus);
  const mockData = {
    title: `Банкротство физлиц ${city.cityPrepositional} — калькулятор списания долгов`,
    description: `Банкротство ${city.cityPrepositional}: анонимная проверка условий МФЦ и суда, оценка обязательных расходов и рисков по 127-ФЗ.`,
    h1: `Банкротство физических лиц ${city.cityPrepositional}`,
    introLead: `Проверьте, подходит ли банкротство через МФЦ или через суд. Для бесплатной процедуры в МФЦ долг должен составлять от 25 000 до 1 000 000 ₽ и должно выполняться хотя бы одно из условий закона. Судебные дела рассматривает ${city.arbitrationCourtName}.`,
    keyTakeaways: [
      `Дела о судебном банкротстве рассматривает ${city.arbitrationCourtName}.`,
      'При подаче заявления самим должником госпошлина составляет 0 ₽, обязательный депозит управляющему — 25 000 ₽.',
      'Единственное пригодное для проживания жильё обычно защищено от взыскания. Для ипотечного жилья действуют особые правила.',
    ],
    comparisonRows: [
      { criterion: 'Сумма долга', mfcOption: '25 000 – 1 000 000 ₽', courtOption: 'При добровольной подаче учитываются признаки неплатёжеспособности или недостаточности имущества' },
      { criterion: 'Обязательные затраты', mfcOption: '0 ₽', courtOption: '25 000 ₽ управляющему за процедуру и расходы, в том числе на публикации' },
      { criterion: 'Срок процедуры', mfcOption: '6 месяцев при штатном завершении', courtOption: 'Зависит от процедур и обстоятельств дела' },
    ],
    pitfalls: [
      'Продажа или дарение автомобиля и недвижимости родственникам за последние 3 года часто оспариваются в суде.',
      'Алименты и возмещение вреда здоровью списанию не подлежат даже после завершения процедуры.',
      'Наличие закрытого исполнительного производства ФССП по п. 4 ч. 1 ст. 46 обязательно для базового сценария МФЦ.',
    ],
    faq: [
      {
        question: `Куда подавать заявление на судебное банкротство ${city.cityPrepositional}?`,
        answer: `Заявление подаётся в ${city.arbitrationCourtName} по адресу: ${city.arbitrationCourtAddress}. Подать пакет документов можно лично, почтой или онлайн через систему «Мой Арбитр».`,
      },
      {
        question: 'Сколько денег оставляют должнику во время процедуры?',
        answer: `При реализации имущества учитывают прожиточный минимум должника и иждивенцев. Сумма ${city.livingWageRub.toLocaleString('ru-RU')} ₽ приведена как региональный ориентир.`,
      },
      {
        question: 'Списываются ли долги по микрозаймам МФО?',
        answer: `Задолженность по микрозаймам может быть списана при банкротстве. ${mfoAccrualCapDescription}`,
      },
      {
        question: 'Заберут ли единственную квартиру?',
        answer: 'Единственное пригодное жильё обычно защищено от взыскания. Если оно в ипотеке, кредитор может обратить на него взыскание. В отдельных случаях жильё позволяет сохранить соглашение с залоговым кредитором.',
      },
    ],
  };

  const generated = await generatePage(slug, {
    system,
    user: options.feedback ? `${user}\n\n${options.feedback}` : user,
    schema: PseoPageContentSchema,
    mockData,
    ...options,
  });

  return {
    slug,
    cluster: 'bfl_city',
    geoSlug: city.slug,
    data: { kind: 'bfl', ...generated },
  };
}

type IntentSeed = ReturnType<typeof selectT518Wave>['intents'][number];
type GuideSeed = ReturnType<typeof selectT518Wave>['scenarios' | 'calculators'][number];

async function generateIntent(intent: Pick<IntentSeed, 'slug' | 'h1' | 'intentGroup' | 'targetAmountRub' | 'targetTermDays' | 'filterRules'>
  & Partial<Pick<IntentSeed, 'locale' | 'translationOf' | 'intentTags' | 'mainKeyword'>>, options: CallOptions): Promise<MfoPreview> {
  const slug = `zaimy-${intent.slug}`;
  const filterRules = validatePseoData(pageFilterRulesSchema, intent.filterRules, slug);
  if (intent.intentTags?.includes('non_resident')) filterRules.nonResidentOnly = true;
  const amount = intent.targetAmountRub;
  const term = intent.targetTermDays;
  const {
    estimatedReturnRub: legalStandardReturnRub,
    legalMaxCapTotalRub,
  } = estimateNewStandardMfoRepayment(amount, term);

  const focus = {
    'grazhdanam-sng': 'Проверка анкеты по расхождению транслитерации в миграционных документах и российских сервисах, сроки действия документов, ручное уточнение гражданства. Сделай каждый блок о разных ошибках сопоставления данных. Не перечисляй общие лимиты МФО, страны или ограничения для конкретных видов разрешений.',
    'refinansirovanie-mikrozaymov-s-plohoy-ki': 'Сверка ошибочной записи БКИ о закрытых микрозаймах после уступки и получение справки о нулевом остатке. Покажи на каждом шаге, как собрать раздельные подтверждения от текущего и исходного кредитора и задать адресный вопрос о рефинансировании.',
  }[intent.slug];
  const { system, user } = buildMfoIntentPrompt({
    slug: intent.slug,
    h1: intent.h1,
    intentGroup: intent.intentGroup,
    targetAmountRub: amount,
    targetTermDays: term,
    legalStandardReturnRub,
    legalMaxCapTotalRub,
    filterRules,
    topic: intent.mainKeyword,
    focus,
    locale: intent.locale,
    nonResident: intent.intentTags?.includes('non_resident'),
    creditCard: filterRules.categories.includes('credit_card'),
  });

  const mockData = {
    title: `${intent.h1} — скоринг и подбор`,
    description: `${intent.h1}. Проверьте шансы на одобрение, сравните условия и рассчитайте сумму к возврату.`,
    h1: intent.h1,
    introLead: `Сравните условия для суммы ${amount.toLocaleString('ru-RU')} ₽ на ${term} дн. Для обычного займа с одним платежом при ставке 0,8% в день расчётная сумма к возврату без просрочки и допуслуг составляет ${legalStandardReturnRub.toLocaleString('ru-RU')} ₽. Перед заявкой проверьте ставку и график в договоре.`,
    selectionCriteria: [
      'Проверьте кредитора в реестре Банка России и сравните полную стоимость кредита (ПСК) в договорах.',
      'При подборе учитываются сумма, срок, способ получения и применимость условий к вашей заявке.',
      `По новому обычному займу на ${amount.toLocaleString('ru-RU')} ₽ сроком не более года лимит по договору с учётом основного долга составляет ${legalMaxCapTotalRub.toLocaleString('ru-RU')} ₽.`,
    ],
    borrowingPitfalls: [
      'Снимайте предустановленные галочки страховок, телемедицины и платного СМС-информирования на этапе подписания СМС-кодом.',
      'При просрочке льготная ставка может перестать действовать. Проверьте условия акции и порядок начисления процентов в договоре.',
      'Если уже есть несколько просроченных займов, проверьте, хватит ли бюджета на новый платёж. Калькулятор банкротства поможет оценить основания по 127-ФЗ.',
    ],
    faq: [
      {
        question: `Сколько реально придётся вернуть при сумме ${amount.toLocaleString('ru-RU')} ₽ на ${term} дн.?`,
        answer: `При действующей акции 0%, своевременном погашении и без допуслуг нужно вернуть ${amount.toLocaleString('ru-RU')} ₽. При 0,8% в день расчёт для обычного займа с одним платежом без допуслуг и просрочки даёт ${legalStandardReturnRub.toLocaleString('ru-RU')} ₽.`,
      },
      {
        question: 'Что делать, если МФО списала деньги за навязанную страховку или подписку?',
        answer: 'По ст. 7 353-ФЗ для новых займов предусмотрено 30 календарных дней со дня согласия на допуслугу, чтобы подать заявление об отказе. Сумма возврата зависит от вида услуги и объёма её оказания.',
      },
      {
        question: 'Передаёт ли сайт мои паспортные данные в МФО?',
        answer: 'Нет. Скоринг и калькулятор переплаты на сайте полностью анонимны — ФИО, паспорт и телефон вы вводите только на официальном сайте выбранной МФО.',
      },
      {
        question: 'Какую максимальную сумму МФО может начислить при просрочке?',
        answer: `${mfoAccrualCapDescription} По новому договору на ${amount.toLocaleString('ru-RU')} ₽ предел с основным долгом составляет ${legalMaxCapTotalRub.toLocaleString('ru-RU')} ₽.`,
      },
    ],
  };

  const seedZeroPromos: readonly FactGuardOfferPromo[] =
    getEnv().LLM_MOCK_MODE === 'true' && (filterRules.zeroPercentOnly || intent.slug === 'pod-0-procentov' || intent.h1.includes('0%'))
      ? [{
          offerSlug: 'mock-zero-promo',
          pskPct: 0,
          retrievedAt: LEGAL_EVIDENCE_REGISTRY[0]?.retrievedAt ?? '2026-12-09T00:00:00.000Z',
          ttlDays: 3650,
        }]
      : (options.activePromos ?? []);

  const generated = await generatePage(slug, {
    system,
    user: options.feedback ? `${user}\n\n${options.feedback}` : user,
    schema: MfoIntentPageSchema,
    mockData,
    ...options,
  }, { activePromos: seedZeroPromos, expectedH1: intent.h1 });

  return {
    slug,
    cluster: 'mfo_intent',
    filterRules,
    data: {
      kind: 'mfo_intent',
      ...generated,
      h1: intent.h1,
      locale: intent.locale,
      translationOf: intent.translationOf,
      costExample: {
        amountRub: amount,
        termDays: term,
        zeroPercentReturnRub: amount,
        standardRateReturnRub: legalStandardReturnRub,
        legalMaxCapTotalRub,
      },
    },
  };
}

async function generateGuide(seed: GuideSeed, options: CallOptions): Promise<GuidePreview> {
  const slug = `${seed.url.slice(1).replace('/', '-')}`;
  const { system, user } = buildGuidePrompt(seed, guideFacts(seed.slug));
  const generated = await generatePage(slug, {
    ...options, system, user: options.feedback ? `${user}\n\n${options.feedback}` : user, schema: GuidePageSchema,
  });
  const filterRules = pageFilterRulesSchema.parse({ categories: [], defaultCalculator: 'mfo_cap' });
  return seed.cluster === 'scenario'
    ? { slug, cluster: seed.cluster, filterRules, data: { ...generated, kind: seed.cluster, relatedCalculator: seed.relatedCalculator } }
    : { slug, cluster: seed.cluster, filterRules, data: { ...generated, kind: seed.cluster } };
}

const defaultCheckpointFile = '.pseo-generation.json';
const checkpointSchema = z.object({
  model: z.string(),
  source: z.enum(['mock', 'llm']),
  pages: z.array(z.union([cityPreviewSchema, mfoPreviewSchema, guidePreviewSchema])),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
});

function writeJson(file: string, value: unknown) {
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  fs.renameSync(temporary, file);
}

function boundedInteger(value: string | undefined, min: number, max: number, fallback: number) {
  return value === undefined ? fallback : z.coerce.number().int().min(min).max(max).parse(value);
}

async function main() {
  const { values } = parseArgs({ options: {
    cluster: { type: 'string' }, slugs: { type: 'string', multiple: true }, resume: { type: 'boolean' },
    limit: { type: 'string' }, retries: { type: 'string' }, concurrency: { type: 'string' },
    'max-completion-tokens': { type: 'string' }, wave: { type: 'string' },
  } });
  const wave = z.literal(t518Wave).optional().parse(values.wave);
  const checkpointFile = wave ? '.pseo-generation-t5-18.json' : defaultCheckpointFile;
  const cluster = z.enum(['bfl_city', 'mfo_intent', 'calculator', 'scenario']).optional().parse(values.cluster);
  const limit = boundedInteger(values.limit, 1, 1000, 1000);
  const retries = boundedInteger(values.retries, 0, 6, 3);
  const concurrency = boundedInteger(values.concurrency, 1, 6, 3);
  const maxCompletionTokens = boundedInteger(values['max-completion-tokens'], 500, 8192, 4000);
  const slugs = values.slugs?.flatMap((value) => value.split(',').map((slug) => slug.trim()));
  const waveSeeds = wave ? selectT518Wave() : undefined;
  const intents = z.array(intentSeed).parse(rawIntents);
  assertNoBlockedBrands(JSON.stringify({ cities, intents }), 'pSEO seeds');
  const existingIntents = intents.filter(({ wave }) => wave === 'existing_55');
  const env = getEnv();
  const source = env.LLM_MOCK_MODE === 'true' ? 'mock' : 'llm';
  const jobs = [
    ...(wave ? [] : cities).map((city) => ({ cluster: 'bfl_city', slug: `bankrotstvo-${city.slug}`, inputSlug: city.slug,
      generate: (options: CallOptions) => generateCity(city, options) })),
    ...(waveSeeds?.intents ?? existingIntents).map((intent) => ({ cluster: 'mfo_intent', slug: `zaimy-${intent.slug}`, inputSlug: intent.slug,
      generate: (options: CallOptions) => generateIntent(intent, options) })),
    ...[...(waveSeeds?.scenarios ?? []), ...(waveSeeds?.calculators ?? [])].map((seed) => ({
      cluster: seed.cluster, slug: seed.url.slice(1).replace('/', '-'), inputSlug: seed.slug,
      generate: (options: CallOptions) => generateGuide(seed, options),
    })),
  ].filter((job) => cluster === undefined || job.cluster === cluster);
  for (const slug of slugs ?? []) {
    if (!wave && cluster !== 'bfl_city' && intents.some((intent) => intent.wave !== 'existing_55' && (intent.slug === slug || `zaimy-${intent.slug}` === slug))) {
      throw new Error(`Page seed is planned for a later publication wave: ${slug}`);
    }
    if (!jobs.some((job) => job.slug === slug || job.inputSlug === slug)) throw new Error(`Unknown page slug: ${slug}`);
  }
  const selected = jobs.filter((job) => !slugs || slugs.includes(job.slug) || slugs.includes(job.inputSlug));
  const checkpoint = values.resume && fs.existsSync(checkpointFile)
    ? checkpointSchema.parse(JSON.parse(fs.readFileSync(checkpointFile, 'utf8')))
    : { model: env.LLM_MODEL, source, pages: [], inputTokens: 0, outputTokens: 0 } satisfies z.infer<typeof checkpointSchema>;
  if (checkpoint.source !== source || checkpoint.model !== env.LLM_MODEL) {
    throw new Error('Resume requires the same source and model as the checkpoint');
  }
  if (!selected.length) throw new Error('No pages matched the selected cluster and wave');
  if (wave && source === 'mock') throw new Error('T5-18 generation requires live LLM mode');
  const output = new Map<string, CityPreview | MfoPreview | GuidePreview>(checkpoint.pages.map((page) => [page.slug, page]));
  const baseline = wave ? parsePageBatch(
    JSON.parse(fs.readFileSync(previewPath(cityPreviewFile), 'utf8')),
    JSON.parse(fs.readFileSync(previewPath(mfoPreviewFile), 'utf8')),
  ) : [];
  const queue = selected.filter((job) => !output.has(job.slug)).slice(0, limit);
  const failures: string[] = [];
  function save() {
    writeJson(checkpointFile, { ...checkpoint, pages: [...output.values()] });
  }
  async function worker() {
    for (let job = queue.shift(); job; job = queue.shift()) {
      let feedback: string | undefined;
      for (let attempt = 0; attempt <= retries; attempt++) {
        try {
          const generated = await job.generate({ feedback, maxCompletionTokens, onUsage: ({ inputTokens, outputTokens }) => {
            checkpoint.inputTokens += inputTokens;
            checkpoint.outputTokens += outputTokens;
          } });
          assertNoBlockedBrands(JSON.stringify(generated), job.slug);
          if (isMisleadingPromiseText(JSON.stringify(generated))) {
            throw new Error(`Invalid generated content for ${job.slug}: phrases about guaranteed approval or debt discharge`);
          }
          const row = generated.cluster === 'bfl_city' ? validatePseoData(cityPreviewSchema, generated, job.slug)
            : generated.cluster === 'mfo_intent' ? validatePseoData(mfoPreviewSchema, generated, job.slug)
              : validatePseoData(guidePreviewSchema, generated, job.slug);
          const existing = [...output.values()];
          if (source === 'llm') {
            assertUniqueCopy([{ slug: row.slug, contentJson: row.data }], [
              ...baseline, ...existing.map((page) => ({ slug: page.slug, contentJson: page.data })),
            ]);
            if (existing.some((page) => page.data.title.normalize('NFKC').toLowerCase() === row.data.title.normalize('NFKC').toLowerCase())) {
              throw new Error('Duplicate title');
            }
          }
          output.set(job.slug, row);
          save();
          console.log(`Validated ${job.slug} (${output.size} saved).`);
          break;
        } catch (error) {
          const status = typeof error === 'object' && error && 'status' in error ? error.status : undefined;
          const fatal = status === 401 || status === 403 || status === 404;
          const canRetry = !fatal && attempt < retries;
          const reason = typeof status === 'number' ? `LLM HTTP ${status}`
            : error instanceof Error && /^(Invalid generated content|Duplicate|Firewall)/u.test(error.message)
              ? error.message.split('\n', 1)[0] ?? 'Invalid or missing LLM response' : 'Invalid or missing LLM response';
          if (error instanceof Error && error.message.startsWith('Duplicate pSEO copy')) {
            const matches = error.message.split('\n').slice(1, 4);
            const avoid = matches.flatMap((line) => {
              const found = /\/([^/ ]+) ↔ ([^/ ]+)\/([^/ ]+)/u.exec(line);
              const [, block, previousSlug, previousBlock] = found ?? [];
              if (!block || !previousSlug || !previousBlock) return [];
              const previous = output.get(previousSlug)?.data ?? baseline.find(({ slug }) => slug === previousSlug)?.contentJson;
              if (!previous) return [];
              const index = Number(previousBlock.split('.').at(-1)) - 1;
              const example = previousBlock.startsWith('faq.answer.') ? previous.faq[index]
                : previousBlock.startsWith('pitfalls.item.') ? ('pitfalls' in previous ? previous.pitfalls : 'borrowingPitfalls' in previous ? previous.borrowingPitfalls : [])[index]
                  : previous[previousBlock as keyof typeof previous];
              return [`Блок ${block}. Выбери другой практический случай и не используй формулировки из этого текста другой страницы: ${JSON.stringify(example)}.`];
            });
            feedback = avoid.join('\n');
          } else if (reason.includes('phrases about guaranteed approval')) {
            feedback = 'Убери любые фразы об одобрении без отказа, гарантиях одобрения, обходе проверок или гарантированном списании. Описывай действия и документы заёмщика.';
          } else if (reason.startsWith('Invalid generated content')) {
            feedback = `Исправь поля, не прошедшие проверку длины или формата: ${reason}. Пиши ячейки таблицы до 90 символов, пункты рисков до 175, описания от 110 до 155.`;
          }
          console.error(`${job.slug}: ${reason}${canRetry ? ' (retrying)' : ''}`);
          save();
          if (!canRetry) {
            failures.push(job.slug);
            if (fatal) queue.length = 0;
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 750 * 2 ** attempt));
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, () => worker()));
  console.log(`Usage (${source}): ${checkpoint.inputTokens} input, ${checkpoint.outputTokens} output tokens.`);
  if (failures.length) throw new Error(`Resume to retry ${failures.join(', ')}`);

  const all = [...output.values()].sort((a, b) => a.slug.localeCompare(b.slug));
  const bflPages = all.filter((page) => page.cluster === 'bfl_city');
  const mfoPages = all.filter((page) => page.cluster === 'mfo_intent');
  const guides = all.filter((page) => page.cluster === 'scenario' || page.cluster === 'calculator');
  parsePageBatch(bflPages, mfoPages, guides);
  const mark = (page: CityPreview | MfoPreview | GuidePreview) => ({ ...page, generation: { source, model: env.LLM_MODEL } });
  if (wave) {
    writeJson(previewPath(t518PreviewFile), { intents: mfoPages.map(mark), guides: guides.map(mark) });
    console.log(`Generated and validated ${mfoPages.length} loan intents and ${guides.length} guides.`);
    return;
  }
  writeJson(previewPath(cityPreviewFile), bflPages.map(mark));
  writeJson(previewPath(mfoPreviewFile), mfoPages.map(mark));
  console.log(`Generated and validated ${bflPages.length} BFL city pages and ${mfoPages.length} MFO intent pages.`);
}

main().catch((error: unknown) => {
  console.error('pSEO generation failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
