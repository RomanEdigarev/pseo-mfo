import Link from 'next/link';
import { connection } from 'next/server';
import { ZaimyHubShowcase } from '@/components/mfo/zaimy-hub-showcase';
import { ProvenanceBadge } from '@/components/provenance-badge';
import { SchemaBreadcrumbs } from '@/components/pseo/schema-page';
import { getMetrikaCounterId } from '@/lib/env';
import { getMfoDirectoryStats } from '@/lib/mfo/directory-store';
import { groupLoanIntents, type LoanDirectoryItem } from '@/lib/mfo/intent-directory';
import { loadShowcaseOffers, loadZaimyDirectoryPages } from '@/lib/mfo/load-showcase-offers';
import { formatVerifiedDate } from '@/lib/mfo/offer-match-facts';
import {
  calculatorPaths,
  canonicalMetadata,
  clusterPaths,
  creditCardsHubPath,
  pseoPath,
} from '@/lib/pseo/urls';

const title = 'Займы онлайн по сумме, сроку и способу получения';
const description =
  'Подборки микрозаймов по сумме и сроку, с переводом по СБП, акцией 0%, картами с грейс-периодом, рефинансированием и для нерезидентов СНГ.';
const path = clusterPaths.mfo_intent;

const QUICK_CHIPS = [
  { href: pseoPath('mfo_intent', 'pod-0-procentov'), label: '0% первый заём' },
  { href: pseoPath('mfo_intent', 'posle-bankrotstva'), label: 'После банкротства' },
  { href: pseoPath('mfo_intent', 's-vysokim-odobreniem'), label: 'С высоким одобрением' },
  { href: pseoPath('mfo_intent', 'po-sbp'), label: 'По СБП' },
  { href: pseoPath('mfo_intent', 'bez-zvonkov'), label: 'Без звонков' },
  { href: creditCardsHubPath, label: 'Кредитные карты' },
  { href: pseoPath('mfo_intent', 'novye-mfo-2026'), label: 'Новые МФО' },
] as const;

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
            className="inline-flex min-h-11 w-full items-center break-words py-2 text-sm font-medium text-teal-800 hover:underline sm:text-base"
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
  const [pages, { mfoOffers, creditCards }, directoryStats] = await Promise.all([
    loadZaimyDirectoryPages(),
    loadShowcaseOffers(),
    Promise.resolve(getMfoDirectoryStats()),
  ]);

  const groups = groupLoanIntents(pages);
  const metrikaCounterId = getMetrikaCounterId();
  const formattedDate = formatVerifiedDate(directoryStats.lastVerifiedAt) ?? directoryStats.lastVerifiedAt;

  return (
    <main id="main" data-loan-intent className="page-container pt-4 pb-8 sm:py-10">
      <SchemaBreadcrumbs
        items={[
          { name: 'Главная', path: '/' },
          { name: 'Займы', path },
        ]}
      />

      <header className="mt-2">
        <h1 className="text-2xl font-semibold leading-tight tracking-tight text-slate-900 sm:text-4xl lg:text-5xl">
          {title}
        </h1>
        <p
          data-zaimy-hub-freshness
          className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm"
        >
          Сверено с реестром ЦБ РФ и BlackList: <strong>{formattedDate}</strong>
          {mfoOffers.length > 0 && (
            <>
              {' '}· <strong>{mfoOffers.length}</strong> онлайн-программ МФО
            </>
          )}
          {creditCards.length > 0 && (
            <>
              {' '}· <strong>{creditCards.length}</strong> кредитных карт
            </>
          )}{' '}
          · <strong>{directoryStats.activeTotal.toLocaleString('ru-RU')}</strong> действующих МФО в реестре ЦБ
        </p>

        {/* Компактная полоса быстрых чипсов-подборок */}
        <nav aria-label="Популярные подборки займов" className="mt-3 max-w-full min-w-0">
          <ul className="flex flex-nowrap gap-2 overflow-x-auto py-1 sm:flex-wrap">
            {QUICK_CHIPS.map((chip) => (
              <li key={chip.href} className="shrink-0">
                <Link
                  href={chip.href}
                  className="inline-flex min-h-10 items-center whitespace-nowrap rounded-full border border-teal-800/25 bg-white px-3.5 text-xs font-semibold text-teal-950 transition hover:border-teal-800 hover:bg-teal-50/70 sm:min-h-11 sm:text-sm"
                >
                  {chip.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      {/* Полная рабочая витрина офферов сразу под чипсами */}
      <ZaimyHubShowcase
        mfoOffers={mfoOffers}
        creditCards={creditCards}
        metrikaCounterId={metrikaCounterId}
      />

      <ProvenanceBadge verifiedAt={directoryStats.lastVerifiedAt} className="mt-6 max-w-3xl" />

      {/* Рубрикатор всех индексируемых подкатегорий /zaimy/* ниже витрины */}
      <section
        aria-labelledby="zaimy-categories-heading"
        data-zaimy-categories-rubricator
        className="mt-10 border-t border-slate-200 pt-8"
      >
        <h2
          id="zaimy-categories-heading"
          className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl"
        >
          Подборки по сумме, сроку, способу получения и требованиям
        </h2>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
          {description}
        </p>

        {groups.length > 0 ? (
          <div className="mt-5 grid items-start gap-4 md:grid-cols-2">
            {groups.map(({ key, title: groupTitle, items }) => {
              if (key === 'cis') {
                const ruItems = items.filter((item) => !item.locale || item.locale === 'ru');
                const nonRuItems = items.filter((item): item is LoanDirectoryItem & { locale: 'uz' | 'tg' | 'ky' } =>
                  item.locale === 'uz' || item.locale === 'tg' || item.locale === 'ky');
                return (
                  <section key={key} aria-labelledby={key} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
                    <h3 id={key} className="text-lg font-semibold text-slate-900">{groupTitle}</h3>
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
                              {`${label} · ${locale.toUpperCase()}`}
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
                  <h3 id={key} className="text-lg font-semibold text-slate-900">{groupTitle}</h3>
                  {renderLinksList(items)}
                </section>
              );
            })}
          </div>
        ) : (
          <p className="mt-6 text-slate-700">Подборки пока недоступны.</p>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Link
            href={calculatorPaths.mfo_scoring}
            className="inline-flex min-h-11 items-center font-semibold text-teal-800 underline underline-offset-4"
          >
            Открыть калькулятор подбора займа и прескоринг →
          </Link>
          <Link
            href="/mfo"
            className="inline-flex min-h-11 items-center font-semibold text-teal-800 underline underline-offset-4"
          >
            Открыть полный справочник реестра МФО ЦБ РФ →
          </Link>
        </div>
      </section>
    </main>
  );
}
