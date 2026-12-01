'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { BFL_CONSTANTS } from '@/lib/finance/bfl-rules';
import type { PublicOffer } from '@/lib/offer-publication';
import {
  budgetStep, courtStep, debtStep, evaluateQuiz, mfcStep, type Answer, type QuizAnswers,
} from '@/lib/bfl/quiz';
import { moneyInputPattern } from '@/lib/form-values';
import { sendMetrikaGoal } from '@/lib/metrika';
import { BankruptcyResult, type CompletedQuiz } from './bankruptcy-result';

const steps = ['Ваши долги', 'Доход и бюджет', 'Банкротство через МФЦ', 'Обращение в суд', 'Имущество и риски'] as const;
const initial = {
  totalDebtRub: '', mfcDebtRub: '', monthlyIncomeRub: '', regionLivingWageRub: '', dependentsCount: '0',
  mfcGround: '', qualifyingGroup: '', recentProcedure: '',
  cannotPayOnTime: '', hasSignsOfInsolvency: '', hasInsufficientAssets: '', cannotPayOtherCreditors: '',
  hasSoleResidence: false, hasMortgage: false, hasAutoOrSecondProperty: false,
  hasRecentAssetTransfers3y: false, hasNonDischargeableDebts: false,
};

const mfcGrounds = [
  { value: 'closed', label: 'Пристав вернул исполнительный документ', detail: 'Производство окончено по п. 4 ч. 1 ст. 46 закона № 229-ФЗ. После возврата документа нет новых незавершённых денежных производств.' },
  { value: 'year', label: 'С даты выдачи исполнительного документа прошёл год', detail: 'Документ предъявляли к исполнению, требования исполнены частично или не исполнены. Нет имущества для взыскания, кроме доходов, исключённых законом для выбранной категории.' },
  { value: 'seven', label: 'С даты выдачи исполнительного документа прошло семь лет', detail: 'Документ предъявляли к исполнению, требования исполнены частично или не исполнены.' },
  { value: 'none', label: 'Моя ситуация не подходит ни под один вариант' },
  { value: 'unknown', label: 'Не знаю' },
];

const qualifyingGroups = [
  { value: 'pension', label: 'Пенсия — мой основной доход' },
  { value: 'svo', label: 'Я участвую или участвовал в СВО' },
  { value: 'benefit', label: 'Я получаю ежемесячное пособие в связи с рождением и воспитанием ребёнка' },
];

const previousProcedures = [
  { value: 'none', label: 'Нет' },
  {
    value: 'both',
    label: 'Да, завершилось внесудебное банкротство или реализация имущества в суде',
    detail: 'Сюда же относится прекращение судебного дела на стадии реализации имущества.',
  },
  {
    value: 'mfc_only',
    label: 'Да, в другой ситуации',
    detail: 'Например, процедуру в МФЦ прекратили досрочно или судебное дело закончилось после мирового соглашения либо реструктуризации.',
  },
  { value: 'unknown', label: 'Не знаю' },
];

const choices: Array<{ value: Answer; label: string }> = [
  { value: 'yes', label: 'Да' }, { value: 'no', label: 'Нет' }, { value: 'unknown', label: 'Не знаю' },
];

const propertyQuestions = [
  ['hasSoleResidence', 'У меня есть единственное жильё'],
  ['hasMortgage', 'Моё жильё в ипотеке'],
  ['hasAutoOrSecondProperty', 'У меня есть автомобиль, второе жильё или гараж'],
  ['hasRecentAssetTransfers3y', 'За последние три года я продавал или дарил имущество'],
  ['hasNonDischargeableDebts', 'Есть долги по алиментам, возмещению вреда жизни или здоровью либо субсидиарной ответственности'],
] as const;

function NumberField({ id, label, hint, value, onChange, optional, integer }: {
  id: string; label: string; hint?: string; value: string; onChange: (value: string) => void; optional?: boolean; integer?: boolean;
}) {
  return (
    <div>
      <label htmlFor={id} className="font-semibold text-slate-900">{label}</label>
      {hint && <p id={`${id}-hint`} className="mt-1 text-sm leading-relaxed text-slate-600">{hint}</p>}
      <div className="relative mt-2">
        <input
          id={id} aria-describedby={hint ? `${id}-hint` : undefined}
          type="text" inputMode={integer ? 'numeric' : 'decimal'} required={!optional}
          pattern={integer ? '[0-9]{1,3}' : moneyInputPattern} maxLength={integer ? 3 : 24}
          value={value} onChange={(event) => onChange(event.target.value)}
          className={`ym-disable-keys min-h-12 w-full rounded-xl border border-slate-400 bg-white pl-3 text-base tabular-nums ${integer ? 'pr-3' : 'pr-10'}`}
        />
        {!integer && <span aria-hidden="true" className="pointer-events-none absolute right-4 top-3 text-slate-500">₽</span>}
      </div>
    </div>
  );
}

function ChoiceGroup({ name, label, detail, value, options, onChange, compact }: {
  name: string; label: string; detail?: string; value: string;
  options: Array<{ value: string; label: string; detail?: string }>; onChange: (value: string) => void; compact?: boolean;
}) {
  return (
    <fieldset className="min-w-0" aria-describedby={detail ? `${name}-detail` : undefined}>
      <legend className="font-semibold text-slate-900">{label}</legend>
      {detail && <p id={`${name}-detail`} className="mt-1 text-sm leading-relaxed text-slate-600">{detail}</p>}
      <div className={`mt-2 flex gap-2 ${compact ? 'flex-wrap' : 'flex-col'}`}>
        {options.map((option) => (
          <label key={option.value} className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl border border-slate-300 px-3 py-2.5 text-sm has-[:checked]:border-teal-800 has-[:checked]:bg-teal-50">
            <input
              type="radio" name={name} value={option.value} checked={value === option.value} required
              onChange={() => onChange(option.value)} className="mt-0.5 size-4 shrink-0 accent-teal-800"
            />
            <span>
              <span className="font-medium">{option.label}</span>
              {option.detail && <span className="mt-1 block leading-relaxed text-slate-600">{option.detail}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const primaryButton = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-teal-800 px-4 py-2.5 text-center font-semibold text-white hover:bg-teal-900 disabled:opacity-60';
const secondaryButton = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-center font-semibold text-slate-700 hover:bg-slate-50';

export function BankruptcyQuiz({ partners, metrikaCounterId, pageSlug = 'bankrotstvo' }: {
  partners: PublicOffer[] | null; metrikaCounterId: number | null; pageSlug?: string;
}) {
  const [draft, setDraft] = useState(initial);
  const [step, setStep] = useState(0);
  const [complete, setComplete] = useState<CompletedQuiz | null>(null);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusHeading = useRef(false);
  const completed = useRef(false);
  const goalSent = useRef(false);

  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (focusHeading.current) {
      heading.current?.focus();
      focusHeading.current = false;
    }
  }, [step, complete]);

  function update<Key extends keyof typeof initial>(field: Key, value: (typeof initial)[Key]) {
    setDraft((current) => ({ ...current, [field]: value }));
    setError('');
  }

  function openStep(next: number) {
    focusHeading.current = true;
    setError('');
    setComplete(null);
    setStep(next);
  }

  const debt = debtStep.safeParse(draft);
  const askAboutOtherCreditors = debt.success && debt.data.totalDebtRub >= BFL_CONSTANTS.COURT_OBLIGATION_THRESHOLD_RUB;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || completed.current) return;
    const budget = budgetStep.safeParse(draft);
    const mfc = mfcStep.safeParse(draft);
    const court = courtStep.safeParse({
      ...draft,
      hasSignsOfInsolvency: draft.cannotPayOnTime === 'no' ? 'no' : draft.hasSignsOfInsolvency,
      hasInsufficientAssets: draft.cannotPayOnTime === 'no' ? 'no' : draft.hasInsufficientAssets,
      cannotPayOtherCreditors: askAboutOtherCreditors ? draft.cannotPayOtherCreditors : 'no',
    });

    if (step === 0 && !debt.success) {
      setError('Проверьте суммы. Можно ввести до 1 трлн ₽ с точностью до копеек.');
      return;
    }
    if (step === 1 && !budget.success) {
      setError('Укажите прожиточный минимум больше нуля и проверьте остальные значения.');
      return;
    }
    if (step < steps.length - 1) {
      openStep(step + 1);
      return;
    }
    if (!debt.success || !budget.success || !mfc.success || !court.success) {
      openStep([debt.success, budget.success, mfc.success, court.success].indexOf(false));
      setError('Проверьте ответы на этом шаге.');
      return;
    }

    const answers: QuizAnswers = {
      ...draft, ...debt.data, ...budget.data, ...mfc.data, ...court.data, mfcDebtRub: debt.data.mfcDebtRub,
    };
    focusHeading.current = true;
    const result = evaluateQuiz(answers);
    completed.current = true;
    setComplete({ result, totalDebtRub: answers.totalDebtRub });
    if (!goalSent.current) {
      goalSent.current = sendMetrikaGoal(metrikaCounterId, 'calc_bfl_complete');
    }
  }

  function reopen(next: number) {
    completed.current = false;
    openStep(next);
  }

  if (complete) {
    return (
      <div className="ym-hide-content min-w-0 space-y-5">
        <BankruptcyResult assessment={complete} partners={partners} heading={heading} pageSlug={pageSlug} metrikaCounterId={metrikaCounterId} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className={secondaryButton} onClick={() => reopen(steps.length - 1)}>
            <ArrowLeft aria-hidden="true" className="size-4 shrink-0" /> Изменить ответы
          </button>
          <button type="button" className={secondaryButton} onClick={() => {
            goalSent.current = false;
            setDraft(initial);
            reopen(0);
          }}>
            Начать заново
          </button>
        </div>
      </div>
    );
  }

  function numberField(field: 'totalDebtRub' | 'mfcDebtRub' | 'monthlyIncomeRub' | 'regionLivingWageRub' | 'dependentsCount',
    label: string, options?: { hint?: string; optional?: boolean; integer?: boolean }) {
    return <NumberField id={field} label={label} value={draft[field]} onChange={(value) => update(field, value)} {...options} />;
  }

  function answerField(field: 'cannotPayOnTime' | 'hasSignsOfInsolvency' |
    'hasInsufficientAssets' | 'cannotPayOtherCreditors', label: string, detail?: string) {
    return <ChoiceGroup name={field} label={label} detail={detail} value={draft[field]} options={choices} onChange={(value) => update(field, value)} compact />;
  }

  let content: ReactNode;
  switch (step) {
    case 0:
      content = <>
        {numberField('totalDebtRub', 'Сумма долгов для обращения в суд', {
          hint: 'Учтите основной долг, договорные проценты и задолженность по обязательным платежам, например налогам. Исключите штрафы, пени и проценты за просрочку.',
        })}
        {numberField('mfcDebtRub', 'Сумма долгов для МФЦ, если отличается', {
          optional: true,
          hint: 'В сумму для МФЦ входят в том числе обязательства, срок которых ещё не наступил, алименты и поручительства. Если сумма та же, оставьте поле пустым.',
        })}
      </>;
      break;
    case 1:
      content = <>
        {numberField('monthlyIncomeRub', 'Доход за месяц после налогов', { hint: 'Если дохода нет, введите 0.' })}
        {numberField('regionLivingWageRub', 'Прожиточный минимум в вашем регионе', {
          hint: 'Возьмите действующий месячный минимум для вашей категории. Он нужен для приблизительной оценки бюджета.',
        })}
        {numberField('dependentsCount', 'Количество иждивенцев', { integer: true })}
      </>;
      break;
    case 2:
      content = <>
        <ChoiceGroup name="mfcGround" label="Какое условие вам подходит?" detail="Если подходят несколько, выберите любое. Для годового основания также нужна одна из указанных категорий."
          value={draft.mfcGround} options={mfcGrounds} onChange={(value) => update('mfcGround', value)} />
        {draft.mfcGround === 'year' &&
          <ChoiceGroup name="qualifyingGroup" label="Какая категория к вам относится?"
            value={draft.qualifyingGroup} options={qualifyingGroups} onChange={(value) => update('qualifyingGroup', value)} />}
        <ChoiceGroup name="recentProcedure" label="За последние пять лет завершилось или прекратилось ваше банкротство?"
          value={draft.recentProcedure} options={previousProcedures} onChange={(value) => update('recentProcedure', value)} />
      </>;
      break;
    case 3:
      content = <>
        {answerField('cannotPayOnTime', 'Вам уже ясно, что вы не сможете выполнить обязательства в срок?')}
        {draft.cannotPayOnTime !== 'no' && <>
          {answerField('hasSignsOfInsolvency', 'Есть признаки неплатёжеспособности?',
            'Например, вы перестали платить по обязательствам с наступившим сроком, и ожидаемых поступлений недостаточно, чтобы вскоре погасить просрочку.')}
          {answerField('hasInsufficientAssets', 'Стоимость вашего имущества меньше суммы обязательств?')}
        </>}
        {askAboutOtherCreditors && answerField('cannotPayOtherCreditors', 'Если рассчитаться с одними кредиторами, станет ли невозможно полностью исполнить обязательства перед остальными?')}
      </>;
      break;
    default:
      content = (
        <fieldset className="min-w-0">
          <legend className="text-sm text-slate-600">Отметьте всё, что относится к вашей ситуации.</legend>
          <div className="mt-2 grid gap-2">
            {propertyQuestions.map(([field, label]) => (
              <label key={field} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-slate-300 px-3 py-2.5 text-sm has-[:checked]:border-teal-800 has-[:checked]:bg-teal-50">
                <input type="checkbox" checked={draft[field]} onChange={(event) => update(field, event.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-teal-800" />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      );
  }

  return (
    <section aria-labelledby="quiz-heading" className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-7">
      <p className="text-sm font-semibold text-teal-800">Шаг {step + 1} из {steps.length}</p>
      <div className="mt-2 grid grid-cols-5 gap-1.5" aria-hidden="true">
        {steps.map((label, index) => <span key={label} className={`h-1 rounded-full ${index <= step ? 'bg-teal-700' : 'bg-slate-200'}`} />)}
      </div>
      <h2 ref={heading} tabIndex={-1} id="quiz-heading" className="mt-5 scroll-mt-6 text-2xl font-semibold tracking-tight">
        {steps[step]}
      </h2>
      <noscript><p className="mt-2 text-sm text-slate-600">Включите JavaScript, чтобы запустить калькулятор в браузере.</p></noscript>
      <form autoComplete="off" onSubmit={submit} className="ym-hide-content ym-disable-submit mt-4">
        <fieldset disabled={!ready} className="min-w-0 space-y-5">
          {content}
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-900">{error}</p>}
          <div className="flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-4">
            {step > 0 && <button type="button" onClick={() => openStep(step - 1)} className={secondaryButton}>
              <ArrowLeft aria-hidden="true" className="size-4 shrink-0" /> Назад
            </button>}
            <button type="submit" className={`ml-auto ${primaryButton}`}>
              {step === steps.length - 1 ? 'Посмотреть результат' : 'Далее'}
              <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
