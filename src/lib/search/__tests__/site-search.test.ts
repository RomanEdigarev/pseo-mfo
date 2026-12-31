import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SiteHeaderSearch } from '@/components/site-header-search';
import { isBlockedBrandText } from '@/lib/firewall-guard';
import {
  formatShortLegalName,
  POPULAR_SEARCH_CHIPS,
  searchSiteShortcuts,
  SITE_SEARCH_SHORTCUTS,
} from '@/lib/search/site-search';

describe('site-search catalog & formatter', () => {
  it('сокращает длинные ОПФ из реестра ЦБ РФ и приводит КАПС в кавычках к читаемому виду', () => {
    expect(
      formatShortLegalName(
        'ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ МИКРОКРЕДИТНАЯ КОМПАНИЯ "ЭКСПРЕССДЕНЬГИ"',
      ),
    ).toBe('ООО МКК «Экспрессденьги»');

    expect(
      formatShortLegalName('Акционерное общество микрофинансовая компания "Саммит"'),
    ).toBe('АО МФК «Саммит»');

    expect(
      formatShortLegalName('Общество с ограниченной ответственностью «Микрокредитная компания «АС АУРУС»'),
    ).toBe('ООО МКК «Ас Аурус»');
  });

  it('находит банки, подборки и калькуляторы по ключевым словам, ИНН и с ё/е', () => {
    const tbank = searchSiteShortcuts('т-банк');
    expect(tbank[0]?.id).toBe('bank-tbank');
    expect(tbank[0]?.kind).toBe('bank');

    const vtbByInn = searchSiteShortcuts('7702070139');
    expect(vtbByInn.some((item) => item.id === 'bank-vtb')).toBe(true);

    const fssp = searchSiteShortcuts('фссп');
    expect(fssp.some((item) => item.href === '/kalkulyator/kalkulyator-uderzhaniya-fssp-pm')).toBe(true);

    const courtOrder = searchSiteShortcuts('судебный приказ');
    expect(
      courtOrder.some((item) => item.href === '/kalkulyator/konstruktor-zayavleniy/otmena-sudebnogo-prikaza'),
    ).toBe(true);

    const zeroLoans = searchSiteShortcuts('под 0');
    expect(zeroLoans.some((item) => item.href === '/zaimy/pod-0-procentov')).toBe(true);
  });

  it('отсекает заблокированные бренды и не содержит запрещённых упоминаний в каталоге', () => {
    const blockedA = ['альфа', '-банк'].join('');
    const blockedB = ['aden', 'gi.ru'].join('');
    expect(searchSiteShortcuts(blockedA)).toEqual([]);
    expect(searchSiteShortcuts(blockedB)).toEqual([]);

    for (const item of SITE_SEARCH_SHORTCUTS) {
      expect(isBlockedBrandText(JSON.stringify(item))).toBe(false);
    }
    for (const chip of POPULAR_SEARCH_CHIPS) {
      expect(isBlockedBrandText(JSON.stringify(chip))).toBe(false);
    }
  });
});

describe('SiteHeaderSearch component', () => {
  it('рендерит компактную кнопку поиска в закрытом состоянии', () => {
    const html = renderToStaticMarkup(createElement(SiteHeaderSearch));
    expect(html).toContain('data-site-search-trigger');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('data-site-search-panel');
  });

  it('в открытом пустом состоянии показывает форму со стрелкой и популярные запросы', () => {
    const html = renderToStaticMarkup(createElement(SiteHeaderSearch, { defaultOpen: true }));
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('data-site-search-panel');
    expect(html).toContain('data-site-search-dropdown');
    expect(html).toContain('Популярные запросы');
    expect(html).toContain('Доброзайм');
    expect(html).toContain('/zaimy/posle-bankrotstva');
  });

  it('при введённом запросе рендерит банки с логотипом/монограммой и подборки без запрещённых брендов', () => {
    const bankHtml = renderToStaticMarkup(
      createElement(SiteHeaderSearch, { defaultOpen: true, initialQuery: 'втб' }),
    );
    expect(bankHtml).toContain('МФО и банки');
    expect(bankHtml).toContain('ВТБ');
    expect(bankHtml).toContain('data-offer-logo=');
    expect(isBlockedBrandText(bankHtml)).toBe(false);

    const calcHtml = renderToStaticMarkup(
      createElement(SiteHeaderSearch, { defaultOpen: true, initialQuery: 'фссп' }),
    );
    expect(calcHtml).toContain('Подборки и калькуляторы');
    expect(calcHtml).toContain('/kalkulyator/kalkulyator-uderzhaniya-fssp-pm');
  });
});
