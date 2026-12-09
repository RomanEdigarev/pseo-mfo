'use client';

import { useState } from 'react';

const EMBED_HTML_SNIPPET = `<aside style="border:1px solid #cbd5e1;border-radius:12px;padding:16px;font-family:system-ui,sans-serif;max-width:520px;line-height:1.5">
  <strong>Реформа МФО и займов 2026–2027 (чек-лист ЦБ РФ)</strong>
  <ul style="margin:8px 0;padding-left:18px">
    <li>01.03.2026 — ЕБС обязательна для онлайн-займов МФК (41-ФЗ)</li>
    <li>01.04.2026 — лимит переплаты снижен до 100% (545-ФЗ)</li>
    <li>01.10.2026 — не более 2 займов с ПСК &gt;200% (545-ФЗ)</li>
    <li>01.03.2027 — ЕБС обязательна для онлайн-займов МКК (41-ФЗ)</li>
    <li>01.04.2027 — не более 1 займа с ПСК &gt;100% + пауза 3 дня (новый на 4-й день)</li>
  </ul>
  <a href="https://opora-dolg.ru/issledovaniya/reforma-mfo-2026-2027">Источник: Опора (данные и CSV/JSON)</a>
</aside>`;

export function EmbedReformWidget() {
  const [copied, setCopied] = useState(false);

  return (
    <section aria-labelledby="embed-title" className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <h2 id="embed-title" className="text-xl font-semibold text-slate-900">
        Встроить чек-лист реформы ЦБ 2027 на сайт или в статью
      </h2>
      <p className="mt-2 text-sm text-slate-700">
        Чистый HTML-сниппет без трекинговых скриптов и сторонних зависимостей.
      </p>
      <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">
        <code>{EMBED_HTML_SNIPPET}</code>
      </pre>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(EMBED_HTML_SNIPPET);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2500);
          } catch {
            setCopied(false);
          }
        }}
        className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-teal-800 bg-white px-4 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-50"
      >
        {copied ? 'HTML-код скопирован' : 'Скопировать HTML-код'}
      </button>
    </section>
  );
}
