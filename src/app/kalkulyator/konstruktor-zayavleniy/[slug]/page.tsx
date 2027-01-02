import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import Link from 'next/link';
import { LegalDocumentBuilder } from '@/components/documents/document-builder';
import { ContextualOfferStrip } from '@/components/monetization/contextual-offer-strip';
import { ProvenanceBadge } from '@/components/provenance-badge';
import { SchemaBreadcrumbs, SchemaPage, SchemaWebApplication } from '@/components/pseo/schema-page';
import {
  buildDocumentAst,
  DOCUMENT_REGISTRY,
  DOCUMENT_REGISTRY_LIST,
  isDocumentBuilderSlug,
} from '@/lib/documents/registry';
import { getMetrikaCounterId } from '@/lib/env';
import {
  getContextualOfferCopy,
  resolveDocumentOfferPreset,
} from '@/lib/monetization/contextual-offers';
import { loadContextualOffers } from '@/lib/monetization/load-contextual-offers';
import {
  canonicalMetadata,
  clusterPaths,
  documentBuilderPath,
  documentBuilderSlugs,
  documentBuilderTemplatePath,
} from '@/lib/pseo/urls';

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return documentBuilderSlugs.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  const { slug } = await params;
  if (!isDocumentBuilderSlug(slug)) {
    return { title: 'Документ не найден' };
  }
  const meta = DOCUMENT_REGISTRY[slug];
  return {
    title: meta.seoTitle,
    description: meta.seoDescription,
    ...canonicalMetadata(documentBuilderTemplatePath(slug)),
  };
}

export default async function DocumentTemplatePage({ params }: Props) {
  await connection();
  const { slug } = await params;
  if (!isDocumentBuilderSlug(slug)) {
    notFound();
  }

  const meta = DOCUMENT_REGISTRY[slug];
  const path = documentBuilderTemplatePath(slug);
  const todayIso = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
  const defaultAst = buildDocumentAst(slug, { ...meta.defaultValues, signingDate: todayIso });
  const otherDocuments = DOCUMENT_REGISTRY_LIST.filter((item) => item.slug !== slug);
  const metrikaCounterId = getMetrikaCounterId();
  const offerPreset = resolveDocumentOfferPreset(slug);
  const contextualOffers = await loadContextualOffers(offerPreset, 3);
  const contextualCopy = getContextualOfferCopy(offerPreset);
  const docPageSlug = `doc-${slug}`;

  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <SchemaWebApplication
        name={meta.h1}
        description={meta.seoDescription}
        path={path}
      />
      <SchemaPage title={meta.seoTitle} description={meta.seoDescription} faq={meta.faq} />
      <SchemaBreadcrumbs
        items={[
          { name: 'Главная', path: '/' },
          { name: 'Калькуляторы', path: clusterPaths.calculator },
          { name: 'Конструктор заявлений', path: documentBuilderPath },
          { name: meta.shortTitle, path },
        ]}
      />

      <nav aria-label="Хлебные крошки" className="text-sm text-slate-600">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-teal-900 hover:underline">
              Главная
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href={clusterPaths.calculator} className="hover:text-teal-900 hover:underline">
              Калькуляторы
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href={documentBuilderPath} className="hover:text-teal-900 hover:underline">
              Конструктор заявлений
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="font-medium text-slate-900">
            {meta.shortTitle}
          </li>
        </ol>
      </nav>

      <header className="mt-4 max-w-4xl">
        <div className="flex flex-wrap gap-1.5">
          {meta.lawBadges.map((badge) => (
            <span
              key={badge}
              className="rounded-md border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-900"
            >
              {badge}
            </span>
          ))}
        </div>

        <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">
          {meta.h1}
        </h1>

        <section
          aria-label="Главное за 15 секунд"
          className="mt-4 rounded-xl border border-teal-800/15 bg-teal-50 p-4 text-sm leading-relaxed text-slate-800 sm:text-base"
        >
          <p className="font-semibold text-teal-950">Главное за 15 секунд</p>
          <p className="mt-1">{meta.summary15s}</p>
        </section>
      </header>

      {/* Интерактивный конструктор */}
      <LegalDocumentBuilder
        slug={slug}
        metrikaCounterId={metrikaCounterId}
        todayIso={todayIso}
        contextualOffers={contextualOffers}
        contextualCopy={contextualCopy}
      />

      <ContextualOfferStrip
        offers={contextualOffers}
        pageSlug={docPageSlug}
        calcSegment="doc_builder"
        heading={contextualCopy.heading}
        subheading={contextualCopy.subheading}
        ctaHref={contextualCopy.ctaHref}
        ctaLabel={contextualCopy.ctaLabel}
        metrikaCounterId={metrikaCounterId}
        layout="grid"
        className="mt-8"
      />

      <div className="mt-10 max-w-4xl space-y-10">
        {/* Пошаговая памятка подачи */}
        <section aria-labelledby="filing-checklist-heading">
          <h2 id="filing-checklist-heading" className="text-2xl font-semibold">
            Пошаговая памятка: как правильно подать документ
          </h2>
          <ol className="mt-4 space-y-3">
            {defaultAst.filingChecklist.map((step, index) => (
              <li key={step} className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-relaxed text-slate-800">
                <span className="font-semibold text-teal-900">{index + 1}. </span>
                {step}
              </li>
            ))}
          </ol>
        </section>

        {/* FAQ */}
        <section aria-labelledby="doc-faq-heading">
          <h2 id="doc-faq-heading" className="text-2xl font-semibold">
            Частые вопросы
          </h2>
          <div className="mt-3 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
            {meta.faq.map(({ question, answer }) => (
              <details key={question} className="px-4 sm:px-6">
                <summary className="min-h-11 cursor-pointer py-3 font-semibold text-teal-900">
                  {question}
                </summary>
                <p className="pb-4 text-sm leading-relaxed text-slate-700">{answer}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Перелинковка на остальные 4 документа конструктора */}
        <section aria-labelledby="other-docs-heading">
          <h2 id="other-docs-heading" className="text-xl font-semibold">
            Другие бесплатные конструкторы документов
          </h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {otherDocuments.map((other) => (
              <li key={other.slug}>
                <Link
                  href={documentBuilderTemplatePath(other.slug)}
                  className="flex min-h-11 flex-col rounded-xl border border-slate-200 bg-white p-4 transition hover:border-teal-600 hover:bg-teal-50/40"
                >
                  <span className="text-sm font-semibold text-teal-900">{other.shortTitle}</span>
                  <span className="mt-1 text-xs text-slate-600">{other.lawBadges.join(' · ')}</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm">
            <Link
              href={documentBuilderPath}
              className="font-semibold text-teal-800 underline underline-offset-4 hover:text-teal-950"
            >
              Вернуться ко всем шаблонам конструктора заявлений
            </Link>
          </p>
        </section>

        {/* Дисклеймер и Provenance */}
        <div className="space-y-3">
          <ProvenanceBadge verifiedAt="2026-12-29" />
          <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
            Дисклеймер: документ сформирован на основании действующих норм законодательства РФ и носит
            справочный характер, не являясь индивидуальной юридической консультацией. Ваши данные
            обрабатываются строго локально в браузере и не передаются на сервер. Перед отправкой проверьте
            все реквизиты, даты и приложения.
          </p>
        </div>
      </div>
    </main>
  );
}
