import Link from 'next/link';
import { connection } from 'next/server';
import { groupLoanIntents } from '@/lib/mfo/intent-directory';
import { listPublishedPages } from '@/lib/pseo/load-page';
import { calculatorPaths, canonicalMetadata, clusterPaths, pseoPath } from '@/lib/pseo/urls';

const title = 'Займы онлайн по сумме, сроку и способу получения';
const description = 'Подборки микрозаймов по сумме и сроку, с переводом по СБП и акцией 0% для новых клиентов.';
const path = clusterPaths.mfo_intent;

export async function generateMetadata() {
  await connection();
  return { title: `${title} — Опора`, description, ...canonicalMetadata(path) };
}

export default async function LoanDirectoryPage() {
  await connection();
  const groups = groupLoanIntents(await listPublishedPages('mfo_intent'));

  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
      <p className="mt-3 max-w-2xl leading-relaxed text-slate-700">{description}</p>
      {groups.length > 0 ? (
        <div className="mt-8 grid items-start gap-4 md:grid-cols-2">
          {groups.map(({ key, title, items }) => (
            <section key={key} aria-labelledby={key} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
              <h2 id={key} className="text-xl font-semibold">{title}</h2>
              <ul className="mt-2 divide-y divide-slate-100">
                {items.map(({ slug, label }) => (
                  <li key={slug}>
                    <Link href={pseoPath('mfo_intent', slug)} prefetch={false} className="inline-flex min-h-11 items-center py-2 font-medium text-teal-800 hover:underline">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : <p className="mt-6 text-slate-700">Подборки пока недоступны.</p>}
      <Link href={calculatorPaths.mfo_scoring} className="mt-5 inline-flex min-h-11 items-center font-semibold text-teal-800 underline underline-offset-4">Открыть калькулятор подбора займа</Link>
    </main>
  );
}
