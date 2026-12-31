import { describe, expect, it } from 'vitest';
import { parseRssOrAtomFeed, stripHtmlToText } from '../rss-parser';
import { isAllowedOfficialHost, parsePravoGovJsonPayload } from '../sources';

describe('RSS/Atom parser and official feed adapters', () => {
  it('parses RSS 2.0 XML and strips HTML tags & entities cleanly', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
      <rss version="2.0">
        <channel>
          <title>ЦБ РФ</title>
          <item>
            <title>Банк России &laquo;уточнил&raquo; порядок БКИ</title>
            <link>https://www.cbr.ru/press/event/?id=101#section</link>
            <guid>cbr-101</guid>
            <pubDate>Mon, 28 Dec 2026 10:00:00 +0300</pubDate>
            <description><![CDATA[<p>Новые правила &mdash; с <b>1 октября 2027</b> года.</p>]]></description>
          </item>
        </channel>
      </rss>`;

    const items = parseRssOrAtomFeed(xml);
    expect(items).toHaveLength(1);
    expect(items[0]?.title).toBe('Банк России «уточнил» порядок БКИ');
    expect(items[0]?.url).toBe('https://www.cbr.ru/press/event/?id=101');
    expect(items[0]?.summary).toBe('Новые правила — с 1 октября 2027 года.');
  });

  it('parses Atom 1.0 feeds', () => {
    const atom = `<?xml version="1.0" encoding="utf-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <id>urn:test:1</id>
          <title>Изменения 545-ФЗ для МФО</title>
          <link rel="alternate" href="https://www.cbr.ru/press/event/?id=202" />
          <updated>2026-12-27T08:00:00Z</updated>
          <summary>Потолок переплаты 100%.</summary>
        </entry>
      </feed>`;

    const items = parseRssOrAtomFeed(atom);
    expect(items).toHaveLength(1);
    expect(items[0]?.url).toBe('https://www.cbr.ru/press/event/?id=202');
  });

  it('parses publication.pravo.gov.ru JSON response and checks allowed hosts', () => {
    const items = parsePravoGovJsonPayload({
      items: [
        {
          eoNumber: '0001202612290005',
          complexName: 'Федеральный закон о внесении изменений в 353-ФЗ',
          number: '545-ФЗ',
          publishDateShort: '2026-12-29',
        },
      ],
    });
    expect(items).toHaveLength(1);
    expect(items[0]?.externalUrl).toBe('http://publication.pravo.gov.ru/document/0001202612290005');
    expect(items[0]?.summaryRaw).toContain('545-ФЗ');

    expect(isAllowedOfficialHost('https://www.cbr.ru/press/event/?id=1')).toBe(true);
    expect(isAllowedOfficialHost('http://publication.pravo.gov.ru/document/123')).toBe(true);
    expect(isAllowedOfficialHost('https://evil.example.com/news')).toBe(false);
    expect(stripHtmlToText('<script>alert(1)</script><p>Текст&nbsp;новостей</p>')).toBe('Текст новостей');
  });
});
