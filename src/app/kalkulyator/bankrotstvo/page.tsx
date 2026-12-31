import type { Metadata } from 'next';
import { connection } from 'next/server';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, LockKeyhole, Scale } from 'lucide-react';
import { ProvenanceBadge } from '@/components/provenance-badge';
import { SchemaBreadcrumbs, SchemaPage } from '@/components/pseo/schema-page';
import { getMetrikaCounterId } from '@/lib/env';
import { loadPartnerOffers } from '@/lib/load-partner-offers';
import { getMfoDirectoryLastVerifiedAt } from '@/lib/mfo/directory-store';
import { calculatorPaths, canonicalMetadata, clusterPaths, pseoPath } from '@/lib/pseo/urls';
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
  const verifiedAt = getMfoDirectoryLastVerifiedAt();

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

      <section
        aria-labelledby="after-bankruptcy-guide-link"
        className="mt-8 max-w-3xl rounded-2xl border border-teal-800/20 bg-teal-50/60 p-4 sm:p-5"
      >
        <div className="flex items-start gap-3">
          <Scale aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-800" />
          <div className="min-w-0">
            <h2 id="after-bankruptcy-guide-link" className="text-base font-semibold text-slate-900 sm:text-lg">
              Уже завершили банкротство по 127-ФЗ?
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-700">
              После завершения процедуры действует 5-летняя обязанность сообщать кредиторам о факте банкротства (ст. 213.30 ФЗ № 127-ФЗ). Изучите правила восстановления кредитной истории и проверьте легальные МФО из реестра ЦБ РФ с сортировкой по жалобам и статусом ЕБС-2027.
            </p>
            <Link
              href={pseoPath('mfo_intent', 'posle-bankrotstva')}
              className="mt-2.5 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-teal-900 underline underline-offset-4 hover:text-teal-700"
            >
              Займы для банкротов после процедуры банкротства (реестр ЦБ)
              <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </Link>
          </div>
        </div>
      </section>

      <ProvenanceBadge verifiedAt={verifiedAt} className="mt-6 max-w-3xl" />
    </main>
  );
}
