'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Info, LockKeyhole, ShieldCheck } from 'lucide-react';
import {
  FEDERAL_REGION_CODE,
  FSSP_PM_DATASET_2027,
  type DebtorGroup,
} from '@/lib/calculators/fssp-pm-data';
import {
  calculateFsspWithholding,
  type DebtWithholdingType,
} from '@/lib/calculators/fssp-withholding';
import { calculatorPaths, documentBuilderPath, pseoPath } from '@/lib/pseo/urls';

const rub = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  maximumFractionDigits: 0,
});

const INCOME_PRESETS = [25_000, 40_000, 60_000, 100_000] as const;

const PROTECTED_PAYMENTS_101 = [
  'Детские пособия, единое пособие на детей и беременных женщин, выплаты на содержание несовершеннолетних',
  'Средства материнского (семейного) капитала',
  'Алименты, получаемые должником на содержание детей или нетрудоспособных членов семьи',
  'Пенсии по случаю потери кормильца (за счёт федерального бюджета и бюджетов субъектов РФ)',
  'Компенсации вреда, причинённого здоровью, и выплаты пострадавшим при исполнении служебных обязанностей',
  'Ежемесячные денежные выплаты отдельным категориям граждан (инвалидам, ветеранам), компенсации проезда и лекарств',
  'Командировочные, компенсации износа инструмента и выплаты в связи с рождением ребёнка, регистрацией брака или смертью родных',
  'Единовременная материальная помощь из бюджета при ЧС, стихийных бедствиях и терактах',
  'Социальное пособие на погребение и государственная социальная помощь (социальный контракт)',
] as const;

function parseNumericInput(raw: string, max: number): number {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return 0;
  const parsed = Number.parseInt(digits, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(parsed, max);
}

export function FsspPmCalculator() {
  const [netIncomeRub, setNetIncomeRub] = useState<number>(40_000);
  const [debtType, setDebtType] = useState<DebtWithholdingType>('standard');
  const [group, setGroup] = useState<DebtorGroup>('working');
  const [regionCode, setRegionCode] = useState<string>(FEDERAL_REGION_CODE);
  const [regionQuery, setRegionQuery] = useState<string>('');
  const [useCustomPm, setUseCustomPm] = useState<boolean>(false);
  const [customPmRub, setCustomPmRub] = useState<number>(FSSP_PM_DATASET_2027.federal.working);
  const [dependentsCount, setDependentsCount] = useState<number>(0);

  const filteredRegions = useMemo(() => {
    const query = regionQuery.trim().toLowerCase();
    if (!query) return FSSP_PM_DATASET_2027.regions;
    return FSSP_PM_DATASET_2027.regions.filter(
      (r) => r.name.toLowerCase().includes(query) || r.code.toLowerCase().includes(query),
    );
  }, [regionQuery]);

  const result = useMemo(
    () =>
      calculateFsspWithholding({
        netIncomeRub,
        debtType,
        group,
        regionCode,
        customPmRub: useCustomPm ? customPmRub : undefined,
        dependentsCount,
      }),
    [netIncomeRub, debtType, group, regionCode, useCustomPm, customPmRub, dependentsCount],
  );

  const keptPct = result.netIncomeRub > 0
    ? Math.round((result.leftWithPm / result.netIncomeRub) * 100)
    : 100;
  const withheldPct = Math.max(0, 100 - keptPct);

  const pmExplanation = (() => {
    if (result.appliedSource === 'regional') {
      return `Применён региональный ПМ (${result.regionName}, ${group === 'pensioner' ? 'пенсионер' : 'трудоспособный'}) — ${rub.format(result.effectivePmRub)}, так как он выше федерального ПМ трудоспособного населения (${rub.format(result.federalWorkingRub)}).`;
    }
    if (result.appliedSource === 'custom') {
      return `Применён введённый вами ПМ — ${rub.format(result.effectivePmRub)}, так как он выше федерального ПМ трудоспособного населения (${rub.format(result.federalWorkingRub)}).`;
    }
    if (result.regionalGroupPmRub !== null && result.regionalGroupPmRub <= result.federalWorkingRub) {
      return `Применён федеральный ПМ трудоспособного населения — ${rub.format(result.federalWorkingRub)}, потому что по ч. 1.1 ст. 99 ФЗ № 229-ФЗ он выше выбранного регионального значения (${rub.format(result.regionalGroupPmRub)}).`;
    }
    return `Применён базовый федеральный ПМ трудоспособного населения на 2027 год — ${rub.format(result.federalWorkingRub)} (ч. 1.1 ст. 99 ФЗ № 229-ФЗ).`;
  })();

  const scenarioSummary = (() => {
    switch (result.scenarioCode) {
      case 'privileged_no_pm':
        return {
          tone: 'amber' as const,
          title: 'Сохранение прожиточного минимума не применяется',
          body: 'По ч. 3.1 ст. 99 ФЗ № 229-ФЗ правило о неприкосновенном ПМ не действует на взыскание алиментов, возмещение вреда здоровью, вреда в связи со смертью кормильца и ущерба от преступления. Удержание может достигать 70% дохода.',
        };
      case 'income_below_pm':
        return {
          tone: 'teal' as const,
          title: 'При подаче заявления удержание снижается до 0 ₽',
          body: `Ваш доход (${rub.format(result.netIncomeRub)}) не превышает защищаемый прожиточный минимум (${rub.format(result.effectivePmRub)}). После подачи заявления приставу или в банк с этого счёта ничего удерживать не должны.`,
        };
      case 'pm_reduces_withholding':
        return {
          tone: 'teal' as const,
          title: `Заявление на сохранение ПМ сохранит ${rub.format(result.monthlySavingRub)} в месяц`,
          body: `Без заявления спишут 50% (${rub.format(result.withheldWithoutPm)}), и на руках останется меньше ПМ. С заявлением спишут только разницу сверх ${rub.format(result.effectivePmRub)} — ${rub.format(result.withheldWithPm)}.`,
        };
      case 'income_high_pm_no_effect':
        return {
          tone: 'slate' as const,
          title: 'После удержания 50% на руках уже остаётся больше ПМ',
          body: `Даже при стандартном удержании 50% у вас остаётся ${rub.format(result.leftWithoutPm)}, что выше защищаемого минимума (${rub.format(result.effectivePmRub)}). Само по себе заявление на один ПМ сумму списания не уменьшит — но при наличии иждивенцев можно защитить большую сумму через суд.`,
        };
    }
  })();

  return (
    <section
      aria-label="Калькулятор удержаний ФССП и прожиточного минимума 2027"
      className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
    >
      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-8">
        {/* Левая колонка: форма параметров */}
        <div className="min-w-0 space-y-5">
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label htmlFor="fssp-net-income" className="text-sm font-semibold text-slate-900">
                Доход «на руки» в месяц (после НДФЛ)
              </label>
              <span className="text-base font-semibold text-teal-900">
                {rub.format(netIncomeRub)}
              </span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <input
                id="fssp-net-income"
                type="text"
                inputMode="numeric"
                value={netIncomeRub === 0 ? '' : String(netIncomeRub)}
                placeholder="0"
                onChange={(e) => setNetIncomeRub(parseNumericInput(e.target.value, 100_000_000))}
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-medium text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
              <span className="shrink-0 text-sm font-medium text-slate-600">₽/мес</span>
            </div>
            <input
              aria-label="Ползунок дохода на руки"
              type="range"
              min={0}
              max={200_000}
              step={500}
              value={Math.min(netIncomeRub, 200_000)}
              onChange={(e) => setNetIncomeRub(Number(e.target.value))}
              className="mt-3 h-2 w-full cursor-pointer accent-teal-800"
            />
            <div className="mt-2 flex flex-wrap gap-2">
              {INCOME_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setNetIncomeRub(preset)}
                  className={`min-h-11 rounded-full border px-3 text-sm font-medium transition ${
                    netIncomeRub === preset
                      ? 'border-teal-800 bg-teal-800 text-white'
                      : 'border-slate-300 bg-slate-50 text-slate-800 hover:border-teal-700'
                  }`}
                >
                  {rub.format(preset)}
                </button>
              ))}
            </div>
          </div>

          <fieldset>
            <legend className="text-sm font-semibold text-slate-900">Тип взыскания (ст. 99 ФЗ № 229-ФЗ)</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                aria-pressed={debtType === 'standard'}
                onClick={() => setDebtType('standard')}
                className={`min-h-11 rounded-xl border px-3 py-2 text-left text-sm font-medium transition ${
                  debtType === 'standard'
                    ? 'border-teal-800 bg-teal-50 text-teal-950'
                    : 'border-slate-300 bg-white text-slate-800 hover:border-slate-400'
                }`}
              >
                <span className="block font-semibold">Кредиты / МФО / ЖКХ</span>
                <span className="block text-xs text-slate-600">До 50%, действует ПМ</span>
              </button>
              <button
                type="button"
                aria-pressed={debtType === 'privileged_70'}
                onClick={() => setDebtType('privileged_70')}
                className={`min-h-11 rounded-xl border px-3 py-2 text-left text-sm font-medium transition ${
                  debtType === 'privileged_70'
                    ? 'border-amber-700 bg-amber-50 text-amber-950'
                    : 'border-slate-300 bg-white text-slate-800 hover:border-slate-400'
                }`}
              >
                <span className="block font-semibold">Алименты / вред здоровью</span>
                <span className="block text-xs text-slate-600">До 70%, ПМ не сохраняется</span>
              </button>
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-sm font-semibold text-slate-900">Категория должника</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={group === 'working'}
                onClick={() => setGroup('working')}
                className={`min-h-11 rounded-xl border px-3 py-2 text-sm font-semibold transition ${
                  group === 'working'
                    ? 'border-teal-800 bg-teal-50 text-teal-950'
                    : 'border-slate-300 bg-white text-slate-800 hover:border-slate-400'
                }`}
              >
                Работающий
              </button>
              <button
                type="button"
                aria-pressed={group === 'pensioner'}
                onClick={() => setGroup('pensioner')}
                className={`min-h-11 rounded-xl border px-3 py-2 text-sm font-semibold transition ${
                  group === 'pensioner'
                    ? 'border-teal-800 bg-teal-50 text-teal-950'
                    : 'border-slate-300 bg-white text-slate-800 hover:border-slate-400'
                }`}
              >
                Пенсионер
              </button>
            </div>
          </fieldset>

          <div className="space-y-2">
            <label htmlFor="fssp-region-search" className="block text-sm font-semibold text-slate-900">
              Регион проживания (ПМ на 2027 год)
            </label>
            <input
              id="fssp-region-search"
              type="text"
              value={regionQuery}
              onChange={(e) => setRegionQuery(e.target.value)}
              placeholder="Быстрый фильтр региона (например, Москва, ХМАО, Якутия)..."
              className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
            <select
              aria-label="Выбор субъекта РФ"
              value={regionCode}
              onChange={(e) => setRegionCode(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            >
              <option value={FEDERAL_REGION_CODE}>
                Федеральный ПМ (вся РФ) — {rub.format(FSSP_PM_DATASET_2027.federal.working)}
              </option>
              {filteredRegions.map((region) => {
                const groupVal = group === 'pensioner' ? region.pensioner : region.working;
                return (
                  <option key={region.code} value={region.code}>
                    {region.name} — {rub.format(groupVal)}
                  </option>
                );
              })}
            </select>

            <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-800">
              <input
                type="checkbox"
                checked={useCustomPm}
                onChange={(e) => setUseCustomPm(e.target.checked)}
                className="size-4 rounded border-slate-400 accent-teal-800"
              />
              Ввести ПМ своего региона вручную (если субъекта нет в списке)
            </label>

            {useCustomPm && (
              <div className="flex items-center gap-2">
                <input
                  aria-label="Региональный ПМ вручную в рублях"
                  type="text"
                  inputMode="numeric"
                  value={customPmRub === 0 ? '' : String(customPmRub)}
                  placeholder={String(FSSP_PM_DATASET_2027.federal.working)}
                  onChange={(e) => setCustomPmRub(parseNumericInput(e.target.value, 1_000_000))}
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-medium text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                />
                <span className="shrink-0 text-sm text-slate-600">₽</span>
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900">
                Иждивенцы (дети / нетрудоспособные)
              </span>
              <span className="text-sm font-semibold text-teal-900">{dependentsCount}</span>
            </div>
            <div className="mt-2 grid grid-cols-6 gap-1.5">
              {[0, 1, 2, 3, 4, 5].map((count) => (
                <button
                  key={count}
                  type="button"
                  aria-pressed={dependentsCount === count}
                  onClick={() => setDependentsCount(count)}
                  className={`min-h-11 rounded-xl border text-sm font-semibold transition ${
                    dependentsCount === count
                      ? 'border-teal-800 bg-teal-800 text-white'
                      : 'border-slate-300 bg-white text-slate-800 hover:border-teal-700'
                  }`}
                >
                  {count}
                </button>
              ))}
            </div>
          </div>

          <p className="flex items-start gap-2 text-xs text-slate-600">
            <LockKeyhole aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-teal-800" />
            Расчёт выполняется локально в вашем браузере. ФИО, номер ИП и телефон не запрашиваются.
          </p>
        </div>

        {/* Правая колонка: результаты расчёта */}
        <div className="min-w-0 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs font-medium text-slate-600">Спишут без заявления</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{rub.format(result.withheldWithoutPm)}</p>
              <p className="mt-1 text-xs text-slate-600">
                На руках: {rub.format(result.leftWithoutPm)} ({Math.round(result.baseRate * 100)}%)
              </p>
            </div>

            <div className="rounded-xl border border-teal-800/25 bg-teal-50/70 p-3.5">
              <p className="text-xs font-medium text-teal-900">Спишут с заявлением на ПМ</p>
              <p className="mt-1 text-xl font-bold text-teal-950">{rub.format(result.withheldWithPm)}</p>
              <p className="mt-1 text-xs text-teal-900">
                На руках: {rub.format(result.leftWithPm)}
              </p>
            </div>

            <div className="rounded-xl border border-emerald-700/25 bg-emerald-50/80 p-3.5">
              <p className="text-xs font-medium text-emerald-900">Сохраните себе</p>
              <p className="mt-1 text-xl font-bold text-emerald-950">
                {rub.format(result.monthlySavingRub)}
                <span className="text-xs font-medium">/мес</span>
              </p>
              <p className="mt-1 text-xs text-emerald-900">
                За год: {rub.format(result.yearlySavingRub)}
              </p>
            </div>
          </div>

          {/* Двухцветная полоса пропорции дохода */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-700">
              <span>Остаётся на руках: {rub.format(result.leftWithPm)} ({keptPct}%)</span>
              <span>Удержание ФССП: {rub.format(result.withheldWithPm)} ({withheldPct}%)</span>
            </div>
            <div
              role="img"
              aria-label={`Остаётся на руках ${keptPct}%, удержание ФССП ${withheldPct}%`}
              className="mt-2 flex h-3.5 w-full overflow-hidden rounded-full bg-slate-200"
            >
              <div
                className="bg-teal-700 transition-all duration-200"
                style={{ width: `${keptPct}%` }}
              />
              <div
                className="bg-rose-600 transition-all duration-200"
                style={{ width: `${withheldPct}%` }}
              />
            </div>
          </div>

          {/* Вердикт и объяснение ПМ */}
          <div
            className={`rounded-xl border p-4 ${
              scenarioSummary.tone === 'amber'
                ? 'border-amber-300 bg-amber-50 text-amber-950'
                : scenarioSummary.tone === 'teal'
                  ? 'border-teal-800/20 bg-teal-50/60 text-teal-950'
                  : 'border-slate-200 bg-slate-50 text-slate-900'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {scenarioSummary.tone === 'amber' ? (
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-amber-700" />
              ) : scenarioSummary.tone === 'teal' ? (
                <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-700" />
              ) : (
                <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-slate-700" />
              )}
              <div className="min-w-0 space-y-1.5 text-sm">
                <p className="font-semibold">{scenarioSummary.title}</p>
                <p className="leading-relaxed opacity-90">{scenarioSummary.body}</p>
                {result.pmApplicable && (
                  <p className="border-t border-current/10 pt-2 text-xs leading-relaxed opacity-85">
                    {pmExplanation}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Блок «Если есть иждивенцы» */}
          {result.courtDependents && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 text-sm text-indigo-950">
              <p className="font-semibold">
                Если есть иждивенцы ({result.courtDependents.dependentsCount} чел.) — защита через суд
              </p>
              <p className="mt-1.5 leading-relaxed">
                Ориентир защищаемого дохода с учётом детского ПМ ({rub.format(result.courtDependents.dependentPmRub)}):{' '}
                <strong>
                  от {rub.format(result.courtDependents.minProtectedRub)} до {rub.format(result.courtDependents.maxProtectedRub)}
                </strong>{' '}
                (от 0,5 ПМ при участии обоих родителей до 1,0 ПМ на каждого иждивенца).
              </p>
              <p className="mt-1.5 leading-relaxed">
                Удержание через суд может снизиться до{' '}
                <strong>
                  {rub.format(result.courtDependents.minWithheldViaCourt)}–{rub.format(result.courtDependents.maxWithheldViaCourt)}
                </strong>{' '}
                (на руках останется{' '}
                <strong>
                  {rub.format(result.courtDependents.minLeftViaCourt)}–{rub.format(result.courtDependents.maxLeftViaCourt)}
                </strong>
                ).
              </p>
              <p className="mt-2 border-t border-indigo-200 pt-2 text-xs leading-relaxed text-indigo-900">
                Важно: пристав самостоятельно сохраняет только один ПМ на самого должника. Увеличение неприкосновенной суммы на детей и других иждивенцев назначается <strong>только по решению суда</strong> (ч. 5.2 ст. 69 ФЗ № 229-ФЗ).
              </p>
            </div>
          )}

          {/* Чек-лист неприкосновенных выплат (ст. 101 ФЗ-229) */}
          <details className="rounded-xl border border-slate-200 bg-white px-4">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 py-2.5 text-sm font-semibold text-teal-900">
              <ShieldCheck aria-hidden="true" className="size-4 shrink-0" />
              Выплаты, с которых приставы не вправе списывать (ст. 101 ФЗ № 229-ФЗ)
            </summary>
            <ul className="list-disc space-y-1.5 pb-4 pl-5 text-xs leading-relaxed text-slate-700">
              {PROTECTED_PAYMENTS_101.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </details>
        </div>
      </div>

      {/* Мягкий блок дальнейших действий */}
      <div className="mt-6 border-t border-slate-200 pt-5">
        <h2 className="text-base font-semibold text-slate-900">Что сделать дальше</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link
            href={documentBuilderPath}
            className="inline-flex min-h-11 items-center rounded-xl bg-teal-900 px-4 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Сформировать заявление в ФССП / ЦБ
          </Link>
          <Link
            href={calculatorPaths.bfl}
            className="inline-flex min-h-11 items-center rounded-xl border border-teal-800/30 bg-teal-50 px-4 text-sm font-semibold text-teal-950 hover:bg-teal-100"
          >
            Проверить основания для банкротства
          </Link>
          <Link
            href={calculatorPaths.mfo_eligibility}
            className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:border-teal-700"
          >
            Проверить лимиты 545-ФЗ и ЕБС
          </Link>
          <Link
            href={pseoPath('mfo_intent', 's-dolgami-fssp')}
            className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:border-teal-700"
          >
            Условия займов при долгах ФССП
          </Link>
          <Link
            href={pseoPath('mfo_intent', 'refinansirovanie-mikrozaymov-s-prosrochkami')}
            className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:border-teal-700"
          >
            Варианты рефинансирования с просрочками
          </Link>
        </div>
      </div>
    </section>
  );
}
