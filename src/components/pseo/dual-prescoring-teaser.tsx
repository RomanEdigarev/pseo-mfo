'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Gauge, LockKeyhole } from 'lucide-react';
import { sendMetrikaGoal } from '@/lib/metrika';
import { calculatorPaths, pseoPath } from '@/lib/pseo/urls';

const AMOUNT_PRESETS = [10_000, 30_000, 50_000, 100_000] as const;
const TERM_PRESETS = [14, 30, 90, 180] as const;
const rubFmt = new Intl.NumberFormat('ru-RU');

function clampInt(value: number | undefined, min: number, max: number, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function DualPrescoringTeaser({
  routeSlug,
  defaultAmountRub,
  defaultTermDays,
  isCardOrRefinance = false,
  metrikaCounterId = null,
}: {
  routeSlug: string;
  defaultAmountRub?: number;
  defaultTermDays?: number;
  isCardOrRefinance?: boolean;
  metrikaCounterId?: number | null;
}) {
  const [amount, setAmount] = useState<number>(() =>
    clampInt(defaultAmountRub, 1_000, 100_000, 15_000),
  );
  const [term, setTerm] = useState<number>(() =>
    clampInt(defaultTermDays, 5, 180, 30),
  );

  const isBankruptcyCluster =
    routeSlug === 'posle-bankrotstva' || routeSlug === 'kreditnye-karty-posle-bankrotstva';

  const heading = isBankruptcyCluster
    ? 'Оценить шансы после банкротства без телефона и паспорта'
    : isCardOrRefinance
      ? 'Сравнить шансы: кредитная карта или МФО — без телефона'
      : 'Узнать шансы на одобрение без номера телефона (МФО vs карты)';

  const targetHref = `${calculatorPaths.mfo_scoring}?amount=${amount}&term=${term}`;
  const cardScoringHref = pseoPath('calculator', 'kalkulyator-kreditnoy-karty');

  return (
    <section
      aria-labelledby="dual-prescoring-teaser-title"
      data-dual-prescoring-teaser
      className="mt-5 max-w-4xl rounded-2xl border border-teal-800/20 bg-gradient-to-br from-teal-50/80 via-white to-emerald-50/60 p-4 shadow-xs sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-900">
            <LockKeyhole aria-hidden="true" className="size-3.5 shrink-0 text-teal-700" />
            Анонимный двойной прескоринг · 0 ПДн
          </p>
          <h2
            id="dual-prescoring-teaser-title"
            className="mt-1 text-lg font-semibold leading-snug text-slate-900 sm:text-xl"
          >
            {heading}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-700 sm:text-sm">
            Сразу две шкалы — <strong>Онлайн-МФО</strong> и <strong>Кредитные карты банков</strong>{' '}
            с проверкой ПДН, самозапрета, 545-ФЗ и ЕБС-2027 прямо в браузере, без SMS и запросов в БКИ.
          </p>
        </div>
        <Gauge aria-hidden="true" className="hidden size-8 shrink-0 text-teal-800/70 sm:block" />
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <p className="text-xs font-semibold text-slate-700">
            Сумма: <span className="text-teal-900">{rubFmt.format(amount)} ₽</span>
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Быстрый выбор суммы">
            {AMOUNT_PRESETS.map((preset) => {
              const active = amount === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setAmount(preset)}
                  className={`min-h-11 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition sm:min-h-9 ${
                    active
                      ? 'border-teal-800 bg-teal-800 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-teal-600 hover:text-teal-900'
                  }`}
                >
                  {rubFmt.format(preset)} ₽
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-700">
            Срок: <span className="text-teal-900">{term} дней</span>
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Быстрый выбор срока">
            {TERM_PRESETS.map((preset) => {
              const active = term === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTerm(preset)}
                  className={`min-h-11 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition sm:min-h-9 ${
                    active
                      ? 'border-teal-800 bg-teal-800 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-teal-600 hover:text-teal-900'
                  }`}
                >
                  {preset} дн.
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Link
          href={targetHref}
          onClick={() => sendMetrikaGoal(metrikaCounterId ?? null, 'prescoring_teaser_clicked')}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-teal-900"
        >
          Проверить шансы (1 минута, 0 ПДн)
          <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
        </Link>
        {(isCardOrRefinance || routeSlug === 'kreditnye-karty-posle-bankrotstva') && (
          <Link
            href={cardScoringHref}
            onClick={() => sendMetrikaGoal(metrikaCounterId ?? null, 'prescoring_teaser_clicked')}
            className="inline-flex min-h-11 items-center font-semibold text-teal-900 underline underline-offset-4 hover:text-teal-700 text-sm"
          >
            Прескоринг кредитной карты →
          </Link>
        )}
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-slate-600">
        Предварительная оценка факторов выполняется локально в браузере и не является решением
        кредитора или обещанием одобрения.
      </p>
    </section>
  );
}
