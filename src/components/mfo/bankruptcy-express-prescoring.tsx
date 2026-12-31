'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, CheckCircle2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { calculatorPaths, pseoPath } from '@/lib/pseo/urls';

export interface BankruptcyExpressPrescoringProps {
  onRequireNoEbsMkkChange?: (requireNoEbsMkk: boolean) => void;
}

export function BankruptcyExpressPrescoring({
  onRequireNoEbsMkkChange,
}: BankruptcyExpressPrescoringProps) {
  const [bankruptcyFinished, setBankruptcyFinished] = useState(true);
  const [noSelfBan, setNoSelfBan] = useState(true);
  const [hasEbs, setHasEbs] = useState(true);

  function toggleHasEbs(checked: boolean) {
    setHasEbs(checked);
    onRequireNoEbsMkkChange?.(!checked);
  }

  const allClear = bankruptcyFinished && noSelfBan && hasEbs;

  return (
    <section
      aria-labelledby="bankruptcy-express-prescoring-title"
      data-bankruptcy-express-prescoring
      className="mt-3 rounded-2xl border border-teal-800/20 bg-gradient-to-br from-teal-50/75 via-white to-slate-50/80 p-3.5 shadow-xs sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck aria-hidden="true" className="size-4 shrink-0 text-teal-800" />
          <h3
            id="bankruptcy-express-prescoring-title"
            className="text-sm font-semibold text-slate-900 sm:text-base"
          >
            Экспресс-проверка в 3 клика перед подачей заявки (0 ПДн)
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
          <Link
            href={calculatorPaths.mfo_scoring}
            className="inline-flex min-h-9 items-center gap-1 text-teal-800 underline underline-offset-2 hover:text-teal-950"
          >
            Полный прескоринг (7 факторов)
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>
          <Link
            href={calculatorPaths.mfo_eligibility}
            className="inline-flex min-h-9 items-center gap-1 text-teal-800 underline underline-offset-2 hover:text-teal-950"
          >
            Калькулятор 545-ФЗ
          </Link>
        </div>
      </div>

      <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
        <label className="flex min-h-11 cursor-pointer items-start gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs leading-snug text-slate-800 transition hover:border-teal-600">
          <input
            type="checkbox"
            checked={bankruptcyFinished}
            onChange={(event) => setBankruptcyFinished(event.target.checked)}
            className="ym-disable-keys mt-0.5 size-4 shrink-0 accent-teal-800"
          />
          <span>
            Процедура банкротства завершена (есть определение суда или запись ЕФРСБ / МФЦ)
          </span>
        </label>

        <label className="flex min-h-11 cursor-pointer items-start gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs leading-snug text-slate-800 transition hover:border-teal-600">
          <input
            type="checkbox"
            checked={noSelfBan}
            onChange={(event) => setNoSelfBan(event.target.checked)}
            className="ym-disable-keys mt-0.5 size-4 shrink-0 accent-teal-800"
          />
          <span>Нет активного самозапрета на кредиты (31-ФЗ)</span>
        </label>

        <label className="flex min-h-11 cursor-pointer items-start gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs leading-snug text-slate-800 transition hover:border-teal-600">
          <input
            type="checkbox"
            checked={hasEbs}
            onChange={(event) => toggleHasEbs(event.target.checked)}
            className="ym-disable-keys mt-0.5 size-4 shrink-0 accent-teal-800"
          />
          <span>Подтверждена биометрия в ЕБС</span>
        </label>
      </div>

      <div className="mt-2.5 space-y-2">
        {allClear && (
          <p className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs leading-relaxed text-emerald-950">
            <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-emerald-700" />
            <span>
              Базовые стоп-факторы сняты: доступны действующие МКК и МФК из каталога ниже. Не забудьте указать факт завершённого банкротства в анкете (ст. 213.30 127-ФЗ).
            </span>
          </p>
        )}

        {!bankruptcyFinished && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2.5 text-xs leading-relaxed text-rose-950"
          >
            <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-rose-700" />
            <p>
              <strong>Процедура ещё не завершена:</strong> во время судебной реализации имущества брать новые займы без письменного согласия финансового управляющего запрещено (ФЗ № 127-ФЗ), а при внесудебном БФЛ через МФЦ действует 6-месячный мораторий. Дождитесь публикации о завершении в ЕФРСБ.
            </p>
          </div>
        )}

        {!noSelfBan && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2.5 text-xs leading-relaxed text-rose-950"
          >
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-rose-700" />
            <p>
              <strong>Действует самозапрет (31-ФЗ):</strong> при активном запрете МФО и банки обязаны автоматически отказать в выдаче. Перед подачей заявки снимите запрет через Госуслуги (снятие вступает в силу через 2 дня) —{' '}
              <Link
                href={pseoPath('scenario', 'kak-snyat-samozapret-na-zaymy')}
                className="font-semibold text-rose-900 underline underline-offset-2"
              >
                инструкция по снятию самозапрета
              </Link>{' '}
              и{' '}
              <Link
                href={pseoPath('calculator', 'proverka-samozapreta-i-ebs')}
                className="font-semibold text-rose-900 underline underline-offset-2"
              >
                проверка самозапрета и ЕБС
              </Link>
              .
            </p>
          </div>
        )}

        {!hasEbs && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2.5 text-xs leading-relaxed text-sky-950"
          >
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-sky-700" />
            <p>
              <strong>Без биометрии ЕБС:</strong> онлайн-займы в <strong>МФК</strong> требуют подтверждённую ЕБС уже сейчас (с 1 марта 2026 года). Ниже в витрине автоматически отфильтрованы действующие <strong>МКК</strong> (переход на обязательную ЕБС — с 1 марта 2027 года).
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
