import Link from 'next/link';
import { getRelatedIntents } from '@/lib/mfo/related-intents';
import { listPublishedPages } from '@/lib/pseo/load-page';
import type { PublishedPage } from '@/lib/pseo/page-record';
import { calculatorPaths, clusterPaths, pseoPath } from '@/lib/pseo/urls';

const links = 'inline-flex min-h-11 items-center py-2 font-medium text-teal-800 underline underline-offset-4 hover:text-teal-950';

export async function LoanIntentLinks({ page, slug }: { page: PublishedPage; slug: string }) {
  const { amounts, methods } = getRelatedIntents({ page, slug }, await listPublishedPages('mfo_intent'));
  const groups = [
    { title: 'Займы на близкую сумму', items: amounts },
    { title: 'Займы по способу получения', items: methods },
  ];
  return (
    <nav aria-label="Связанные страницы" className="mt-10 max-w-3xl space-y-6 border-t border-slate-200 pt-6">
      <Link href={clusterPaths.mfo_intent} className={links}>Все подборки займов</Link>
      {groups.filter(({ items }) => items.length > 0).map(({ title, items }) => (
        <section key={title}>
          <h2 className="text-xl font-semibold">{title}</h2>
          <ul className="mt-1">
            {items.map(({ slug, h1 }) => (
              <li key={slug}><Link href={pseoPath('mfo_intent', slug)} className={links}>{h1}</Link></li>
            ))}
          </ul>
        </section>
      ))}
      <section>
        <h2 className="text-xl font-semibold">Калькуляторы для проверки долга</h2>
        <ul className="mt-1">
          <li><Link href={calculatorPaths.mfo_cap} className={links}>Проверить переплату по микрозайму</Link></li>
          <li><Link href={calculatorPaths.bfl} className={links}>Проверить основания для банкротства</Link></li>
        </ul>
      </section>
    </nav>
  );
}
