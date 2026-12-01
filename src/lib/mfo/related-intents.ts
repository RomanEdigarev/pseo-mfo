import type { PublishedPage } from '../pseo/page-record';
import { getMfoIntentPreset } from './intent';

type IntentPage = Pick<PublishedPage, 'h1' | 'filterRulesJson' | 'contentJson'>;
type Candidate = { slug: string; page: IntentPage };

function getPreset(page: IntentPage) {
  const { contentJson, filterRulesJson } = page;
  return getMfoIntentPreset(filterRulesJson, contentJson.kind === 'mfo_intent' ? contentJson.costExample : undefined);
}

export function getRelatedIntents(current: Candidate, candidates: readonly Candidate[]) {
  const { amountRub, payoutMethod } = getPreset(current.page);
  const others = candidates.filter(({ slug }) => slug !== current.slug).map(({ slug, page }) => {
    const preset = getPreset(page);
    return { slug, h1: page.h1, amountRub: preset.amountRub, payoutMethod: preset.payoutMethod };
  });
  const byDistance = (a: (typeof others)[number], b: (typeof others)[number]) =>
    Math.abs(a.amountRub - amountRub) - Math.abs(b.amountRub - amountRub) || a.slug.localeCompare(b.slug);

  const methods = others.filter((item) => item.payoutMethod).sort((a, b) =>
    Number(b.payoutMethod === payoutMethod) - Number(a.payoutMethod === payoutMethod) || byDistance(a, b),
  ).slice(0, 3);
  const methodSlugs = new Set(methods.map(({ slug }) => slug));
  const amounts = others.filter(({ slug }) => !methodSlugs.has(slug)).sort((a, b) =>
    Number(a.amountRub === amountRub) - Number(b.amountRub === amountRub) || byDistance(a, b),
  ).slice(0, 3);
  return { amounts, methods };
}
