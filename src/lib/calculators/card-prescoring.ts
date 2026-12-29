import { z } from 'zod';
import { calculatorPaths, documentBuilderPath, pseoPath } from '@/lib/pseo/urls';
import type { PrescoringBand, PrescoringRecommendedLink } from './loan-prescoring';

export const CARD_STOP_FACTOR_CODES = [
  'age_under_18',
  'self_ban_active',
  'fz161_fincert',
  'active_bankruptcy',
  'non_rf_citizenship',
  'open_overdue_gt30',
  'fssp_arrest',
] as const;

export type CardStopFactorCode = (typeof CARD_STOP_FACTOR_CODES)[number];

export const CARD_ROUTE_CODES = [
  'self_ban_guide',
  'fz161_guide',
  'fssp_or_bankruptcy',
  'card_dual_mfo_bridge',
  'card_approved_showcase',
  'card_improve_limit',
] as const;

export type CardRouteCode = (typeof CARD_ROUTE_CODES)[number];

export const cardPrescoringInputSchema = z.object({
  age18Plus: z.boolean().default(true),
  citizenship: z.enum(['rf', 'cis', 'other']).default('rf'),
  selfBan: z.boolean().default(false),
  fz161Block: z.boolean().default(false),
  activeBankruptcy: z.boolean().default(false),
  creditHistory: z
    .enum(['good', 'clean', 'past_overdue', 'open_lt30', 'open_gt30'])
    .default('good'),
  monthlyIncomeRub: z.coerce.number().min(0).max(1_000_000).default(70_000),
  monthlyPaymentsRub: z.coerce.number().min(0).max(1_000_000).default(10_000),
  dormantCardLimitsRub: z.coerce.number().min(0).max(5_000_000).default(0),
  requestedLimitRub: z.coerce.number().min(15_000).max(500_000).default(60_000),
  fsspStatus: z.enum(['none', 'small', 'arrest']).default('none'),
  activeMfoCount: z.union([z.literal(0), z.literal(1), z.literal(2)]).default(0),
  employment: z
    .enum(['official', 'pension', 'self_employed', 'unofficial', 'none'])
    .default('official'),
  hasGosuslugi: z.boolean().default(true),
  hasEbs: z.boolean().default(true),
  referenceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export type CardPrescoringInput = z.input<typeof cardPrescoringInputSchema>;
export type ParsedCardPrescoringInput = z.output<typeof cardPrescoringInputSchema>;

export const CARD_FACTOR_MAX_WEIGHTS = {
  creditHistory: 28,
  pdnRatio: 24,
  activeMfoPenalty: 14,
  employment: 12,
  fsspStatus: 10,
  limitRatio: 7,
  verification: 5,
} as const;

export const CARD_PRESCORING_DEFAULTS: ParsedCardPrescoringInput = {
  age18Plus: true,
  citizenship: 'rf',
  selfBan: false,
  fz161Block: false,
  activeBankruptcy: false,
  creditHistory: 'good',
  monthlyIncomeRub: 70_000,
  monthlyPaymentsRub: 10_000,
  dormantCardLimitsRub: 0,
  requestedLimitRub: 60_000,
  fsspStatus: 'none',
  activeMfoCount: 0,
  employment: 'official',
  hasGosuslugi: true,
  hasEbs: true,
};

export interface CardStopFactor {
  code: CardStopFactorCode;
  cap: number;
  title: string;
  detail: string;
}

export interface CardPrescoringResult {
  rawScore: number;
  cap: number;
  finalScore: number;
  band: PrescoringBand;
  pdnPct: number;
  pdnZone: 'safe' | 'elevated' | 'high';
  dormantCardMonthlyLoadRub: number;
  newCardMonthlyLoadRub: number;
  stopFactors: CardStopFactor[];
  primaryStopFactorCode: CardStopFactorCode | null;
  positives: string[];
  negatives: string[];
  recommendedRoute: CardRouteCode;
  recommendedRouteTitle: string;
  recommendedRouteSummary: string;
  recommendedLinks: PrescoringRecommendedLink[];
  breakdown: {
    creditHistory: number;
    pdnRatio: number;
    activeMfoPenalty: number;
    employment: number;
    fsspStatus: number;
    limitRatio: number;
    verification: number;
  };
}

function scoreCardCh(ch: ParsedCardPrescoringInput['creditHistory']): number {
  switch (ch) {
    case 'good':
      return 28;
    case 'clean':
      return 20;
    case 'past_overdue':
      return 14;
    case 'open_lt30':
      return 5;
    case 'open_gt30':
      return 0;
  }
}

function scoreCardPdn(pdnPct: number): number {
  if (pdnPct < 35) return 24;
  if (pdnPct < 50) return 18;
  if (pdnPct <= 80) return 9;
  return 2;
}

function scoreCardActiveMfo(count: ParsedCardPrescoringInput['activeMfoCount']): number {
  if (count === 0) return 14;
  if (count === 1) return 6;
  return 1;
}

function scoreCardEmployment(emp: ParsedCardPrescoringInput['employment']): number {
  switch (emp) {
    case 'official':
      return 12;
    case 'pension':
      return 10;
    case 'self_employed':
      return 8;
    case 'unofficial':
      return 4;
    case 'none':
      return 1;
  }
}

function scoreCardFssp(fssp: ParsedCardPrescoringInput['fsspStatus']): number {
  switch (fssp) {
    case 'none':
      return 10;
    case 'small':
      return 4;
    case 'arrest':
      return 0;
  }
}

function scoreLimitRatio(requestedLimitRub: number, monthlyIncomeRub: number): number {
  const ratio = monthlyIncomeRub <= 0 ? 10 : requestedLimitRub / monthlyIncomeRub;
  if (ratio <= 1.0) return 7;
  if (ratio <= 2.0) return 5;
  if (ratio <= 3.0) return 3;
  return 1;
}

function resolveCardBand(score: number, hasStop: boolean): PrescoringBand {
  if (hasStop || score < 20) return 'critical';
  if (score >= 75) return 'high';
  if (score >= 40) return 'medium';
  return 'low';
}

function buildCardRouteMeta(route: CardRouteCode): {
  title: string;
  summary: string;
  links: PrescoringRecommendedLink[];
} {
  switch (route) {
    case 'self_ban_guide':
      return {
        title: 'Сначала проверьте или снимите самозапрет через Госуслуги',
        summary: 'При активном самозапрете банки обязаны отклонять заявки на выпуск кредитных карт.',
        links: [
          {
            href: pseoPath('calculator', 'proverka-samozapreta-i-ebs'),
            label: 'Как проверить и снять самозапрет (Госуслуги)',
            description: 'Сроки снятия запрета и проверка статуса в БКИ.',
          },
        ],
      };
    case 'fz161_guide':
      return {
        title: 'Устраните ограничение по базе ЦБ РФ (161-ФЗ / ФинЦЕРТ)',
        summary: 'Банки отклоняют оформление карт при наличии клиента в базе ФинЦЕРТ до исключения.',
        links: [
          {
            href: pseoPath('calculator', 'proverka-bazy-cb-161-fz'),
            label: 'Исключение сведений из базы ЦБ 161-ФЗ',
            description: 'Пошаговая инструкция обращения в банк или Банк России.',
          },
          {
            href: pseoPath('scenario', 'otkaz-iz-za-bazy-cb-fincert'),
            label: 'Разбор отказов по базе ФинЦЕРТ',
            description: 'Причины попадания и сроки рассмотрения заявлений.',
          },
        ],
      };
    case 'fssp_or_bankruptcy':
      return {
        title: 'Защита доходов и урегулирование долгов до подачи в банк',
        summary: 'При процедуре банкротства или аресте счетов ФССП банки практически не выдают кредитные карты.',
        links: [
          {
            href: calculatorPaths.fssp_pm,
            label: 'Калькулятор удержаний ФССП и ПМ 2027',
            description: 'Защита прожиточного минимума с 1 января 2027 года.',
          },
          {
            href: calculatorPaths.bfl,
            label: 'Калькулятор банкротства физических лиц',
            description: 'Оценка оснований для списания долгов.',
          },
          {
            href: documentBuilderPath,
            label: 'Конструктор заявлений (отмена приказа, ПМ, 230-ФЗ)',
            description: 'Бесплатная сборка Word (.docx) и PDF в браузере.',
          },
        ],
      };
    case 'card_dual_mfo_bridge':
      return {
        title: 'Банковские карты требуют гражданства РФ — проверьте программы СНГ',
        summary: 'Российские банки обычно выдают кредитные карты только гражданам РФ. Для граждан СНГ доступны специализированные МФО из реестра ЦБ.',
        links: [
          {
            href: pseoPath('mfo_intent', 'grazhdanam-sng'),
            label: 'Займы гражданам СНГ онлайн в России',
            description: 'Программы с патентом/ВНЖ и проверкой РКЛ МВД.',
          },
          {
            href: calculatorPaths.mfo_scoring,
            label: 'Прескоринг и подбор займа онлайн',
            description: 'Подбор условий под сумму, срок и гражданство.',
          },
        ],
      };
    case 'card_approved_showcase':
      return {
        title: 'Подходящие банковские карты и сравнение с займом',
        summary: 'Банковские кредитные карты не подпадают под биометрический барьер ЕБС для МКК и позволяют пользоваться беспроцентным льготным периодом.',
        links: [
          {
            href: pseoPath('mfo_intent', 'kreditnye-karty-s-lgotnym-periodom'),
            label: 'Кредитные карты с длинным льготным периодом',
            description: 'Сравнение грейс-периода, ПСК и бесплатных переводов.',
          },
          {
            href: pseoPath('mfo_intent', 'refinansirovanie-kreditnyh-kart-drugih-bankov'),
            label: 'Рефинансирование кредитных карт других банков',
            description: 'Перевод долга под льготный период без комиссии.',
          },
          {
            href: pseoPath('calculator', 'mfo-ili-kreditnaya-karta'),
            label: 'Сравнить переплату: МФО или кредитная карта',
            description: 'Точный расчёт разницы переплаты по срокам.',
          },
        ],
      };
    case 'card_improve_limit':
      return {
        title: 'Снизьте ПДН перед подачей заявки на карту',
        summary: 'Закрытие неиспользуемых «пустых» кредиток и уменьшение запрашиваемого лимита снижают банковский ПДН (5% от суммы всех лимитов).',
        links: [
          {
            href: pseoPath('calculator', 'raschet-pdn'),
            label: 'Подробный расчёт ПДН по методике ЦБ РФ',
            description: 'Проверьте вклад кредитных лимитов в долговую нагрузку.',
          },
          {
            href: pseoPath('mfo_intent', 'kreditnye-karty-s-plohoy-ki'),
            label: 'Кредитные карты с небольшим стартовым лимитом',
            description: 'Карты банков с лояльным порогом входа.',
          },
        ],
      };
  }
}

export function evaluateCardPrescoring(raw: CardPrescoringInput): CardPrescoringResult {
  const input = cardPrescoringInputSchema.parse(raw ?? {});

  // Per CBR methodology: banks count 5% of credit card limits (both existing unused and requested) into monthly PDN
  const dormantCardMonthlyLoadRub = Math.round(input.dormantCardLimitsRub * 0.05);
  const newCardMonthlyLoadRub = Math.round(input.requestedLimitRub * 0.05);
  const totalMonthlyLoad =
    input.monthlyPaymentsRub + dormantCardMonthlyLoadRub + newCardMonthlyLoadRub;

  const pdnPctRaw =
    input.monthlyIncomeRub <= 0 ? 100 : (totalMonthlyLoad / input.monthlyIncomeRub) * 100;
  const pdnPct = Math.round(pdnPctRaw * 10) / 10;

  const breakdown = {
    creditHistory: scoreCardCh(input.creditHistory),
    pdnRatio: scoreCardPdn(pdnPctRaw),
    activeMfoPenalty: scoreCardActiveMfo(input.activeMfoCount),
    employment: scoreCardEmployment(input.employment),
    fsspStatus: scoreCardFssp(input.fsspStatus),
    limitRatio: scoreLimitRatio(input.requestedLimitRub, input.monthlyIncomeRub),
    verification: input.hasGosuslugi ? 5 : 2,
  };

  const rawScore =
    breakdown.creditHistory +
    breakdown.pdnRatio +
    breakdown.activeMfoPenalty +
    breakdown.employment +
    breakdown.fsspStatus +
    breakdown.limitRatio +
    breakdown.verification;

  let cap = 100;
  const stopFactors: CardStopFactor[] = [];

  if (!input.age18Plus) {
    cap = 0;
    stopFactors.push({
      code: 'age_under_18',
      cap: 0,
      title: 'Возраст младше 18 лет',
      detail: 'Банки выпускают кредитные карты только совершеннолетним клиентам.',
    });
  }
  if (input.selfBan) {
    cap = 0;
    stopFactors.push({
      code: 'self_ban_active',
      cap: 0,
      title: 'Действует самозапрет на кредиты',
      detail: 'Банк обязан отказать при активном самозапрете в БКИ (ФЗ № 31-ФЗ).',
    });
  }
  if (input.fz161Block) {
    cap = Math.min(cap, 5);
    stopFactors.push({
      code: 'fz161_fincert',
      cap: 5,
      title: 'Ограничение по базе ЦБ РФ (161-ФЗ / ФинЦЕРТ)',
      detail: 'Оформление кредитных продуктов заблокировано до исключения из базы ФинЦЕРТ.',
    });
  }
  if (input.activeBankruptcy) {
    cap = Math.min(cap, 5);
    stopFactors.push({
      code: 'active_bankruptcy',
      cap: 5,
      title: 'Активная процедура банкротства',
      detail: 'Во время банкротства выпуск кредитных карт банками невозможен.',
    });
  }
  if (input.citizenship !== 'rf') {
    cap = Math.min(cap, 10);
    stopFactors.push({
      code: 'non_rf_citizenship',
      cap: 10,
      title: 'Гражданство не РФ — базовое ограничение банковских карт',
      detail: 'Кредитные карты ведущих российских банков оформляются преимущественно по паспорту РФ.',
    });
  }
  if (input.creditHistory === 'open_gt30') {
    cap = Math.min(cap, 10);
    stopFactors.push({
      code: 'open_overdue_gt30',
      cap: 10,
      title: 'Открытая просрочка свыше 30 дней',
      detail: 'Банковский скоринг автоматически отклоняет заявки при действующей просрочке > 30 дней.',
    });
  }
  if (input.fsspStatus === 'arrest') {
    cap = Math.min(cap, 10);
    stopFactors.push({
      code: 'fssp_arrest',
      cap: 10,
      title: 'Арест счетов или крупные взыскания ФССП',
      detail: 'Наличие активного ареста ФССП является жёстким стоп-фактором для банковских карт.',
    });
  }

  const finalScore = Math.max(0, Math.min(rawScore, cap));
  const band = resolveCardBand(finalScore, stopFactors.length > 0);
  const pdnZone: CardPrescoringResult['pdnZone'] =
    pdnPctRaw < 50 ? 'safe' : pdnPctRaw <= 80 ? 'elevated' : 'high';

  const positives: string[] = [];
  const negatives: string[] = [];

  if (input.creditHistory === 'good') {
    positives.push('Хорошая кредитная история — главный фактор банковского скоринга (+28 баллов)');
  } else if (input.creditHistory === 'clean') {
    positives.push('Отсутствие просрочек в кредитной истории (+20 баллов)');
  } else if (input.creditHistory === 'open_lt30') {
    negatives.push('Текущая просрочка до 30 дней заметно снижает банковский скоринг');
  }

  if (pdnPctRaw < 35) {
    positives.push(`Низкий банковский ПДН ${pdnPct}% с учётом 5% от кредитных лимитов`);
  } else if (pdnPctRaw < 50) {
    positives.push(`Банковский ПДН ${pdnPct}% укладывается в комфортный порог до 50%`);
  } else {
    negatives.push(
      `Повышенный банковский ПДН ${pdnPct}% (учитываются 5% от запрашиваемого и неиспользуемых лимитов)`,
    );
  }

  if (input.activeMfoCount === 0 && positives.length < 3) {
    positives.push('Нет открытых займов в МФО — банки ценят отсутствие PDL-нагрузки');
  } else if (input.activeMfoCount >= 2) {
    negatives.push('Наличие 2+ открытых микрозаймов резко снижает одобрение банковских карт');
  } else if (input.activeMfoCount === 1) {
    negatives.push('Открытый микрозайм в МФО снижает банковский скоринговый балл');
  }

  if (input.dormantCardLimitsRub >= 50_000) {
    negatives.push(
      `Неиспользуемые кредитки «на полке» добавляют ${dormantCardMonthlyLoadRub.toLocaleString('ru-RU')} ₽/мес к ПДН`,
    );
  }

  if ((input.employment === 'official' || input.employment === 'pension') && positives.length < 3) {
    positives.push('Стабильный подтверждаемый доход повышает одобряемый лимит');
  }

  const mergedNegatives = [...new Set([...stopFactors.map((s) => s.title), ...negatives])].slice(0, 5);

  let recommendedRoute: CardRouteCode;
  if (input.selfBan) {
    recommendedRoute = 'self_ban_guide';
  } else if (input.fz161Block) {
    recommendedRoute = 'fz161_guide';
  } else if (input.activeBankruptcy || input.fsspStatus === 'arrest') {
    recommendedRoute = 'fssp_or_bankruptcy';
  } else if (input.citizenship === 'cis') {
    recommendedRoute = 'card_dual_mfo_bridge';
  } else if (stopFactors.length === 0 && finalScore >= 40) {
    recommendedRoute = 'card_approved_showcase';
  } else {
    recommendedRoute = 'card_improve_limit';
  }

  const routeMeta = buildCardRouteMeta(recommendedRoute);

  return {
    rawScore,
    cap,
    finalScore,
    band,
    pdnPct,
    pdnZone,
    dormantCardMonthlyLoadRub,
    newCardMonthlyLoadRub,
    stopFactors,
    primaryStopFactorCode: stopFactors[0]?.code ?? null,
    positives: positives.slice(0, 3),
    negatives: mergedNegatives,
    recommendedRoute,
    recommendedRouteTitle: routeMeta.title,
    recommendedRouteSummary: routeMeta.summary,
    recommendedLinks: routeMeta.links,
    breakdown,
  };
}
