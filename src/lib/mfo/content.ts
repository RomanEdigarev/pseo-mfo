import type { MfoEntity } from './types';

export interface ComplaintsVisualSummary {
  badgeText: string;
  shortMetaText: string;
  tone: 'emerald' | 'amber' | 'rose';
  failsOporaFilter: boolean;
  warningText: string | null;
}

export interface MfoFaqItem {
  question: string;
  answer: string;
}

const ruNumber = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatRuDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!match) return null;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

export function pluralizeYearsRu(years: number): string {
  const mod100 = years % 100;
  const mod10 = years % 10;
  if (mod100 >= 11 && mod100 <= 14) return 'лет';
  if (mod10 === 1) return 'год';
  if (mod10 >= 2 && mod10 <= 4) return 'года';
  return 'лет';
}

export function formatMarketAgeLabel(years: number | null): string | null {
  if (years === null) return null;
  if (years === 0) return 'менее года в реестре ЦБ';
  return `${years} ${pluralizeYearsRu(years)} в реестре ЦБ`;
}

export function getMfoDisplayName(entity: Pick<MfoEntity, 'brandName' | 'shortName' | 'legalName'>): string {
  return entity.brandName?.trim() || entity.shortName?.trim() || entity.legalName.trim();
}

export function formatComplaintsSummary(entity: MfoEntity): ComplaintsVisualSummary {
  const { indexValue, tier, periodLabel } = entity.complaints;

  if (tier === 'unranked' || indexValue === null) {
    return {
      badgeText: 'Вне антирэнкинга жалоб ЦБ РФ (низкий уровень обращений)',
      shortMetaText: `Вне антирэнкинга жалоб ЦБ РФ за ${periodLabel} год`,
      tone: 'emerald',
      failsOporaFilter: false,
      warningText: null,
    };
  }

  const formattedVal = ruNumber.format(indexValue);

  if (tier === 'green') {
    return {
      badgeText: `Зелёный уровень надёжности · ${formattedVal} жалоб на 100 тыс. договоров`,
      shortMetaText: `Зелёный уровень жалоб ЦБ (${formattedVal} на 100 тыс. договоров)`,
      tone: 'emerald',
      failsOporaFilter: false,
      warningText: null,
    };
  }

  if (tier === 'yellow') {
    return {
      badgeText: `Средний уровень жалоб ЦБ · ${formattedVal} на 100 тыс. договоров`,
      shortMetaText: `Средний уровень жалоб ЦБ (${formattedVal} на 100 тыс. договоров)`,
      tone: 'amber',
      failsOporaFilter: false,
      warningText: null,
    };
  }

  const failsOporaFilter = indexValue > 5.0;
  return {
    badgeText: `Повышенный уровень жалоб ЦБ · ${formattedVal} на 100 тыс. договоров`,
    shortMetaText: `Повышенный уровень жалоб ЦБ (${formattedVal} на 100 тыс. договоров)`,
    tone: 'rose',
    failsOporaFilter,
    warningText: failsOporaFilter
      ? `Индикатор обоснованных жалоб (${formattedVal} на 100 тыс. договоров за ${periodLabel} год) превышает порог 5,0 — организация не проходит фильтр отбора «Опоры».`
      : null,
  };
}

/**
 * Детерминированный аналитический разбор надёжности и реформы 2026–2027 (ровно 3 абзаца),
 * формируемый строго по реальным полям MfoEntity без LLM в рантайме.
 */
export function buildMfoAnalysisParagraphs(
  entity: MfoEntity,
  marketMedianAgeYears: number,
): [string, string, string] {
  const displayName = getMfoDisplayName(entity);
  const typeLabel = entity.type === 'MFK' ? 'микрофинансовой компанией (МФК)' : 'микрокредитной компанией (МКК)';
  const regDateText = formatRuDate(entity.registeredAt);
  const exclDateText = formatRuDate(entity.excludedAt);
  const medianText = `${marketMedianAgeYears.toLocaleString('ru-RU')} ${pluralizeYearsRu(Math.round(marketMedianAgeYears))}`;

  // Paragraph 1: Status & market tenure vs median
  let p1: string;
  if (entity.status === 'blacklist') {
    p1 = `${displayName} (${entity.legalName}, ИНН ${entity.inn || 'не указан'}) отмечена в предупредительном списке Банка России (BlackList)${exclDateText ? ` и исключена из государственного реестра МФО ${exclDateText}` : ''}. Выдача новых потребительских займов от имени этой организации сопряжена с критическим риском: не переводите предоплату, не вводите данные банковской карты и не подписывайте дистанционные оферты.`;
  } else if (entity.status === 'excluded') {
    p1 = `${displayName} (${entity.legalName}) исключена из государственного реестра МФО Банка России${exclDateText ? ` ${exclDateText}` : ''} (архивная запись № ${entity.regNumber}${regDateText ? ` от ${regDateText}` : ''}). После исключения компания теряет право выдавать новые микрозаймы, однако действующие ранее договоры остаются в силе и подлежат урегулированию в рамках 353-ФЗ.`;
  } else if (entity.marketAgeYears !== null && entity.marketAgeYears > marketMedianAgeYears) {
    p1 = `${displayName} является действующей ${typeLabel} из реестра Банка России (№ ${entity.regNumber}${regDateText ? `, в реестре с ${regDateText}` : ''}). Стаж работы на рынке составляет ${entity.marketAgeYears} ${pluralizeYearsRu(entity.marketAgeYears)}, что выше медианы действующих МФО по России (${medianText}) — длительное пребывание под надзором регулятора свидетельствует об устойчивой операционной истории.`;
  } else if (entity.marketAgeYears !== null && entity.marketAgeYears >= Math.max(2, marketMedianAgeYears - 2)) {
    p1 = `${displayName} работает в статусе действующей ${typeLabel} в реестре ЦБ РФ (№ ${entity.regNumber}${regDateText ? `, дата внесения ${regDateText}` : ''}). Стаж компании составляет ${entity.marketAgeYears} ${pluralizeYearsRu(entity.marketAgeYears)}, что соответствует медианному уровню рынка действующих МФО (${medianText}).`;
  } else {
    const ageNote =
      entity.marketAgeYears !== null
        ? `стаж в реестре составляет ${entity.marketAgeYears === 0 ? 'менее одного года' : `${entity.marketAgeYears} ${pluralizeYearsRu(entity.marketAgeYears)}`} при медиане рынка ${medianText}`
        : `дата внесения в открытом реестре не детализирована (медиана действующих МФО — ${medianText})`;
    p1 = `${displayName} зарегистрирована в государственном реестре Банка России как действующая ${typeLabel} (№ ${entity.regNumber}${regDateText ? ` от ${regDateText}` : ''}). Это относительно молодой участник рынка: ${ageNote}, поэтому перед подписанием договора особенно важно проверять индивидуальные условия ПСК и отсутствие платных подписок.`;
  }

  // Paragraph 2: Regulation 2026-2027 (545-FZ & EBS)
  let p2: string;
  if (entity.status !== 'active') {
    p2 = `Поскольку организация не имеет статуса действующей МФО в реестре ЦБ РФ, правила дистанционной идентификации ЕБС и законные лимиты 545-ФЗ на новые выдачи от её имени не действуют — законно оформить новый заём здесь невозможно. При необходимости финансирования выбирайте исключительно действующие МКК/МФК из реестра ЦБ или банковские кредитные карты.`;
  } else if (entity.type === 'MFK') {
    p2 = `Реформа 545-ФЗ и ЕБС: поскольку ${displayName} имеет статус МФК, обязательная идентификация заёмщика через Единую биометрическую систему (ЕБС) при дистанционном оформлении займа уже действует (с 1 марта 2026 года). Без подтверждённой биометрии в ЕБС получить онлайн-заём в МФК нельзя — остаётся только очное оформление в офисе или переход на банковские продукты. По договорам с 1 апреля 2026 года действует предельный потолок всех начислений 100% от суммы займа (не более 2x к возврату), а с 1 апреля 2027 года — правило «одного дорогого займа» с ПСК выше 100% и 3-дневный период охлаждения.`;
  } else {
    const mkkEbsText = entity.regulation.ebsRequiredNow
      ? `для всех МКК уже вступила в силу обязательная биометрия ЕБС (с 1 марта 2027 года) — онлайн-выдача без подтверждённой ЕБС запрещена законом`
      : `переход МКК на обязательную биометрию ЕБС наступает с 1 марта 2027 года; до этой даты дистанционная выдача возможна по стандартной идентификации, а после 1 марта 2027 года без ЕБС останется только очное оформление в офисе`;
    p2 = `Реформа 545-ФЗ и ЕБС: ${displayName} работает в статусе МКК, поэтому ${mkkEbsText}. На все потребительские займы сроком до года распространяется потолок дневной ставки 0,8% и предел начислений 100% от тела долга (с 1 апреля 2026 года), а с 1 апреля 2027 года — лимит на одновременное оформление займов с ПСК свыше 100% и период охлаждения 3 дня.`;
  }

  // Paragraph 3: Complaints interpretation & SRO oversight
  const complaintsSummary = formatComplaintsSummary(entity);
  const sroText = entity.sroName
    ? `Надзор базовых стандартов защиты прав заёмщиков осуществляет профильная СРО (${entity.sroName}), куда можно направить обращение наряду с Банком России.`
    : `По ФЗ № 223-ФЗ каждая действующая МФО обязана состоять в одной из аккредитованных ЦБ саморегулируемых организаций (СРО «МиР» или Союз «Микрофинансовый Альянс»); актуальное членство проверяется в карточке компании на сайте Банка России и используется для досудебных жалоб.`;

  let complaintsBody: string;
  if (entity.complaints.tier === 'unranked' || entity.complaints.indexValue === null) {
    complaintsBody = `В опубликованном Банком России рейтинге обоснованных жалоб за ${entity.complaints.periodLabel} год ${displayName} отсутствует — это означает низкий объём подтверждённых претензий относительно числа выданных договоров.`;
  } else if (entity.complaints.tier === 'green') {
    complaintsBody = `По отчёту Банка России за ${entity.complaints.periodLabel} год индикатор обоснованных жалоб составляет ${ruNumber.format(entity.complaints.indexValue)} на 100 тыс. договоров${entity.complaints.rankPosition ? ` (позиция № ${entity.complaints.rankPosition} в таблице ЦБ)` : ''}, что относится к зелёной зоне надёжности.`;
  } else if (entity.complaints.tier === 'yellow') {
    complaintsBody = `Индикатор обоснованных жалоб в Банке России за ${entity.complaints.periodLabel} год — ${ruNumber.format(entity.complaints.indexValue)} на 100 тыс. договоров${entity.complaints.rankPosition ? ` (место № ${entity.complaints.rankPosition})` : ''} (средний уровень): внимательно отключайте галочки дополнительных услуг и сохраняйте индивидуальные условия договора.`;
  } else {
    complaintsBody = `Индикатор обоснованных жалоб ЦБ РФ за ${entity.complaints.periodLabel} год повышен — ${ruNumber.format(entity.complaints.indexValue)} на 100 тыс. договоров${entity.complaints.rankPosition ? ` (позиция № ${entity.complaints.rankPosition})` : ''}.${complaintsSummary.failsOporaFilter ? ' Значение выше 5,0 не проходит внутренний фильтр качества «Опоры».' : ''}`;
  }

  const p3 = `${complaintsBody} ${sroText}`;

  return [p1, p2, p3];
}

/**
 * Контекстный FAQ (строго 4 вопроса/ответа) — передаётся 1-в-1 в видимый HTML и FAQPage JSON-LD.
 */
export function buildMfoContextualFaq(entity: MfoEntity): [MfoFaqItem, MfoFaqItem, MfoFaqItem, MfoFaqItem] {
  const displayName = getMfoDisplayName(entity);
  const regDateText = formatRuDate(entity.registeredAt);
  const exclDateText = formatRuDate(entity.excludedAt);
  const complaintsSummary = formatComplaintsSummary(entity);
  const typeShort = entity.type === 'MFK' ? 'МФК' : 'МКК';

  const q1Answer =
    entity.status === 'active'
      ? `Да. ${displayName} (${entity.legalName}) числится действующей ${typeShort} в Государственном реестре МФО Банка России под регистрационным номером № ${entity.regNumber}${regDateText ? ` (дата внесения — ${regDateText})` : ''}, ИНН ${entity.inn || 'не указан'}${entity.ogrn ? `, ОГРН ${entity.ogrn}` : ''}. Статус подтверждён на ${formatRuDate(entity.lastVerifiedAt) ?? entity.lastVerifiedAt}.`
      : entity.status === 'blacklist'
        ? `Нет. ${displayName} присутствует в предупредительном списке Банка России (BlackList)${exclDateText ? ` и исключена из реестра МФО ${exclDateText}` : ''}. Компания не вправе выдавать легальные микрозаймы в 2026–2027 году — рекомендуем воздержаться от заявок и не передавать реквизиты карты.`
        : `Нет. ${displayName} (архивный № ${entity.regNumber}${regDateText ? ` от ${regDateText}` : ''}) исключена из Государственного реестра МФО Банка России${exclDateText ? ` ${exclDateText}` : ''} и не имеет права выдавать новые потребительские займы.`;

  const q2Answer =
    entity.status !== 'active'
      ? `Поскольку ${displayName} не является действующей МФО в реестре ЦБ РФ, легальная онлайн-выдача займов (как с ЕБС, так и без неё) для этой организации недоступна.`
      : entity.type === 'MFK'
        ? `Да, для онлайн-займов обязательна. ${displayName} относится к микрофинансовым компаниям (МФК), для которых требование идентификации через Единую биометрическую систему (ЕБС) при дистанционной выдаче действует с 1 марта 2026 года. Без биометрии оформить заём можно только очно в офисе.`
        : entity.regulation.ebsRequiredNow
          ? `Да. ${displayName} — микрокредитная компания (МКК), для которых обязательная биометрия ЕБС при онлайн-выдаче вступила в силу с 1 марта 2027 года. Без подтверждённой биометрии доступно только очное оформление или банковские кредитные карты.`
          : `Для МКК (${displayName}) обязательная идентификация через ЕБС при онлайн-выдаче вводится с 1 марта 2027 года. До этой даты дистанционное оформление проходит без ЕБС, а после 1 марта 2027 года без биометрии останется только очный офис или банковская кредитная карта.`;

  const q3Answer =
    entity.complaints.indexValue === null || entity.complaints.tier === 'unranked'
      ? `${displayName} не попала в опубликованный Банком России рейтинг обоснованных жалоб за ${entity.complaints.periodLabel} год — это признак низкого числа подтверждённых нарушений на 100 тыс. выданных договоров.`
      : `По данным Банка России за ${entity.complaints.periodLabel} год показатель жалоб для ${displayName} составляет ${ruNumber.format(entity.complaints.indexValue)} на 100 тыс. договоров${entity.complaints.rankPosition ? ` (место № ${entity.complaints.rankPosition})` : ''} — ${complaintsSummary.shortMetaText}.${complaintsSummary.failsOporaFilter ? ' Уровень выше 5,0 не соответствует критериям отбора «Опоры».' : ''}`;

  const sroPart = entity.sroName
    ? `в профильную СРО (${entity.sroName})`
    : `в СРО кредитора (СРО «МиР» или Союз «Микрофинансовый Альянс»)`;

  const q4Answer = `От платной страховки и навязанных допуслуг в ${displayName} можно отказаться в 30-дневный период охлаждения по ч. 2.7–2.10 ст. 7 ФЗ № 353-ФЗ, направив заявление кредитору. Если заём просрочен, проверьте законный потолок начислений (не более 100% от суммы долга по договорам с 01.04.2026) на калькуляторе переплаты «Опоры», а при нарушениях направьте жалобу ${sroPart}, в интернет-приёмную Банка России или финансовому уполномоченному.`;

  return [
    {
      question: `Легальна ли компания ${displayName} в 2026–2027 году?`,
      answer: q1Answer,
    },
    {
      question: `Нужна ли биометрия (ЕБС) для оформления займа в ${displayName}?`,
      answer: q2Answer,
    },
    {
      question: `Много ли жалоб на ${displayName} в Банке России?`,
      answer: q3Answer,
    },
    {
      question: `Что делать при навязывании страховки или просрочке в ${displayName}?`,
      answer: q4Answer,
    },
  ];
}
