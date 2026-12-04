import Link from 'next/link';
import { connection } from 'next/server';
import { groupCitiesByRegion } from '@/lib/bfl/city-directory';
import { listPublishedPages } from '@/lib/pseo/load-page';
import { calculatorPaths, canonicalMetadata, clusterPaths, pseoPath } from '@/lib/pseo/urls';

const title = 'Банкротство физических лиц по городам';
const description = 'Выберите город, чтобы узнать, куда обращаться и какие сведения понадобятся для оценки процедуры.';
const path = clusterPaths.bfl_city;

export async function generateMetadata() {
  await connection();
  return { title: `${title} — Опора`, description, ...canonicalMetadata(path) };
}

export default async function BankruptcyDirectoryPage() {
  await connection();
  const regions = groupCitiesByRegion(await listPublishedPages('bfl_city'));

  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
      <p className="mt-3 max-w-2xl leading-relaxed text-slate-700">{description}</p>
      {regions.length > 0 ? (
        <div className="mt-8 gap-4 sm:columns-2 lg:columns-3">
          {regions.map(([region, cities]) => (
            <section key={region} className="mb-4 break-inside-avoid rounded-2xl border border-slate-200 bg-white p-4">
              <h2 className="text-lg font-semibold">{region}</h2>
              <ul className="mt-1">
                {cities.map(({ slug, cityName }) => (
                  <li key={slug}>
                    <Link href={pseoPath('bfl_city', slug)} prefetch={false} className="inline-flex min-h-11 items-center py-2 font-medium text-teal-800 hover:underline">
                      {cityName}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : <p className="mt-6 text-slate-700">Страницы городов пока недоступны.</p>}
      <Link href={calculatorPaths.bfl} className="mt-5 inline-flex min-h-11 items-center font-semibold text-teal-800 underline underline-offset-4">Проверить основания для банкротства</Link>
    </main>
  );
}
