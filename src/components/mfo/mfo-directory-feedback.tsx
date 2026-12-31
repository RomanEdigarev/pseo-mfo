'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ShieldCheck, ThumbsDown, ThumbsUp } from 'lucide-react';
import { sendMetrikaGoal } from '@/lib/metrika';
import type { OfferFeedbackOutcome, OfferFeedbackSummary } from '@/lib/mfo/offer-feedback';

const STORAGE_KEY = 'opora_mfo_dir_feedback_v1';

const FEEDBACK_OPTIONS: readonly {
  outcome: OfferFeedbackOutcome;
  label: string;
  countKey: keyof Pick<
    OfferFeedbackSummary,
    'approvedCount' | 'rejectedCount' | 'approvedAfterBflCount' | 'upsellImposedCount'
  >;
  toneClass: string;
}[] = [
  {
    outcome: 'approved',
    label: 'Одобрили',
    countKey: 'approvedCount',
    toneClass: 'hover:border-emerald-600 hover:bg-emerald-50 hover:text-emerald-950',
  },
  {
    outcome: 'rejected',
    label: 'Отказали',
    countKey: 'rejectedCount',
    toneClass: 'hover:border-slate-500 hover:bg-slate-100 hover:text-slate-900',
  },
  {
    outcome: 'approved_after_bfl',
    label: 'Одобрили после БФЛ',
    countKey: 'approvedAfterBflCount',
    toneClass: 'hover:border-teal-600 hover:bg-teal-50 hover:text-teal-950',
  },
  {
    outcome: 'upsell_imposed',
    label: 'Навязали допуслуги',
    countKey: 'upsellImposedCount',
    toneClass: 'hover:border-amber-600 hover:bg-amber-50 hover:text-amber-950',
  },
];

function isOutcome(value: unknown): value is OfferFeedbackOutcome {
  return (
    value === 'approved' ||
    value === 'rejected' ||
    value === 'approved_after_bfl' ||
    value === 'upsell_imposed'
  );
}

function readStoredMap(): Record<string, OfferFeedbackOutcome> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, OfferFeedbackOutcome> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (isOutcome(v)) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function MfoDirectoryFeedback({
  slug,
  ogrn,
  displayName,
  summary,
  metrikaCounterId = null,
}: {
  slug: string;
  ogrn: string;
  displayName: string;
  summary?: OfferFeedbackSummary | null;
  metrikaCounterId?: number | null;
}) {
  const storageId = ogrn || slug;
  const [voted, setVoted] = useState<OfferFeedbackOutcome | null>(null);

  useEffect(() => {
    const existing = readStoredMap()[storageId];
    if (existing) setVoted(existing);
  }, [storageId]);

  function handleVote(outcome: OfferFeedbackOutcome) {
    if (voted) return;
    setVoted(outcome);
    try {
      const current = readStoredMap();
      current[storageId] = outcome;
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
    } catch {
      // Fallback to in-memory state
    }

    sendMetrikaGoal(metrikaCounterId ?? null, 'offer_feedback_submitted');

    try {
      void fetch('/api/tools/offer-feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          offer_slug: slug,
          page_slug: `mfo-${slug}`.slice(0, 120),
          outcome,
        }),
      });
    } catch {
      // Ignore network failures
    }
  }

  const showCounts = Boolean(summary?.showCounts);

  return (
    <section
      aria-labelledby="mfo-experience-heading"
      data-mfo-directory-feedback
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="mfo-experience-heading" className="text-xl font-semibold text-slate-900">
            Опыт заёмщиков по {displayName} (без ПДн)
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Анонимная статистика без ввода ФИО, телефона и email (152-ФЗ). Выберите исход вашего
            обращения в организацию (ОГРН {ogrn || '—'}).
          </p>
        </div>
      </div>

      {voted ? (
        <div
          role="status"
          className="mt-4 inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm font-medium text-teal-950"
        >
          <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-teal-700" />
          Спасибо, ваша анонимная отметка учтена (
          {FEEDBACK_OPTIONS.find((o) => o.outcome === voted)?.label ?? voted}).
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          {FEEDBACK_OPTIONS.map((option) => {
            const count = showCounts && summary ? summary[option.countKey] : null;
            const Icon =
              option.outcome === 'approved'
                ? ThumbsUp
                : option.outcome === 'rejected'
                  ? ThumbsDown
                  : option.outcome === 'approved_after_bfl'
                    ? ShieldCheck
                    : AlertCircle;

            return (
              <button
                key={option.outcome}
                type="button"
                onClick={() => handleVote(option.outcome)}
                className={`inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 transition ${option.toneClass}`}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0 text-slate-500" />
                <span>
                  {option.label}
                  {count !== null ? ` (${count})` : ''}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {showCounts && (
        <p className="mt-3 text-xs text-slate-500">
          Счётчики отображаются по реальным анонимным отметкам пользователей (не являются оценкой
          или гарантией одобрения).
        </p>
      )}
    </section>
  );
}
