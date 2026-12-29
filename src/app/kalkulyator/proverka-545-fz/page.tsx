import { connection } from 'next/server';
import Link from 'next/link';
import { ProvenanceBadge } from '@/components/provenance-badge';
import { SchemaBreadcrumbs, SchemaPage } from '@/components/pseo/schema-page';
import { parseEligibilitySearchParams } from '@/lib/finance/eligibility-url-state';
import { calculatorPaths, canonicalMetadata, clusterPaths, sitePaths } from '@/lib/pseo/urls';
import { EligibilityCheck } from './eligibility-check';

const meta = {
  title: 'Проверка условий онлайн-займа по 545-ФЗ и ЕБС',
  description: 'Анонимно проверьте лимиты по ПСК, необходимость биометрии, самозапрет и ограничения базы Банка России.',
};

export async function generateMetadata() {
  await connection();
  return { ...meta, ...canonicalMetadata(calculatorPaths.mfo_eligibility) };
}

export default async function EligibilityPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
  const resolvedParams = searchParams ? await searchParams : {};
  const initialState = parseEligibilitySearchParams(resolvedParams);
  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <SchemaPage {...meta} />
      <SchemaBreadcrumbs items={[
        { name: 'Главная', path: '/' },
        { name: 'Инструменты', path: clusterPaths.calculator },
        { name: 'Проверка условий онлайн-займа по 545-ФЗ', path: calculatorPaths.mfo_eligibility },
      ]} />
      <h1 className="max-w-3xl text-3xl font-semibold tracking-tight sm:text-5xl">Проверка условий онлайн-займа по 545-ФЗ</h1>
      <p className="mt-3 max-w-3xl leading-relaxed text-slate-700">Проверьте ограничения по полной стоимости займа, биометрии, самозапрету и базе ЦБ. Ответы обрабатываются в браузере.</p>
      <EligibilityCheck today={today} initialState={initialState} />
      <p className="mt-5 text-sm text-slate-700">
        <Link className="font-medium text-teal-800 underline" href={calculatorPaths.mfo_scoring}>Онлайн-прескоринг и подбор займа без паспорта</Link>
        {' · '}
        <Link className="font-medium text-teal-800 underline" href={calculatorPaths.mfo_checker}>Проверить МФО по реестру и чёрному списку ЦБ РФ</Link>
        {' · '}
        <a className="underline" href="https://www.cbr.ru/press/event/?id=32884">Банк России об ограничении дорогих займов</a>
        {' · '}
        <Link className="underline" href={sitePaths.researchReform2027}>Исследование реформы МФО 2026–2027</Link>
        {' · '}
        <Link className="underline" href="/metodologiya">Методология</Link>
      </p>
      <ProvenanceBadge verifiedAt="2026-12-07" className="mt-4 max-w-3xl" />
    </main>
  );
}
