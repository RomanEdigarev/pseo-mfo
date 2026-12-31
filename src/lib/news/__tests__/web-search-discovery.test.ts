import { afterEach, describe, expect, it } from 'vitest';
import { blockedBrandExamples } from '@/lib/__tests__/fixtures/blocked-brand-examples';
import { triageRawNewsItem } from '../triage';
import {
  discoverOfficialNewsViaWebSearch,
  isStrictOfficialSourceUrl,
  isTrustedNewsSourceUrl,
} from '../web-search-discovery';

describe('Gemini web-search news discovery', () => {
  const originalMock = process.env.LLM_MOCK_MODE;

  afterEach(() => {
    if (originalMock === undefined) delete process.env.LLM_MOCK_MODE;
    else process.env.LLM_MOCK_MODE = originalMock;
  });

  it('validates trusted and strict official source domains and rejects proxy/blocked URLs', () => {
    expect(isTrustedNewsSourceUrl('https://www.cbr.ru/press/event/?id=1')).toBe(true);
    expect(isTrustedNewsSourceUrl('http://publication.pravo.gov.ru/document/123')).toBe(true);
    expect(isTrustedNewsSourceUrl('https://www.interfax.ru/business/123')).toBe(true);
    expect(isTrustedNewsSourceUrl('https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc')).toBe(false);
    expect(isTrustedNewsSourceUrl('https://random-blog.example/post')).toBe(false);

    const blockedDomain = blockedBrandExamples.find((b) => b.includes('.')) ?? blockedBrandExamples[0]!;
    expect(isTrustedNewsSourceUrl(`https://${blockedDomain}/news`)).toBe(false);

    expect(isStrictOfficialSourceUrl('https://www.cbr.ru/microfinance/')).toBe(true);
    expect(isStrictOfficialSourceUrl('https://www.interfax.ru/business/123')).toBe(false);
  });

  it('discovers mock official news items via Google Search Grounding that pass triage', async () => {
    process.env.LLM_MOCK_MODE = 'true';
    const result = await discoverOfficialNewsViaWebSearch({
      days: 7,
      now: new Date('2026-12-31T12:00:00+03:00'),
    });

    expect(result.errors).toEqual([]);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.sourceKey).toBe('gemini_web_search');
    expect(result.queriesRun.length).toBeGreaterThan(0);

    const triage = triageRawNewsItem(result.items[0]!);
    expect(triage.status).toBe('queued');
    expect(triage.documentNumber).toBe('545-ФЗ');
  });
});
