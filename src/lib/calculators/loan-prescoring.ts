import { z } from 'zod';
import { calculatorPaths, documentBuilderPath, pseoPath } from '@/lib/pseo/urls';

export const PRESCORING_STOP_FACTOR_CODES = [
  'age_under_18',
  'self_ban_active',
  'fz161_fincert',
  'active_bankruptcy',
  'no_personal_card',
  'fz545_limit_active',
  'ebs_required_mkk',
  'combined_high_risk',
] as const;

export type PrescoringStopFactorCode = (typeof PRESCORING_STOP_FACTOR_CODES)[number];

export const PRESCORING_WARNING_CODES = [
  'fz545_upcoming_april_2027',
  'ebs_upcoming_march_2027',
  'citizenship_cis_restricted',
  'citizenship_other_restricted',
] as const;

export type PrescoringWarningCode = (typeof PRESCORING_WARNING_CODES)[number];

export const PRESCORING_BANDS = ['high', 'medium', 'low', 'critical'] as const;
export type PrescoringBand = (typeof PRESCORING_BANDS)[number];

export const PRESCORING_ROUTE_CODES = [
  'self_ban_guide',
  'fz161_guide',
  'fssp_or_bankruptcy',
  'cis_showcase',
  'credit_cards_no_ebs',
  'refinance_and_545fz',
  'mfo_and_cards',
  'improve_ch_and_tools',
] as const;

export type PrescoringRouteCode = (typeof PRESCORING_ROUTE_CODES)[number];

export const prescoringInputSchema = z.object({
  age18Plus: z.boolean().default(true),
  citizenship: z.enum(['rf', 'cis', 'other']).default('rf'),
  selfBan: z.boolean().default(false),
  fz161Block: z.boolean().default(false),
  activeBankruptcy: z.boolean().default(false),
  hasEbs: z.boolean().default(true),
  fz545LimitHit: z.boolean().default(false),
  creditHistory: z
    .enum(['good', 'clean', 'past_overdue', 'open_lt30', 'open_gt30'])
    .default('good'),
  monthlyIncomeRub: z.coerce.number().min(0).max(1_000_000).default(50_000),
  monthlyPaymentsRub: z.coerce.number().min(0).max(1_000_000).default(8_000),
  requestedAmountRub: z.coerce.number().min(1_000).max(100_000).default(15_000),
  termDays: z.coerce.number().int().min(5).max(180).default(14),
  fsspStatus: z.enum(['none', 'small', 'arrest']).default('none'),
  activeMfoCount: z
    .union([z.literal(0), z.literal(1), z.literal(2)])
    .default(0),
  employment: z
    .enum(['official', 'pension', 'self_employed', 'unofficial', 'none'])
    .default('official'),
  hasGosuslugi: z.boolean().default(true),
  hasPersonalCard: z.boolean().default(true),
  referenceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export type PrescoringInput = z.input<typeof prescoringInputSchema>;
export type ParsedPrescoringInput = z.output<typeof prescoringInputSchema>;

export const PRESCORING_FACTOR_MAX_WEIGHTS = {
  creditHistory: 26,
  pdnRatio: 22,
  fsspStatus: 14,
  activeMfoCount: 12,
  employment: 10,
  amountRatio: 8,
  verification: 8,
} as const;

export interface PrescoringStopFactor {
  code: PrescoringStopFactorCode;
  cap: number;
  title: string;
  detail: string;
}

export interface PrescoringWarning {
  code: PrescoringWarningCode;
  title: string;
  detail: string;
  daysUntil?: number;
}

export interface PrescoringRecommendedLink {
  href: string;
  label: string;
  description: string;
}

export interface PrescoringFactorBreakdown {
  creditHistory: number;
  pdnRatio: number;
  fsspStatus: number;
  activeMfoCount: number;
  employment: number;
  amountRatio: number;
  verification: number;
}

export interface PrescoringResult {
  rawScore: number;
  cap: number;
  finalScore: number;
  band: PrescoringBand;
  bandLabel: string;
  probabilityRangeLabel: string;
  newMonthlyPaymentRub: number;
  pdnPct: number;
  pdnZone: 'safe' | 'elevated' | 'high';
  combinedRisk: boolean;
  hasHardStop: boolean;
  offersBlockedByHardStop: boolean;
  primaryStopFactorCode: PrescoringStopFactorCode | null;
  stopFactors: PrescoringStopFactor[];
  warnings: PrescoringWarning[];
  breakdown: PrescoringFactorBreakdown;
  positives: string[];
  negatives: string[];
  recommendedRoute: PrescoringRouteCode;
  recommendedRouteTitle: string;
  recommendedRouteSummary: string;
  recommendedLinks: PrescoringRecommendedLink[];
  referenceDate: string;
}

export const PRESCORING_DEFAULTS: ParsedPrescoringInput = {
  age18Plus: true,
  citizenship: 'rf',
  selfBan: false,
  fz161Block: false,
  activeBankruptcy: false,
  hasEbs: true,
  fz545LimitHit: false,
  creditHistory: 'good',
  monthlyIncomeRub: 50_000,
  monthlyPaymentsRub: 8_000,
  requestedAmountRub: 15_000,
  termDays: 14,
  fsspStatus: 'none',
  activeMfoCount: 0,
  employment: 'official',
  hasGosuslugi: true,
  hasPersonalCard: true,
};

const EBS_MKK_CUTOFF = '2027-03-01';
const FZ545_CUTOFF = '2027-04-01';
const EBS_MKK_UTC_MS = Date.UTC(2027, 2, 1);

function todayMoscowIso(): string {
  return new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
}

function daysBetweenIso(fromIso: string, targetUtcMs: number): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fromIso);
  if (!m) return 0;
  const fromMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Math.max(0, Math.ceil((targetUtcMs - fromMs) / 86_400_000));
}

function scoreCreditHistory(ch: ParsedPrescoringInput['creditHistory']): number {
  switch (ch) {
    case 'good':
      return 26;
    case 'clean':
      return 20;
    case 'past_overdue':
      return 14;
    case 'open_lt30':
      return 6;
    case 'open_gt30':
      return 0;
  }
}

function scorePdn(pdnPct: number): number {
  if (pdnPct < 35) return 22;
  if (pdnPct < 50) return 17;
  if (pdnPct <= 80) return 9;
  return 2;
}

function scoreFssp(fssp: ParsedPrescoringInput['fsspStatus']): number {
  switch (fssp) {
    case 'none':
      return 14;
    case 'small':
      return 6;
    case 'arrest':
      return 0;
  }
}

function scoreActiveMfo(count: ParsedPrescoringInput['activeMfoCount']): number {
  if (count === 0) return 12;
  if (count === 1) return 8;
  return 3;
}

function scoreEmployment(emp: ParsedPrescoringInput['employment']): number {
  switch (emp) {
    case 'official':
      return 10;
    case 'pension':
      return 9;
    case 'self_employed':
      return 8;
    case 'unofficial':
      return 5;
    case 'none':
      return 1;
  }
}

function scoreAmountRatio(requestedAmountRub: number, monthlyIncomeRub: number): number {
  const ratio = monthlyIncomeRub <= 0 ? 1 : requestedAmountRub / monthlyIncomeRub;
  if (requestedAmountRub <= 15_000 && ratio <= 0.35) return 8;
  if (requestedAmountRub <= 30_000 && ratio <= 0.6) return 5;
  return 2;
}

function scoreVerification(hasGosuslugi: boolean, hasPersonalCard: boolean): number {
  return (hasGosuslugi ? 5 : 1) + (hasPersonalCard ? 3 : 0);
}

function resolveBand(finalScore: number): {
  band: PrescoringBand;
  bandLabel: string;
  probabilityRangeLabel: string;
} {
  if (finalScore >= 75) {
    return { band: 'high', bandLabel: 'Высокие шансы', probabilityRangeLabel: '70–85%' };
  }
  if (finalScore >= 50) {
    return { band: 'medium', bandLabel: 'Средние шансы', probabilityRangeLabel: '40–65%' };
  }
  if (finalScore >= 25) {
    return { band: 'low', bandLabel: 'Низкие шансы', probabilityRangeLabel: '15–35%' };
  }
  return {
    band: 'critical',
    bandLabel: 'Критически низкие шансы',
    probabilityRangeLabel: 'менее 15%',
  };
}

function buildRouteDetails(route: PrescoringRouteCode): {
  title: string;
  summary: string;
  links: PrescoringRecommendedLink[];
} {
  switch (route) {
    case 'self_ban_guide':
      return {
        title: 'Сначала проверьте или снимите самозапрет через Госуслуги',
        summary:
          'При активном самозапрете легальные банки и МФО обязаны отказать в выдаче займа. Оформление возможно только после снятия запрета (через 2 дня после подачи заявления на Госуслугах).',
        links: [
          {
            href: pseoPath('calculator', 'proverka-samozapreta-i-ebs'),
            label: 'Как проверить и снять самозапрет на кредиты (инструкция)',
            description: 'Пошаговая проверка статуса самозапрета и ЕБС на Госуслугах.',
          },
          {
            href: calculatorPaths.mfo_eligibility,
            label: 'Проверка условий 545-ФЗ, самозапрета и ЕБС',
            description: 'Полный чек-лист регуляторных ограничений ЦБ РФ.',
          },
        ],
      };

    case 'fz161_guide':
      return {
        title: 'Проверьте ограничения по базе ЦБ РФ (161-ФЗ / ФинЦЕРТ)',
        summary:
          'При наличии сведений в базе Банка России банки и МФО блокируют дистанционные переводы и выдачу займов. Сначала подайте обращение об исключении из базы.',
        links: [
          {
            href: pseoPath('calculator', 'proverka-bazy-cb-161-fz'),
            label: 'Проверка и порядок исключения из базы ЦБ 161-ФЗ',
            description: 'Куда обращаться: обслуживающий банк или Интернет-приёмная ЦБ РФ.',
          },
          {
            href: pseoPath('scenario', 'otkaz-iz-za-bazy-cb-fincert'),
            label: 'Что делать при отказе из-за базы ЦБ ФинЦЕРТ',
            description: 'Пошаговый разбор причин включения и сроков рассмотрения.',
          },
        ],
      };

    case 'fssp_or_bankruptcy':
      return {
        title: 'Защита доходов и законное урегулирование долгов',
        summary:
          'При процедуре банкротства либо сочетании длительной просрочки и ареста ФССП новые займы почти не одобряются и лишь усиливают нагрузку. Рациональный шаг — защитить прожиточный минимум и оценить законные способы снижения долга.',
        links: [
          {
            href: calculatorPaths.bfl,
            label: 'Калькулятор банкротства физических лиц',
            description: 'Проверьте основания для судебного или внесудебного списания через МФЦ.',
          },
          {
            href: calculatorPaths.fssp_pm,
            label: 'Калькулятор удержаний ФССП и сохранения ПМ (2027)',
            description: 'Рассчитайте защищённый прожиточный минимум с 01.01.2027.',
          },
          {
            href: documentBuilderPath,
            label: 'Конструктор заявлений (отмена приказа, ПМ, 230-ФЗ)',
            description: 'Бесплатная сборка Word (.docx) и PDF прямо в браузере.',
          },
        ],
      };

    case 'cis_showcase':
      return {
        title: 'Специализированные подборки для граждан СНГ в России',
        summary:
          'Не все МФО работают с иностранными гражданами — для повышения шансов обращайтесь только в компании с подтверждёнными программами для граждан СНГ (по патенту, ВНЖ или РВП).',
        links: [
          {
            href: pseoPath('mfo_intent', 'grazhdanam-sng'),
            label: 'Займы гражданам СНГ онлайн в России',
            description: 'Подборка МФО из реестра ЦБ РФ с требованиями к документам и РКЛ МВД.',
          },
          {
            href: pseoPath('mfo_intent', 'dlya-migrantov'),
            label: 'Займы для иностранных граждан и мигрантов',
            description: 'Условия оформления по паспорту, патенту и российской карте.',
          },
        ],
      };

    case 'credit_cards_no_ebs':
      return {
        title: 'Банковские карты и законное оформление без ЕБС',
        summary:
          'С 1 марта 2027 года онлайн-выдача в МФК и МКК без биометрии ЕБС запрещена. При сильном финансовом профиле выгоднее рассмотреть кредитную карту с льготным периодом либо очное оформление в офисе.',
        links: [
          {
            href: pseoPath('mfo_intent', 'kreditnye-karty-s-lgotnym-periodom'),
            label: 'Кредитные карты с льготным периодом',
            description: 'Банковская альтернатива без ежедневной ставки МФО.',
          },
          {
            href: pseoPath('mfo_intent', 'bez-biometrii'),
            label: 'Как получить займ без биометрии в рамках закона',
            description: 'Очные офисы, лимиты и отличия от нелегальных сайтов.',
          },
          {
            href: pseoPath('scenario', 'otkaz-po-ebs-prichiny-i-reshenie'),
            label: 'Отказ по ЕБС: причины и способы решения',
            description: 'Как сдать подтверждённую биометрию в банке за 10 минут.',
          },
        ],
      };

    case 'refinance_and_545fz':
      return {
        title: 'Снижение долговой нагрузки и проверка лимитов 545-ФЗ',
        summary:
          'При ПДН выше 50%, наличии двух и более МФО или ограничении 545-ФЗ банки и МФО часто отказывают либо режут лимит. Выгоднее проверить лимиты закона и оценить рефинансирование.',
        links: [
          {
            href: calculatorPaths.mfo_eligibility,
            label: 'Проверка ограничений 545-ФЗ и периода охлаждения',
            description: 'Правило «один дорогой заём в руки» и лимиты ПСК.',
          },
          {
            href: pseoPath('calculator', 'kalkulyator-refinansirovaniya'),
            label: 'Калькулятор рефинансирования долгов',
            description: 'Расчёт экономии при объединении нескольких займов.',
          },
          {
            href: pseoPath('mfo_intent', 'refinansirovanie-mikrozaymov-s-prosrochkami'),
            label: 'Рефинансирование микрозаймов',
            description: 'Условия банковских программ по закрытию МФО.',
          },
          {
            href: pseoPath('mfo_intent', 'refinansirovanie-kreditnyh-kart-drugih-bankov'),
            label: 'Рефинансирование кредитных карт других банков',
            description: 'Перевод долга под льготный период без комиссии.',
          },
        ],
      };

    case 'mfo_and_cards':
      return {
        title: 'Подходящие категории подбора и расчёт переплаты',
        summary:
          'Ваш профиль выглядит сбалансированным. Сравните полную стоимость возврата (ПСК), акции для новых клиентов и банковские карты с беспроцентным периодом до подачи заявки.',
        links: [
          {
            href: pseoPath('mfo_intent', 'pod-0-procentov'),
            label: 'Займы под 0% для новых клиентов',
            description: 'Сравнение условий беспроцентного первого займа при возврате в срок.',
          },
          {
            href: pseoPath('mfo_intent', 'top-mfo'),
            label: 'Рейтинг МФО из реестра ЦБ РФ',
            description: 'Проверенные организации с раскрытием ПСК, ИНН и официальных тарифов.',
          },
          {
            href: pseoPath('mfo_intent', 'kreditnye-karty-bez-procentov'),
            label: 'Кредитные карты с беспроцентным периодом',
            description: 'Альтернатива микрозайму с более низкой ставкой.',
          },
          {
            href: calculatorPaths.mfo_cap,
            label: 'Калькулятор переплаты по микрозайму (353-ФЗ)',
            description: 'Точный расчёт возврата и законодательного потолка начислений.',
          },
        ],
      };

    case 'improve_ch_and_tools':
      return {
        title: 'Как снизить ПДН и повысить шансы перед подачей заявки',
        summary:
          'При текущей конфигурации риск отказа повышен — попробуйте снизить сумму в блоке What-if выше, рассчитайте точный ПДН и сравните варианты для восстановления кредитной истории.',
        links: [
          {
            href: pseoPath('calculator', 'raschet-pdn'),
            label: 'Подробный калькулятор ПДН',
            description: 'Проверьте соотношение всех платежей и дохода по методике ЦБ РФ.',
          },
          {
            href: pseoPath('mfo_intent', 's-plohoy-ki'),
            label: 'Подборка МФО при сниженной кредитной истории',
            description: 'Условия небольших сумм с проверкой полной стоимости.',
          },
          {
            href: pseoPath('mfo_intent', 'kreditnye-karty-s-plohoy-ki'),
            label: 'Кредитные карты при сложной кредитной истории',
            description: 'Банковские карты с невысоким стартовым лимитом.',
          },
        ],
      };
  }
}

export function evaluateLoanPrescoring(raw: PrescoringInput): PrescoringResult {
  const input = prescoringInputSchema.parse(raw ?? {});
  const referenceDate = input.referenceDate ?? todayMoscowIso();

  // Layer 2: 7 weighted factors (sum of max weights === 100)
  const newMonthlyPaymentRub =
    input.termDays <= 30
      ? input.requestedAmountRub * (1 + 0.008 * input.termDays)
      : (input.requestedAmountRub / (input.termDays / 30)) * 1.15;

  const pdnPctRaw =
    input.monthlyIncomeRub <= 0
      ? 100
      : ((input.monthlyPaymentsRub + newMonthlyPaymentRub) / input.monthlyIncomeRub) * 100;
  const pdnPct = Math.round(pdnPctRaw * 10) / 10;

  const breakdown: PrescoringFactorBreakdown = {
    creditHistory: scoreCreditHistory(input.creditHistory),
    pdnRatio: scorePdn(pdnPctRaw),
    fsspStatus: scoreFssp(input.fsspStatus),
    activeMfoCount: scoreActiveMfo(input.activeMfoCount),
    employment: scoreEmployment(input.employment),
    amountRatio: scoreAmountRatio(input.requestedAmountRub, input.monthlyIncomeRub),
    verification: scoreVerification(input.hasGosuslugi, input.hasPersonalCard),
  };

  const rawScore =
    breakdown.creditHistory +
    breakdown.pdnRatio +
    breakdown.fsspStatus +
    breakdown.activeMfoCount +
    breakdown.employment +
    breakdown.amountRatio +
    breakdown.verification;

  // Layer 1: hard stop-factors & regulatory caps
  let cap = 100;
  const stopFactors: PrescoringStopFactor[] = [];
  const warnings: PrescoringWarning[] = [];

  if (!input.age18Plus) {
    cap = 0;
    stopFactors.push({
      code: 'age_under_18',
      cap: 0,
      title: 'Возраст младше 18 лет',
      detail: 'По закону договоры потребительского займа заключаются только с совершеннолетними гражданами.',
    });
  }

  if (input.selfBan) {
    cap = 0;
    stopFactors.push({
      code: 'self_ban_active',
      cap: 0,
      title: 'Действует самозапрет на кредиты и займы',
      detail: 'Банки и МФО обязаны отказать при наличии активного самозапрета в БКИ (ФЗ № 31-ФЗ).',
    });
  }

  if (input.fz161Block) {
    cap = Math.min(cap, 5);
    stopFactors.push({
      code: 'fz161_fincert',
      cap: 5,
      title: 'Ограничение по базе ЦБ РФ (161-ФЗ / ФинЦЕРТ)',
      detail: 'При наличии реквизитов в базе ФинЦЕРТ дистанционная выдача и переводы блокируются до исключения.',
    });
  }

  if (input.activeBankruptcy) {
    cap = Math.min(cap, 5);
    stopFactors.push({
      code: 'active_bankruptcy',
      cap: 5,
      title: 'Активная процедура банкротства',
      detail: 'Во время процедуры банкротства получение новых потребительских займов практически исключено.',
    });
  }

  if (!input.hasPersonalCard) {
    cap = Math.min(cap, 10);
    stopFactors.push({
      code: 'no_personal_card',
      cap: 10,
      title: 'Нет именной банковской карты РФ',
      detail: 'Онлайн-МФО переводят средства только на карту или счёт, оформленные лично на заёмщика.',
    });
  }

  if (input.fz545LimitHit) {
    if (referenceDate >= FZ545_CUTOFF) {
      cap = Math.min(cap, 10);
      stopFactors.push({
        code: 'fz545_limit_active',
        cap: 10,
        title: 'Ограничение 545-ФЗ: уже есть дорогой заём (ПСК > 100%) или период охлаждения',
        detail:
          'С 1 апреля 2027 года действует запрет на выдачу второго займа с ПСК выше 100% годовых и 3-дневный период охлаждения после погашения.',
      });
    } else {
      cap = Math.min(cap, 45);
      warnings.push({
        code: 'fz545_upcoming_april_2027',
        title: 'Риск по лимиту 545-ФЗ (ужесточение с 1 апреля 2027 года)',
        detail:
          'Наличие действующего дорогого займа уже снижает скоринг, а с 01.04.2027 выдача второго займа с ПСК > 100% и без 3-дневной паузы будет запрещена законом.',
      });
    }
  }

  if (!input.hasEbs) {
    if (referenceDate >= EBS_MKK_CUTOFF) {
      cap = Math.min(cap, 15);
      stopFactors.push({
        code: 'ebs_required_mkk',
        cap: 15,
        title: 'Нет подтверждённой биометрии в ЕБС (обязательна с 01.03.2027)',
        detail:
          'Онлайн-выдача в МФК и МКК без ЕБС закрыта законом; без биометрии доступны только очные офисы или банковские кредитные карты.',
      });
    } else {
      const daysUntil = daysBetweenIso(referenceDate, EBS_MKK_UTC_MS);
      warnings.push({
        code: 'ebs_upcoming_march_2027',
        title: `Нет биометрии ЕБС (для МФК уже действует, для МКК — через ${daysUntil} дн.)`,
        detail:
          'Для МФК обязательная биометрия ЕБС действует с 1 марта 2026 года, а для всех МКК вступит в силу с 1 марта 2027 года.',
        daysUntil,
      });
    }
  }

  // Combined high risk
  const combinedRisk =
    input.creditHistory === 'open_gt30' &&
    (input.fsspStatus === 'arrest' || pdnPctRaw > 80);

  if (combinedRisk) {
    cap = Math.min(cap, 20);
    stopFactors.push({
      code: 'combined_high_risk',
      cap: 20,
      title: 'Сочетание длительной просрочки (> 30 дн.) с арестом ФССП или ПДН > 80%',
      detail: 'Кредиторы относят такую комбинацию к критической зоне риска дефолта.',
    });
  }

  // Citizenship caps
  if (input.citizenship === 'cis') {
    cap = Math.min(cap, 70);
    warnings.push({
      code: 'citizenship_cis_restricted',
      title: 'Гражданство СНГ: ограниченное число доступных МФО',
      detail: 'Одобрение возможно только в компаниях со специальными программами для граждан СНГ (патент/ВНЖ и проверка РКЛ МВД).',
    });
  } else if (input.citizenship === 'other') {
    cap = Math.min(cap, 20);
    warnings.push({
      code: 'citizenship_other_restricted',
      title: 'Гражданство вне РФ и СНГ',
      detail: 'Подавляющее большинство онлайн-МФО в России не выдают займы без гражданства РФ или подтверждённого ВНЖ.',
    });
  }

  const finalScore = Math.max(0, Math.min(rawScore, cap));
  const { band, bandLabel, probabilityRangeLabel } = resolveBand(finalScore);
  const pdnZone: PrescoringResult['pdnZone'] =
    pdnPctRaw < 50 ? 'safe' : pdnPctRaw <= 80 ? 'elevated' : 'high';

  // Human-readable positives (up to 3) & negatives (up to 3 + stop factors)
  const positives: string[] = [];
  const negatives: string[] = [];

  if (input.creditHistory === 'good') {
    positives.push('Хорошая кредитная история без текущих просрочек (+26 баллов)');
  } else if (input.creditHistory === 'clean') {
    positives.push('Чистая кредитная история без негативных записей (+20 баллов)');
  } else if (input.creditHistory === 'open_gt30') {
    negatives.push('Открытая просрочка более 30 дней — ключевая причина отказов в БКИ');
  } else if (input.creditHistory === 'open_lt30') {
    negatives.push('Текущая просрочка до 30 дней существенно снижает оценку');
  }

  if (pdnPctRaw < 35) {
    positives.push(`Комфортная долговая нагрузка: расчётный ПДН ${pdnPct}% (ниже порога 50% ЦБ РФ)`);
  } else if (pdnPctRaw < 50) {
    positives.push(`Допустимый ПДН ${pdnPct}% (укладывается в базовый порог ЦБ до 50%)`);
  } else if (pdnPctRaw > 80) {
    negatives.push(`Критически высокий расчётный ПДН ${pdnPct}% (> 80% — зона жёстких макропруденциальных лимитов ЦБ)`);
  } else {
    negatives.push(`Повышенный расчётный ПДН ${pdnPct}% (диапазон 50–80%: риск урезания лимита)`);
  }

  if (input.fsspStatus === 'none') {
    positives.push('Нет открытых исполнительных производств ФССП (+14 баллов)');
  } else if (input.fsspStatus === 'arrest') {
    negatives.push('Арест счетов или крупные долги в ФССП резко снижают вероятность одобрения');
  } else {
    negatives.push('Открытые мелкие долги в базе ФССП снижают скоринговый балл');
  }

  if (input.activeMfoCount === 0 && positives.length < 3) {
    positives.push('Нет других открытых микрозаймов (+12 баллов)');
  } else if (input.activeMfoCount >= 2) {
    negatives.push('Два и более активных займа в МФО повышают риск отказа по нагрузке');
  }

  if (
    (input.employment === 'official' || input.employment === 'pension') &&
    positives.length < 3
  ) {
    positives.push(
      input.employment === 'pension'
        ? 'Стабильный пенсионный доход подтверждает платёжеспособность'
        : 'Официальный доход положительно оценивается скорингом',
    );
  } else if (input.employment === 'none') {
    negatives.push('Отсутствие регулярного дохода резко ограничивает лимит');
  }

  if (input.hasGosuslugi && input.hasPersonalCard && positives.length < 3) {
    positives.push('Подтверждённые Госуслуги и личная карта РФ ускоряют идентификацию');
  }

  // Stop factors always surface at top of negatives
  const stopNegatives = stopFactors.map((s) => s.title);
  const mergedNegatives = [...new Set([...stopNegatives, ...negatives])].slice(0, 5);

  // Smart routing priority (strictly per spec)
  let recommendedRoute: PrescoringRouteCode;
  if (input.selfBan) {
    recommendedRoute = 'self_ban_guide';
  } else if (input.fz161Block) {
    recommendedRoute = 'fz161_guide';
  } else if (
    input.activeBankruptcy ||
    (input.creditHistory === 'open_gt30' && input.fsspStatus === 'arrest')
  ) {
    recommendedRoute = 'fssp_or_bankruptcy';
  } else if (input.citizenship === 'cis') {
    recommendedRoute = 'cis_showcase';
  } else if (!input.hasEbs && referenceDate >= EBS_MKK_CUTOFF && rawScore >= 55) {
    recommendedRoute = 'credit_cards_no_ebs';
  } else if (pdnPctRaw > 50 || input.activeMfoCount >= 2 || input.fz545LimitHit) {
    recommendedRoute = 'refinance_and_545fz';
  } else if (band === 'high' || band === 'medium') {
    recommendedRoute = 'mfo_and_cards';
  } else {
    recommendedRoute = 'improve_ch_and_tools';
  }

  const routeDetails = buildRouteDetails(recommendedRoute);

  const offersBlockedByHardStop =
    !input.age18Plus ||
    input.selfBan ||
    input.fz161Block ||
    input.activeBankruptcy ||
    !input.hasPersonalCard ||
    combinedRisk ||
    input.citizenship === 'other' ||
    recommendedRoute === 'self_ban_guide' ||
    recommendedRoute === 'fz161_guide' ||
    recommendedRoute === 'fssp_or_bankruptcy';

  return {
    rawScore,
    cap,
    finalScore,
    band,
    bandLabel,
    probabilityRangeLabel,
    newMonthlyPaymentRub: Math.round(newMonthlyPaymentRub),
    pdnPct,
    pdnZone,
    combinedRisk,
    hasHardStop: stopFactors.length > 0,
    offersBlockedByHardStop,
    primaryStopFactorCode: stopFactors[0]?.code ?? null,
    stopFactors,
    warnings,
    breakdown,
    positives: positives.slice(0, 3),
    negatives: mergedNegatives,
    recommendedRoute,
    recommendedRouteTitle: routeDetails.title,
    recommendedRouteSummary: routeDetails.summary,
    recommendedLinks: routeDetails.links,
    referenceDate,
  };
}
