'use client';

import { useState } from 'react';
import { calculateGuideValue, guideCalculations, type GuideCalculation } from '@/lib/finance/guide-calculations';

export function GuideCalculator({ kind }: { kind: GuideCalculation }) {
  const { fields, title, explanation } = guideCalculations[kind];
  const [form, setForm] = useState<number[]>(() => fields.map(({ initial }) => initial));
  const result = calculateGuideValue(kind, form);
  return (
    <section id="tool" aria-labelledby="guide-calculator-title" className="mt-6 max-w-3xl space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <h2 id="guide-calculator-title" className="text-2xl font-semibold">{title}</h2>
      <p className="text-sm text-slate-700">{explanation}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map(({ label, min, max, step }, index) => (
          <label key={label} className="min-w-0 text-sm font-semibold">
            {label}
            <input type="number" min={min} max={max} step={step} value={Number.isFinite(form[index]) ? form[index] : ''}
              className="mt-1 w-full min-w-0 rounded-xl border border-slate-400 bg-white p-2"
              onChange={(event) => {
                const nextValue = event.currentTarget.valueAsNumber;
                setForm((previous) => previous.map((value, field) => field === index ? nextValue : value));
              }} />
          </label>
        ))}
      </div>
      <p role="status" className="rounded-xl bg-teal-50 p-3 font-semibold text-teal-950">
        {result ?? 'Введите значения в допустимых пределах.'}
      </p>
    </section>
  );
}
