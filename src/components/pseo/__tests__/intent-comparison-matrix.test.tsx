import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { IntentComparisonMatrix } from '@/components/pseo/intent-comparison-matrix';
import type { IntentMatrixOfferInput } from '@/lib/mfo/card-terms-metadata';
import { isBlockedBrandText } from '@/lib/firewall-guard';

const sampleCards: IntentMatrixOfferInput[] = [
  {
    id: 47,
    slug: 'vtb-karta-vozmozhnostey',
    category: 'credit_card',
    title: 'ВТБ — Карта возможностей',
    legalEntity: 'Банк ВТБ (ПАО)',
    inn: '7702070139',
    erid: '2W5zFJ47000',
    minAmountRub: 10_000,
    maxAmountRub: 1_000_000,
    pskText: '9,832% – 24,706% годовых',
    rateText: 'от 9,9% до 24,9% годовых',
    officialTermsUrl: 'https://www.vtb.ru/personal/karty/kreditnye/vozmozhnosti/',
    hasSbp: true,
    isRoundTheClock: true,
  },
  {
    id: 45,
    slug: 'tbank-kreditnaya-karta',
    category: 'credit_card',
    title: 'Т-Банк — Кредитная карта Платинум',
    legalEntity: 'АО «ТБанк»',
    inn: '7710140679',
    erid: '2W5zFJ45000',
    minAmountRub: 10_000,
    maxAmountRub: 1_000_000,
    pskText: '29,9% – 59,9% годовых',
    rateText: 'от 29,9% годовых (0% до 55 дней)',
    officialTermsUrl: 'https://www.tbank.ru/cards/credit-cards/tinkoff-platinum/',
    hasSbp: true,
    isRoundTheClock: true,
  },
];

describe('IntentComparisonMatrix SSR & 38-FZ compliance', () => {
  it('renders semantic comparison table with /api/go comparison links, ПСК before Ставка, erid, and nofollow sponsored', () => {
    const html = renderToStaticMarkup(
      <IntentComparisonMatrix
        kind="cash_withdrawal_cards"
        routeSlug="kreditnye-karty-so-snyatiem-nalichnyh"
        pageSlug="zaimy-kreditnye-karty-so-snyatiem-nalichnyh"
        offers={sampleCards}
      />,
    );

    expect(html).toContain('data-intent-comparison-matrix="cash_withdrawal_cards"');
    expect(html).toContain('<table');
    expect(html).toContain('ВТБ — Карта возможностей');
    expect(html).toContain('Т-Банк — Кредитная карта Платинум');
    expect(html).toContain(
      '/api/go/47?pageSlug=zaimy-kreditnye-karty-so-snyatiem-nalichnyh&amp;calcSegment=comparison&amp;pos=1',
    );
    expect(html).toContain(
      '/api/go/45?pageSlug=zaimy-kreditnye-karty-so-snyatiem-nalichnyh&amp;calcSegment=comparison&amp;pos=2',
    );
    expect(html).toContain('rel="noopener noreferrer nofollow sponsored"');
    expect(html).toContain('rel="nofollow sponsored"');
    expect(html).toContain('erid: 2W5zFJ47000');
    expect(html).toContain('Изучите все условия кредита (займа)');
    expect(html).toContain('Оценивайте свои финансовые возможности и риски');

    // 38-ФЗ: ПСК строго до Ставки
    const pskIdx = html.indexOf('Полная стоимость кредита (займа)');
    const rateIdx = html.indexOf('Ставка');
    expect(pskIdx).toBeGreaterThan(-1);
    expect(rateIdx).toBeGreaterThan(pskIdx);

    // Запрещённые бренды и фейковые рейтинги отсутствуют
    expect(isBlockedBrandText(html)).toBe(false);
    expect(html).not.toContain('AggregateRating');
    expect(html.toLowerCase()).not.toContain('100% одобрен');
  });

  it('returns empty markup when offers array is empty', () => {
    const html = renderToStaticMarkup(
      <IntentComparisonMatrix
        kind="cash_withdrawal_cards"
        routeSlug="kreditnye-karty-so-snyatiem-nalichnyh"
        pageSlug="zaimy-kreditnye-karty-so-snyatiem-nalichnyh"
        offers={[]}
      />,
    );
    expect(html).toBe('');
  });
});
