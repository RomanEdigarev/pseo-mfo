import seedIntents from '../../db/seed-mfo-intents.json';
import type { PublishedPage } from '../pseo/page-record';
import { getMfoIntentPreset } from './intent';

const intentGroups = new Map(seedIntents.map(({ slug, intentGroup }) => [slug, intentGroup]));
const groups = [
  { key: 'amount', title: 'По сумме' },
  { key: 'term', title: 'По сроку' },
  { key: 'zero', title: 'Первый заём под 0%' },
  { key: 'sbp', title: 'Перевод по СБП' },
  { key: 'other', title: 'Другие условия' },
] as const;
type IntentGroup = (typeof groups)[number]['key'];

const rubles = new Intl.NumberFormat('ru-RU');
const russian = new Intl.Collator('ru');

export function groupLoanIntents(entries: readonly { slug: string; page: Pick<PublishedPage, 'h1' | 'filterRulesJson' | 'contentJson'> }[]) {
  const items = entries.map(({ slug, page }) => {
    const { contentJson, filterRulesJson } = page;
    const preset = getMfoIntentPreset(filterRulesJson, contentJson.kind === 'mfo_intent' ? contentJson.costExample : undefined);
    const intent = intentGroups.get(slug);
    const keys: IntentGroup[] = [];
    if (intent === 'amount' || intent === 'term') keys.push(intent);
    if (preset.zeroPercentOnly) keys.push('zero');
    if (preset.payoutMethod === 'sbp') keys.push('sbp');
    if (keys.length === 0) keys.push('other');
    return { slug, label: page.h1, keys, amount: preset.amountRub, term: preset.termDays };
  });

  return groups.flatMap(({ key, title }) => {
    const group = items.filter(({ keys }) => keys.includes(key)).sort((a, b) =>
      (key === 'amount' || key === 'term' ? a[key] - b[key] : 0) || russian.compare(a.label, b.label) || a.slug.localeCompare(b.slug),
    );
    return group.length === 0 ? [] : [{
      key,
      title,
      items: group.map(({ slug, label, amount }) => ({
        slug,
        label: key === 'amount' ? `${rubles.format(amount)} ₽` : label,
      })),
    }];
  });
}
