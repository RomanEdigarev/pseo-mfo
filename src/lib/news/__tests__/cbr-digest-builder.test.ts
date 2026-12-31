import { describe, expect, it } from 'vitest';
import { blockedBrandExamples } from '@/lib/__tests__/fixtures/blocked-brand-examples';
import { buildMfoExcludedDigest, buildWarningListDigest } from '../cbr-digest-builder';
import { runNewsQualityGates } from '../quality-gates';

describe('Stream A CBR digest builders', () => {
  it('builds a valid, firewall-safe MFO exclusion digest that passes all quality gates', () => {
    const blocked = blockedBrandExamples[0] ?? 'blocked';
    const draft = buildMfoExcludedDigest({
      periodStart: '2026-12-22',
      periodEnd: '2026-12-28',
      periodKey: '2026-W52',
      companies: [
        {
          name: 'ООО МКК «ФинПример»',
          regNumber: '2103045009991',
          inn: '7701234567',
          excludedAt: '2026-12-28',
          mfoSlug: 'mkk-finprimer',
          region: 'г. Москва',
        },
        {
          name: `ООО МКК «${blocked}»`,
          regNumber: '2103045009999',
          inn: '7709999999',
          excludedAt: '2026-12-28',
        },
      ],
    });

    expect(draft).not.toBeNull();
    expect(draft!.category).toBe('reestr-cb');
    expect(draft!.contentJson.cbrEntitiesTable).toHaveLength(1);
    expect(draft!.linkedMfoSlugs).toEqual(['mkk-finprimer']);

    const gate = runNewsQualityGates({
      slug: draft!.slug,
      category: draft!.category,
      title: draft!.title,
      description: draft!.description,
      h1: draft!.h1,
      lead: draft!.lead,
      contentJson: draft!.contentJson,
      sourceUrl: draft!.sourceUrl,
      referenceFactText: draft!.referenceFactText,
      commercialTitles: [],
    });
    expect(gate.passed).toBe(true);
    expect(gate.firewallBlocked).toBe(false);
    expect(gate.errors).toEqual([]);
    expect(gate.citationViolations).toEqual([]);
  });

  it('builds a valid CBR warning list digest that passes all quality gates', () => {
    const draft = buildWarningListDigest({
      periodStart: '2026-12-22',
      periodEnd: '2026-12-28',
      periodKey: '2026-W52',
      companies: [
        {
          name: 'Проект «ТестНелегал 1»',
          region: 'Московская область',
          addedAt: '2026-12-28',
          signs: ['Признаки нелегального кредитора'],
        },
        {
          name: 'Проект «ТестНелегал 2»',
          region: 'Свердловская область',
          addedAt: '2026-12-27',
          signs: ['Признаки нелегального кредитора'],
        },
        {
          name: 'Проект «ТестНелегал 3»',
          region: 'г. Санкт-Петербург',
          addedAt: '2026-12-26',
          signs: ['Признаки нелегального кредитора'],
        },
      ],
    });

    expect(draft).not.toBeNull();
    expect(draft!.contentJson.cbrEntitiesTable).toHaveLength(3);

    const gate = runNewsQualityGates({
      slug: draft!.slug,
      category: draft!.category,
      title: draft!.title,
      description: draft!.description,
      h1: draft!.h1,
      lead: draft!.lead,
      contentJson: draft!.contentJson,
      sourceUrl: draft!.sourceUrl,
      referenceFactText: draft!.referenceFactText,
      commercialTitles: [],
    });
    expect(gate.passed).toBe(true);
    expect(gate.errors).toEqual([]);
    expect(gate.citationViolations).toEqual([]);
  });
});
