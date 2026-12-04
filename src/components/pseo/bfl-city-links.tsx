import Link from 'next/link';
import { getNearbyCities } from '@/lib/bfl/city-directory';
import { listPublishedPages } from '@/lib/pseo/load-page';
import type { PublishedPage } from '@/lib/pseo/page-record';
import { clusterPaths, pseoPath } from '@/lib/pseo/urls';

const linkClass = 'inline-flex min-h-11 items-center py-2 font-medium text-teal-800 underline underline-offset-4 hover:text-teal-950';

export async function BflCityLinks({ slug, page }: { slug: string; page: PublishedPage }) {
  const neighbors = getNearbyCities({ slug, page }, await listPublishedPages('bfl_city'));
  return (
    <nav aria-label="Банкротство по городам" className="mt-10 max-w-3xl border-t border-slate-200 pt-6">
      {neighbors.length > 0 && (
        <>
          <h2 className="text-xl font-semibold">Банкротство в ближайших городах</h2>
          <ul className="mt-1 flex flex-wrap gap-x-5">
            {neighbors.map(({ slug, cityName }) => (
              <li key={slug}><Link href={pseoPath('bfl_city', slug)} className={linkClass}>{cityName}</Link></li>
            ))}
          </ul>
        </>
      )}
      <Link href={clusterPaths.bfl_city} className={linkClass}>Все города</Link>
    </nav>
  );
}
