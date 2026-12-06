import { describe, expect, it } from 'vitest';
import { assertUniqueCopy, findDuplicateCopy } from '../../../scripts/pseo-uniqueness';

const page = (slug: string, answer: string) => ({ slug, contentJson: { faq: [{ question: 'Что проверить?', answer }] } });

describe('pSEO uniqueness', () => {
  it('matches near copies across pages and normalizes punctuation, case, and ё', () => {
    const first = page('first', 'Проверьте, включён ли платёж за подписку в сумму возврата.');
    const second = page('second', 'ПРОВЕРЬТЕ включен ли платеж за подписку в сумму возврата заранее.');
    expect(findDuplicateCopy([second], [first])).toContainEqual(expect.stringContaining('second/faq.answer.1 ↔ first/faq.answer.1'));
    expect(() => assertUniqueCopy([first, second])).toThrow('Duplicate pSEO copy');
  });

  it('accepts distinct text and accepts equality at 35%', () => {
    const first = { slug: 'first', contentJson: { introLead: 'а б в г д е ж з и к' } };
    const second = { slug: 'second', contentJson: { introLead: 'а б в г д е ж з и х ц ч ш щ ъ ы ь э ю я ф' } };
    expect(findDuplicateCopy([first, second])).toEqual([]);
    expect(findDuplicateCopy([page('different', 'Вносите всю сумму строго по графику.')], [first])).toEqual([]);
  });
});
