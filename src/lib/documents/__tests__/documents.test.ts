import { describe, expect, it } from 'vitest';
import { POST as postDocEvents } from '@/app/api/tools/doc-events/route';
import { docBuilderEventSchema } from '../events';
import { buildDocxBuffer } from '../export-docx';
import { buildPdfDocDefinition } from '../export-pdf';
import { buildDocumentAst, DOCUMENT_REGISTRY_LIST } from '../registry';
import { calculatePmCourtProtection } from '../templates/sohranenie-pm-cherez-sud';
import { checkFourMonthOverdueEligibility } from '../templates/otkaz-ot-zvonkov-kollektorov';
import { documentAstToPlainText } from '../types';

describe('Legal document templates AST & legal branching (SEO-DOCS-01)', () => {
  it('1. otmena-sudebnogo-prikaza: switches cleanly between 10-day objection and st. 112 deadline restoration', () => {
    const within = buildDocumentAst('otmena-sudebnogo-prikaza', {
      courtName: 'Мировому судье судебного участка № 5',
      caseNumber: '2-101/2026',
      orderDate: '2026-12-10',
      receivedDate: '2026-12-20',
      debtAmountRub: 42_000,
      missedDeadline: false,
      signingDate: '2026-12-25',
    });
    expect(within.metaVariant).toBe('within_10_days');
    expect(within.title).toBe('ВОЗРАЖЕНИЯ');
    expect(within.subtitle).toContain('ст. 128–129 ГПК РФ');
    expect(within.subtitle).not.toContain('ст. 112');
    expect(within.numberedItems).toHaveLength(2);
    expect(within.filingChecklist.join(' ')).toContain('ч. 2 ст. 43 ФЗ № 229-ФЗ');

    const missed = buildDocumentAst('otmena-sudebnogo-prikaza', {
      caseNumber: '2-101/2026',
      missedDeadline: true,
      missedReason: 'находился в стационаре на лечении',
    });
    expect(missed.metaVariant).toBe('with_deadline_restore');
    expect(missed.subtitle).toContain('ст. 112');
    expect(missed.paragraphs.join(' ')).toContain('находился в стационаре на лечении');
    expect(missed.numberedItems[0]).toContain('Восстановить пропущенный процессуальный срок');
    expect(missed.warnings.length).toBeGreaterThan(0);
  });

  it('2. sohranenie-pm-cherez-sud: enforces 2027 federal PM floor and calculates 1.0 vs 0.5 dependent share', () => {
    const fullCalc = calculatePmCourtProtection({
      monthlyIncomeRub: 70_000,
      regionalPmRub: 18_000, // below federal 22 047 -> must clamp to 22 047
      dependentsCount: 2,
      dependentPmRub: 19_620,
      dependentShare: 'full',
    });
    expect(fullCalc.effectiveDebtorPmRub).toBe(22_047);
    expect(fullCalc.dependentsAllowanceRub).toBe(39_240);
    expect(fullCalc.requestedProtectedRub).toBe(61_287);

    const halfCalc = calculatePmCourtProtection({
      monthlyIncomeRub: 70_000,
      regionalPmRub: 29_000, // above federal -> regional wins
      dependentsCount: 2,
      dependentPmRub: 22_000,
      dependentShare: 'half',
    });
    expect(halfCalc.effectiveDebtorPmRub).toBe(29_000);
    expect(halfCalc.dependentsAllowanceRub).toBe(22_000);
    expect(halfCalc.requestedProtectedRub).toBe(51_000);

    const ast = buildDocumentAst('sohranenie-pm-cherez-sud', {
      monthlyIncomeRub: 60_000,
      regionalPmRub: 22_047,
      dependentsCount: 2,
      dependentPmRub: 19_620,
      dependentShare: 'full',
    });
    expect(ast.metaVariant).toBe('dependents_2_full');
    expect(ast.paragraphs.join(' ')).toContain('ч. 5.2 ст. 69');
    expect(ast.paragraphs.join(' ')).toContain('ст. 446 ГПК РФ');
    expect(ast.numberedItems[0]).toContain('61');
    expect(ast.attachments.length).toBeGreaterThanOrEqual(4);
  });

  it('3. vozvrat-strahovki-mfo: switches between 30-day cooling period (FZ-353) and post-30-day proportional refund (ZoZPP)', () => {
    const cooling = buildDocumentAst('vozvrat-strahovki-mfo', {
      loanContractDate: '2026-12-10',
      referenceDate: '2026-12-25', // 15 days <= 30
      serviceAmountRub: 5_000,
      serviceName: 'Телемедицина Премиум',
    });
    expect(cooling.metaVariant).toBe('cooling_30d');
    expect(cooling.paragraphs.join(' ')).toContain('2.7–2.10');
    expect(cooling.paragraphs.join(' ')).toContain('7 рабочих дней');
    expect(cooling.numberedItems[0]).toContain('30-дневного периода охлаждения');

    const after30 = buildDocumentAst('vozvrat-strahovki-mfo', {
      loanContractDate: '2026-10-01',
      referenceDate: '2026-12-25', // 85 days > 30
      serviceAmountRub: 5_000,
    });
    expect(after30.metaVariant).toBe('after_30d');
    expect(after30.paragraphs.join(' ')).toContain('статьёй 32 Закона РФ');
    expect(after30.numberedItems[1]).toContain('неиспользованную часть');
    expect(after30.warnings.length).toBeGreaterThan(0);
  });

  it('4. vozvrat-podpiski-brokera: builds both broker refund claim (FZ-376) and bank chargeback request', () => {
    const broker = buildDocumentAst('vozvrat-podpiski-brokera', {
      documentMode: 'broker_refund',
      brokerSite: 'podbor-test.ru',
      cardLast4: '4321',
      totalChargedRub: 1_999,
    });
    expect(broker.metaVariant).toBe('broker_refund');
    expect(broker.title).toBe('ПРЕТЕНЗИЯ И ЗАЯВЛЕНИЕ');
    expect(broker.paragraphs.join(' ')).toContain('376-ФЗ');
    expect(broker.paragraphs.join(' ')).toContain('1 марта 2026');

    const bank = buildDocumentAst('vozvrat-podpiski-brokera', {
      documentMode: 'bank_chargeback',
      bankName: 'ПАО ТестБанк',
      brokerSite: 'podbor-test.ru',
      cardLast4: '4321',
      totalChargedRub: 1_999,
    });
    expect(bank.metaVariant).toBe('bank_chargeback');
    expect(bank.title).toBe('ЗАЯВЛЕНИЕ В БАНК');
    expect(bank.paragraphs.join(' ')).toContain('чарджбэк');
    expect(bank.paragraphs.join(' ')).toContain('161-ФЗ');
  });

  it('5. otkaz-ot-zvonkov-kollektorov: handles third-parties (st. 4) vs debtor refusal 4-month rule (st. 8)', () => {
    const thirdParties = buildDocumentAst('otkaz-ot-zvonkov-kollektorov', {
      mode: 'third_parties',
      creditorName: 'ООО МКК «Пример»',
    });
    expect(thirdParties.metaVariant).toBe('third_parties');
    expect(thirdParties.paragraphs.join(' ')).toContain('ст. 4');
    expect(thirdParties.warnings).toEqual([]);

    expect(checkFourMonthOverdueEligibility('2026-10-01', '2026-12-29')).toEqual({
      eligible: false,
      earliestEligibleDateIso: '2027-02-01',
    });
    expect(checkFourMonthOverdueEligibility('2026-08-01', '2026-12-29')).toEqual({
      eligible: true,
      earliestEligibleDateIso: '2026-12-01',
    });

    const earlyRefusal = buildDocumentAst('otkaz-ot-zvonkov-kollektorov', {
      mode: 'debtor_refusal_4m',
      overdueStartDate: '2026-10-15',
      referenceDate: '2026-12-29',
    });
    expect(earlyRefusal.metaVariant).toBe('debtor_4m_early');
    expect(earlyRefusal.warnings[0]).toContain('15.02.2027');

    const eligibleRefusal = buildDocumentAst('otkaz-ot-zvonkov-kollektorov', {
      mode: 'debtor_refusal_4m',
      overdueStartDate: '2026-07-01',
      referenceDate: '2026-12-29',
    });
    expect(eligibleRefusal.metaVariant).toBe('debtor_4m_eligible');
    expect(eligibleRefusal.warnings).toEqual([]);
    expect(eligibleRefusal.paragraphs.join(' ')).toContain('Приказом ФССП России от 18.01.2024 № 6');
  });

  it('generates readable plain text for all 5 registry items', () => {
    expect(DOCUMENT_REGISTRY_LIST).toHaveLength(5);
    for (const item of DOCUMENT_REGISTRY_LIST) {
      const ast = item.build(item.defaultValues);
      const plain = documentAstToPlainText(ast);
      expect(plain).toContain(ast.title);
      expect(plain).toContain('ПРОШУ:');
      expect(ast.filingChecklist.length).toBeGreaterThanOrEqual(4);
    }
  });
});

describe('DOCX & PDF export smoke tests', () => {
  it('builds a valid DOCX ZIP buffer (PK signature) and GOST A4 PDF definition with Page 2 checklist', async () => {
    const ast = buildDocumentAst('otmena-sudebnogo-prikaza', {
      courtName: 'Мировому судье участка № 1',
      debtorFullName: 'Тестов Тест Тестович',
      missedDeadline: true,
    });

    const docxBytes = await buildDocxBuffer(ast);
    expect(docxBytes.byteLength).toBeGreaterThan(2_000);
    // ZIP local file header signature "PK\x03\x04"
    expect(docxBytes[0]).toBe(0x50);
    expect(docxBytes[1]).toBe(0x4b);

    const pdfDef = buildPdfDocDefinition(ast);
    expect(pdfDef.pageSize).toBe('A4');
    expect(pdfDef.pageMargins).toEqual([85.04, 56.69, 42.52, 56.69]);
    expect(pdfDef.defaultStyle?.font).toBe('Roboto');
    const serialized = JSON.stringify(pdfDef.content);
    expect(serialized).toContain('ВОЗРАЖЕНИЯ');
    expect(serialized).toContain('ПАМЯТКА: КАК ПОДАТЬ ДОКУМЕНТ');
    expect(serialized).toContain('"pageBreak":"before"');
  });
});

describe('POST /api/tools/doc-events strict validation (152-FZ PII firewall)', () => {
  it('accepts valid whitelisted event payloads and rejects unknown slugs, invalid variants, and extra PII fields', async () => {
    expect(
      docBuilderEventSchema.safeParse({
        template_slug: 'otmena-sudebnogo-prikaza',
        event_type: 'docx_downloaded',
        meta_variant: 'with_deadline_restore',
      }).success,
    ).toBe(true);

    // Unknown slug rejected
    expect(
      docBuilderEventSchema.safeParse({
        template_slug: 'unknown-slug',
        event_type: 'docx_downloaded',
      }).success,
    ).toBe(false);

    // Extra PII fields rejected via .strict()
    expect(
      docBuilderEventSchema.safeParse({
        template_slug: 'otmena-sudebnogo-prikaza',
        event_type: 'form_started',
        debtorFullName: 'Иванов Иван',
      }).success,
    ).toBe(false);

    // Free-form text in meta_variant rejected
    expect(
      docBuilderEventSchema.safeParse({
        template_slug: 'otmena-sudebnogo-prikaza',
        event_type: 'form_started',
        meta_variant: 'Иванов Иван +79001234567',
      }).success,
    ).toBe(false);

    // HTTP route handler returns 400 on invalid slug and extra fields
    const badSlugReq = new Request('https://opora-dolg.ru/api/tools/doc-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
      body: JSON.stringify({ template_slug: 'invalid', event_type: 'form_started' }),
    });
    const badSlugRes = await postDocEvents(badSlugReq);
    expect(badSlugRes.status).toBe(400);

    const piiFieldReq = new Request('https://opora-dolg.ru/api/tools/doc-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.11' },
      body: JSON.stringify({
        template_slug: 'vozvrat-strahovki-mfo',
        event_type: 'pdf_downloaded',
        fio: 'Петров Пётр',
      }),
    });
    const piiFieldRes = await postDocEvents(piiFieldReq);
    expect(piiFieldRes.status).toBe(400);
  });
});
