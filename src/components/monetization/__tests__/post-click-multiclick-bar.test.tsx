import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PostClickMulticlickBar } from '@/components/monetization/post-click-multiclick-bar';
import type { MulticlickCandidate } from '@/lib/monetization/multiclick';

const candidates: MulticlickCandidate[] = [
  {
    offer: {
      id: 24,
      slug: 'dobrozaim-mfo',
      category: 'mfo',
      title: 'Доброзайм',
      legalEntity: 'ООО МФК «Саммит»',
      erid: '2W5zFJ11111',
      maxAmountRub: 100_000,
    },
    position: 1,
    zeroPercentApplied: true,
  },
  {
    offer: {
      id: 25,
      slug: 'pigi-mfo',
      category: 'mfo',
      title: 'Пиги.ру',
      legalEntity: 'ООО МКК «Пиги»',
      erid: '2W5zFJ22222',
      maxAmountRub: 30_000,
    },
    position: 2,
    zeroPercentApplied: false,
  },
  {
    offer: {
      id: 26,
      slug: 'davaka-mfo',
      category: 'mfo',
      title: 'Давака',
      legalEntity: 'ООО МКК «Давака»',
      erid: '2W5zFJ33333',
      maxAmountRub: 30_000,
    },
    position: 3,
    zeroPercentApplied: true,
  },
];

describe('PostClickMulticlickBar', () => {
  it('renders nothing before activation when mobile scroll preview is off, or when suppressed/dismissed', () => {
    expect(
      renderToStaticMarkup(
        <PostClickMulticlickBar
          candidates={candidates}
          clickedIds={[]}
          pageSlug="home"
          calcSegment="home_showcase"
          activated={false}
          dismissed={false}
          onOfferClick={() => {}}
          onDismiss={() => {}}
        />,
      ),
    ).toBe('');

    expect(
      renderToStaticMarkup(
        <PostClickMulticlickBar
          candidates={candidates}
          clickedIds={[24]}
          pageSlug="home"
          calcSegment="home_showcase"
          activated
          dismissed={false}
          suppressed
          onOfferClick={() => {}}
          onDismiss={() => {}}
        />,
      ),
    ).toBe('');

    expect(
      renderToStaticMarkup(
        <PostClickMulticlickBar
          candidates={candidates}
          clickedIds={[24]}
          pageSlug="home"
          calcSegment="home_showcase"
          activated
          dismissed
          onOfferClick={() => {}}
          onDismiss={() => {}}
        />,
      ),
    ).toBe('');
  });

  it('renders 2 unclicked offers with /api/go links, 38-FZ marking and rel="nofollow sponsored" after click without repayment', () => {
    const html = renderToStaticMarkup(
      <PostClickMulticlickBar
        candidates={candidates}
        clickedIds={[24]}
        pageSlug="home"
        calcSegment="home_showcase"
        activated
        returnedFromTab
        dismissed={false}
        onOfferClick={() => {}}
        onDismiss={() => {}}
      />,
    );

    expect(html).toContain('data-mobile-offer-sticky');
    expect(html).toContain('data-offer-follow-up="true"');
    expect(html).toContain('data-multiclick-returned="true"');
    expect(html).toContain('Вернулись с анкеты?');
    expect(html).not.toContain('Доброзайм');
    expect(html).toContain('Пиги.ру');
    expect(html).toContain('Давака');
    expect(html).toContain('/api/go/25?pageSlug=home&amp;calcSegment=home_showcase&amp;pos=2');
    expect(html).toContain('/api/go/26?pageSlug=home&amp;calcSegment=home_showcase&amp;pos=3');
    expect(html).toContain('rel="noopener noreferrer nofollow sponsored"');
    expect(html).toContain('Реклама · ООО МКК «Пиги»');
    expect(html).toContain('Реклама · ООО МКК «Давака»');
    expect(html).not.toContain('md:hidden');
  });

  it('renders single-offer mobile preview (md:hidden) when scrolling before click', () => {
    const html = renderToStaticMarkup(
      <PostClickMulticlickBar
        candidates={candidates}
        clickedIds={[]}
        pageSlug="zaimy-na-kartu"
        calcSegment="direct"
        activated={false}
        showMobileScrollPreview
        dismissed={false}
        onOfferClick={() => {}}
        onDismiss={() => {}}
      />,
    );

    expect(html).toContain('data-mobile-offer-sticky');
    expect(html).toContain('md:hidden');
    expect(html).toContain('Доброзайм');
    expect(html).not.toContain('Пиги.ру');
    expect(html).toContain('/api/go/24?pageSlug=zaimy-na-kartu&amp;calcSegment=direct&amp;pos=1');
  });

  it('returns empty markup when every offer in showcase has already been clicked', () => {
    const html = renderToStaticMarkup(
      <PostClickMulticlickBar
        candidates={candidates}
        clickedIds={[24, 25, 26]}
        pageSlug="home"
        calcSegment="home_showcase"
        activated
        dismissed={false}
        onOfferClick={() => {}}
        onDismiss={() => {}}
      />,
    );

    expect(html).toBe('');
  });
});
