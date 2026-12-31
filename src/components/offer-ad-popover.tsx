'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Check, Copy, Info, X } from 'lucide-react';

export function OfferAdPopover({
  legalEntity,
  inn,
  erid,
  defaultOpen = false,
}: {
  legalEntity: string;
  inn: string;
  erid: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();

  useEffect(() => {
    if (!open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }

    function onPointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  async function handleCopyErid() {
    try {
      await navigator.clipboard.writeText(erid);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be restricted in non-HTTPS contexts.
    }
  }

  return (
    <div
      ref={containerRef}
      className="relative shrink-0"
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={popoverId}
        data-offer-ad-popover-trigger
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex min-h-8 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
      >
        <span>Реклама</span>
        <Info aria-hidden="true" className="size-3 shrink-0" />
      </button>

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label="Рекламные реквизиты"
          data-offer-ad-popover
          className="absolute top-full right-0 z-30 mt-1.5 w-72 max-w-[calc(100vw-2.5rem)] rounded-xl border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700 shadow-lg"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="font-semibold text-slate-900">Рекламодатель</p>
            <button
              type="button"
              aria-label="Закрыть реквизиты рекламы"
              onClick={() => setOpen(false)}
              className="grid size-6 shrink-0 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X aria-hidden="true" className="size-3.5" />
            </button>
          </div>
          <p className="mt-1 text-slate-800">{legalEntity}</p>
          <p className="mt-1 font-mono text-[11px] text-slate-600">ИНН {inn}</p>
          <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5">
            <span className="truncate font-mono text-[11px] text-slate-700">erid: {erid}</span>
            <button
              type="button"
              onClick={() => void handleCopyErid()}
              className="inline-flex min-h-7 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-teal-800 hover:border-teal-700"
            >
              {copied ? (
                <>
                  <Check aria-hidden="true" className="size-3 text-emerald-700" />
                  Скопировано
                </>
              ) : (
                <>
                  <Copy aria-hidden="true" className="size-3" />
                  Скопировать erid
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
