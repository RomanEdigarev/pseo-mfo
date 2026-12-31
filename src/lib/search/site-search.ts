import { isBlockedBrandText } from '@/lib/firewall-guard';
import {
  calculatorPaths,
  clusterPaths,
  creditCardsHubPath,
  documentBuilderPath,
  documentBuilderPaths,
  newsHubPath,
  pseoPath,
  sitePaths,
} from '@/lib/pseo/urls';

export type SiteShortcutKind = 'bank' | 'showcase' | 'calculator' | 'document';

export interface SiteSearchShortcut {
  id: string;
  kind: SiteShortcutKind;
  title: string;
  subtitle: string;
  href: string;
  /** Ключ для OfferLogo (только для банков/брендов). */
  logoSlug?: string;
  keywords: readonly string[];
}

export interface PopularSearchChip {
  label: string;
  /** Если задано — сразу переход; иначе подставляет строку в поиск. */
  href?: string;
  query?: string;
}

export const POPULAR_SEARCH_CHIPS: readonly PopularSearchChip[] = [
  { label: 'Доброзайм', query: 'Доброзайм' },
  { label: 'Пиги.ру', query: 'Пиги' },
  { label: 'Екапуста', query: 'Екапуста' },
  { label: 'Займикс', query: 'Займикс' },
  { label: 'После банкротства', href: pseoPath('mfo_intent', 'posle-bankrotstva') },
  { label: 'Займы под 0%', href: pseoPath('mfo_intent', 'pod-0-procentov') },
  { label: 'Кредитные карты', href: creditCardsHubPath },
  { label: 'Проверка МФО ЦБ', href: calculatorPaths.mfo_checker },
];

export const SITE_SEARCH_SHORTCUTS: readonly SiteSearchShortcut[] = [
  // Банки-партнёры (не входят в реестр МФО, но пользователи часто ищут их в общем поиске)
  {
    id: 'bank-tbank',
    kind: 'bank',
    title: 'Т-Банк',
    subtitle: 'АО «ТБанк» · кредитные карты и рефинансирование',
    href: creditCardsHubPath,
    logoSlug: 'tbank-kreditnaya-karta',
    keywords: ['т-банк', 'тбанк', 'tbank', 'тинькофф', 'платинум', 'карта', 'банк', '7710140679'],
  },
  {
    id: 'bank-vtb',
    kind: 'bank',
    title: 'ВТБ',
    subtitle: 'Банк ВТБ (ПАО) · Карта возможностей и кредиты',
    href: creditCardsHubPath,
    logoSlug: 'vtb-karta-vozmozhnostey',
    keywords: ['втб', 'vtb', 'карта возможностей', 'кредит', 'банк', '7702070139'],
  },
  {
    id: 'bank-zenit',
    kind: 'bank',
    title: 'Банк ЗЕНИТ',
    subtitle: 'ПАО Банк ЗЕНИТ · кредитные карты и наличные',
    href: creditCardsHubPath,
    logoSlug: 'zenit-kreditnaya-karta',
    keywords: ['зенит', 'zenit', 'банк зенит', 'кредитная карта', '7729405872'],
  },
  {
    id: 'bank-akbars',
    kind: 'bank',
    title: 'Ак Барс Банк',
    subtitle: 'ПАО «АК БАРС» БАНК · кредит наличными и рефинансирование',
    href: pseoPath('mfo_intent', 'refinansirovanie-zaimov-mfo'),
    logoSlug: 'akbars-kredit-nalichnymi',
    keywords: ['ак барс', 'акбарс', 'akbars', 'банк', 'рефинансирование', '1653001805'],
  },

  // Ключевые подборки /zaimy/*
  {
    id: 'vitrina-all-zaimy',
    kind: 'showcase',
    title: 'Все займы онлайн на карту',
    subtitle: 'Каталог проверенных МФО с фильтром по сумме, сроку и жалобам ЦБ',
    href: clusterPaths.mfo_intent,
    keywords: ['займ', 'займы', 'микрозайм', 'микрозаймы', 'на карту', 'онлайн', 'каталог', 'мфо'],
  },
  {
    id: 'vitrina-posle-bankrotstva',
    kind: 'showcase',
    title: 'Займы после банкротства',
    subtitle: 'Проверенные МФО из реестра ЦБ и правила ст. 213.30 127-ФЗ',
    href: pseoPath('mfo_intent', 'posle-bankrotstva'),
    keywords: ['после банкротства', 'банкротство', 'бфл', 'займы после бфл', '127-фз'],
  },
  {
    id: 'vitrina-zero',
    kind: 'showcase',
    title: 'Займы под 0% на первый заём',
    subtitle: 'МФО с подтверждённой акцией 0% при возврате в срок',
    href: pseoPath('mfo_intent', 'pod-0-procentov'),
    keywords: ['под 0', '0%', 'без процентов', 'первый займ', 'бесплатный займ'],
  },
  {
    id: 'vitrina-bad-credit',
    kind: 'showcase',
    title: 'Займы с плохой кредитной историей',
    subtitle: 'Подбор МФО и оценка шансов одобрения без звонков',
    href: pseoPath('mfo_intent', 's-plohoy-ki'),
    keywords: ['плохая ки', 'плохая кредитная история', 'просрочки', 'без отказа'],
  },
  {
    id: 'vitrina-cis',
    kind: 'showcase',
    title: 'Займы гражданам СНГ в России',
    subtitle: 'МФО для граждан Узбекистана, Таджикистана, Киргизии и Казахстана',
    href: pseoPath('mfo_intent', 'grazhdanam-sng'),
    keywords: ['снг', 'нерезидентам', 'узбекистан', 'таджикистан', 'киргизия', 'казахстан', 'патент'],
  },
  {
    id: 'vitrina-pensioners',
    kind: 'showcase',
    title: 'Займы пенсионерам на карту МИР',
    subtitle: 'МФО с возрастным порогом до 75–80 лет',
    href: pseoPath('mfo_intent', 'pensioneram'),
    keywords: ['пенсионерам', 'пенсионеры', 'до 80 лет', 'карта мир'],
  },
  {
    id: 'vitrina-cards',
    kind: 'showcase',
    title: 'Кредитные карты с льготным периодом',
    subtitle: 'Подборка банковских карт без биометрии ЕБС',
    href: creditCardsHubPath,
    keywords: ['кредитная карта', 'кредитные карты', 'карты', 'грейс', 'льготный период'],
  },
  {
    id: 'vitrina-refinance',
    kind: 'showcase',
    title: 'Рефинансирование займов МФО',
    subtitle: 'Объединение микрозаймов и кредитных карт',
    href: pseoPath('mfo_intent', 'refinansirovanie-zaimov-mfo'),
    keywords: ['рефинансирование', 'перекредитование', 'объединить займы', 'закрыть мфо'],
  },
  {
    id: 'vitrina-mfo-registry',
    kind: 'showcase',
    title: 'Справочник и реестр МФО ЦБ РФ',
    subtitle: 'Досье МФК и МКК, индекс жалоб ЦБ и статус ЕБС-2027',
    href: '/mfo',
    keywords: ['реестр мфо', 'справочник мфо', 'мфк', 'мкк', 'жалобы цб', 'список мфо'],
  },

  // Калькуляторы и документы
  {
    id: 'calc-prescoring',
    kind: 'calculator',
    title: 'Подбор займа и оценка шансов (прескоринг)',
    subtitle: 'Анонимный расчёт по 7 факторам: МФО vs кредитные карты',
    href: calculatorPaths.mfo_scoring,
    keywords: ['подбор займа', 'прескоринг', 'скоринг', 'шансы одобрения', 'одобрят ли'],
  },
  {
    id: 'calc-mfo-checker',
    kind: 'calculator',
    title: 'Проверка МФО по реестру и чёрному списку ЦБ',
    subtitle: 'Проверка по ИНН, ОГРН, сайту или названию + сроки ЕБС-2027',
    href: calculatorPaths.mfo_checker,
    keywords: ['проверить мфо', 'проверка мфо', 'черный список', 'нелегальный кредитор', 'ебс', 'биометрия'],
  },
  {
    id: 'calc-fssp-pm',
    kind: 'calculator',
    title: 'Калькулятор удержаний ФССП и прожиточного минимума',
    subtitle: 'Расчёт удержаний приставами и ПМ-2027 с учётом иждивенцев',
    href: calculatorPaths.fssp_pm,
    keywords: ['фссп', 'приставы', 'прожиточный минимум', 'удержания', 'пм 2027', 'зарплата'],
  },
  {
    id: 'calc-545fz',
    kind: 'calculator',
    title: 'Проверка лимитов 545-ФЗ и переплаты МФО',
    subtitle: 'Лимит 100% / 130%, 1 заём с ПСК > 100% и период охлаждения',
    href: calculatorPaths.mfo_eligibility,
    keywords: ['545-фз', '545 фз', 'переплата', 'лимит переплаты', 'охлаждение', 'пск'],
  },
  {
    id: 'calc-overpayment',
    kind: 'calculator',
    title: 'Калькулятор переплаты по займу МФО',
    subtitle: 'Точный расчёт возврата и предельных начислений по 353-ФЗ',
    href: calculatorPaths.mfo_cap,
    keywords: ['калькулятор займа', 'переплата мфо', 'сколько вернуть', 'проценты по займу'],
  },
  {
    id: 'calc-bankruptcy',
    kind: 'calculator',
    title: 'Калькулятор банкротства физических лиц',
    subtitle: 'МФЦ или суд по 127-ФЗ, оценка рисков и стоимости',
    href: calculatorPaths.bfl,
    keywords: ['калькулятор банкротства', 'банкротство через мфц', 'списать долги', '127-фз'],
  },
  {
    id: 'doc-builder',
    kind: 'document',
    title: 'Конструктор юридических заявлений (Word / PDF)',
    subtitle: 'Отмена судебного приказа, сохранение ПМ, возврат страховки и отказ от коллекторов',
    href: documentBuilderPath,
    keywords: ['конструктор заявлений', 'шаблон заявления', 'документы', 'страховка', 'коллекторы'],
  },
  {
    id: 'doc-court-order',
    kind: 'document',
    title: 'Отмена судебного приказа (заявление в суд)',
    subtitle: 'Генерация .docx и .pdf по ст. 128–129 ГПК РФ без отправки ПДн',
    href: documentBuilderPaths['otmena-sudebnogo-prikaza'],
    keywords: ['судебный приказ', 'отмена приказа', 'возражение', 'мировой судья'],
  },
  {
    id: 'site-reform',
    kind: 'calculator',
    title: 'Реформа МФО 2026–2027 (исследование)',
    subtitle: 'Календарь ограничений 545-ФЗ, ЕБС и предельной переплаты',
    href: sitePaths.researchReform2027,
    keywords: ['реформа мфо', 'законы 2027', 'биометрия 2027', 'исследование'],
  },
  {
    id: 'site-news',
    kind: 'showcase',
    title: 'Новости рынка займов, МФО и законов',
    subtitle: 'Решения Банка России, изменения 545-ФЗ и 353-ФЗ, сводки реестра ЦБ',
    href: newsHubPath,
    keywords: ['новости', 'новости мфо', 'новости цб', 'исключенные мфо', 'черный список цб', 'законы'],
  },
];

function normalizeQuery(input: string): string {
  return input
    .toLowerCase()
    .replace(/ё/gu, 'е')
    .replace(/[«»"'()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Компактно сокращает длинную организационно-правовую форму из реестра ЦБ РФ
 * (`ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ МИКРОКРЕДИТНАЯ КОМПАНИЯ "ЭКСПРЕССДЕНЬГИ"` → `ООО МКК «Экспрессденьги»`).
 */
export function formatShortLegalName(legalName: string): string {
  let text = legalName.trim().replace(/\s+/g, ' ');
  if (!text) return '';

  // Схлопываем типовые ОПФ независимо от регистра
  text = text
    .replace(/общество с ограниченной ответственностью\s+микрофинансовая компания/giu, 'ООО МФК')
    .replace(/общество с ограниченной ответственностью\s+микрокредитная компания/giu, 'ООО МКК')
    .replace(/акционерное общество\s+микрофинансовая компания/giu, 'АО МФК')
    .replace(/акционерное общество\s+микрокредитная компания/giu, 'АО МКК')
    .replace(/публичное акционерное общество/giu, 'ПАО')
    .replace(/общество с ограниченной ответственностью/giu, 'ООО')
    .replace(/акционерное общество/giu, 'АО')
    .replace(/микрофинансовая компания/giu, 'МФК')
    .replace(/микрокредитная компания/giu, 'МКК')
    .replace(/\(ООО\)/giu, 'ООО');

  // Преобразуем кавычки "..." в «...» и убираем лишние вложенные «МКК «...»
  text = text
    .replace(/"([^"]+)"/g, '«$1»')
    .replace(/«(МКК|МФК)\s+«/giu, (_m, kind: string) => `${kind.toUpperCase()} «`);

  // Если наименование внутри кавычек целиком капсом (из реестра ЦБ) — приводим к аккуратному Title Case
  text = text.replace(/«([^»]+)»/g, (_match, inner: string) => {
    const trimmed = inner.trim();
    const letters = trimmed.replace(/[^А-ЯЁA-Zа-яёa-z]/g, '');
    const isAllCaps = letters.length >= 4 && letters === letters.toUpperCase();
    if (!isAllCaps) return `«${trimmed}»`;
    const titled = trimmed
      .toLowerCase()
      .replace(/(^|[\s-])([а-яёa-z])/gu, (_m, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
    return `«${titled}»`;
  });

  return text.replace(/\s+/g, ' ').trim();
}

export function searchSiteShortcuts(rawQuery: string, limit = 5): SiteSearchShortcut[] {
  const norm = normalizeQuery(rawQuery);
  if (norm.length < 2 || isBlockedBrandText(norm)) return [];

  const tokens = norm.split(' ').filter((t) => t.length >= 2);
  const scored: Array<{ item: SiteSearchShortcut; score: number }> = [];

  for (const item of SITE_SEARCH_SHORTCUTS) {
    const titleNorm = normalizeQuery(item.title);
    const subtitleNorm = normalizeQuery(item.subtitle);
    const keywordsNorm = item.keywords.map(normalizeQuery);

    let score = 0;

    if (titleNorm === norm || keywordsNorm.some((kw) => kw === norm)) {
      score = 100;
    } else if (titleNorm.startsWith(norm) || keywordsNorm.some((kw) => kw.startsWith(norm))) {
      score = 80;
    } else if (titleNorm.includes(norm) || keywordsNorm.some((kw) => kw.includes(norm))) {
      score = 60;
    } else if (subtitleNorm.includes(norm)) {
      score = 40;
    } else if (tokens.length > 1) {
      const haystack = `${titleNorm} ${subtitleNorm} ${keywordsNorm.join(' ')}`;
      const matched = tokens.filter((t) => haystack.includes(t)).length;
      if (matched === tokens.length) {
        score = 50;
      }
    }

    if (score > 0) {
      if (item.kind === 'bank') score += 10;
      scored.push({ item, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title, 'ru'))
    .slice(0, limit)
    .map((entry) => entry.item);
}
