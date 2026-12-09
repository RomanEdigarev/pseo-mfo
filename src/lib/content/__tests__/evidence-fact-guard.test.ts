import { describe, expect, it } from 'vitest';
import {
  formatEvidenceVerifiedDate,
  isEvidenceExpired,
  LEGAL_EVIDENCE_REGISTRY,
  serializeEvidenceContext,
  verifyEvidenceChecksum,
} from '../evidence';
import { validateClaimsAgainstEvidence } from '../fact-guard';

describe('evidence registry and fact-guard', () => {
  it('validates checksums and serialized immutable context for all legal norms', () => {
    for (const fact of LEGAL_EVIDENCE_REGISTRY) {
      expect(verifyEvidenceChecksum(fact)).toBe(true);
    }
    const serialized = serializeEvidenceContext();
    expect(serialized).toContain('law_545fz_cooling_days');
    expect(serialized).toContain('law_41fz_ebs_mcc');
    expect(serialized).toContain('law_9fz_pause_4h');
    expect(serialized).toContain('law_161fz_fincert_fields');
    expect(formatEvidenceVerifiedDate('2026-12-09T00:00:00.000Z')).toBe('09.12.2026');
    expect(formatEvidenceVerifiedDate(null)).toBe('Дата сверки не указана');
  });

  it('rejects mock-LLM output that hallucinates 0,5% daily rate or 0% without confirmed promo', () => {
    const rateHallucination = validateClaimsAgainstEvidence({
      canonicalPath: '/zaimy/na-30-dney',
      title: 'Займы на 30 дней онлайн',
      description: 'Подбор займов на 30 дней с расчётом переплаты.',
      h1: 'Займы на 30 дней',
      introLead: 'Оформите заём по ставке 0,5% в день без лишних переплат.',
      allowedDailyRatePcts: [0.8],
    });
    expect(rateHallucination.valid).toBe(false);
    expect(rateHallucination.violations.some((v) => v.includes('0,5% в день'))).toBe(true);

    const unverifiedZero = validateClaimsAgainstEvidence({
      canonicalPath: '/zaimy/na-30-dney',
      title: 'Займы под 0% на 30 дней',
      description: 'Подбор займов без процентов.',
      h1: 'Займы под 0% на 30 дней',
      activePromos: [],
    });
    expect(unverifiedZero.valid).toBe(false);
    expect(unverifiedZero.violations.some((v) => v.includes('Unverified 0% claim'))).toBe(true);

    const cyrillicStopWords = validateClaimsAgainstEvidence({
      canonicalPath: '/zaimy/best',
      title: 'Лучший заём онлайн',
      description: 'Одобрение гарантированно всем клиентам.',
      h1: 'Лучший заём',
    });
    expect(cyrillicStopWords.valid).toBe(false);
    expect(cyrillicStopWords.violations.some((v) => v.includes('38-FZ'))).toBe(true);
  });

  it('hides promo badge and queues refresh when fact or promo TTL expires', () => {
    const expiredCheck = isEvidenceExpired(
      { retrievedAt: '2026-01-01T00:00:00.000Z', ttlDays: 30 },
      new Date('2026-12-09T00:00:00.000Z'),
    );
    expect(expiredCheck).toBe(true);

    const result = validateClaimsAgainstEvidence({
      canonicalPath: '/zaimy/pod-0-procentov',
      title: 'Займы под 0% новым клиентам',
      description: 'Сравните условия первого займа.',
      h1: 'Займы под 0%',
      activePromos: [
        {
          offerSlug: 'offer-expired',
          pskPct: 0,
          retrievedAt: '2026-10-01T00:00:00.000Z',
          ttlDays: 30,
        },
      ],
      now: new Date('2026-12-09T00:00:00.000Z'),
    });

    expect(result.valid).toBe(false);
    expect(result.hidePromoBadge).toBe(true);
    expect(result.addToRefreshQueue).toBe(true);
    expect(result.warnings.length).toBeGreaterThan(0);
  });
});
