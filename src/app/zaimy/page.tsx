import Link from 'next/link';
import { connection } from 'next/server';
import { groupLoanIntents, type LoanDirectoryItem } from '@/lib/mfo/intent-directory';
import { listPublishedPages } from '@/lib/pseo/load-page';
import { calculatorPaths, canonicalMetadata, clusterPaths, pseoPath } from '@/lib/pseo/urls';

const title = 'Займы онлайн по сумме, сроку и способу получения';
const description = 'Подборки микрозаймов по сумме и сроку, с переводом по СБП, акцией 0%, картами с грейс-периодом, рефинансированием и для нерезидентов СНГ.';
const path = clusterPaths.mfo_intent;

const LOCALE_LABELS: Record<'uz' | 'tg' | 'ky', string> = {
  uz: 'O‘zbekcha (UZ)',
  tg: 'Тоҷикӣ (TG)',
  ky: 'Кыргызча (KY)',
};

export async function generateMetadata() {
  await connection();
  return { title: `${title} — Опора`, description, ...canonicalMetadata(path) };
}

function renderLinksList(items: readonly LoanDirectoryItem[]) {
  return (
    <ul className="mt-2 divide-y divide-slate-100">
      {items.map(({ slug, label }) => (
        <li key={slug} className="min-w-0">
          <Link
            href={pseoPath('mfo_intent', slug)}
            prefetch={false}
            className="inline-flex min-h-11 w-full items-center break-words py-2 font-medium text-teal-800 hover:underline"
          >
            {label}
          </Link>
        </li>
      ))}
    </ul>
  );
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
          {groups.map(({ key, title: groupTitle, items }) => {
            if (key === 'cis') {
              const ruItems = items.filter((item) => !item.locale || item.locale === 'ru');
              const nonRuItems = items.filter((item): item is LoanDirectoryItem & { locale: 'uz' | 'tg' | 'ky' } =>
                item.locale === 'uz' || item.locale === 'tg' || item.locale === 'ky');
              return (
                <section key={key} aria-labelledby={key} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
                  <h2 id={key} className="text-xl font-semibold">{groupTitle}</h2>
                  {renderLinksList(ruItems)}
                  {nonRuItems.length > 0 && (
                    <div className="mt-4 rounded-xl bg-slate-50 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                        На языках СНГ (UZ / TG / KY)
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {nonRuItems.map(({ slug, label, locale }) => (
                          <Link
                            key={slug}
                            href={pseoPath('mfo_intent', slug)}
                            prefetch={false}
                            title={label}
                            className="inline-flex min-h-11 items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-teal-800 hover:border-teal-700"
                          >
                            {LOCALE_LABELS[locale]}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              );
            }

            return (
              <section key={key} aria-labelledby={key} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
                <h2 id={key} className="text-xl font-semibold">{groupTitle}</h2>
                {renderLinksList(items)}
              </section>
            );
          })}
        </div>
      ) : <p className="mt-6 text-slate-700">Подборки пока недоступны.</p>}
      <Link href={calculatorPaths.mfo_scoring} className="mt-5 inline-flex min-h-11 items-center font-semibold text-teal-800 underline underline-offset-4">
        Открыть калькулятор подбора займа
      </Link>
    </main>
  );
}
