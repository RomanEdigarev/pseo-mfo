import { describe, expect, it } from 'vitest';
import { evaluateRefreshQueue } from '../../../../scripts/seo/check-freshness';
import { blockedBrandExamples } from '@/lib/__tests__/fixtures/blocked-brand-examples';
import { validateNewsCitations } from '../citation-guard';
import { flattenNewsArticleText, runNewsQualityGates } from '../quality-gates';
import type { NewsArticleContent } from '../types';

const BASE_CONTENT: NewsArticleContent = {
  keyFacts: [
    'Банк России представил обновлённый порядок антифрод-обмена для банков и МФО по 161-ФЗ.',
    'Новые требования планируют ввести в действие с 1 октября 2027 года.',
    'Проверка заявок опирается на 6 идентификаторов базы ФинЦЕРТ.',
  ],
  sections: [
    {
      heading: 'Суть новых требований ЦБ РФ',
      paragraphs: [
        'Регулятор уточнил порядок информационного обмена о попытках выдачи займов без согласия заёмщика в рамках 161-ФЗ.',
      ],
    },
    {
      heading: 'Последствия для заёмщиков',
      paragraphs: [
        'МФО и банки будут быстрее выявлять мошеннические заявки и блокировать переводы на подозрительные реквизиты.',
      ],
    },
  ],
  borrowerActions: [
    'Проверьте наличие самозапрета на кредиты и займы через Госуслуги.',
    'Проверяйте статус кредитора в реестре Банка России до подачи заявки.',
  ],
  faq: [
    {
      question: 'Когда заработает новый порядок антифрод-обмена?',
      answer: 'Согласно проекту Банка России, начало действия запланировано на 1 октября 2027 года.',
    },
  ],
  sources: [
    {
      label: 'Банк России',
      url: 'https://www.cbr.ru/press/event/?id=1',
      publishedDate: '2026-12-28',
    },
  ],
};

describe('Citation Guard and News Quality Gates', () => {
  it('flags invented law numbers, percentages, and dates absent from primary source', () => {
    const res = validateNewsCitations({
      generatedText:
        'По новому 999-ФЗ с 15 мая 2029 года ставка снизится до 0,35% в день.',
      sourceText:
        'Банк России подготовил проект по 161-ФЗ, начало действия — 1 октября 2027 года.',
    });

    expect(res.valid).toBe(false);
    expect(res.violations.some((v) => v.includes('999-ФЗ'))).toBe(true);
    expect(res.violations.some((v) => v.includes('0.35%'))).toBe(true);
    expect(res.violations.some((v) => v.includes('2029-05-15'))).toBe(true);
  });

  it('allows facts present in primary source or LEGAL_EVIDENCE_REGISTRY', () => {
    const res = validateNewsCitations({
      generatedText:
        'По 161-ФЗ с 1 октября 2027 года усиливается проверка; предельная ставка 353-ФЗ остаётся 0,8% в день.',
      sourceText:
        'Банк России подготовил порядок по 161-ФЗ с 1 октября 2027 года.',
    });

    expect(res.valid).toBe(true);
    expect(res.violations).toEqual([]);
  });

  it('rejects employer brands, 38-FZ promises, and duplicate articles', () => {
    const blocked = blockedBrandExamples[0] ?? 'blocked';
    const fw = runNewsQualityGates({
      slug: 'novyj-poryadok-antifroda-cb-2027',
      category: 'bki',
      title: `Новый порядок антифрода ЦБ РФ для ${blocked} с 2027 года`,
      description:
        'Банк России подготовил новый порядок антифрод-обмена для банков и МФО по 161-ФЗ с 1 октября 2027 года. Разбор для заёмщиков.',
      h1: `Новый порядок антифрода ЦБ РФ для ${blocked} с 1 октября 2027 года`,
      lead: 'Банк России обновил правила антифрод-обмена банков и МФО по 161-ФЗ с 1 октября 2027 года.',
      contentJson: BASE_CONTENT,
      sourceUrl: 'https://www.cbr.ru/press/event/?id=1',
      referenceFactText: '161-ФЗ 1 октября 2027',
      commercialTitles: [],
    });
    expect(fw.firewallBlocked).toBe(true);
    expect(fw.passed).toBe(false);

    const promise = runNewsQualityGates({
      slug: 'novyj-poryadok-antifroda-cb-2027',
      category: 'bki',
      title: 'Новый порядок антифрода ЦБ РФ гарантированно защитит займы',
      description:
        'Банк России подготовил новый порядок антифрод-обмена для банков и МФО по 161-ФЗ с 1 октября 2027 года. Разбор последствий.',
      h1: 'Новый порядок антифрода ЦБ РФ для банков и МФО с 2027 года',
      lead: 'Гарантированное одобрение и 100% одобрение займов после внедрения антифрода ЦБ РФ.',
      contentJson: BASE_CONTENT,
      sourceUrl: 'https://www.cbr.ru/press/event/?id=1',
      referenceFactText: '161-ФЗ 1 октября 2027',
      commercialTitles: [],
    });
    expect(promise.passed).toBe(false);
    expect(promise.errors.some((e) => e.includes('FactGuard') || e.includes('MetadataQA'))).toBe(true);

    const dupBody = flattenNewsArticleText({
      title: 'ЦБ подготовил порядок антифрод-обмена банков и МФО 2027',
      description:
        'Банк России обсуждает обновлённый порядок антифрод-обмена между банками и МФО по 161-ФЗ с 1 октября 2027 года.',
      h1: 'Для банков и МФО ЦБ подготовил новый порядок антифрод-обмена',
      lead: 'Регулятор планирует запустить новый порядок обмена антифрод-сведениями с 1 октября 2027 года.',
      contentJson: BASE_CONTENT,
    });
    const dupCheck = runNewsQualityGates({
      slug: 'novyj-poryadok-antifroda-cb-2027-v2',
      category: 'bki',
      title: 'ЦБ обновил порядок антифрод-обмена для банков и МФО на 2027',
      description:
        'Банк России уточнил обновлённый порядок антифрод-обмена между банками и МФО по 161-ФЗ с 1 октября 2027 года для заёмщиков.',
      h1: 'Для банков и МФО ЦБ подготовил новый порядок антифрод-обмена',
      lead: 'Регулятор планирует запустить новый порядок обмена антифрод-сведениями с 1 октября 2027 года.',
      contentJson: BASE_CONTENT,
      sourceUrl: 'https://www.cbr.ru/press/event/?id=2',
      referenceFactText: '161-ФЗ 1 октября 2027',
      existingNews: [
        {
          slug: 'novyj-poryadok-antifroda-cb-2027',
          title: 'Другой уникальный заголовок о 161-ФЗ в 2027 году',
          description: 'Другое уникальное описание публикации о 161-ФЗ и антифрод-обмене Банка России в 2027 году.',
          bodyText: dupBody,
        },
      ],
      commercialTitles: [],
    });
    expect(dupCheck.passed).toBe(false);
    expect(dupCheck.errors.some((e) => e.includes('Duplicate copy'))).toBe(true);
  });

  it('triggers LAW_UPDATE_NEWS only for official_feed/zakony news and skips routine cbr_diff/reestr-cb digests', () => {
    const res = evaluateRefreshQueue({
      offers: [],
      evidenceFacts: [],
      lawUpdateNews: [
        {
          slug: 'reforma-545-fz-2026',
          h1: 'Новые разъяснения ЦБ по 545-ФЗ',
          stream: 'official_feed',
          category: 'zakony',
          publishedAt: '2026-12-28T09:00:00Z',
          evidenceFactIds: ['law_545fz_cap_100'],
        },
        {
          slug: 'cb-isklyuchil-mfo-iz-reestra-2026-w53',
          h1: 'Банк России исключил 21 МФО из госреестра',
          stream: 'cbr_diff',
          category: 'reestr-cb',
          publishedAt: '2026-12-31T18:47:00Z',
          evidenceFactIds: ['law_353fz_max_daily_rate', 'law_353fz_addon_cooling_days'],
        },
      ],
    });
    expect(res.items).toHaveLength(1);
    expect(res.items[0]?.trigger).toBe('LAW_UPDATE_NEWS');
    expect(res.items[0]?.target).toBe('evidence:law_545fz_cap_100');
    expect(res.requiresHumanApproval).toBe(true);
  });
});
