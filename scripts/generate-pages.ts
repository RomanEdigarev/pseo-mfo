import '../src/lib/load-env';
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { getEnv } from '../src/lib/env';
import { z } from 'zod';
import cities from '../src/db/seed-cities.json';
import intents from '../src/db/seed-mfo-intents.json';
import { generateStructured, type StructuredCallParams } from '../src/lib/llm';
import { assertNoBlockedBrands, isMisleadingPromiseText } from '../src/lib/firewall-guard';
import { estimateNewStandardMfoRepayment } from '../src/lib/finance/mfo-cap';
import {
  PseoPageContentSchema,
  MfoIntentPageSchema,
  buildCityBflPrompt,
  buildMfoIntentPrompt,
  mfoAccrualCapDescription,
} from '../src/lib/schemas/pseo-page';
import { pageFilterRulesSchema } from '../src/lib/pseo/page-record';
import { cityPreviewFile, mfoPreviewFile, parsePageBatch, previewPath, validatePseoData,
  cityPreviewSchema, mfoPreviewSchema, type CityPreview, type MfoPreview } from './pseo-batch';
import { assertUniqueCopy } from './pseo-uniqueness';

async function generatePage<T extends z.ZodType>(slug: string, params: StructuredCallParams<T>): Promise<z.infer<T>> {
  try {
    return await generateStructured(params);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const fields = error.issues.map((issue) => issue.path.join('.') || 'record');
      throw new Error(`Invalid generated content for ${slug}: ${fields.join(', ')}`);
    }
    throw error;
  }
}

type CallOptions = Pick<StructuredCallParams<z.ZodType>, 'maxCompletionTokens' | 'onUsage'> & { feedback?: string };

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

async function generateIntent(intent: (typeof intents)[number], options: CallOptions): Promise<MfoPreview> {
  const slug = `zaimy-${intent.slug}`;
  const filterRules = validatePseoData(pageFilterRulesSchema, intent.filterRules, slug);
  const amount = intent.targetAmountRub;
  const term = intent.targetTermDays;
  const {
    estimatedReturnRub: legalStandardReturnRub,
    legalMaxCapTotalRub,
  } = estimateNewStandardMfoRepayment(amount, term);

  const { system, user } = buildMfoIntentPrompt({
    slug: intent.slug,
    h1: intent.h1,
    intentGroup: intent.intentGroup,
    targetAmountRub: amount,
    targetTermDays: term,
    legalStandardReturnRub,
    legalMaxCapTotalRub,
    filterRules,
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

  const generated = await generatePage(slug, {
    system,
    user: options.feedback ? `${user}\n\n${options.feedback}` : user,
    schema: MfoIntentPageSchema,
    mockData,
    ...options,
  });

  return {
    slug,
    cluster: 'mfo_intent',
    filterRules,
    data: {
      kind: 'mfo_intent',
      ...generated,
      h1: intent.h1,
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

const checkpointFile = '.pseo-generation.json';
const checkpointSchema = z.object({
  model: z.string(),
  source: z.enum(['mock', 'llm']),
  pages: z.array(z.union([cityPreviewSchema, mfoPreviewSchema])),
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
    'max-completion-tokens': { type: 'string' },
  } });
  const cluster = z.enum(['bfl_city', 'mfo_intent']).optional().parse(values.cluster);
  const limit = boundedInteger(values.limit, 1, 1000, 1000);
  const retries = boundedInteger(values.retries, 0, 6, 3);
  const concurrency = boundedInteger(values.concurrency, 1, 6, 3);
  const maxCompletionTokens = boundedInteger(values['max-completion-tokens'], 500, 8192, 4000);
  const slugs = values.slugs?.flatMap((value) => value.split(',').map((slug) => slug.trim()));
  assertNoBlockedBrands(JSON.stringify({ cities, intents }), 'pSEO seeds');
  const existingIntents = intents.filter(({ wave }) => wave === 'existing_55');
  const env = getEnv();
  const source = env.LLM_MOCK_MODE === 'true' ? 'mock' : 'llm';
  const jobs = [
    ...cities.map((city) => ({ cluster: 'bfl_city', slug: `bankrotstvo-${city.slug}`, inputSlug: city.slug,
      generate: (options: CallOptions) => generateCity(city, options) })),
    ...existingIntents.map((intent) => ({ cluster: 'mfo_intent', slug: `zaimy-${intent.slug}`, inputSlug: intent.slug,
      generate: (options: CallOptions) => generateIntent(intent, options) })),
  ].filter((job) => cluster === undefined || job.cluster === cluster);
  for (const slug of slugs ?? []) {
    if (cluster !== 'bfl_city' && intents.some((intent) => intent.wave !== 'existing_55' && (intent.slug === slug || `zaimy-${intent.slug}` === slug))) {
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
  const output = new Map<string, CityPreview | MfoPreview>(checkpoint.pages.map((page) => [page.slug, page]));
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
            : validatePseoData(mfoPreviewSchema, generated, job.slug);
          const existing = [...output.values()];
          if (source === 'llm') {
            assertUniqueCopy([{ slug: row.slug, contentJson: row.data }], existing.map((page) => ({ slug: page.slug, contentJson: page.data })));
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
              const previous = output.get(previousSlug)?.data;
              if (!previous) return [];
              const index = Number(previousBlock.split('.').at(-1)) - 1;
              const example = previousBlock.startsWith('faq.answer.') ? previous.faq[index]
                : previousBlock.startsWith('pitfalls.item.') ? ('pitfalls' in previous ? previous.pitfalls : previous.borrowingPitfalls)[index]
                  : previous[previousBlock as keyof typeof previous];
              return [`Блок ${block}. Выбери другой практический случай и не используй формулировки из этого текста другой страницы: ${JSON.stringify(example)}.`];
            });
            feedback = avoid.join('\n');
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
  parsePageBatch(bflPages, mfoPages);
  const mark = (page: CityPreview | MfoPreview) => ({ ...page, generation: { source, model: env.LLM_MODEL } });
  writeJson(previewPath(cityPreviewFile), bflPages.map(mark));
  writeJson(previewPath(mfoPreviewFile), mfoPages.map(mark));
  console.log(`Generated and validated ${bflPages.length} BFL city pages and ${mfoPages.length} MFO intent pages.`);
}

main().catch((error: unknown) => {
  console.error('pSEO generation failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
