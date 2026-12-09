import type { Metadata } from 'next';
import { connection } from 'next/server';
import Link from 'next/link';
import { ArrowLeft, LockKeyhole } from 'lucide-react';
import { ProvenanceBadge } from '@/components/provenance-badge';
import { SchemaBreadcrumbs, SchemaPage } from '@/components/pseo/schema-page';
import { getMetrikaCounterId } from '@/lib/env';
import { loadPartnerOffers } from '@/lib/load-partner-offers';
import { calculatorPaths, canonicalMetadata, clusterPaths } from '@/lib/pseo/urls';
import { BankruptcyQuiz } from './bankruptcy-quiz';

const metadata = {
  title: 'Калькулятор банкротства физических лиц — Опора',
  description: 'Проверьте основания для банкротства через МФЦ и суд, оцените расходы и риски для имущества.',
} satisfies Metadata;

export async function generateMetadata() {
  await connection();
  return { ...metadata, ...canonicalMetadata(calculatorPaths.bfl) };
}

export default async function BankruptcyCalculatorPage() {
  await connection();
  const partners = await loadPartnerOffers(['bfl', 'refinance']);

  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <SchemaPage {...metadata} />
      <SchemaBreadcrumbs items={[
        { name: 'Главная', path: '/' },
        { name: 'Инструменты', path: clusterPaths.calculator },
        { name: 'Калькулятор банкротства', path: calculatorPaths.bfl },
      ]} />
      <Link href="/#tools" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-teal-800 hover:underline">
        <ArrowLeft aria-hidden="true" className="size-4" /> Все инструменты
      </Link>
      <div className="mt-4 grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.65fr)] lg:gap-12">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">
            Калькулятор банкротства
          </h1>
          <p className="mt-3 max-w-lg leading-relaxed text-slate-600 sm:mt-5">
            Проверьте, подходит ли вам МФЦ, есть ли основания обратиться в суд и какие расходы стоит учесть.
          </p>
          <p className="mt-4 flex items-start gap-2 text-sm font-medium text-teal-900 sm:mt-6">
            <LockKeyhole aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            Ответы обрабатываются в браузере. Имя и телефон не нужны.
          </p>
        </div>
        <BankruptcyQuiz partners={partners} metrikaCounterId={getMetrikaCounterId()} />
      </div>
      <ProvenanceBadge verifiedAt="2026-12-07" className="mt-6 max-w-3xl" />
    </main>
  );
}
