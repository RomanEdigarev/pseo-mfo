import { describe, expect, it } from 'vitest';
import { blockedBrandExamples } from '../__tests__/fixtures/blocked-brand-examples';
import { parsePublishedPage } from './page-record';

const content = {
  kind: 'mfo_intent',
  introLead: 'Сравните стоимость микрозайма при разных ставках. Перед выбором предложения учтите общий долг и сроки возврата денег.',
  selectionCriteria: Array(3).fill('Сверьте сумму, срок и способ получения.'),
  borrowingPitfalls: Array(3).fill('Перед подписанием проверьте платные услуги.'),
  faq: Array.from({ length: 4 }, (_, index) => ({
    question: `Что проверить перед подписанием договора, часть ${index + 1}?`,
    answer: 'В договоре проверьте срок возврата, ставку и общую сумму начислений.',
  })),
  costExample: {
    amountRub: 10_000, termDays: 90, zeroPercentReturnRub: 10_000,
    standardRateReturnRub: 17_200, legalMaxCapTotalRub: 20_000,
  },
};

const row = {
  slug: 'zaimy-po-sbp',
  title: 'Займы с переводом по СБП',
  h1: 'Займы с переводом по СБП',
  description: 'Сравнение условий займа с получением по СБП.',
  contentJson: content,
  filterRulesJson: { categories: ['mfo'], defaultCalculator: 'mfo_scoring', payoutMethod: 'sbp' },
  city: null,
};

describe('parsePublishedPage', () => {
  it('accepts the current cap and the audit’s 90-day repayment example', () => {
    expect(parsePublishedPage(row, 'mfo_intent')).toMatchObject(row);
  });

  it('rejects an old 130% cap before rendering SSR content', () => {
    const stale = { ...content, costExample: { ...content.costExample, legalMaxCapTotalRub: 23_000 } };
    expect(parsePublishedPage({ ...row, contentJson: stale }, 'mfo_intent')).toBeNull();
  });

  it('rejects conflicting amount bounds, unsupported payout methods and requests for the city template', () => {
    expect(parsePublishedPage({ ...row, filterRulesJson: { ...row.filterRulesJson, minAmountRub: 5_000, maxAmountRub: 3_000 } }, 'mfo_intent')).toBeNull();
    expect(parsePublishedPage({ ...row, filterRulesJson: { ...row.filterRulesJson, payoutMethod: 'cash' } }, 'mfo_intent')).toBeNull();
    expect(parsePublishedPage(row, 'bfl_city')).toBeNull();
  });

  it('applies the runtime firewall to FAQ answers as well as metadata', () => {
    const blocked = blockedBrandExamples[0];
    expect(parsePublishedPage({ ...row, title: `Подбор — ${blocked}` }, 'mfo_intent')).toBeNull();
    const faq = content.faq.map((item) => ({ ...item, answer: `${item.answer} ${blocked}` }));
    expect(parsePublishedPage({ ...row, contentJson: { ...content, faq } }, 'mfo_intent')).toBeNull();
  });

  it.each(['100% одобрение', 'без отказа всем', 'гарантируем выдачу', 'гарантированное списание', 'гарантируем\nвыдачу'])('filters the misleading promise %s', (promise) => {
    expect(parsePublishedPage({ ...row, title: promise }, 'mfo_intent')).toBeNull();
    const faq = content.faq.map((item) => ({ ...item, answer: `${item.answer} ${promise}` }));
    expect(parsePublishedPage({ ...row, contentJson: { ...content, faq } }, 'mfo_intent')).toBeNull();
  });
});

it('keeps guide clusters distinct from the legacy city and loan records', () => {
  const guide = { ...row, contentJson: {
    kind: 'scenario',
    introLead: content.introLead,
    faq: content.faq,
    steps: Array(3).fill('Сверьте реквизиты договора до отправки запроса кредитору.'),
    cautions: Array(2).fill('Порядок действий зависит от условий конкретного договора.'),
    relatedCalculator: 'pereplata-mfo',
  } };
  expect(parsePublishedPage(guide, 'scenario')).toMatchObject(guide);
  expect(parsePublishedPage(guide, 'calculator')).toBeNull();
  expect(parsePublishedPage(row, 'calculator')).toBeNull();
  expect(parsePublishedPage({ ...guide, contentJson: { ...guide.contentJson, relatedCalculator: 'https://example.org' } }, 'scenario')).toBeNull();
});
