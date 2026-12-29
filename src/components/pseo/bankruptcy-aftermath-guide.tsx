import Link from 'next/link';
import { ArrowRight, Scale } from 'lucide-react';
import { calculatorPaths, documentBuilderPath, pseoPath } from '@/lib/pseo/urls';

export type BankruptcyAftermathSlug =
  | 'posle-bankrotstva'
  | 'kreditnye-karty-posle-bankrotstva';

const LEGAL_POINTS = [
  {
    title: '1. Обязанность уведомлять кредитора 5 лет (п. 1 ст. 213.30 ФЗ № 127-ФЗ)',
    text: 'В течение пяти лет с даты завершения реализации имущества или прекращения производства по делу о банкротстве заёмщик обязан прямо указывать факт прохождения процедуры при заключении любого кредитного договора или договора займа.',
  },
  {
    title: '2. Последствия сокрытия факта банкротства',
    text: 'Указание недостоверных сведений в анкете является законным основанием для отказа, а при спорах о недобросовестности усложняет защиту прав заёмщика. Сведения о завершённом банкротстве всё равно открыто отражаются в отчётах БКИ и в реестре Федресурса (ЕФРСБ).',
  },
  {
    title: '3. Повторное банкротство недоступно 5 лет (п. 2 ст. 213.30 и ст. 223.2 127-ФЗ)',
    text: 'В течение пяти лет нельзя повторно подать собственное заявление на судебное банкротство, а также повторно пройти внесудебную процедуру через МФЦ. Новый просроченный долг в этот период списать через повторное банкротство не удастся.',
  },
  {
    title: '4. Чек-лист восстановления кредитной истории до заявки',
    text: 'Сначала проверьте кредитные отчёты в ключевых БКИ (НБКИ, ОКБ, Скоринг Бюро), чтобы списанные долги не числились активной просрочкой, затем сверьте лимиты 545-ФЗ и требования ЕБС-2027. Для аккуратного восстановления КИ сравните короткий посильный заём на небольшой срок с банковской картой с минимальным лимитом и своевременным закрытием без просрочек.',
  },
] as const;

export function BankruptcyAftermathGuide({
  routeSlug,
}: {
  routeSlug: BankruptcyAftermathSlug;
}) {
  const siblingLink =
    routeSlug === 'posle-bankrotstva'
      ? {
          href: pseoPath('mfo_intent', 'kreditnye-karty-posle-bankrotstva'),
          label: 'Кредитные карты после банкротства',
        }
      : {
          href: pseoPath('mfo_intent', 'posle-bankrotstva'),
          label: 'Займы в МФО после банкротства',
        };

  const links = [
    siblingLink,
    {
      href: calculatorPaths.mfo_checker,
      label: 'Проверить МФО по реестру ЦБ и ЕБС-2027',
    },
    {
      href: calculatorPaths.mfo_eligibility,
      label: 'Проверить лимиты займов по 545-ФЗ',
    },
    {
      href: documentBuilderPath,
      label: 'Конструктор заявлений (если списанный долг не закрыли или звонят коллекторы)',
    },
  ];

  return (
    <section
      aria-labelledby="bankruptcy-213-30-heading"
      data-bankruptcy-aftermath-guide
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6"
    >
      <div className="flex items-start gap-3">
        <Scale aria-hidden="true" className="mt-1 size-6 shrink-0 text-teal-800" />
        <h2
          id="bankruptcy-213-30-heading"
          className="text-xl font-semibold leading-snug text-slate-900 sm:text-2xl"
        >
          Ограничения после банкротства по ст. 213.30 ФЗ № 127-ФЗ: что важно знать до заявки
        </h2>
      </div>

      <ol className="mt-4 space-y-3">
        {LEGAL_POINTS.map((point) => (
          <li
            key={point.title}
            className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5"
          >
            <h3 className="text-sm font-semibold text-slate-900 sm:text-base">{point.title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-slate-700">{point.text}</p>
          </li>
        ))}
      </ol>

      <div className="mt-4 border-t border-slate-200 pt-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Полезные инструменты и разделы
        </p>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {links.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-teal-900 transition hover:border-teal-700 hover:bg-teal-50/50"
              >
                <span className="min-w-0">{item.label}</span>
                <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-teal-800" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
