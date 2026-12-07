import { loanDisbursementDelayHours } from './mfo-cap';

const rub = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat('ru-RU', { style: 'percent', maximumFractionDigits: 2 });

type Field = { label: string; initial: number; min: number; max: number; step: number };
type Calculation = {
  title: string;
  explanation: string;
  fields: readonly Field[];
  output: (first: number, second: number, third: number) => string;
};

export const guideCalculations = {
  refinancing: {
    title: 'Платёж по новому графику',
    explanation: 'Оценка равных ежемесячных платежей при фиксированной ставке. Сопоставьте общую сумму с оставшимися платежами по старому договору и отдельно прибавьте комиссии и страховку.',
    fields: [
      { label: 'Остаток долга, ₽', initial: 70_000, min: 1, max: 10_000_000, step: 1 },
      { label: 'Ставка нового кредита, % годовых', initial: 24, min: 0, max: 365, step: 0.01 },
      { label: 'Новый срок, месяцев', initial: 12, min: 1, max: 360, step: 1 },
    ],
    output: (debt, apr, months) => {
      const rate = apr / 1200;
      const payment = rate === 0 ? debt / months : debt * rate / -Math.expm1(-months * Math.log1p(rate));
      return `Платёж — ${rub.format(payment)} в месяц, всего — ${rub.format(payment * months)}.`;
    },
  },
  debtBurden: {
    title: 'Доля ежемесячных платежей в доходе',
    explanation: 'Бытовая оценка для бюджета. Кредитор рассчитывает официальный ПДН по своим подтверждённым данным и правилам Банка России.',
    fields: [
      { label: 'Доход в месяц, ₽', initial: 70_000, min: 1, max: 10_000_000, step: 1 },
      { label: 'Платежи по текущим долгам в месяц, ₽', initial: 19_000, min: 0, max: 10_000_000, step: 1 },
      { label: 'Платёж по новому договору в месяц, ₽', initial: 10_000, min: 0, max: 10_000_000, step: 1 },
    ],
    output: (income, payments, added) => `Сейчас — ${percent.format(payments / income)} дохода, с новым платежом — ${percent.format((payments + added) / income)}.`,
  },
  cooling: {
    title: 'Пауза перед выдачей средств',
    explanation: 'Расчёт по сумме для договора, на который распространяется общий период охлаждения. Проверьте у кредитора, применимо ли к договору исключение.',
    fields: [
      { label: 'Сумма кредита или займа, ₽', initial: 200_000, min: 1, max: 100_000_000, step: 1 },
    ],
    output: (amount) => {
      const hours = loanDisbursementDelayHours(amount);
      return hours ? `Минимальная пауза — ${hours} ч.` : 'Для этой суммы обязательной паузы по общему правилу нет.';
    },
  },
  holidays: {
    title: 'Снижение среднемесячного дохода',
    explanation: 'Проверьте применимость основания по снижению дохода. Для этого основания доход должен снизиться более чем на 30%. Учитывайте также тип договора, лимит его суммы и другие ограничения.',
    fields: [
      { label: 'Средний доход за 12 месяцев до месяца обращения, ₽', initial: 60_000, min: 1, max: 10_000_000, step: 1 },
      { label: 'Средний доход за 2 месяца до месяца обращения, ₽', initial: 40_000, min: 0, max: 10_000_000, step: 1 },
    ],
    output: (past, recent) => {
      const change = (past - recent) / past;
      return change < 0 ? `Доход вырос на ${percent.format(-change)}.` : `Доход снизился на ${percent.format(change)}.`;
    },
  },
  annualCost: {
    title: 'Расходы по займу с одним платежом',
    explanation: 'Включите в сумму возврата все известные платежи. Годовой эквивалент ниже — простая пропорция для сравнения, без расчёта официальной ПСК по графику.',
    fields: [
      { label: 'На руки, ₽', initial: 10_000, min: 1, max: 5_000_000, step: 0.01 },
      { label: 'Общая сумма возврата с расходами, ₽', initial: 12_400, min: 1, max: 20_000_000, step: 0.01 },
      { label: 'Срок, дней', initial: 30, min: 1, max: 365, step: 1 },
    ],
    output: (principal, repayment, days) => repayment < principal ? 'Сверьте сумму возврата с суммой получения.'
      : `Переплата — ${rub.format(repayment - principal)}, простой годовой эквивалент — ${percent.format((repayment / principal - 1) * 365 / days)}.`,
  },
  extension: {
    title: 'Сколько стоит продление',
    explanation: 'Возьмите суммы из предложения кредитора. Включите комиссию за продление и оставшиеся проценты в будущую выплату. Если часть денег надо внести сразу, прибавьте её к итоговой сумме после продления.',
    fields: [
      { label: 'Закрыть договор сейчас, ₽', initial: 12_400, min: 1, max: 20_000_000, step: 0.01 },
      { label: 'Закрыть договор после продления, ₽, с учётом всех платежей', initial: 14_800, min: 1, max: 20_000_000, step: 0.01 },
    ],
    output: (now, later) => `Разница после продления — ${rub.format(later - now)}.`,
  },
} satisfies Record<string, Calculation>;

export type GuideCalculation = keyof typeof guideCalculations;

export function calculateGuideValue(kind: GuideCalculation, values: number[]) {
  const { fields, output }: Calculation = guideCalculations[kind];
  if (values.length !== fields.length || fields.some(({ min, max, step }, index) => {
    const value = values[index];
    return value === undefined || !Number.isFinite(value) || value < min || value > max || (step === 1 && !Number.isInteger(value));
  })) return null;
  const [first = 0, second = 0, third = 0] = values;
  return output(first, second, third);
}
