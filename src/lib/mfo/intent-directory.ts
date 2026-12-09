import seedIntents from '../../db/seed-mfo-intents.json';
import type { PublishedPage } from '../pseo/page-record';
import { getMfoIntentPreset } from './intent';

const intentGroups = new Map(seedIntents.map(({ slug, intentGroup }) => [slug, intentGroup]));

export const LOAN_DIRECTORY_GROUPS = [
  { key: 'amount', title: 'По сумме' },
  { key: 'term', title: 'По сроку (PDL и длинные IL)' },
  { key: 'zero_new', title: 'Первый заём под 0% и новые МФО' },
  { key: 'payout', title: 'Способы получения' },
  { key: 'audience_conditions', title: 'Категории заёмщиков и условия' },
  { key: 'credit_cards', title: 'Кредитные карты с грейс-периодом' },
  { key: 'refinance', title: 'Рефинансирование и консолидация долгов' },
  { key: 'cis', title: 'Займы нерезидентам СНГ' },
] as const;

export type IntentDirectoryGroupKey = (typeof LOAN_DIRECTORY_GROUPS)[number]['key'];

export interface LoanDirectoryItem {
  slug: string;
  label: string;
  locale?: 'ru' | 'uz' | 'tg' | 'ky';
}

export interface LoanDirectoryGroup {
  key: IntentDirectoryGroupKey;
  title: string;
  items: LoanDirectoryItem[];
}

const ZERO_NEW_SLUGS = new Set([
  '15000-novye-mfo',
  '30000-novye-mfo',
  'novye-mfo-na-kartu-mir',
  'novye-mfo-po-sbp',
  'top-mfo',
  'vse-mfo-rossii',
  's-vysokim-odobreniem',
  'srochno',
  'za-5-minut',
]);

const rubles = new Intl.NumberFormat('ru-RU');
const russian = new Intl.Collator('ru');

function resolvePrimaryGroup(
  slug: string,
  page: Pick<PublishedPage, 'filterRulesJson' | 'contentJson'>,
): IntentDirectoryGroupKey {
  const seedGroup = intentGroups.get(slug);
  const rules = page.filterRulesJson;

  if (seedGroup === 'cis') return 'cis';
  if (seedGroup === 'credit_cards') return 'credit_cards';
  if (seedGroup === 'refinance') return 'refinance';
  if (seedGroup === 'amount' || slug === 'mini-zaim') return 'amount';
  if (seedGroup === 'term') return 'term';
  if (seedGroup === 'zero_percent' || seedGroup === 'discovery' || ZERO_NEW_SLUGS.has(slug)) {
    return 'zero_new';
  }
  if (seedGroup === 'payout' || slug === 'onlayn-na-kartu') {
    return 'payout';
  }

  if (rules.nonResidentOnly) return 'cis';
  if (rules.categories.includes('credit_card')) return 'credit_cards';
  if (rules.categories.includes('refinance')) return 'refinance';
  if (rules.zeroPercentOnly) return 'zero_new';
  if (rules.payoutMethod !== undefined) return 'payout';
  return 'audience_conditions';
}

export function groupLoanIntents(
  entries: readonly { slug: string; page: Pick<PublishedPage, 'h1' | 'filterRulesJson' | 'contentJson'> }[],
): LoanDirectoryGroup[] {
  const seenSlugs = new Set<string>();
  const items = entries.flatMap(({ slug, page }) => {
    if (seenSlugs.has(slug)) return [];
    seenSlugs.add(slug);

    const { contentJson, filterRulesJson } = page;
    const preset = getMfoIntentPreset(
      filterRulesJson,
      contentJson.kind === 'mfo_intent' ? contentJson.costExample : undefined,
    );
    const key = resolvePrimaryGroup(slug, page);
    const locale = contentJson.kind === 'mfo_intent' ? contentJson.locale : undefined;

    return [{
      slug,
      label: page.h1,
      key,
      amount: preset.amountRub,
      term: preset.termDays,
      locale,
    }];
  });

  return LOAN_DIRECTORY_GROUPS.flatMap(({ key, title }) => {
    const group = items
      .filter((item) => item.key === key)
      .sort((a, b) => {
        if (key === 'amount') return a.amount - b.amount || russian.compare(a.label, b.label) || a.slug.localeCompare(b.slug);
        if (key === 'term') return a.term - b.term || russian.compare(a.label, b.label) || a.slug.localeCompare(b.slug);
        return russian.compare(a.label, b.label) || a.slug.localeCompare(b.slug);
      });

    if (group.length === 0) return [];

    return [{
      key,
      title,
      items: group.map(({ slug, label, amount, locale }) => ({
        slug,
        label: key === 'amount' && slug !== 'mini-zaim' ? `${rubles.format(amount)} ₽` : label,
        ...(locale ? { locale } : {}),
      })),
    }];
  });
}
