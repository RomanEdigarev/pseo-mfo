import type { Metadata } from 'next';
import { connection } from 'next/server';
import Link from 'next/link';
import { ArrowLeft, LockKeyhole } from 'lucide-react';
import { ProvenanceBadge } from '@/components/provenance-badge';
import { SchemaBreadcrumbs, SchemaPage } from '@/components/pseo/schema-page';
import { calculatorPaths, canonicalMetadata, clusterPaths } from '@/lib/pseo/urls';
import { MfoScoringTool } from './mfo-scoring-tool';

const metadata = {
  title: 'Подбор микрозайма и оценка шансов на одобрение — Опора',
  description: 'Оцените шансы на одобрение и сравните сумму к возврату по микрозаймам с учётом срока, кредитной истории и долговой нагрузки.',
} satisfies Metadata;

export async function generateMetadata() {
  await connection();
  return { ...metadata, ...canonicalMetadata(calculatorPaths.mfo_scoring) };
}

export default async function MfoScoringPage() {
  await connection();
  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <SchemaPage {...metadata} />
      <SchemaBreadcrumbs items={[
        { name: 'Главная', path: '/' },
        { name: 'Инструменты', path: clusterPaths.calculator },
        { name: 'Подбор микрозайма', path: calculatorPaths.mfo_scoring },
      ]} />
      <Link href="/#tools" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-teal-800 hover:underline">
        <ArrowLeft aria-hidden="true" className="size-4" /> Все инструменты
      </Link>
      <header className="mt-4">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Подбор микрозайма</h1>
        <p className="mt-3 max-w-xl leading-relaxed text-slate-600 sm:mt-5">
          Оцените шансы на одобрение и сколько придётся вернуть.
        </p>
        <p className="mt-3 flex items-start gap-2 text-sm font-medium text-teal-900">
          <LockKeyhole aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Ответы остаются в браузере. Имя, телефон и паспорт не нужны.
        </p>
      </header>
      <MfoScoringTool />
      <ProvenanceBadge verifiedAt="2026-12-07" className="mt-6 max-w-3xl" />
    </main>
  );
}
