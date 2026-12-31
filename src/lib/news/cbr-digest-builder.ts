import { isBlockedBrandText } from '@/lib/firewall-guard';
import { calculatorPaths, documentBuilderPath } from '@/lib/pseo/urls';
import {
  NewsArticleContentSchema,
  type NewsArticleContent,
  type NewsCategory,
  type NewsCbrEntityRow,
} from './types';
import {
  clampText,
  computeNewsContentHash,
  estimateReadingTimeMinutes,
  formatRuShortDate,
  getIsoWeekKey,
  pluralizeRu,
} from './utils';

export const CBR_MFO_REGISTRY_PAGE_URL = 'https://www.cbr.ru/microfinance/registry/';
export const CBR_WARNING_LIST_PAGE_URL = 'https://www.cbr.ru/inside/warning-list/';

export interface CbrExcludedCompanyInput {
  name: string;
  regNumber: string;
  inn?: string | null;
  mfoType?: string | null;
  excludedAt: string | null;
  mfoSlug?: string | null;
  region?: string | null;
}

export interface CbrWarningCompanyInput {
  name: string;
  inn?: string | null;
  region?: string | null;
  addedAt: string | null;
  signs: readonly string[];
}

export interface BuiltNewsArticleDraft {
  slug: string;
  stream: 'cbr_diff' | 'official_feed';
  category: NewsCategory;
  title: string;
  description: string;
  h1: string;
  lead: string;
  contentJson: NewsArticleContent;
  effectiveDate: string | null;
  readingTimeMin: number;
  linkedMfoSlugs: string[];
  linkedToolPaths: string[];
  linkedIntentSlugs: string[];
  evidenceFactIds: string[];
  sourceLabel: string;
  sourceUrl: string;
  contentHash: string;
  /** Сырой эталонный текст фактов (используется Citation Guard при проверке). */
  referenceFactText: string;
}

export function buildMfoExcludedDigest(input: {
  companies: readonly CbrExcludedCompanyInput[];
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  periodKey?: string;
}): BuiltNewsArticleDraft | null {
  const safeCompanies = input.companies.filter(
    (c) => !isBlockedBrandText(`${c.name} ${c.regNumber} ${c.mfoSlug ?? ''}`),
  );
  if (safeCompanies.length === 0) return null;

  const count = safeCompanies.length;
  const startLabel = formatRuShortDate(input.periodStart);
  const endLabel = formatRuShortDate(input.periodEnd);
  const weekKey = input.periodKey ?? getIsoWeekKey(new Date(`${input.periodEnd}T12:00:00Z`));
  const slug = `cb-isklyuchil-mfo-iz-reestra-${weekKey.toLowerCase()}`;

  const tableRows: NewsCbrEntityRow[] = safeCompanies.slice(0, 40).map((c) => ({
    name: c.name,
    regNumber: c.regNumber,
    ...(c.inn ? { inn: c.inn } : {}),
    ...(c.region ? { region: c.region } : {}),
    ...(c.excludedAt ? { eventDate: c.excludedAt } : {}),
    ...(c.mfoSlug ? { mfoSlug: c.mfoSlug } : {}),
  }));

  const mfoWord = pluralizeRu(count, 'микрофинансовую организацию', 'микрофинансовые организации', 'микрофинансовых организаций');
  const shortTitleRaw = `ЦБ исключил ${count} МФО из реестра за ${startLabel}–${endLabel}`;
  const title = clampText(
    shortTitleRaw.length >= 30 ? `${shortTitleRaw} | Опора` : `${shortTitleRaw}: список и права заёмщиков`,
    68,
  );
  const h1 = `Банк России исключил ${count} МФО из госреестра с ${startLabel} по ${endLabel}`;
  const description = clampText(
    `Список ${count} МФО, исключённых из реестра ЦБ РФ за ${startLabel}–${endLabel}. Что делать с действующим займом, как проверить кредитора и защитить свои права по 151-ФЗ и 353-ФЗ.`,
    162,
  );
  const lead = `За период с ${startLabel} по ${endLabel} Банк России исключил из Государственного реестра ${count} ${mfoWord}. Разбираем список организаций и объясняем, как действовать заёмщикам с открытыми договорами.`;

  const linkedMfoSlugs = [
    ...new Set(safeCompanies.map((c) => c.mfoSlug).filter((s): s is string => Boolean(s))),
  ];

  const firstNames = safeCompanies
    .slice(0, 3)
    .map((c) => c.name)
    .join(', ');

  const content: NewsArticleContent = NewsArticleContentSchema.parse({
    keyFacts: [
      `С ${startLabel} по ${endLabel} из Государственного реестра МФО Банка России исключено ${count} организаций.`,
      `После исключения из реестра компания теряет право выдавать новые потребительские займы по 151-ФЗ.`,
      `Действующие договоры займа не аннулируются автоматически: долг нужно погашать по прежним реквизитам либо новому кредитору после официального уведомления об уступке.`,
      `Предельные ограничения 353-ФЗ (ставка до 0,8% в день и потолок начислений) продолжают действовать на ранее заключённые договоры.`,
    ],
    sections: [
      {
        heading: `Какие МФО исключены из реестра с ${startLabel} по ${endLabel}`,
        paragraphs: [
          `По данным регулярной сверки Государственного реестра микрофинансовых организаций Банка России за период ${startLabel}–${endLabel}, статус «исключена» получили ${count} компаний${firstNames ? `, включая ${firstNames}` : ''}.`,
          'Основанием для исключения может быть как добровольный выход организации с рынка по собственному заявлению, так и решение регулятора за нарушения требований законодательства о микрофинансовой деятельности (151-ФЗ) и прав заёмщиков.',
        ],
      },
      {
        heading: 'Что меняется для заёмщиков с действующим займом',
        paragraphs: [
          'Исключение МФО из реестра ЦБ РФ не списывает задолженность: обязательство вернуть основной долг и законные проценты сохраняется. При этом компания больше не вправе заключать новые договоры микрозайма от своего имени.',
          'Если организация передаст право требования другой компании (договор цессии), заёмщик должен получить официальное письменное уведомление с новыми реквизитами. До получения подтверждения переводить деньги неизвестным лицам по звонку или СМС небезопасно.',
        ],
      },
      {
        heading: 'Как проверить кредитора и законность начислений',
        paragraphs: [
          'Перед внесением очередного платежа сверьте статус компании и её ИНН в актуальном реестре ЦБ РФ. Если в договоре были платные дополнительные услуги, по новым договорам 353-ФЗ действует базовый срок отказа 30 календарных дней со дня согласия.',
          'При споре о размере начислений проверьте общую сумму требований на соблюдение законного потолка переплаты и предельной дневной ставки 0,8% в день, а при необходимости направьте письменное заявление кредитору или обращение в Банк России.',
        ],
      },
    ],
    borrowerActions: [
      'Проверьте вашу организацию по ИНН или регномеру в сервисе проверки МФО по реестру ЦБ РФ.',
      'Сохраняйте все квитанции об оплате и запросите справку об остатке долга или закрытии займа.',
      'Не переводите средства по новым реквизитам без письменного уведомления об уступке права требования.',
      'Проверьте сумму требований в калькуляторе переплаты 353-ФЗ, если долг вырос сверх лимита.',
    ],
    cbrEntitiesTable: tableRows,
    faq: [
      {
        question: 'Нужно ли возвращать займ, если МФО исключили из реестра ЦБ РФ?',
        answer:
          'Да. Исключение из реестра запрещает компании выдавать новые займы, но не прекращает обязательства по ранее заключённым договорам. Платить нужно по договору, сохраняя подтверждения платежей.',
      },
      {
        question: 'Может ли исключённая МФО начислять проценты выше законного лимита?',
        answer:
          'Нет. На ранее заключённые договоры продолжают распространяться ограничения 353-ФЗ по максимальной дневной ставке (0,8% в день) и общему потолку начислений, действовавшему на дату заключения договора.',
      },
      {
        question: 'Как узнать, кому теперь принадлежит мой долг?',
        answer:
          'Запросите письменное подтверждение у прежнего кредитора и проверьте свою кредитную историю в БКИ. Новый кредитор обязан направить официальное уведомление об уступке права требования.',
      },
    ],
    sources: [
      {
        label: 'Государственный реестр микрофинансовых организаций Банка России',
        url: CBR_MFO_REGISTRY_PAGE_URL,
        publishedDate: input.periodEnd,
      },
    ],
  });

  const readingTimeMin = estimateReadingTimeMinutes(content, lead);
  const contentHash = computeNewsContentHash({
    slug,
    category: 'reestr-cb',
    title,
    description,
    h1,
    lead,
    contentJson: content,
  });

  const referenceFactText = [
    `${startLabel} ${endLabel} ${count} 151-ФЗ 353-ФЗ 0,8% 30`,
    ...safeCompanies.map((c) => `${c.name} ${c.regNumber} ${c.inn ?? ''} ${c.excludedAt ?? ''}`),
  ].join('\n');

  return {
    slug,
    stream: 'cbr_diff',
    category: 'reestr-cb',
    title,
    description,
    h1,
    lead,
    contentJson: content,
    effectiveDate: input.periodEnd,
    readingTimeMin,
    linkedMfoSlugs,
    linkedToolPaths: [
      calculatorPaths.mfo_checker,
      calculatorPaths.mfo_cap,
      documentBuilderPath,
    ],
    linkedIntentSlugs: ['bez-strahovki-i-podpisok', 'bez-zvonkov'],
    evidenceFactIds: ['law_353fz_max_daily_rate', 'law_353fz_addon_cooling_days'],
    sourceLabel: 'Банк России (Госреестр МФО)',
    sourceUrl: CBR_MFO_REGISTRY_PAGE_URL,
    contentHash,
    referenceFactText,
  };
}

export function buildWarningListDigest(input: {
  companies: readonly CbrWarningCompanyInput[];
  periodStart: string;
  periodEnd: string;
  periodKey?: string;
}): BuiltNewsArticleDraft | null {
  const safeCompanies = input.companies.filter(
    (c) => !isBlockedBrandText(`${c.name} ${c.region ?? ''} ${c.signs.join(' ')}`),
  );
  if (safeCompanies.length === 0) return null;

  const count = safeCompanies.length;
  const startLabel = formatRuShortDate(input.periodStart);
  const endLabel = formatRuShortDate(input.periodEnd);
  const weekKey = input.periodKey ?? getIsoWeekKey(new Date(`${input.periodEnd}T12:00:00Z`));
  const slug = `chernyj-spisok-cb-nelegalnye-kreditory-${weekKey.toLowerCase()}`;

  const tableRows: NewsCbrEntityRow[] = safeCompanies.slice(0, 40).map((c) => ({
    name: c.name,
    ...(c.inn ? { inn: c.inn } : {}),
    ...(c.region ? { region: c.region } : {}),
    ...(c.addedAt ? { eventDate: c.addedAt } : {}),
    ...(c.signs.length > 0 ? { signs: [...c.signs.slice(0, 3)] } : {}),
  }));

  const orgWord = pluralizeRu(count, 'нелегального кредитора', 'нелегальных кредиторов', 'нелегальных кредиторов');
  const title = clampText(
    `ЦБ выявил ${count} нелегальных кредиторов за ${startLabel}–${endLabel} | Опора`,
    68,
  );
  const h1 = `Чёрный список ЦБ РФ: ${count} новых компаний с признаками нелегального кредитора (${startLabel}–${endLabel})`;
  const description = clampText(
    `Банк России добавил ${count} организаций с признаками нелегального кредитора за ${startLabel}–${endLabel}. Список, риски для заёмщиков и быстрая проверка МФО по реестру ЦБ.`,
    162,
  );
  const lead = `За период с ${startLabel} по ${endLabel} Банк России внёс в список компаний с выявленными признаками нелегальной деятельности ${count} ${orgWord}. Публикуем перечень и памятку, как защититься от нелицензированных сайтов.`;

  const regions = [...new Set(safeCompanies.map((c) => c.region).filter((r): r is string => Boolean(r)))].slice(0, 5);

  const content: NewsArticleContent = NewsArticleContentSchema.parse({
    keyFacts: [
      `С ${startLabel} по ${endLabel} в предупредительный список Банка России внесено ${count} организаций с признаками нелегального кредитора.`,
      `Нелегальные кредиторы работают без включения в Государственный реестр МФО и не соблюдают ограничения 353-ФЗ по ставкам и переплате.`,
      `Ссылки на домены выявленных проектов в сводке намеренно не публикуются в целях безопасности пользователей.`,
      `Проверить любой сервис по ИНН, названию или домену можно до подачи заявки через бесплатную проверку реестра ЦБ РФ.`,
    ],
    sections: [
      {
        heading: `Пополнение списка нелегальных кредиторов (${startLabel}–${endLabel})`,
        paragraphs: [
          `По данным официального предупредительного перечня Банка России за ${startLabel}–${endLabel} выявлено ${count} новых записей с признаками нелегального кредитора${regions.length > 0 ? ` (в том числе в регионах: ${regions.join(', ')})` : ''}.`,
          'Часть таких проектов маскируется под легальные микрофинансовые организации, использует похожие названия или предлагает оформление займов через мессенджеры и социальные сети без публикации ИНН и регистрационного номера ЦБ.',
        ],
      },
      {
        heading: 'Чем опасен заём у организации вне реестра ЦБ РФ',
        paragraphs: [
          'Организации вне Государственного реестра МФО не находятся под надзором Банка России. На практике это означает риск скрытых комиссий, произвольных штрафов сверх законного потолка 353-ФЗ и утечки персональных данных или реквизитов банковской карты.',
          'Если вам предлагают перевести «комиссию за проверку карты» или оформить платную подписку перед выдачей денег, это один из характерных признаков недобросовестного посредника или нелегального сервиса.',
        ],
      },
    ],
    borrowerActions: [
      'Проверьте название, ИНН и адрес сайта кредитора в сервисе проверки МФО по базе Банка России до ввода паспортных данных.',
      'Сравните условия среди лицензированных МФО из госреестра с раскрытыми ПСК, ИНН и официальными правилами.',
      'Если вы уже передали данные карты подозрительному сайту, заблокируйте или перевыпустите карту через свой банк и проверьте списания.',
    ],
    cbrEntitiesTable: tableRows,
    faq: [
      {
        question: 'Как отличить легальную МФО от нелегального кредитора?',
        answer:
          'Легальная МФО состоит в Государственном реестре Банка России (имеет регистрационный номер и действующий статус), раскрывает полное юрлицо, ИНН, ОГРН и официальные условия займа с ПСК.',
      },
      {
        question: 'Куда жаловаться, если столкнулись с нелегальным кредитором?',
        answer:
          'Можно направить обращение в интернет-приёмную Банка России с указанием сайта, реквизитов и переписки, а при факте мошеннического списания средств — обратиться в полицию и свой банк.',
      },
    ],
    sources: [
      {
        label: 'Список компаний с выявленными признаками нелегальной деятельности на финансовом рынке (Банк России)',
        url: CBR_WARNING_LIST_PAGE_URL,
        publishedDate: input.periodEnd,
      },
    ],
  });

  const readingTimeMin = estimateReadingTimeMinutes(content, lead);
  const contentHash = computeNewsContentHash({
    slug,
    category: 'reestr-cb',
    title,
    description,
    h1,
    lead,
    contentJson: content,
  });

  const referenceFactText = [
    `${startLabel} ${endLabel} ${count} 353-ФЗ`,
    ...safeCompanies.map((c) => `${c.name} ${c.inn ?? ''} ${c.region ?? ''} ${c.addedAt ?? ''}`),
  ].join('\n');

  return {
    slug,
    stream: 'cbr_diff',
    category: 'reestr-cb',
    title,
    description,
    h1,
    lead,
    contentJson: content,
    effectiveDate: input.periodEnd,
    readingTimeMin,
    linkedMfoSlugs: [],
    linkedToolPaths: [calculatorPaths.mfo_checker, calculatorPaths.mfo_scoring],
    linkedIntentSlugs: ['bez-strahovki-i-podpisok', 'pod-0-procentov'],
    evidenceFactIds: [],
    sourceLabel: 'Банк России (Чёрный список)',
    sourceUrl: CBR_WARNING_LIST_PAGE_URL,
    contentHash,
    referenceFactText,
  };
}
