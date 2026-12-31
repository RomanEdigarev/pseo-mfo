import { getMfoDisplayName, type MfoFaqItem } from './content';
import type { MfoEntity } from './types';

function isValidHttpUrl(raw: string | null | undefined): raw is string {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Рекурсивно очищает JSON-LD объект от null и undefined, чтобы исключить SCHEMA_ERROR.
 */
export function stripJsonLdNulls<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== null && item !== undefined)
      .map((item) => stripJsonLdNulls(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === null || v === undefined) continue;
      if (typeof v === 'string' && v.trim() === '') continue;
      const sanitized = stripJsonLdNulls(v);
      if (
        sanitized !== null &&
        typeof sanitized === 'object' &&
        !Array.isArray(sanitized) &&
        Object.keys(sanitized).length === 0
      ) {
        continue;
      }
      clean[k] = sanitized;
    }
    return clean as T;
  }
  return value;
}

/**
 * Единый @graph JSON-LD для /mfo/[slug]:
 * строго 3 сущности (BreadcrumbList, FinancialService, FAQPage),
 * без null/undefined и СТРОГО БЕЗ aggregateRating / review.
 */
export function buildMfoEntityJsonLdGraph(
  entity: MfoEntity,
  faq: readonly MfoFaqItem[],
  origin: string,
): Record<string, unknown> {
  const displayName = getMfoDisplayName(entity);
  const pageUrl = `${origin}/mfo/${entity.slug}`;

  const postalAddress =
    entity.region || entity.legalAddress
      ? {
          '@type': 'PostalAddress',
          addressCountry: 'RU',
          addressRegion: entity.region ?? undefined,
          streetAddress: entity.legalAddress ?? undefined,
        }
      : undefined;

  const graph: Array<Record<string, unknown>> = [
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Главная',
          item: `${origin}/`,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Реестр МФО',
          item: `${origin}/mfo`,
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: displayName,
          item: pageUrl,
        },
      ],
    },
    {
      '@type': 'FinancialService',
      name: displayName,
      legalName: entity.legalName,
      taxID: entity.inn || undefined,
      url: pageUrl,
      sameAs: isValidHttpUrl(entity.website) ? entity.website : undefined,
      address: postalAddress,
    },
    {
      '@type': 'FAQPage',
      mainEntity: faq.map(({ question, answer }) => ({
        '@type': 'Question',
        name: question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: answer,
        },
      })),
    },
  ];

  return stripJsonLdNulls({
    '@context': 'https://schema.org',
    '@graph': graph,
  });
}
