'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Loader2,
  LockKeyhole,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { ContextualOfferStrip } from '@/components/monetization/contextual-offer-strip';
import type { OfferCardOffer } from '@/components/offer-card';
import type { DocBuilderEventType } from '@/lib/documents/events';
import { buildDocumentAst, DOCUMENT_REGISTRY } from '@/lib/documents/registry';
import { calculatePmCourtProtection } from '@/lib/documents/templates/sohranenie-pm-cherez-sud';
import { calculateDaysSinceContract } from '@/lib/documents/templates/vozvrat-strahovki-mfo';
import { documentAstToPlainText, formatRubAmount, type DocumentAst } from '@/lib/documents/types';
import { sendMetrikaGoal } from '@/lib/metrika';
import type { ContextualOfferCopy } from '@/lib/monetization/contextual-offers';
import type { DocumentBuilderSlug } from '@/lib/pseo/urls';

const inputClass =
  'mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20';

const labelClass = 'block text-xs font-semibold text-slate-700';

type FormState = Record<string, string | number | boolean>;

function postAnonymousEvent(
  slug: DocumentBuilderSlug,
  eventType: DocBuilderEventType,
  metaVariant: string | null,
) {
  try {
    void fetch('/api/tools/doc-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        template_slug: slug,
        event_type: eventType,
        meta_variant: metaVariant,
      }),
    });
  } catch {
    // Analytics must never interrupt document generation
  }
}

function DocumentPreviewSheet({ ast }: { ast: DocumentAst }) {
  return (
    <div
      data-document-preview
      className="rounded-xl border border-slate-200 bg-white p-5 font-serif text-[13px] leading-relaxed text-slate-900 shadow-xs sm:p-7"
    >
      {/* Right-aligned header block */}
      <div className="ml-auto max-w-[65%] space-y-0.5 text-left text-xs leading-snug text-slate-800">
        {ast.headerRightLines.map((line, i) => (
          <p key={`${line}-${i}`} className="break-words">
            {line}
          </p>
        ))}
      </div>

      {/* Centered title */}
      <div className="mt-6 text-center">
        <p className="text-sm font-bold tracking-wide text-slate-950">{ast.title}</p>
        {ast.subtitle && (
          <p className="mt-1 text-xs leading-snug text-slate-800">{ast.subtitle}</p>
        )}
      </div>

      {/* Body paragraphs */}
      <div className="mt-5 space-y-3 text-justify">
        {ast.paragraphs.map((p, i) => (
          <p key={i} className="indent-6 break-words">
            {p}
          </p>
        ))}
      </div>

      {/* Numbered requests */}
      {ast.numberedItems.length > 0 && (
        <div className="mt-4">
          <p className="text-center text-xs font-bold tracking-wide">ПРОШУ:</p>
          <ol className="mt-2 space-y-1.5 text-justify">
            {ast.numberedItems.map((item, i) => (
              <li key={i} className="indent-6 break-words">
                {i + 1}. {item}
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Attachments */}
      {ast.attachments.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-bold">Приложения:</p>
          <ol className="mt-1 space-y-1 pl-4 text-xs">
            {ast.attachments.map((att, i) => (
              <li key={i} className="break-words">
                {i + 1}. {att}
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Date and signature */}
      <div className="mt-7 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 text-xs">
        <span>{ast.footerDateLine}</span>
        <span className="text-right">{ast.signatureLine}</span>
      </div>
    </div>
  );
}

export function LegalDocumentBuilder({
  slug,
  metrikaCounterId,
  todayIso,
  contextualOffers = [],
  contextualCopy,
}: {
  slug: DocumentBuilderSlug;
  metrikaCounterId: number | null;
  todayIso: string;
  contextualOffers?: readonly OfferCardOffer[];
  contextualCopy?: ContextualOfferCopy;
}) {
  const meta = DOCUMENT_REGISTRY[slug];

  const [values, setValues] = useState<FormState>(() => ({
    ...(meta.defaultValues as FormState),
    signingDate: todayIso,
    ...(slug === 'vozvrat-strahovki-mfo' || slug === 'otkaz-ot-zvonkov-kollektorov'
      ? { referenceDate: todayIso }
      : {}),
  }));
  const [mobileTab, setMobileTab] = useState<'form' | 'preview'>('form');
  const [busyAction, setBusyAction] = useState<'docx' | 'pdf' | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [completedExport, setCompletedExport] = useState<boolean>(false);
  const [feedbackSent, setFeedbackSent] = useState<'yes' | 'other' | null>(null);

  const startedRef = useRef<boolean>(false);

  const ast = useMemo(() => buildDocumentAst(slug, values), [slug, values]);

  const markFormStarted = useCallback(
    (variant: string | null) => {
      if (startedRef.current) return;
      startedRef.current = true;
      postAnonymousEvent(slug, 'form_started', variant);
      sendMetrikaGoal(metrikaCounterId, 'doc_form_started');
    },
    [slug, metrikaCounterId],
  );

  const updateField = useCallback(
    (key: string, nextValue: string | number | boolean) => {
      setValues((prev) => {
        const updated = { ...prev, [key]: nextValue };
        markFormStarted(ast.metaVariant);
        return updated;
      });
    },
    [ast.metaVariant, markFormStarted],
  );

  const str = (key: string) => String(values[key] ?? '');
  const num = (key: string) => Number(values[key] ?? 0);
  const bool = (key: string) => Boolean(values[key]);

  const handleDownloadDocx = async () => {
    setBusyAction('docx');
    setExportError(null);
    try {
      const { downloadDocumentAsDocx } = await import('@/lib/documents/export-docx');
      const suffix = ast.metaVariant ? `-${ast.metaVariant}` : '';
      await downloadDocumentAsDocx(ast, `${meta.fileNamePrefix}${suffix}.docx`);
      setCompletedExport(true);
      postAnonymousEvent(slug, 'docx_downloaded', ast.metaVariant);
      sendMetrikaGoal(metrikaCounterId, 'doc_docx_downloaded');
    } catch {
      setExportError('Не удалось сформировать .docx файл. Попробуйте «Скопировать текст» или PDF.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadPdf = async () => {
    setBusyAction('pdf');
    setExportError(null);
    try {
      const { downloadDocumentAsPdf } = await import('@/lib/documents/export-pdf');
      const suffix = ast.metaVariant ? `-${ast.metaVariant}` : '';
      await downloadDocumentAsPdf(ast, `${meta.fileNamePrefix}${suffix}.pdf`);
      setCompletedExport(true);
      postAnonymousEvent(slug, 'pdf_downloaded', ast.metaVariant);
      sendMetrikaGoal(metrikaCounterId, 'doc_pdf_downloaded');
    } catch {
      setExportError('Не удалось сформировать .pdf файл. Попробуйте Word (.docx) или копирование текста.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyText = async () => {
    setExportError(null);
    try {
      await navigator.clipboard.writeText(documentAstToPlainText(ast));
      setCopied(true);
      setCompletedExport(true);
      postAnonymousEvent(slug, 'text_copied', ast.metaVariant);
      sendMetrikaGoal(metrikaCounterId, 'doc_text_copied');
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setExportError('Браузер ограничил доступ к буферу обмена. Скачайте файл в Word или PDF.');
    }
  };

  const handleFeedback = (choice: 'yes' | 'other') => {
    setFeedbackSent(choice);
    postAnonymousEvent(
      slug,
      choice === 'yes' ? 'feedback_yes' : 'feedback_other',
      ast.metaVariant,
    );
  };

  const handleNextStepClick = () => {
    postAnonymousEvent(slug, 'next_step_clicked', ast.metaVariant);
  };

  // Live helper summaries for specific templates
  const pmCalc =
    slug === 'sohranenie-pm-cherez-sud'
      ? calculatePmCourtProtection({
          monthlyIncomeRub: num('monthlyIncomeRub'),
          regionalPmRub: num('regionalPmRub'),
          dependentsCount: Math.max(1, Math.min(5, Math.round(num('dependentsCount') || 1))),
          dependentPmRub: num('dependentPmRub'),
          dependentShare: str('dependentShare') === 'half' ? 'half' : 'full',
        })
      : null;

  const insuranceDays =
    slug === 'vozvrat-strahovki-mfo'
      ? calculateDaysSinceContract(str('loanContractDate'), str('signingDate') || todayIso)
      : null;

  return (
    <div id="tool" className="mt-6 space-y-5">
      {/* Privacy & Free banner */}
      <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-sm text-emerald-950">
        <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-emerald-800" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong>Все документы бесплатны.</strong> Ваши ФИО и реквизиты не отправляются на сервер —
          файл Word (.docx) и PDF собираются прямо в вашем браузере.
        </p>
      </div>

      {/* Mobile Form / Preview Tabs */}
      <div className="grid grid-cols-2 gap-2 lg:hidden" role="tablist" aria-label="Режим отображения">
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'form'}
          onClick={() => setMobileTab('form')}
          className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold transition ${
            mobileTab === 'form'
              ? 'border-teal-800 bg-teal-800 text-white'
              : 'border-slate-300 bg-white text-slate-700'
          }`}
        >
          <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
          Форма
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'preview'}
          onClick={() => setMobileTab('preview')}
          className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold transition ${
            mobileTab === 'preview'
              ? 'border-teal-800 bg-teal-800 text-white'
              : 'border-slate-300 bg-white text-slate-700'
          }`}
        >
          <Eye className="h-4 w-4" aria-hidden="true" />
          Предпросмотр A4
        </button>
      </div>

      {/* Two-column workspace */}
      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        {/* LEFT COLUMN: Form */}
        <section
          aria-label="Параметры документа"
          className={`min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 lg:col-span-5 ${
            mobileTab === 'form' ? 'block' : 'hidden lg:block'
          }`}
        >
          <h2 className="text-lg font-semibold text-slate-900">Заполните данные документа</h2>
          <p className="mt-1 text-xs text-slate-600">
            Любое поле можно оставить пустым — в документе останется аккуратная подсказка в квадратных
            скобках, которую легко дописать в Word.
          </p>

          <div className="mt-4 space-y-4">
            {/* TEMPLATE 1: otmena-sudebnogo-prikaza */}
            {slug === 'otmena-sudebnogo-prikaza' && (
              <>
                <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                  <input
                    type="checkbox"
                    checked={bool('missedDeadline')}
                    onChange={(e) => updateField('missedDeadline', e.target.checked)}
                    className="mt-1 h-5 w-5 shrink-0 rounded border-slate-300 text-teal-800"
                  />
                  <span className="text-xs leading-relaxed text-amber-950">
                    <strong className="block text-sm">Прошло больше 10 дней</strong>
                    Добавить ходатайство о восстановлении пропущенного процессуального срока (ст. 112 ГПК РФ)
                  </span>
                </label>

                {bool('missedDeadline') && (
                  <label className={labelClass}>
                    Причина пропуска 10-дневного срока (для ст. 112 ГПК РФ)
                    <textarea
                      rows={3}
                      className={inputClass}
                      value={str('missedReason')}
                      onChange={(e) => updateField('missedReason', e.target.value)}
                      placeholder="Например: письмо по адресу регистрации не вручалось, узнал(а) о приказе из уведомления ФССП на Госуслугах"
                    />
                  </label>
                )}

                <label className={labelClass}>
                  Мировой судья / судебный участок
                  <input
                    type="text"
                    className={inputClass}
                    value={str('courtName')}
                    onChange={(e) => updateField('courtName', e.target.value)}
                    placeholder="Мировому судье судебного участка № 12 г. Казани"
                  />
                </label>
                <label className={labelClass}>
                  Адрес судебного участка
                  <input
                    type="text"
                    className={inputClass}
                    value={str('courtAddress')}
                    onChange={(e) => updateField('courtAddress', e.target.value)}
                    placeholder="420000, г. Казань, ул. Примерная, д. 1"
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={labelClass}>
                    Номер дела
                    <input
                      type="text"
                      className={inputClass}
                      value={str('caseNumber')}
                      onChange={(e) => updateField('caseNumber', e.target.value)}
                      placeholder="2-145/2026"
                    />
                  </label>
                  <label className={labelClass}>
                    Дата судебного приказа
                    <input
                      type="date"
                      className={inputClass}
                      value={str('orderDate')}
                      onChange={(e) => updateField('orderDate', e.target.value)}
                    />
                  </label>
                </div>
                <label className={labelClass}>
                  Взыскатель (МФО, банк или коллектор)
                  <input
                    type="text"
                    className={inputClass}
                    value={str('claimantName')}
                    onChange={(e) => updateField('claimantName', e.target.value)}
                    placeholder="ООО МКК / ООО ПКО «...»"
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={labelClass}>
                    Сумма по приказу (₽)
                    <input
                      type="number"
                      min={0}
                      className={inputClass}
                      value={str('debtAmountRub')}
                      onChange={(e) => updateField('debtAmountRub', Number(e.target.value) || 0)}
                    />
                  </label>
                  <label className={labelClass}>
                    Дата получения копии приказа
                    <input
                      type="date"
                      className={inputClass}
                      value={str('receivedDate')}
                      onChange={(e) => updateField('receivedDate', e.target.value)}
                    />
                  </label>
                </div>
                <label className={labelClass}>
                  Ваши ФИО полностью
                  <input
                    type="text"
                    className={inputClass}
                    value={str('debtorFullName')}
                    onChange={(e) => updateField('debtorFullName', e.target.value)}
                    placeholder="Иванов Иван Иванович"
                  />
                </label>
                <label className={labelClass}>
                  Адрес регистрации / для корреспонденции
                  <input
                    type="text"
                    className={inputClass}
                    value={str('debtorAddress')}
                    onChange={(e) => updateField('debtorAddress', e.target.value)}
                    placeholder="Индекс, город, улица, дом, кв."
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={labelClass}>
                    Телефон (необязательно)
                    <input
                      type="tel"
                      className={inputClass}
                      value={str('debtorPhone')}
                      onChange={(e) => updateField('debtorPhone', e.target.value)}
                      placeholder="+7 (900) 000-00-00"
                    />
                  </label>
                  <label className={labelClass}>
                    Дата подписания
                    <input
                      type="date"
                      className={inputClass}
                      value={str('signingDate')}
                      onChange={(e) => updateField('signingDate', e.target.value)}
                    />
                  </label>
                </div>
              </>
            )}

            {/* TEMPLATE 2: sohranenie-pm-cherez-sud */}
            {slug === 'sohranenie-pm-cherez-sud' && (
              <>
                {pmCalc && (
                  <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3.5 text-xs text-teal-950">
                    <p className="font-semibold">
                      Расчёт суммы защиты в заявлении: {formatRubAmount(pmCalc.requestedProtectedRub)}
                    </p>
                    <p className="mt-1 text-slate-700">
                      Должник: {formatRubAmount(pmCalc.effectiveDebtorPmRub)} + иждивенцы:{' '}
                      {formatRubAmount(pmCalc.dependentsAllowanceRub)}.
                    </p>
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={labelClass}>
                    Доход «на руки» в месяц (₽)
                    <input
                      type="number"
                      min={0}
                      className={inputClass}
                      value={str('monthlyIncomeRub')}
                      onChange={(e) => updateField('monthlyIncomeRub', Number(e.target.value) || 0)}
                    />
                  </label>
                  <label className={labelClass}>
                    ПМ должника в регионе (₽, от 22 047)
                    <input
                      type="number"
                      min={0}
                      className={inputClass}
                      value={str('regionalPmRub')}
                      onChange={(e) => updateField('regionalPmRub', Number(e.target.value) || 0)}
                    />
                  </label>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={labelClass}>
                    Количество иждивенцев (1–5)
                    <select
                      className={inputClass}
                      value={str('dependentsCount')}
                      onChange={(e) => updateField('dependentsCount', Number(e.target.value))}
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={labelClass}>
                    ПМ на 1 иждивенца (₽, РФ 2027 — 19 620)
                    <input
                      type="number"
                      min={0}
                      className={inputClass}
                      value={str('dependentPmRub')}
                      onChange={(e) => updateField('dependentPmRub', Number(e.target.value) || 0)}
                    />
                  </label>
                </div>

                <fieldset className="space-y-1.5">
                  <legend className={labelClass}>Доля ПМ на каждого иждивенца</legend>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { value: 'full', label: '1,0 ПМ (полный)' },
                      { value: 'half', label: '0,5 ПМ (два родителя)' },
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => updateField('dependentShare', opt.value)}
                        className={`min-h-11 rounded-xl border px-3 text-xs font-semibold transition ${
                          str('dependentShare') === opt.value
                            ? 'border-teal-800 bg-teal-800 text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </fieldset>

                <label className={labelClass}>
                  Кем являются иждивенцы (дети, годы рождения)
                  <input
                    type="text"
                    className={inputClass}
                    value={str('dependentsSummary')}
                    onChange={(e) => updateField('dependentsSummary', e.target.value)}
                    placeholder="несовершеннолетний сын 2019 г.р."
                  />
                </label>

                <label className={labelClass}>
                  Наименование суда (выдавшего ИЛ / приказ)
                  <input
                    type="text"
                    className={inputClass}
                    value={str('courtName')}
                    onChange={(e) => updateField('courtName', e.target.value)}
                    placeholder="В Советский районный суд г. ..."
                  />
                </label>
                <label className={labelClass}>
                  Адрес суда
                  <input
                    type="text"
                    className={inputClass}
                    value={str('courtAddress')}
                    onChange={(e) => updateField('courtAddress', e.target.value)}
                    placeholder="Индекс, город, улица, дом"
                  />
                </label>
                <label className={labelClass}>
                  Отдел судебных приставов (ОСП ФССП)
                  <input
                    type="text"
                    className={inputClass}
                    value={str('fsspDepartment')}
                    onChange={(e) => updateField('fsspDepartment', e.target.value)}
                    placeholder="ОСП по ... району, адрес"
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={labelClass}>
                    Номер ИП в ФССП
                    <input
                      type="text"
                      className={inputClass}
                      value={str('enforcementNumber')}
                      onChange={(e) => updateField('enforcementNumber', e.target.value)}
                      placeholder="12345/26/77001-ИП"
                    />
                  </label>
                  <label className={labelClass}>
                    Дата возбуждения ИП
                    <input
                      type="date"
                      className={inputClass}
                      value={str('enforcementDate')}
                      onChange={(e) => updateField('enforcementDate', e.target.value)}
                    />
                  </label>
                </div>
                <label className={labelClass}>
                  Взыскатель
                  <input
                    type="text"
                    className={inputClass}
                    value={str('claimantName')}
                    onChange={(e) => updateField('claimantName', e.target.value)}
                    placeholder="Наименование банка / МФО / ПКО"
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={labelClass}>
                    Банк (1 защищаемый счёт)
                    <input
                      type="text"
                      className={inputClass}
                      value={str('bankName')}
                      onChange={(e) => updateField('bankName', e.target.value)}
                      placeholder="ПАО Сбербанк / ВТБ / ..."
                    />
                  </label>
                  <label className={labelClass}>
                    Номер счёта
                    <input
                      type="text"
                      className={inputClass}
                      value={str('bankAccountMask')}
                      onChange={(e) => updateField('bankAccountMask', e.target.value)}
                      placeholder="40817810..."
                    />
                  </label>
                </div>
                <label className={labelClass}>
                  Ваши ФИО полностью
                  <input
                    type="text"
                    className={inputClass}
                    value={str('debtorFullName')}
                    onChange={(e) => updateField('debtorFullName', e.target.value)}
                    placeholder="Иванова Мария Сергеевна"
                  />
                </label>
                <label className={labelClass}>
                  Адрес проживания / регистрации
                  <input
                    type="text"
                    className={inputClass}
                    value={str('debtorAddress')}
                    onChange={(e) => updateField('debtorAddress', e.target.value)}
                  />
                </label>
                <label className={labelClass}>
                  Дата подписания
                  <input
                    type="date"
                    className={inputClass}
                    value={str('signingDate')}
                    onChange={(e) => updateField('signingDate', e.target.value)}
                  />
                </label>
              </>
            )}

            {/* TEMPLATE 3: vozvrat-strahovki-mfo */}
            {slug === 'vozvrat-strahovki-mfo' && (
              <>
                {insuranceDays !== null && insuranceDays >= 0 && (
                  <div
                    className={`rounded-xl border p-3 text-xs ${
                      insuranceDays <= 30
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                        : 'border-amber-200 bg-amber-50 text-amber-950'
                    }`}
                  >
                    {insuranceDays <= 30 ? (
                      <p>
                        <strong>Прошло {insuranceDays} дн. (≤ 30 дней):</strong> применяется период
                        охлаждения по ч. 2.7–2.10 ст. 7 ФЗ № 353-ФЗ (полный возврат за 7 рабочих дней).
                      </p>
                    ) : (
                      <p>
                        <strong>Прошло {insuranceDays} дн. (&gt; 30 дней):</strong> формулировка
                        переключена на возврат неиспользованной части по ст. 32 ЗоЗПП и ст. 782 ГК РФ.
                      </p>
                    )}
                  </div>
                )}

                <label className={labelClass}>
                  Кому направляете заявление
                  <select
                    className={inputClass}
                    value={str('recipientRole')}
                    onChange={(e) => updateField('recipientRole', e.target.value)}
                  >
                    <option value="creditor">Кредитору (МФО или банку)</option>
                    <option value="insurer">Страховой компании (индивидуальный полис)</option>
                    <option value="provider">Поставщику платной допуслуги (телемедицина, СМС и т. п.)</option>
                  </select>
                </label>

                <label className={labelClass}>
                  Наименование организации-получателя
                  <input
                    type="text"
                    className={inputClass}
                    value={str('recipientName')}
                    onChange={(e) => updateField('recipientName', e.target.value)}
                    placeholder="ООО МКК «...» / АО «Страховая компания»"
                  />
                </label>
                <label className={labelClass}>
                  Юридический адрес или e-mail организации
                  <input
                    type="text"
                    className={inputClass}
                    value={str('recipientAddress')}
                    onChange={(e) => updateField('recipientAddress', e.target.value)}
                    placeholder="Адрес из договора / support@..."
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={labelClass}>
                    Номер договора займа / кредита
                    <input
                      type="text"
                      className={inputClass}
                      value={str('loanContractNumber')}
                      onChange={(e) => updateField('loanContractNumber', e.target.value)}
                      placeholder="№ 123456"
                    />
                  </label>
                  <label className={labelClass}>
                    Дата договора (для расчёта 30 дн.)
                    <input
                      type="date"
                      className={inputClass}
                      value={str('loanContractDate')}
                      onChange={(e) => updateField('loanContractDate', e.target.value)}
                    />
                  </label>
                </div>
                <label className={labelClass}>
                  Название страховки или платной допуслуги
                  <input
                    type="text"
                    className={inputClass}
                    value={str('serviceName')}
                    onChange={(e) => updateField('serviceName', e.target.value)}
                    placeholder="Полис коллективного страхования / пакет «Финансовая защита»"
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={labelClass}>
                    Стоимость услуги (₽)
                    <input
                      type="number"
                      min={0}
                      className={inputClass}
                      value={str('serviceAmountRub')}
                      onChange={(e) => updateField('serviceAmountRub', Number(e.target.value) || 0)}
                    />
                  </label>
                  <label className={labelClass}>
                    Дата подачи заявления
                    <input
                      type="date"
                      className={inputClass}
                      value={str('signingDate')}
                      onChange={(e) => {
                        updateField('signingDate', e.target.value);
                        updateField('referenceDate', e.target.value);
                      }}
                    />
                  </label>
                </div>
                <label className={labelClass}>
                  Ваши ФИО полностью
                  <input
                    type="text"
                    className={inputClass}
                    value={str('debtorFullName')}
                    onChange={(e) => updateField('debtorFullName', e.target.value)}
                  />
                </label>
                <label className={labelClass}>
                  Адрес для ответа / e-mail
                  <input
                    type="text"
                    className={inputClass}
                    value={str('debtorAddress')}
                    onChange={(e) => updateField('debtorAddress', e.target.value)}
                  />
                </label>
                <label className={labelClass}>
                  Реквизиты счёта для возврата (необязательно — можно дописать после скачивания)
                  <input
                    type="text"
                    className={inputClass}
                    value={str('bankAccountDetails')}
                    onChange={(e) => updateField('bankAccountDetails', e.target.value)}
                    placeholder="Банк, БИК, счёт 40817..."
                  />
                </label>
              </>
            )}

            {/* TEMPLATE 4: vozvrat-podpiski-brokera */}
            {slug === 'vozvrat-podpiski-brokera' && (
              <>
                <fieldset className="space-y-1.5">
                  <legend className={labelClass}>Выберите документ</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {[
                      {
                        value: 'broker_refund',
                        label: '1. Претензия брокеру (ФЗ-376)',
                      },
                      {
                        value: 'bank_chargeback',
                        label: '2. Заявление в банк (чарджбэк)',
                      },
                    ].map((tab) => (
                      <button
                        key={tab.value}
                        type="button"
                        onClick={() => updateField('documentMode', tab.value)}
                        className={`min-h-11 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                          str('documentMode') === tab.value
                            ? 'border-teal-800 bg-teal-800 text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </fieldset>

                {str('documentMode') === 'bank_chargeback' && (
                  <label className={labelClass}>
                    Ваш банк (выпустивший карту)
                    <input
                      type="text"
                      className={inputClass}
                      value={str('bankName')}
                      onChange={(e) => updateField('bankName', e.target.value)}
                      placeholder="ПАО Сбербанк / Банк ВТБ / Т-Банк"
                    />
                  </label>
                )}

                <label className={labelClass}>
                  Название сервиса-брокера (ИП / ООО из выписки или оферты)
                  <input
                    type="text"
                    className={inputClass}
                    value={str('brokerName')}
                    onChange={(e) => updateField('brokerName', e.target.value)}
                    placeholder="ИП ... / ООО «ПодборЗайм»"
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={labelClass}>
                    Сайт сервиса
                    <input
                      type="text"
                      className={inputClass}
                      value={str('brokerSite')}
                      onChange={(e) => updateField('brokerSite', e.target.value)}
                      placeholder="example-podbor.ru"
                    />
                  </label>
                  <label className={labelClass}>
                    Последние 4 цифры карты
                    <input
                      type="text"
                      maxLength={4}
                      inputMode="numeric"
                      className={inputClass}
                      value={str('cardLast4')}
                      onChange={(e) => updateField('cardLast4', e.target.value.replace(/\D+/g, '').slice(0, 4))}
                      placeholder="1234"
                    />
                  </label>
                </div>
                {str('documentMode') === 'broker_refund' && (
                  <label className={labelClass}>
                    E-mail или адрес сервиса (из подвала сайта)
                    <input
                      type="text"
                      className={inputClass}
                      value={str('brokerContact')}
                      onChange={(e) => updateField('brokerContact', e.target.value)}
                      placeholder="support@..."
                    />
                  </label>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={labelClass}>
                    Даты списаний
                    <input
                      type="text"
                      className={inputClass}
                      value={str('chargeDates')}
                      onChange={(e) => updateField('chargeDates', e.target.value)}
                      placeholder="15.12.2026, 20.12.2026"
                    />
                  </label>
                  <label className={labelClass}>
                    Общая сумма списаний (₽)
                    <input
                      type="number"
                      min={0}
                      className={inputClass}
                      value={str('totalChargedRub')}
                      onChange={(e) => updateField('totalChargedRub', Number(e.target.value) || 0)}
                    />
                  </label>
                </div>
                <label className={labelClass}>
                  Ваши ФИО полностью
                  <input
                    type="text"
                    className={inputClass}
                    value={str('debtorFullName')}
                    onChange={(e) => updateField('debtorFullName', e.target.value)}
                  />
                </label>
                <label className={labelClass}>
                  Ваш e-mail / адрес для ответа
                  <input
                    type="text"
                    className={inputClass}
                    value={str('debtorAddress')}
                    onChange={(e) => updateField('debtorAddress', e.target.value)}
                  />
                </label>
                <label className={labelClass}>
                  Дата подписания
                  <input
                    type="date"
                    className={inputClass}
                    value={str('signingDate')}
                    onChange={(e) => updateField('signingDate', e.target.value)}
                  />
                </label>
              </>
            )}

            {/* TEMPLATE 5: otkaz-ot-zvonkov-kollektorov */}
            {slug === 'otkaz-ot-zvonkov-kollektorov' && (
              <>
                <fieldset className="space-y-1.5">
                  <legend className={labelClass}>Режим заявления по ФЗ № 230-ФЗ</legend>
                  <div className="grid gap-2">
                    {[
                      {
                        value: 'third_parties',
                        title: 'Отзыв согласия на звонки 3-м лицам (ст. 4)',
                        desc: 'Запрет звонить родственникам и на работу — подаётся в любой день',
                      },
                      {
                        value: 'debtor_refusal_4m',
                        title: 'Полный отказ от взаимодействия с должником (ст. 8)',
                        desc: 'По форме ФССП — строго после 4 месяцев просрочки',
                      },
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => updateField('mode', opt.value)}
                        className={`min-h-11 rounded-xl border p-3 text-left transition ${
                          str('mode') === opt.value
                            ? 'border-teal-800 bg-teal-50 text-teal-950'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="block text-xs font-semibold">{opt.title}</span>
                        <span className="mt-0.5 block text-[11px] opacity-80">{opt.desc}</span>
                      </button>
                    ))}
                  </div>
                </fieldset>

                {str('mode') === 'debtor_refusal_4m' && (
                  <label className={labelClass}>
                    Дата возникновения просрочки (проверка 4 месяцев по ч. 6 ст. 8 230-ФЗ)
                    <input
                      type="date"
                      className={inputClass}
                      value={str('overdueStartDate')}
                      onChange={(e) => updateField('overdueStartDate', e.target.value)}
                    />
                  </label>
                )}

                <label className={labelClass}>
                  Кредитор (МФО или банк)
                  <input
                    type="text"
                    className={inputClass}
                    value={str('creditorName')}
                    onChange={(e) => updateField('creditorName', e.target.value)}
                    placeholder="ООО МКК / ПАО Банк «...»"
                  />
                </label>
                <label className={labelClass}>
                  Юридический адрес кредитора
                  <input
                    type="text"
                    className={inputClass}
                    value={str('creditorAddress')}
                    onChange={(e) => updateField('creditorAddress', e.target.value)}
                  />
                </label>
                <label className={labelClass}>
                  Коллекторское агентство / ПКО (если долг передан)
                  <input
                    type="text"
                    className={inputClass}
                    value={str('collectorName')}
                    onChange={(e) => updateField('collectorName', e.target.value)}
                    placeholder="ООО ПКО «...» (необязательно)"
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={labelClass}>
                    Номер договора
                    <input
                      type="text"
                      className={inputClass}
                      value={str('contractNumber')}
                      onChange={(e) => updateField('contractNumber', e.target.value)}
                    />
                  </label>
                  <label className={labelClass}>
                    Дата договора
                    <input
                      type="date"
                      className={inputClass}
                      value={str('contractDate')}
                      onChange={(e) => updateField('contractDate', e.target.value)}
                    />
                  </label>
                </div>
                <label className={labelClass}>
                  Ваши ФИО полностью
                  <input
                    type="text"
                    className={inputClass}
                    value={str('debtorFullName')}
                    onChange={(e) => updateField('debtorFullName', e.target.value)}
                  />
                </label>
                <label className={labelClass}>
                  Адрес регистрации / для почтовых уведомлений
                  <input
                    type="text"
                    className={inputClass}
                    value={str('debtorAddress')}
                    onChange={(e) => updateField('debtorAddress', e.target.value)}
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={labelClass}>
                    Телефон (необязательно)
                    <input
                      type="tel"
                      className={inputClass}
                      value={str('debtorPhone')}
                      onChange={(e) => updateField('debtorPhone', e.target.value)}
                    />
                  </label>
                  <label className={labelClass}>
                    Дата подписания
                    <input
                      type="date"
                      className={inputClass}
                      value={str('signingDate')}
                      onChange={(e) => {
                        updateField('signingDate', e.target.value);
                        updateField('referenceDate', e.target.value);
                      }}
                    />
                  </label>
                </div>
              </>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: Live A4 Preview + Export Controls */}
        <section
          aria-label="Предпросмотр и скачивание документа"
          className={`min-w-0 space-y-4 lg:sticky lg:top-6 lg:col-span-7 ${
            mobileTab === 'preview' ? 'block' : 'hidden lg:block'
          }`}
        >
          {/* Warnings from AST */}
          {ast.warnings.length > 0 && (
            <div className="space-y-2">
              {ast.warnings.map((warning) => (
                <div
                  key={warning}
                  role="status"
                  className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-950"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                  <span>{warning}</span>
                </div>
              ))}
            </div>
          )}

          {/* Export action bar */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => {
                  void handleDownloadDocx();
                }}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-900 disabled:opacity-60 sm:flex-none"
              >
                {busyAction === 'docx' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <FileText className="h-4 w-4" aria-hidden="true" />
                )}
                Скачать Word (.docx)
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => {
                  void handleDownloadPdf();
                }}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-teal-800 bg-white px-4 py-2.5 text-sm font-semibold text-teal-900 transition hover:bg-teal-50 disabled:opacity-60 sm:flex-none"
              >
                {busyAction === 'pdf' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-4 w-4" aria-hidden="true" />
                )}
                Скачать PDF (.pdf)
              </button>

              <button
                type="button"
                onClick={() => {
                  void handleCopyText();
                }}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-800 transition hover:border-slate-400 hover:bg-slate-100 sm:flex-none"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    Скопировано
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    Скопировать текст
                  </>
                )}
              </button>
            </div>

            {exportError && (
              <p role="alert" className="mt-2.5 text-xs text-red-700">
                {exportError}
              </p>
            )}
          </div>

          {/* Post-download feedback & relevant next steps */}
          {completedExport && (
            <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 text-sm text-teal-950">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">Документ готов! Подошёл ли этот шаблон?</p>
                {feedbackSent ? (
                  <span className="text-xs font-medium text-emerald-800">
                    Спасибо, учли ваш отклик!
                  </span>
                ) : (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleFeedback('yes')}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
                    >
                      <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                      Да
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFeedback('other')}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                      Нужен другой шаблон
                    </button>
                  </div>
                )}
              </div>

              {meta.relatedUrls.length > 0 && (
                <div className="mt-3 border-t border-teal-200/70 pt-3">
                  <p className="text-xs font-medium text-teal-900">Полезные следующие шаги:</p>
                  <ul className="mt-1.5 space-y-1">
                    {meta.relatedUrls.map((link) => (
                      <li key={link.href}>
                        <Link
                          href={link.href}
                          onClick={handleNextStepClick}
                          className="inline-flex min-h-11 items-center text-xs font-semibold text-teal-900 underline underline-offset-4 hover:text-teal-700"
                        >
                          {link.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {contextualOffers.length > 0 && (
                <ContextualOfferStrip
                  offers={contextualOffers.slice(0, 2)}
                  pageSlug={`doc-${slug}`}
                  calcSegment="doc_builder"
                  heading={
                    contextualCopy?.heading ??
                    'Проверенные прямые предложения без подписок'
                  }
                  subheading={contextualCopy?.subheading}
                  ctaHref={contextualCopy?.ctaHref}
                  ctaLabel={contextualCopy?.ctaLabel}
                  metrikaCounterId={metrikaCounterId}
                  layout="stack"
                  className="mt-4"
                />
              )}
            </div>
          )}

          {/* Live A4 Sheet */}
          <DocumentPreviewSheet ast={ast} />
        </section>
      </div>

      {/* Bottom Export Bar on Mobile when Form Tab is Active */}
      <div
        className={`rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs lg:hidden ${
          mobileTab === 'form' ? 'block' : 'hidden'
        }`}
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => {
              void handleDownloadDocx();
            }}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white"
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            Скачать Word (.docx)
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => {
              void handleDownloadPdf();
            }}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-teal-800 bg-white px-4 text-sm font-semibold text-teal-900"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Скачать PDF (.pdf)
          </button>
          <button
            type="button"
            onClick={() => {
              void handleCopyText();
            }}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 text-sm font-medium text-slate-800"
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
            {copied ? 'Скопировано' : 'Скопировать текст'}
          </button>
        </div>
      </div>
    </div>
  );
}
