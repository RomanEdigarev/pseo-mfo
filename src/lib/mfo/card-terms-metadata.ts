import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { computeOfferProfitScore } from '@/lib/mfo/offer-sorting';
import type { CreditOffer, PublicOffer } from '@/lib/offer-publication';

export type IntentMatrixKind =
  | 'cash_withdrawal_cards'
  | 'balance_transfer_refinance'
  | 'bankruptcy_and_unemployed'
  | 'cis_non_residents'
  | 'pensioners';

export interface CardTermsMetadata {
  cashWithdrawalFreeLimit: string;
  cashWithdrawalGrace: string;
  cashWithdrawalFeeOverLimit: string;
  balanceTransferGrace: string;
  balanceTransferFee: string;
  serviceFee: string;
}

export interface CisOfferMetadata {
  citizenships: string;
  documentsRequired: string;
  rklAndPermitNote: string;
}

export interface IntentMatrixOfferInput {
  id: number;
  slug?: string;
  category: CreditOffer['category'];
  title: string;
  legalEntity: string;
  inn: string;
  erid: string;
  minAmountRub: number;
  maxAmountRub: number;
  pskText: string;
  rateText: string;
  officialTermsUrl: string;
  hasSbp: boolean;
  isRoundTheClock: boolean;
  minTermDays?: number;
  maxTermDays?: number;
  ageMin?: number;
  ageMax?: number;
  isZeroPercentFirstLoan?: boolean;
  acceptsBadCredit?: boolean;
  noPhoneCalls?: boolean;
  payoutMethods?: readonly string[];
  intentTags?: readonly string[];
  approvalProfile?: PublicOffer['approvalProfile'];
  cbrRegistryNumber?: string | null;
  cbrProfile?: PublicMfoOffer['cbrProfile'];
  priorityWeight?: number;
  approvalRatePct?: number;
  epcRub?: number;
}

export interface IntentMatrixRow {
  offerId: number;
  slug?: string;
  category: CreditOffer['category'];
  title: string;
  legalEntity: string;
  inn: string;
  erid: string;
  officialTermsUrl: string;
  position: number;
  pskLine: string;
  rateLine: string;
  cells: readonly [string, string, string];
  ctaLabel: string;
}

export interface IntentMatrixModel {
  kind: IntentMatrixKind;
  heading: string;
  lead: string;
  disclaimer: string;
  columns: readonly [string, string, string];
  rows: readonly IntentMatrixRow[];
}

const intRub = new Intl.NumberFormat('ru-RU');

const CIS_SLUGS = new Set([
  'grazhdanam-kazahstana',
  'kirgiziya',
  'grazhdanam-sng',
  'tadzhikistan',
  'uzbekistan',
  'dlya-migrantov',
]);

const PENSIONER_SLUGS = new Set(['pensioneram', 'pensioneram-do-80-let']);
const BANKRUPTCY_UNEMPLOYED_SLUGS = new Set(['posle-bankrotstva', 'bezrabotnym']);
const EXCLUDED_RF_CIS_SLUGS = new Set(['baibol-mfo', 'finmi-nerezidentam', 'asiacredit-mfo']);
const EXCLUDED_RF_CIS_TAGS = new Set(['non_resident_only', 'citizenship_kg_tj_uz']);

function isCisSpecializedOffer(offer: Pick<IntentMatrixOfferInput, 'slug' | 'intentTags'>): boolean {
  if (offer.slug && EXCLUDED_RF_CIS_SLUGS.has(offer.slug)) return true;
  return Boolean(offer.intentTags?.some((tag) => EXCLUDED_RF_CIS_TAGS.has(tag)));
}

/**
 * Проверенные тарифные метаданные активных банковских карт и программ рефинансирования.
 * Ключ — `offers.slug`. Для новых офферов (добавляемых позже) предусмотрен безопасный fallback.
 */
export const CARD_TERMS_METADATA: Readonly<Record<string, CardTermsMetadata>> = {
  'vtb-karta-vozmozhnostey': {
    cashWithdrawalFreeLimit: 'До 100 000 ₽ в первые 30 дней с даты договора',
    cashWithdrawalGrace: 'До 110 дней (в рамках лимита первых 30 дней)',
    cashWithdrawalFeeOverLimit: '5,9% + 590 ₽ (грейс не действует)',
    balanceTransferGrace: 'До 200 дней без % на закрытие кредиток других банков',
    balanceTransferFee: '0 ₽ по акции рефинансирования; обслуживание 0 ₽',
    serviceFee: '0 ₽ навсегда',
  },
  'vtb-kreditnaya-karta-rezerv': {
    cashWithdrawalFreeLimit: 'Без комиссии (0%) в пределах одобренного лимита 10–49,9 тыс. ₽',
    cashWithdrawalGrace: 'Без классического грейса: фикс. плата за дни наличия долга',
    cashWithdrawalFeeOverLimit: 'Комиссия за снятие 0%; фикс. дневная плата по тарифу лимита',
    balanceTransferGrace: 'Не предназначена для перевода баланса (резерв до 49 999 ₽)',
    balanceTransferFee: 'Обслуживание 0 ₽; снятие наличных 0%',
    serviceFee: '0 ₽',
  },
  'zenit-kreditnaya-karta': {
    cashWithdrawalFreeLimit: 'До 100 000 ₽ по паспорту (общий лимит до 2 млн ₽)',
    cashWithdrawalGrace: 'Отдельный льготный период до 120 дней на снятие/переводы',
    cashWithdrawalFeeOverLimit: 'Уточняйте тариф выдачи (стандартно около 5,5% + 500 ₽)',
    balanceTransferGrace: 'Раздельный грейс до 120 дней; лимит до 2 000 000 ₽',
    balanceTransferFee: 'Обслуживание 0 ₽; комиссия перевода по тарифу карты',
    serviceFee: '0 ₽',
  },
  'tbank-kreditnaya-karta': {
    cashWithdrawalFreeLimit: 'Переводы СБП до 50 000 ₽/мес (до 100 000 ₽ с Pro); снятие с комиссией',
    cashWithdrawalGrace: 'На снятие наличных грейс не действует (55 дней — на покупки)',
    cashWithdrawalFeeOverLimit: '2,9% + 290 ₽ (на базовых тарифах до 4,9% + 490 ₽)',
    balanceTransferGrace: 'До 120 дней без % по услуге «Перевод баланса»',
    balanceTransferFee: '0 ₽ за перевод баланса на закрытие карт других банков',
    serviceFee: '0–590 ₽/год (0 ₽ с Pro)',
  },
  'tbank-refinansirovanie': {
    cashWithdrawalFreeLimit: 'Кредит наличными / погашение кредитов и карт на счёт',
    cashWithdrawalGrace: 'Классический график платежей (без грейса)',
    cashWithdrawalFeeOverLimit: 'Без комиссии за выдачу на карту',
    balanceTransferGrace: 'Объединение кредитных карт, кредитов и МФО в один платёж',
    balanceTransferFee: '0 ₽ за оформление; лимит от 50 000 до 5 000 000 ₽',
    serviceFee: '0 ₽',
  },
  'vtb-kredit-nalichnymi': {
    cashWithdrawalFreeLimit: 'Зачисление на карту ВТБ с последующим снятием',
    cashWithdrawalGrace: 'График ежемесячных платежей',
    cashWithdrawalFeeOverLimit: 'Без комиссии за выдачу в банкоматах ВТБ',
    balanceTransferGrace: 'Закрытие долгов по картам под ставку ниже кредиток',
    balanceTransferFee: 'Лимит от 100 001 до 7 000 000 ₽; доход от 15 000 ₽',
    serviceFee: '0 ₽',
  },
  'zenit-kredit-nalichnymi': {
    cashWithdrawalFreeLimit: 'Выдача на счёт / карту банка',
    cashWithdrawalGrace: 'График ежемесячных платежей',
    cashWithdrawalFeeOverLimit: 'По тарифу счёта выдачи',
    balanceTransferGrace: 'Погашение задолженностей других банков одним кредитом',
    balanceTransferFee: 'Лимит от 100 000 до 5 000 000 ₽; стаж от 3 мес.',
    serviceFee: '0 ₽',
  },
  'akbars-kredit-nalichnymi': {
    cashWithdrawalFreeLimit: 'Выдача на счёт / карту банка',
    cashWithdrawalGrace: 'График ежемесячных платежей',
    cashWithdrawalFeeOverLimit: 'По тарифу счёта выдачи',
    balanceTransferGrace: 'Рефинансирование и закрытие действующих карт/кредитов',
    balanceTransferFee: 'Лимит от 30 000 до 5 000 000 ₽; стаж от 3 мес.',
    serviceFee: '0 ₽',
  },
};

export const CIS_OFFER_METADATA: Readonly<Record<string, CisOfferMetadata>> = {
  'tezfinance-mfo': {
    citizenships: 'Кыргызстан, Узбекистан, Таджикистан, Казахстан, РФ',
    documentsRequired: 'Паспорт / ID-карта + миграционная карта или регистрация',
    rklAndPermitNote: 'ЕАЭС (КЗ/КГ) — без патента; УЗ/ТД — патент или РВП/ВНЖ; проверка РКЛ МВД',
  },
  'baibol-mfo': {
    citizenships: 'Узбекистан, Таджикистан, Кыргызстан (21–70 лет)',
    documentsRequired: 'Национальный паспорт + регистрация в РФ',
    rklAndPermitNote: 'Патент (для УЗ/ТД) или трудовой договор (ЕАЭС); первый заём 0% до 14 дн.',
  },
  'asiacredit-mfo': {
    citizenships: 'Узбекистан, Таджикистан, Кыргызстан (21–65 лет)',
    documentsRequired: 'Паспорт + миграционный учёт + подтверждение занятости',
    rklAndPermitNote: 'Выдача до 100 000 ₽ по графику; требуется отсутствие в РКЛ МВД',
  },
  'finmi-nerezidentam': {
    citizenships: 'Граждане стран СНГ (18–70 лет)',
    documentsRequired: 'Паспорт + регистрация в РФ + банковская карта РФ / СБП',
    rklAndPermitNote: 'Проверка законности пребывания (РКЛ МВД) и патента/ВНЖ при наличии',
  },
  'dopoluchkino-mfo': {
    citizenships: 'РФ и отдельные категории нерезидентов с ВНЖ/регистрацией',
    documentsRequired: 'Паспорт + ВНЖ / регистрация + именная карта банка РФ',
    rklAndPermitNote: 'Первый заём 0% по акции; перевод на карту МИР или через СБП',
  },
};

export function resolveIntentMatrixKind(routeSlug: string | undefined): IntentMatrixKind | null {
  if (!routeSlug) return null;
  if (routeSlug === 'kreditnye-karty-so-snyatiem-nalichnyh') return 'cash_withdrawal_cards';
  if (routeSlug === 'refinansirovanie-kreditnyh-kart-drugih-bankov') {
    return 'balance_transfer_refinance';
  }
  if (BANKRUPTCY_UNEMPLOYED_SLUGS.has(routeSlug)) return 'bankruptcy_and_unemployed';
  if (CIS_SLUGS.has(routeSlug)) return 'cis_non_residents';
  if (PENSIONER_SLUGS.has(routeSlug)) return 'pensioners';
  return null;
}

export function getCardTermsMetadata(offer: Pick<IntentMatrixOfferInput, 'slug' | 'category' | 'minAmountRub' | 'maxAmountRub'>): CardTermsMetadata {
  if (offer.slug && Object.hasOwn(CARD_TERMS_METADATA, offer.slug)) {
    return CARD_TERMS_METADATA[offer.slug]!;
  }

  const limitRange = `${intRub.format(offer.minAmountRub)} – ${intRub.format(offer.maxAmountRub)} ₽`;
  if (offer.category === 'credit_card') {
    return {
      cashWithdrawalFreeLimit: 'Уточняйте льготный лимит снятия в тарифе карты',
      cashWithdrawalGrace: 'По условиям льготного периода банка',
      cashWithdrawalFeeOverLimit: 'По тарифу банка на операции снятия/переводов',
      balanceTransferGrace: `Кредитный лимит ${limitRange}; условия перевода баланса по тарифу`,
      balanceTransferFee: 'Уточняйте комиссию за перевод баланса в договоре',
      serviceFee: 'По тарифу банка',
    };
  }

  return {
    cashWithdrawalFreeLimit: `Кредитный лимит ${limitRange}`,
    cashWithdrawalGrace: 'Погашение по графику платежей',
    cashWithdrawalFeeOverLimit: 'По условиям договора банка',
    balanceTransferGrace: 'Рефинансирование действующих кредитов и карт',
    balanceTransferFee: `Лимит ${limitRange}; условия перевода в договоре`,
    serviceFee: '0 ₽',
  };
}

function cleanPsk(raw: string): string {
  return raw
    .replace(/^(?:ПСК|полная стоимость кредита \(займа\))\s*[·:–-]?\s*/iu, '')
    .replace(/\.+$/u, '');
}

function cleanRate(raw: string): string {
  return raw.replace(/^ставка\s+/iu, '').replace(/\.+$/u, '');
}

function sortByProfitThenId<T extends IntentMatrixOfferInput>(offers: readonly T[]): T[] {
  return [...offers].sort((a, b) => {
    const scoreDiff =
      computeOfferProfitScore({
        priorityWeight: a.priorityWeight ?? 100,
        approvalRatePct: a.approvalRatePct ?? 50,
        epcRub: a.epcRub ?? 0,
        isZeroPercentFirstLoan: Boolean(a.isZeroPercentFirstLoan),
      }) -
      computeOfferProfitScore({
        priorityWeight: b.priorityWeight ?? 100,
        approvalRatePct: b.approvalRatePct ?? 50,
        epcRub: b.epcRub ?? 0,
        isZeroPercentFirstLoan: Boolean(b.isZeroPercentFirstLoan),
      });
    if (Math.abs(scoreDiff) > 1e-6) return -scoreDiff;
    return a.id - b.id;
  });
}

function formatPayoutLabel(offer: IntentMatrixOfferInput): string {
  const methods = offer.payoutMethods ?? [];
  const hasMir = methods.includes('card_mir') || methods.length === 0;
  const hasSbp = offer.hasSbp || methods.includes('sbp');
  if (hasMir && hasSbp) return 'Карта МИР · СБП';
  if (hasMir) return 'Карта МИР';
  if (hasSbp) return 'СБП';
  return 'На именную карту РФ';
}

function buildEbsAndZeroLabel(offer: IntentMatrixOfferInput): string {
  const ebs =
    offer.cbrProfile?.mfoTypeLabel === 'МФК' ||
    offer.cbrProfile?.ebsPhase === 'mandatory_active' ||
    /\bМФК\b/iu.test(offer.legalEntity)
      ? 'МФК: биометрия ЕБС обязательна'
      : 'МКК: без ЕБС до 01.03.2027';
  const promo = offer.isZeroPercentFirstLoan ? 'Первый заём 0% в срок' : 'Стандартная ставка';
  return `${ebs} · ${promo}`;
}

function cisRouteTitleSuffix(routeSlug: string): string {
  switch (routeSlug) {
    case 'grazhdanam-kazahstana':
      return 'для граждан Казахстана (ЕАЭС)';
    case 'kirgiziya':
      return 'для граждан Киргизии (ЕАЭС)';
    case 'tadzhikistan':
      return 'для граждан Таджикистана';
    case 'uzbekistan':
      return 'для граждан Узбекистана';
    case 'dlya-migrantov':
      return 'для трудовых мигрантов в РФ';
    default:
      return 'для граждан СНГ в России';
  }
}

function buildCisDocumentSummary(offer: IntentMatrixOfferInput, routeSlug: string): CisOfferMetadata {
  if (offer.slug && Object.hasOwn(CIS_OFFER_METADATA, offer.slug)) {
    const base = CIS_OFFER_METADATA[offer.slug]!;
    if (routeSlug === 'grazhdanam-kazahstana' || routeSlug === 'kirgiziya') {
      return {
        ...base,
        rklAndPermitNote: 'Страна ЕАЭС: патент не требуется; нужен миграционный учёт и отсутствие в РКЛ МВД',
      };
    }
    return base;
  }

  return {
    citizenships: 'Граждане стран СНГ (уточняйте список стран в анкете)',
    documentsRequired: 'Паспорт + миграционная карта / регистрация в РФ',
    rklAndPermitNote:
      routeSlug === 'grazhdanam-kazahstana' || routeSlug === 'kirgiziya'
        ? 'ЕАЭС — без патента; проверка РКЛ МВД'
        : 'Патент или РВП/ВНЖ + проверка РКЛ МВД',
  };
}

/**
 * Строит детерминированную модель коммерческой матрицы сравнения под конкретный поисковый интент.
 */
export function buildIntentComparisonMatrixModel({
  kind,
  routeSlug,
  offers,
  maxRows = 6,
}: {
  kind: IntentMatrixKind;
  routeSlug: string;
  offers: readonly IntentMatrixOfferInput[];
  maxRows?: number;
}): IntentMatrixModel | null {
  if (offers.length === 0) return null;

  const deduped = Array.from(new Map(offers.map((offer) => [offer.id, offer])).values());

  switch (kind) {
    case 'cash_withdrawal_cards': {
      const cardOffers = deduped.filter((offer) => offer.category === 'credit_card').slice(0, maxRows);
      if (cardOffers.length === 0) return null;
      return {
        kind,
        heading: 'Сравнение условий снятия наличных с кредитных карт без комиссии',
        lead: 'Ключевые отличия по лимиту бесплатного снятия, действию льготного периода и комиссии сверх лимита — проверьте перед оформлением, чтобы не потерять грейс.',
        disclaimer:
          'Оценивайте свои финансовые возможности и риски. Льготные лимиты на снятие наличных и переводы зависят от индивидуального тарифа банка — изучите все условия кредита (займа) на сайте кредитора.',
        columns: [
          'Лимит снятия без комиссии',
          'Грейс на снятие наличных',
          'Комиссия сверх лимита',
        ],
        rows: cardOffers.map((offer, index) => {
          const meta = getCardTermsMetadata(offer);
          return {
            offerId: offer.id,
            slug: offer.slug,
            category: offer.category,
            title: offer.title,
            legalEntity: offer.legalEntity,
            inn: offer.inn,
            erid: offer.erid,
            officialTermsUrl: offer.officialTermsUrl,
            position: index + 1,
            pskLine: `Полная стоимость кредита (займа) ${cleanPsk(offer.pskText)}`,
            rateLine: `Ставка ${cleanRate(offer.rateText)}`,
            cells: [
              meta.cashWithdrawalFreeLimit,
              meta.cashWithdrawalGrace,
              meta.cashWithdrawalFeeOverLimit,
            ],
            ctaLabel: 'Оформить карту →',
          };
        }),
      };
    }

    case 'balance_transfer_refinance': {
      // На странице рефинансирования кредиток ставим первыми карты с 0% переводом баланса,
      // затем банковские программы рефинансирования (исключая залоговые ПТС-займы, если есть банковские).
      const nonCollateral = deduped.filter(
        (offer) => offer.slug !== 'mkk-tor-pts' && offer.slug !== 'credexa-zalog-pts',
      );
      const pool = nonCollateral.length > 0 ? nonCollateral : deduped;
      const ordered = [...pool]
        .sort((a, b) => {
          const aScore =
            a.slug === 'vtb-karta-vozmozhnostey'
              ? 0
              : a.slug === 'tbank-kreditnaya-karta'
                ? 1
                : a.slug === 'tbank-refinansirovanie'
                  ? 2
                  : a.category === 'credit_card'
                    ? 3
                    : 4;
          const bScore =
            b.slug === 'vtb-karta-vozmozhnostey'
              ? 0
              : b.slug === 'tbank-kreditnaya-karta'
                ? 1
                : b.slug === 'tbank-refinansirovanie'
                  ? 2
                  : b.category === 'credit_card'
                    ? 3
                    : 4;
          return aScore - bScore || a.id - b.id;
        })
        .slice(0, maxRows);

      if (ordered.length === 0) return null;
      return {
        kind,
        heading: 'Сравнение программ рефинансирования кредитных карт и перевода баланса',
        lead: 'Сравните беспроцентный перевод баланса (0% на 120–200 дней) и банковские программы рефинансирования с фиксированным графиком платежей.',
        disclaimer:
          'Оценивайте свои финансовые возможности и риски. Беспроцентный перевод баланса действует при соблюдении условий закрытия сторонней карты — изучите все условия кредита (займа) перед подписанием.',
        columns: [
          'Перевод баланса / срок 0%',
          'Комиссия и условия',
          'Лимит программы',
        ],
        rows: ordered.map((offer, index) => {
          const meta = getCardTermsMetadata(offer);
          return {
            offerId: offer.id,
            slug: offer.slug,
            category: offer.category,
            title: offer.title,
            legalEntity: offer.legalEntity,
            inn: offer.inn,
            erid: offer.erid,
            officialTermsUrl: offer.officialTermsUrl,
            position: index + 1,
            pskLine: `Полная стоимость кредита (займа) ${cleanPsk(offer.pskText)}`,
            rateLine: `Ставка ${cleanRate(offer.rateText)}`,
            cells: [
              meta.balanceTransferGrace,
              meta.balanceTransferFee,
              `${intRub.format(offer.minAmountRub)} – ${intRub.format(offer.maxAmountRub)} ₽`,
            ],
            ctaLabel: offer.category === 'credit_card' ? 'Оформить карту →' : 'Перейти к условиям →',
          };
        }),
      };
    }

    case 'bankruptcy_and_unemployed': {
      const mfoList = sortByProfitThenId(
        deduped.filter((offer) => offer.category === 'mfo' && !isCisSpecializedOffer(offer)),
      ).slice(0, maxRows);
      if (mfoList.length === 0) return null;
      const isBankruptcy = routeSlug === 'posle-bankrotstva';
      return {
        kind,
        heading: isBankruptcy
          ? 'Условия действующих МФО из реестра ЦБ для заёмщиков после банкротства'
          : 'Сравнение условий МФО для заёмщиков без официального трудоустройства',
        lead: isBankruptcy
          ? 'После завершения процедуры по 127-ФЗ заёмщик обязан сообщать кредитору о факте банкротства в течение 5 лет (ст. 213.30). Сравните требования к справкам, первый заём 0% и статус в реестре ЦБ.'
          : 'Сравните требования к подтверждению дохода, наличие звонков, лимиты суммы и первый заём под 0% среди действующих МФО из реестра ЦБ РФ.',
        disclaimer:
          'Оценивайте свои финансовые возможности и риски. Индивидуальное решение по заявке, лимит и итоговую ПСК определяет кредитор после проверки анкеты и БКИ.',
        columns: [
          'Требования к справкам и скоринг',
          isBankruptcy ? 'После 127-ФЗ и реестр ЦБ' : 'Проверка и без звонков',
          'Первый заём 0% и лимит',
        ],
        rows: mfoList.map((offer, index) => {
          const docs = offer.noPhoneCalls
            ? 'Паспорт РФ, онлайн-анкета без обзвона контактов'
            : 'Паспорт РФ, справка 2-НДФЛ обычно не требуется';
          const cbrNum = offer.cbrProfile?.regNumber ?? offer.cbrRegistryNumber;
          const mfoType =
            offer.cbrProfile?.mfoTypeLabel ??
            (/\bМФК\b/iu.test(offer.legalEntity) ? 'МФК' : 'МКК');
          const middleCell = isBankruptcy
            ? `${mfoType}${cbrNum ? ` №${cbrNum}` : ''} · учитывает КИ и статус 127-ФЗ`
            : `${offer.acceptsBadCredit ? 'Лояльный скоринг КИ' : 'Автоскоринг анкеты'} · ${offer.noPhoneCalls ? 'без звонков' : 'подтверждение по СМС'}`;
          const promoCell = `${offer.isZeroPercentFirstLoan ? 'Есть акция 0%' : 'Стандартная ставка'} · до ${intRub.format(offer.maxAmountRub)} ₽`;

          return {
            offerId: offer.id,
            slug: offer.slug,
            category: offer.category,
            title: offer.title,
            legalEntity: offer.legalEntity,
            inn: offer.inn,
            erid: offer.erid,
            officialTermsUrl: offer.officialTermsUrl,
            position: index + 1,
            pskLine: `Полная стоимость кредита (займа) ${cleanPsk(offer.pskText)}`,
            rateLine: `Ставка ${cleanRate(offer.rateText)}`,
            cells: [docs, middleCell, promoCell],
            ctaLabel: 'Подать заявку →',
          };
        }),
      };
    }

    case 'cis_non_residents': {
      const mfoList = sortByProfitThenId(
        deduped.filter((offer) => offer.category === 'mfo'),
      ).slice(0, maxRows);
      if (mfoList.length === 0) return null;
      return {
        kind,
        heading: `Сравнение документов и условий МФО ${cisRouteTitleSuffix(routeSlug)}`,
        lead: 'Требования к гражданству, патенту/ВНЖ, проверке по реестру контролируемых лиц (РКЛ МВД) и способу перевода на карту российского банка.',
        disclaimer:
          'Оценивайте свои финансовые возможности и риски. Перечень принимаемых документов и регионов регистрации проверяйте в индивидуальных условиях выбранной МФО.',
        columns: [
          'Гражданство и документы',
          'Патент / ВНЖ и РКЛ МВД',
          'Получение и лимит',
        ],
        rows: mfoList.map((offer, index) => {
          const cisMeta = buildCisDocumentSummary(offer, routeSlug);
          return {
            offerId: offer.id,
            slug: offer.slug,
            category: offer.category,
            title: offer.title,
            legalEntity: offer.legalEntity,
            inn: offer.inn,
            erid: offer.erid,
            officialTermsUrl: offer.officialTermsUrl,
            position: index + 1,
            pskLine: `Полная стоимость кредита (займа) ${cleanPsk(offer.pskText)}`,
            rateLine: `Ставка ${cleanRate(offer.rateText)}`,
            cells: [
              `${cisMeta.citizenships}. ${cisMeta.documentsRequired}`,
              cisMeta.rklAndPermitNote,
              `${formatPayoutLabel(offer)} · до ${intRub.format(offer.maxAmountRub)} ₽`,
            ],
            ctaLabel: 'Подать заявку →',
          };
        }),
      };
    }

    case 'pensioners': {
      const isUpTo80 = routeSlug === 'pensioneram-do-80-let';
      const mfoList = [...deduped]
        .filter((offer) => offer.category === 'mfo' && !isCisSpecializedOffer(offer))
        .sort((a, b) => {
          const ageDiff = (b.ageMax ?? 0) - (a.ageMax ?? 0);
          if (isUpTo80 && ageDiff !== 0) return ageDiff;
          if (ageDiff !== 0 && ((b.ageMax ?? 0) >= 75 || (a.ageMax ?? 0) >= 75)) {
            return ageDiff;
          }
          return (
            computeOfferProfitScore({
              priorityWeight: b.priorityWeight ?? 100,
              approvalRatePct: b.approvalRatePct ?? 50,
              epcRub: b.epcRub ?? 0,
              isZeroPercentFirstLoan: Boolean(b.isZeroPercentFirstLoan),
            }) -
              computeOfferProfitScore({
                priorityWeight: a.priorityWeight ?? 100,
                approvalRatePct: a.approvalRatePct ?? 50,
                epcRub: a.epcRub ?? 0,
                isZeroPercentFirstLoan: Boolean(a.isZeroPercentFirstLoan),
              }) || a.id - b.id
          );
        })
        .slice(0, maxRows);

      if (mfoList.length === 0) return null;
      return {
        kind,
        heading: isUpTo80
          ? 'Сравнение МФО для пенсионеров до 80–90 лет: возраст, карта МИР и ЕБС'
          : 'Сравнение МФО для пенсионеров: максимальный возраст, карта МИР и правила ЕБС',
        lead: 'Верхняя возрастная граница заёмщика, зачисление на пенсионную карту МИР или через СБП и требования к биометрии ЕБС до 1 марта 2027 года.',
        disclaimer:
          'Оценивайте свои финансовые возможности и риски. Возрастные границы и доступность акции 0% зависят от выбранного тарифа — изучите все условия кредита (займа) на сайте МФО.',
        columns: [
          'Возраст заёмщика',
          'Пенсионная карта МИР / СБП',
          'ЕБС-2027 и акция 0%',
        ],
        rows: mfoList.map((offer, index) => ({
          offerId: offer.id,
          slug: offer.slug,
          category: offer.category,
          title: offer.title,
          legalEntity: offer.legalEntity,
          inn: offer.inn,
          erid: offer.erid,
          officialTermsUrl: offer.officialTermsUrl,
          position: index + 1,
          pskLine: `Полная стоимость кредита (займа) ${cleanPsk(offer.pskText)}`,
          rateLine: `Ставка ${cleanRate(offer.rateText)}`,
          cells: [
            `от ${offer.ageMin ?? 18} до ${offer.ageMax ?? 75} лет`,
            `${formatPayoutLabel(offer)} · до ${intRub.format(offer.maxAmountRub)} ₽`,
            buildEbsAndZeroLabel(offer),
          ],
          ctaLabel: 'Подать заявку →',
        })),
      };
    }
  }
}
