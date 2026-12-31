'use client';

import { useId, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

/**
 * Компактный свёрнутый SEO-абзац под H1 на витринах /zaimy и /zaimy/[slug].
 * Весь текст всегда рендерится в сыром SSR HTML (CSS line-clamp-2), без условного скрытия из DOM.
 */
export function CollapsibleIntro({
  text,
  lang,
  className = '',
}: {
  text: string;
  lang?: string;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const contentId = useId();
  const trimmed = text.trim();
  if (!trimmed) return null;

  return (
    <div data-collapsible-intro className={`mt-2 max-w-3xl ${className}`.trim()}>
      <p
        id={contentId}
        lang={lang}
        className={`text-xs leading-relaxed text-slate-600 sm:text-sm ${
          expanded ? '' : 'line-clamp-2'
        }`}
      >
        {trimmed}
      </p>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={contentId}
        onClick={() => setExpanded((prev) => !prev)}
        className="mt-1 inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-teal-800 hover:text-teal-950 hover:underline underline-offset-2"
      >
        {expanded ? (
          <>
            Свернуть
            <ChevronUp aria-hidden="true" className="size-3.5 shrink-0" />
          </>
        ) : (
          <>
            Подробнее
            <ChevronDown aria-hidden="true" className="size-3.5 shrink-0" />
          </>
        )}
      </button>
    </div>
  );
}
