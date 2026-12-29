import { listPublishedPages } from '@/lib/pseo/load-page';
import { calculatorPaths, pseoPath } from '@/lib/pseo/urls';
import { PseoTextLink } from './pseo-page';

const calculators = [
  { href: calculatorPaths.bfl, label: 'Калькулятор банкротства' },
  { href: calculatorPaths.mfo_cap, label: 'Переплата по займу' },
  { href: calculatorPaths.mfo_scoring, label: 'Подбор займа и онлайн-прескоринг шансов без паспорта' },
  { href: calculatorPaths.mfo_eligibility, label: 'Проверка условий онлайн-займа' },
  { href: calculatorPaths.fssp_pm, label: 'Калькулятор удержаний ФССП и сохранения ПМ (2027)' },
  { href: calculatorPaths.mfo_checker, label: 'Проверка МФО по реестру и чёрному списку ЦБ РФ' },
];

export async function GuideDirectory({ cluster, title }: { cluster: 'scenario' | 'calculator'; title: string }) {
  const pages = await listPublishedPages(cluster);
  const builtIns = cluster === 'calculator' ? calculators : [];
  const paths = new Set<string>(builtIns.map(({ href }) => href));
  const links = [...builtIns, ...pages.flatMap(({ slug, page }) => {
    const href = pseoPath(cluster, slug);
    return paths.has(href) ? [] : [{ href, label: page.h1 }];
  })];
  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
      {links.length ? (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {links.map(({ label, href }) => <li key={href} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3">
            <PseoTextLink href={href}>{label}</PseoTextLink>
          </li>)}
        </ul>
      ) : <p className="mt-4">Инструкции появятся здесь после публикации.</p>}
    </main>
  );
}
