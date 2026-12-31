import { getSiteOrigin } from '@/lib/env';

type FaqItem = { question: string; answer: string };
export type BreadcrumbItem = { name: string; path: string };

export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}

export function SchemaSiteRoot() {
  const origin = getSiteOrigin();
  return (
    <JsonLd
      data={{
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'Organization',
            '@id': `${origin}/#organization`,
            name: 'Опора',
            url: origin,
          },
          {
            '@type': 'WebSite',
            '@id': `${origin}/#website`,
            name: 'Опора',
            url: origin,
            inLanguage: 'ru',
            publisher: { '@id': `${origin}/#organization` },
          },
        ],
      }}
    />
  );
}

export function SchemaBreadcrumbs({ items }: { items: readonly BreadcrumbItem[] }) {
  if (items.length === 0) return null;
  const origin = getSiteOrigin();
  return (
    <JsonLd
      data={{
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: items.map((item, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: item.name,
          item: item.path.startsWith('http') ? item.path : `${origin}${item.path}`,
        })),
      }}
    />
  );
}

export function SchemaArticle({
  headline,
  description,
  path,
  locale = 'ru',
  datePublished,
  dateModified,
}: {
  headline: string;
  description: string;
  path: string;
  locale?: string;
  datePublished?: string;
  dateModified?: string;
}) {
  const origin = getSiteOrigin();
  const url = path.startsWith('http') ? path : `${origin}${path}`;
  return (
    <JsonLd
      data={{
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline,
        description,
        inLanguage: locale,
        mainEntityOfPage: url,
        ...(datePublished && { datePublished }),
        ...(dateModified && { dateModified }),
        publisher: {
          '@type': 'Organization',
          '@id': `${origin}/#organization`,
          name: 'Опора',
          url: origin,
        },
      }}
    />
  );
}

export function SchemaNewsArticle({
  headline,
  description,
  path,
  articleSection,
  datePublished,
  dateModified,
  imageUrl,
  citationUrl,
}: {
  headline: string;
  description: string;
  path: string;
  articleSection: string;
  datePublished: string;
  dateModified: string;
  imageUrl: string;
  citationUrl?: string;
}) {
  const origin = getSiteOrigin();
  const url = path.startsWith('http') ? path : `${origin}${path}`;
  const fullImageUrl = imageUrl.startsWith('http') ? imageUrl : `${origin}${imageUrl}`;
  return (
    <JsonLd
      data={{
        '@context': 'https://schema.org',
        '@type': 'NewsArticle',
        headline: headline.slice(0, 110),
        description,
        articleSection,
        inLanguage: 'ru',
        isAccessibleForFree: true,
        mainEntityOfPage: {
          '@type': 'WebPage',
          '@id': url,
        },
        url,
        image: [fullImageUrl],
        datePublished,
        dateModified,
        author: {
          '@type': 'Organization',
          '@id': `${origin}/#organization`,
          name: 'Опора',
          url: origin,
        },
        publisher: {
          '@type': 'Organization',
          '@id': `${origin}/#organization`,
          name: 'Опора',
          url: origin,
        },
        ...(citationUrl && { citation: citationUrl }),
      }}
    />
  );
}

export function SchemaWebApplication({
  name,
  description,
  path,
  applicationCategory = 'FinanceApplication',
  locale = 'ru',
}: {
  name: string;
  description: string;
  path: string;
  applicationCategory?: string;
  locale?: string;
}) {
  const origin = getSiteOrigin();
  const url = path.startsWith('http') ? path : `${origin}${path}`;
  return (
    <JsonLd
      data={{
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name,
        description,
        url,
        inLanguage: locale,
        applicationCategory,
        operatingSystem: 'Any',
        isAccessibleForFree: true,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'RUB',
        },
        publisher: {
          '@type': 'Organization',
          '@id': `${origin}/#organization`,
          name: 'Опора',
          url: origin,
        },
      }}
    />
  );
}

// Google отключил FAQ rich results в 2026 году, но схема FAQPage безопасна
// для структурирования контента и поддерживается Яндексом.
export function SchemaPage({ title, description, faq, locale = 'ru' }: {
  title: string;
  description: string;
  faq?: readonly FaqItem[];
  locale?: string;
}) {
  const data = {
    '@context': 'https://schema.org',
    '@type': faq?.length ? 'FAQPage' : 'WebPage',
    name: title,
    description,
    inLanguage: locale,
    ...(faq?.length && {
      mainEntity: faq.map(({ question, answer }) => ({
        '@type': 'Question',
        name: question,
        acceptedAnswer: { '@type': 'Answer', text: answer },
      })),
    }),
  };
  return <JsonLd data={data} />;
}
