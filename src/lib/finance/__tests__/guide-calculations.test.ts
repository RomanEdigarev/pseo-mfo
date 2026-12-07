import { describe, expect, it } from 'vitest';
import { calculateGuideValue } from '../guide-calculations';

describe('guide calculator rules', () => {
  it('preserves the 4-hour cooling period at exactly 200,000 ₽', () => {
    expect(calculateGuideValue('cooling', [49_999])).toContain('нет');
    expect(calculateGuideValue('cooling', [50_000])).toContain('4 ч');
    expect(calculateGuideValue('cooling', [200_000])).toContain('4 ч');
    expect(calculateGuideValue('cooling', [200_001])).toContain('48 ч');
  });

  it('supports zero interest and rejects under-filled inputs or a fractional term', () => {
    expect(calculateGuideValue('refinancing', [60_000, 0, 12])).toMatch(/5.000,00/u);
    expect(calculateGuideValue('refinancing', [60_000, 3, 12.5])).toBeNull();
    expect(calculateGuideValue('debtBurden', [0, 12_000, 500])).toBeNull();
    expect(calculateGuideValue('holidays', [40_000])).toBeNull();
  });
});
