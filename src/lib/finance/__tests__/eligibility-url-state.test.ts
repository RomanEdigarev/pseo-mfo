import { describe, expect, it } from 'vitest';
import { calculatorPaths, canonicalMetadata } from '@/lib/pseo/urls';
import { buildEligibilityShareUrl, parseEligibilitySearchParams } from '../eligibility-url-state';

describe('eligibility zero-PII URL state', () => {
  it('restores whitelisted parameters and strips potential PII parameters', () => {
    const parsed = parseEligibilitySearchParams({
      regime: '2027_apr',
      pskPct: '180',
      activeExpensiveLoans: '1',
      daysSinceClose: '2',
      hasEbs: 'yes',
      hasSelfBan: 'no',
      fincertRisk: 'no',
      phone: '79991234567',
      name: 'Ivan',
      inn: '1234567890',
    });

    expect(parsed).toEqual({
      regime: '2027_apr',
      pskPct: 180,
      activeExpensiveLoans: 1,
      daysSinceClose: 2,
      hasEbs: 'yes',
      hasSelfBan: 'no',
      fincertRisk: 'no',
    });

    const shareUrl = buildEligibilityShareUrl('https://opora-dolg.ru', parsed);
    expect(shareUrl).toContain('regime=2027_apr');
    expect(shareUrl).toContain('pskPct=180');
    expect(shareUrl).toContain('activeExpensiveLoans=1');
    expect(shareUrl).not.toContain('phone');
    expect(shareUrl).not.toContain('7999');
    expect(shareUrl).not.toContain('Ivan');
    expect(shareUrl).not.toContain('inn');
  });

  it('ignores out-of-range values and keeps canonical clean without query string', () => {
    const parsed = parseEligibilitySearchParams({
      regime: 'invalid',
      pskPct: '500',
      activeExpensiveLoans: '99',
      daysSinceClose: '-5',
      hasEbs: 'maybe',
    });
    expect(parsed).toEqual({});

    const meta = canonicalMetadata(calculatorPaths.mfo_eligibility);
    const canonicalUrl = new URL(String(meta.alternates?.canonical));
    expect(canonicalUrl.pathname).toBe('/kalkulyator/proverka-545-fz');
    expect(canonicalUrl.search).toBe('');
  });
});
