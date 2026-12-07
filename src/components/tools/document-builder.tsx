'use client';

import { useState } from 'react';
import { documentDraft, documentTemplates } from '@/lib/pseo/document-templates';

const fieldClass = 'mt-1 block w-full min-w-0 rounded-xl border border-slate-400 bg-white p-2';

export function DocumentBuilder() {
  const [templateId, setTemplateId] = useState(documentTemplates[0].id);
  const [variantIndex, setVariantIndex] = useState(0);
  const template = documentTemplates.find(({ id }) => id === templateId) ?? documentTemplates[0];
  const variant = template.variants[variantIndex];
  const draft = documentDraft(template, variantIndex);

  function downloadDraft() {
    const url = URL.createObjectURL(new Blob([draft], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `opora-${template.id}.txt`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  return (
    <section id="tool" aria-labelledby="document-builder-title" className="mt-6 max-w-3xl rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <div className="space-y-4 print:hidden">
        <h2 id="document-builder-title" className="text-2xl font-semibold">Черновик заявления</h2>
        <p>Выберите ситуацию и сохраните черновик. Заполните поля в квадратных скобках после скачивания или печати.</p>
        <label className="block text-sm font-semibold">
          Тема заявления
          <select className={fieldClass} value={templateId} onChange={(event) => {
            setTemplateId(event.target.value);
            setVariantIndex(0);
          }}>
            {documentTemplates.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
          </select>
        </label>
        {template.variants.length > 0 && (
          <label className="block text-sm font-semibold">
            {template.variantLabel}
            <select className={fieldClass} value={variantIndex} onChange={(event) => setVariantIndex(Number(event.target.value))}>
              {template.variants.map(({ label }, index) => <option value={index} key={label}>{label}</option>)}
            </select>
          </label>
        )}
        <p className="text-sm text-slate-700">{template.guidance} {variant?.guidance}{' '}
          <a href={template.source} target="_blank" rel="noreferrer" className="font-medium text-teal-800 underline">Официальные разъяснения</a>
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={downloadDraft} className="min-h-11 rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white">Скачать .txt</button>
          <button type="button" onClick={() => window.print()} className="min-h-11 rounded-xl border border-teal-800 px-4 text-sm font-semibold text-teal-900">Печать или PDF</button>
        </div>
      </div>
      <pre data-document-print className="mt-4 whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-4 font-sans text-sm leading-relaxed">{draft}</pre>
    </section>
  );
}
