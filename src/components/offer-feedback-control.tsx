'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, ThumbsDown, ThumbsUp } from 'lucide-react';
import { sendMetrikaGoal } from '@/lib/metrika';
import type { OfferFeedbackOutcome, OfferFeedbackSummary } from '@/lib/mfo/offer-feedback';

const STORAGE_KEY = 'opora_offer_feedback_v1';

function readStoredFeedback(): Record<string, OfferFeedbackOutcome> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, OfferFeedbackOutcome> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (value === 'approved' || value === 'rejected') {
        out[key] = value;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveStoredFeedback(slug: string, outcome: OfferFeedbackOutcome): void {
  try {
    const current = readStoredFeedback();
    current[slug] = outcome;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Local deduplication falls back to in-memory state when storage is restricted.
  }
}

export function OfferFeedbackControl({
  offerSlug,
  pageSlug,
  summary,
  metrikaCounterId,
  compact = false,
}: {
  offerSlug: string;
  pageSlug: string;
  summary?: OfferFeedbackSummary | null;
  metrikaCounterId?: number | null;
  compact?: boolean;
}) {
  const [votedOutcome, setVotedOutcome] = useState<OfferFeedbackOutcome | null>(null);

  useEffect(() => {
    const existing = readStoredFeedback()[offerSlug];
    if (existing) setVotedOutcome(existing);
  }, [offerSlug]);

  function handleVote(outcome: OfferFeedbackOutcome) {
    if (votedOutcome) return;
    setVotedOutcome(outcome);
    saveStoredFeedback(offerSlug, outcome);
    sendMetrikaGoal(metrikaCounterId ?? null, 'offer_feedback_submitted');

    try {
      void fetch('/api/tools/offer-feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          offer_slug: offerSlug,
          page_slug: pageSlug,
          outcome,
        }),
      });
    } catch {
      // Network errors must never interrupt UI interaction.
    }
  }

  const showCounts = Boolean(summary?.showCounts);
  const approvedLabel = showCounts && summary ? `Одобрили (${summary.approvedCount})` : 'Одобрили';
  const rejectedLabel = showCounts && summary ? `Отказали (${summary.rejectedCount})` : 'Отказали';

  return (
    <div
      data-offer-feedback
      className={
        compact
          ? 'mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-200/70 px-2 pt-1.5 text-[11px] text-slate-600'
          : 'flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-t border-slate-200/80 px-4 py-2 text-xs text-slate-600'
      }
    >
      {votedOutcome ? (
        <span className="inline-flex min-h-9 items-center gap-1.5 font-medium text-teal-900">
          <CheckCircle2 aria-hidden="true" className="size-3.5 shrink-0 text-teal-700" />
          Спасибо, результат учтён ({votedOutcome === 'approved' ? 'Одобрили' : 'Отказали'})
        </span>
      ) : (
        <>
          <span className="font-medium text-slate-700">Подавали сюда?</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-label="Отметить: одобрили"
              onClick={() => handleVote('approved')}
              className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-emerald-600 hover:bg-emerald-50 hover:text-emerald-950 sm:min-h-8"
            >
              <ThumbsUp aria-hidden="true" className="size-3.5 shrink-0 text-emerald-700" />
              {approvedLabel}
            </button>
            <button
              type="button"
              aria-label="Отметить: отказали"
              onClick={() => handleVote('rejected')}
              className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-100 hover:text-slate-900 sm:min-h-8"
            >
              <ThumbsDown aria-hidden="true" className="size-3.5 shrink-0 text-slate-500" />
              {rejectedLabel}
            </button>
          </div>
          {showCounts && (
            <span className="text-[11px] text-slate-500">по отметкам пользователей</span>
          )}
        </>
      )}
    </div>
  );
}
