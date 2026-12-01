import { z } from 'zod';

export const moneyInputPattern = '[0-9][0-9 ]*([,.][0-9]{1,2})?';

export const rubInput = z.string().trim().regex(new RegExp(`^${moneyInputPattern}$`), 'Проверьте формат суммы в рублях.')
  .transform((value) => Number(value.replaceAll(' ', '').replace(',', '.')))
  .pipe(z.number().min(0).max(1_000_000_000_000, 'Введите сумму до 1 трлн ₽.'));
