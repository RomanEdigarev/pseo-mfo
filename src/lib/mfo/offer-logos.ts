import type { PublicOffer } from '@/lib/offer-publication';

/**
 * Верифицированные локальные логотипы партнёров в `public/logos/offers/`.
 * Обновляется скриптом `npm run offers:fetch-logos`.
 */
export const OFFER_LOGO_ASSETS = {
  asiacredit: '/logos/offers/asiacredit.png',
  credexa: '/logos/offers/credexa.svg',
  davaka: '/logos/offers/davaka.png',
  dobrozaim: '/logos/offers/dobrozaim.svg',
  dopoluchkino: '/logos/offers/dopoluchkino.png',
  finmi: '/logos/offers/finmi.png',
  greenmoney: '/logos/offers/greenmoney.png',
  hurmacredit: '/logos/offers/hurmacredit.png',
  'mkk-tor': '/logos/offers/mkk-tor.png',
  neomoney: '/logos/offers/neomoney.svg',
  pigi: '/logos/offers/pigi.webp',
  tezfinance: '/logos/offers/tezfinance.png',
  zaimix: '/logos/offers/zaimix.svg',
} as const;

export type VerifiedLogoKey = keyof typeof OFFER_LOGO_ASSETS;

const SLUG_TO_BRAND_KEY: Readonly<Record<string, string>> = {
  // МФО
  'dobrozaim-mfo': 'dobrozaim',
  'zaimix-mfo': 'zaimix',
  'pigi-mfo': 'pigi',
  'zaymovik-mfo': 'zaymovik',
  'davaka-mfo': 'davaka',
  'ekapusta-mfo': 'ekapusta',
  'cashpro-mfo': 'cashpro',
  'hurmacredit-mfo': 'hurmacredit',
  'finmi-nerezidentam': 'finmi',
  'tezfinance-mfo': 'tezfinance',
  'prostye-zaimy-mfo': 'prostye-zaimy',
  'greenmoney-mfo': 'greenmoney',
  'likezaim-mfo': 'likezaim',
  'neomoney-mfo': 'neomoney',
  'dopoluchkino-mfo': 'dopoluchkino',
  'finlove-mfo': 'finlove',
  'baibol-mfo': 'baibol',
  'asiacredit-mfo': 'asiacredit',
  'bystrodengi-app-mfo': 'bystrodengi',
  // Банки и залоговые программы
  'tbank-kreditnaya-karta': 'tbank',
  'tbank-refinansirovanie': 'tbank',
  'vtb-karta-vozmozhnostey': 'vtb',
  'vtb-kreditnaya-karta-rezerv': 'vtb',
  'vtb-kredit-nalichnymi': 'vtb',
  'zenit-kreditnaya-karta': 'zenit',
  'zenit-kredit-nalichnymi': 'zenit',
  'akbars-kredit-nalichnymi': 'akbars',
  'mkk-tor-pts': 'mkk-tor',
  'credexa-zalog-pts': 'credexa',
  // Алиасы из справочника /mfo/[slug]
  migkredit: 'tezfinance',
  tor: 'mkk-tor',
  'as-aurus': 'credexa',
};

interface MonogramStyle {
  letters?: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
}

const BRAND_MONOGRAMS: Readonly<Record<string, MonogramStyle>> = {
  ekapusta: {
    letters: 'еК',
    bgClass: 'bg-emerald-50',
    textClass: 'text-emerald-800',
    borderClass: 'border-emerald-200',
  },
  baibol: {
    letters: 'ББ',
    bgClass: 'bg-emerald-50',
    textClass: 'text-emerald-900',
    borderClass: 'border-emerald-200',
  },
  zaymovik: {
    letters: 'ЗМ',
    bgClass: 'bg-teal-50',
    textClass: 'text-teal-900',
    borderClass: 'border-teal-200',
  },
  cashpro: {
    letters: 'КП',
    bgClass: 'bg-sky-50',
    textClass: 'text-sky-900',
    borderClass: 'border-sky-200',
  },
  likezaim: {
    letters: 'ЛЗ',
    bgClass: 'bg-indigo-50',
    textClass: 'text-indigo-900',
    borderClass: 'border-indigo-200',
  },
  'prostye-zaimy': {
    letters: 'ПЗ',
    bgClass: 'bg-cyan-50',
    textClass: 'text-cyan-900',
    borderClass: 'border-cyan-200',
  },
  finlove: {
    letters: 'FL',
    bgClass: 'bg-rose-50',
    textClass: 'text-rose-800',
    borderClass: 'border-rose-200',
  },
  bystrodengi: {
    letters: 'БД',
    bgClass: 'bg-amber-50',
    textClass: 'text-amber-900',
    borderClass: 'border-amber-200',
  },
  tbank: {
    letters: 'Т',
    bgClass: 'bg-amber-100',
    textClass: 'text-slate-900',
    borderClass: 'border-amber-300',
  },
  vtb: {
    letters: 'ВТБ',
    bgClass: 'bg-blue-50',
    textClass: 'text-blue-900',
    borderClass: 'border-blue-200',
  },
  zenit: {
    letters: 'ЗН',
    bgClass: 'bg-sky-50',
    textClass: 'text-sky-900',
    borderClass: 'border-sky-200',
  },
  akbars: {
    letters: 'АБ',
    bgClass: 'bg-emerald-50',
    textClass: 'text-emerald-900',
    borderClass: 'border-emerald-200',
  },
};

const FALLBACK_PALETTE: readonly Omit<MonogramStyle, 'letters'>[] = [
  { bgClass: 'bg-teal-50', textClass: 'text-teal-900', borderClass: 'border-teal-200' },
  { bgClass: 'bg-sky-50', textClass: 'text-sky-900', borderClass: 'border-sky-200' },
  { bgClass: 'bg-emerald-50', textClass: 'text-emerald-900', borderClass: 'border-emerald-200' },
  { bgClass: 'bg-indigo-50', textClass: 'text-indigo-900', borderClass: 'border-indigo-200' },
  { bgClass: 'bg-amber-50', textClass: 'text-amber-900', borderClass: 'border-amber-200' },
  { bgClass: 'bg-slate-100', textClass: 'text-slate-800', borderClass: 'border-slate-200' },
];

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

const IGNORED_TITLE_WORDS = new Set([
  'ооо',
  'ао',
  'пао',
  'мкк',
  'мфк',
  'мфо',
  'банк',
  'займ',
  'займы',
  'кредитная',
  'карта',
  'под',
  'залог',
]);

export function extractMonogramLetters(title: string): string {
  const cleaned = title
    .replace(/[«»"'()—–-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = cleaned
    .split(' ')
    .filter((w) => w.length > 0 && !IGNORED_TITLE_WORDS.has(w.toLowerCase()));
  const pool = words.length > 0 ? words : cleaned.split(' ').filter(Boolean);
  if (pool.length === 0) return 'МФ';
  if (pool.length === 1) {
    const first = pool[0] ?? '';
    // Для составных CamelCase-названий (GreenMoney, TezFinance) берём 2 заглавные буквы
    const capitals = first.match(/[A-ZА-ЯЁ]/g);
    if (capitals && capitals.length >= 2) {
      return `${capitals[0]}${capitals[1]}`;
    }
    return first.slice(0, 2).toUpperCase();
  }
  return `${(pool[0]?.[0] ?? '').toUpperCase()}${(pool[1]?.[0] ?? '').toUpperCase()}`;
}

export function resolveOfferBrandKey(slug?: string | null, title?: string): string | null {
  if (slug) {
    const normalized = slug.trim().toLowerCase();
    if (normalized in SLUG_TO_BRAND_KEY) {
      return SLUG_TO_BRAND_KEY[normalized] ?? null;
    }
    if (normalized in OFFER_LOGO_ASSETS || normalized in BRAND_MONOGRAMS) {
      return normalized;
    }
    const stripped = normalized.replace(/-(?:mfo|pts|app-mfo)$/, '');
    if (stripped in OFFER_LOGO_ASSETS || stripped in BRAND_MONOGRAMS) {
      return stripped;
    }
  }

  if (title) {
    const lower = title.toLowerCase();
    if (lower.includes('т-банк') || lower.includes('t-bank')) return 'tbank';
    if (lower.includes('втб')) return 'vtb';
    if (lower.includes('зенит')) return 'zenit';
    if (lower.includes('ак барс')) return 'akbars';
  }

  return null;
}

export type OfferVisual =
  | {
      kind: 'image';
      brandKey: VerifiedLogoKey;
      src: string;
      fallbackMonogram: {
        letters: string;
        bgClass: string;
        textClass: string;
        borderClass: string;
      };
    }
  | {
      kind: 'monogram';
      brandKey: string | null;
      letters: string;
      bgClass: string;
      textClass: string;
      borderClass: string;
    };

export function resolveOfferVisual(params: {
  slug?: string | null;
  title: string;
  category?: PublicOffer['category'];
}): OfferVisual {
  const brandKey = resolveOfferBrandKey(params.slug, params.title);
  const paletteIdx = hashString(brandKey ?? params.slug ?? params.title) % FALLBACK_PALETTE.length;
  const fallbackPalette = FALLBACK_PALETTE[paletteIdx] ?? FALLBACK_PALETTE[0]!;
  const namedMonogram = brandKey ? BRAND_MONOGRAMS[brandKey] : undefined;

  const monogram = {
    letters: namedMonogram?.letters ?? extractMonogramLetters(params.title),
    bgClass: namedMonogram?.bgClass ?? fallbackPalette.bgClass,
    textClass: namedMonogram?.textClass ?? fallbackPalette.textClass,
    borderClass: namedMonogram?.borderClass ?? fallbackPalette.borderClass,
  };

  if (brandKey && brandKey in OFFER_LOGO_ASSETS) {
    const key = brandKey as VerifiedLogoKey;
    return {
      kind: 'image',
      brandKey: key,
      src: OFFER_LOGO_ASSETS[key],
      fallbackMonogram: monogram,
    };
  }

  return {
    kind: 'monogram',
    brandKey,
    ...monogram,
  };
}
