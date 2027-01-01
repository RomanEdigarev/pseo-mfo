import { getSiteOrigin } from '@/lib/env';
import { getNewsCategoryStats, listAllPublishedNewsForIndex } from '@/lib/news/store';
import { NEWS_CATEGORY_META } from '@/lib/news/types';
import { newsArticlePath, newsCategoryPath, newsHubPath, newsRssPath } from '@/lib/pseo/urls';

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll("'", '&apos;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export async function buildNewsSitemapXml(): Promise<string> {
  const origin = getSiteOrigin();
  const [articles, categoryStats] = await Promise.all([
    listAllPublishedNewsForIndex(500),
    getNewsCategoryStats(),
  ]);

  const entries: Array<{ loc: string; lastmod?: string }> = [];

  if (articles.length > 0) {
    entries.push({
      loc: new URL(newsHubPath, origin).href,
      lastmod: articles[0]?.updatedAt,
    });

    for (const stat of categoryStats) {
      if (stat.indexable) {
        entries.push({
          loc: new URL(newsCategoryPath(stat.category), origin).href,
          lastmod: stat.latestPublishedAt ?? undefined,
        });
      }
    }

    for (const article of articles) {
      entries.push({
        loc: new URL(newsArticlePath(article.slug), origin).href,
        lastmod: article.updatedAt,
      });
    }
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.map(({ loc, lastmod }) => {
      const lastmodTag = lastmod ? `<lastmod>${escapeXml(lastmod)}</lastmod>` : '';
      return `  <url><loc>${escapeXml(loc)}</loc>${lastmodTag}</url>`;
    }),
    '</urlset>',
    '',
  ].join('\n');
}

export async function buildNewsRssXml(): Promise<string> {
  const origin = getSiteOrigin();
  const articles = await listAllPublishedNewsForIndex(30);
  const channelLink = new URL(newsHubPath, origin).href;
  const selfLink = new URL(newsRssPath, origin).href;
  const lastBuildDate = new Date(articles[0]?.publishedAt ?? Date.now()).toUTCString();

  const itemsXml = articles.map((article) => {
    const link = new URL(newsArticlePath(article.slug), origin).href;
    const ogImageUrl = `${link}/opengraph-image`;
    const pubDate = new Date(article.publishedAt).toUTCString();
    const categoryName = NEWS_CATEGORY_META[article.category].name;

    return [
      '    <item>',
      `      <title>${escapeXml(article.h1)}</title>`,
      `      <link>${escapeXml(link)}</link>`,
      `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
      `      <pubDate>${escapeXml(pubDate)}</pubDate>`,
      `      <category>${escapeXml(categoryName)}</category>`,
      `      <description>${escapeXml(article.lead)}</description>`,
      `      <enclosure url="${escapeXml(ogImageUrl)}" type="image/png" length="0" />`,
      '    </item>',
    ].join('\n');
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    '    <title>Опора — Новости рынка займов, МФО и законов о долгах</title>',
    `    <link>${escapeXml(channelLink)}</link>`,
    `    <atom:link href="${escapeXml(selfLink)}" rel="self" type="application/rss+xml" />`,
    '    <description>Разборы решений Банка России, законов 545-ФЗ, 353-ФЗ и 127-ФЗ и сводки реестра МФО для заёмщиков.</description>',
    '    <language>ru</language>',
    `    <lastBuildDate>${escapeXml(lastBuildDate)}</lastBuildDate>`,
    ...itemsXml,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');
}
