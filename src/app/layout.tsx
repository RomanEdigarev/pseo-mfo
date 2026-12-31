import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { Scale } from 'lucide-react';
import { MetrikaCounter } from '@/components/metrika-counter';
import { SchemaSiteRoot } from '@/components/pseo/schema-page';
import { SiteHeaderSearch } from '@/components/site-header-search';
import { getMetrikaCounterId } from '@/lib/env';
import {
  calculatorPaths,
  clusterPaths,
  creditCardsHubPath,
  documentBuilderPath,
  newsHubPath,
  pseoPath,
  sitePaths,
} from '@/lib/pseo/urls';
import './globals.css';

export const metadata: Metadata = {
  title: 'Опора — разобраться с долгами',
  description: 'Сервис о долговой нагрузке, стоимости займов и банкротстве. Без ввода имени, телефона и паспортных данных.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#f7f8f5',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const metrikaCounterId = getMetrikaCounterId();
  return (
    <html lang="ru">
      <body>
        <SchemaSiteRoot />
        {metrikaCounterId !== null && <MetrikaCounter counterId={metrikaCounterId} />}
        <a href="#main" className="skip-link">Перейти к содержимому</a>
        <header className="site-header relative border-b border-slate-200 bg-[#f7f8f5]">
          <div className="page-container flex flex-wrap items-center justify-between gap-2 py-3.5 sm:gap-4 sm:py-5">
            <Link href="/" aria-label="Опора — главная" className="inline-flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900">
              <Scale aria-hidden="true" className="h-7 w-7 text-teal-800" />
              опора<span className="text-teal-700">.</span>
            </Link>
            <div className="flex items-center gap-2.5 sm:gap-4">
              <nav aria-label="Основная навигация" className="site-navigation flex flex-wrap gap-x-3 gap-y-2 text-sm font-medium text-slate-700 sm:gap-x-5">
                <Link href={clusterPaths.mfo_intent} className="font-semibold text-teal-900 hover:text-teal-700">Займы</Link>
                <Link href={creditCardsHubPath} className="font-semibold text-teal-900 hover:text-teal-700">Карты</Link>
                <Link href="/mfo" className="hover:text-teal-800 max-sm:hidden">Реестр МФО</Link>
                <Link href={newsHubPath} className="hover:text-teal-800 max-lg:hidden">Новости</Link>
                <Link href={clusterPaths.calculator} className="hover:text-teal-800 max-sm:hidden">Инструменты</Link>
                <Link href={clusterPaths.bfl_city} className="hover:text-teal-800 max-sm:hidden">Банкротство</Link>
                <Link href={sitePaths.about} className="site-navigation-about hover:text-teal-800 max-md:hidden">О сервисе</Link>
              </nav>
              <SiteHeaderSearch />
            </div>
          </div>
          <nav
            aria-label="Быстрые разделы"
            data-mobile-quick-nav
            className="border-t border-slate-200/80 bg-white/90 md:hidden"
          >
            <ul className="page-container flex flex-nowrap gap-1.5 overflow-x-auto py-1.5">
              {[
                { href: clusterPaths.mfo_intent, label: 'Займы' },
                { href: creditCardsHubPath, label: 'Карты' },
                { href: pseoPath('mfo_intent', 'posle-bankrotstva'), label: 'После БФЛ' },
                { href: '/mfo', label: 'Реестр ЦБ' },
                { href: newsHubPath, label: 'Новости' },
                { href: clusterPaths.calculator, label: 'Калькуляторы' },
              ].map((item) => (
                <li key={item.href} className="shrink-0">
                  <Link
                    href={item.href}
                    className="inline-flex min-h-9 items-center whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:border-teal-700 hover:bg-teal-50 hover:text-teal-900"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </header>
        {children}
        <footer className="mt-16 border-t border-slate-200 py-8 text-sm leading-relaxed text-slate-600">
          <div className="page-container grid gap-4 sm:grid-cols-[1fr_2fr]">
            <nav aria-label="Информация о сервисе" className="flex flex-wrap gap-x-5 gap-y-2 font-medium text-teal-800">
              <Link href={clusterPaths.calculator} className="hover:underline">Инструменты</Link>
              <Link href={calculatorPaths.fssp_pm} className="hover:underline">Калькулятор ФССП и ПМ</Link>
              <Link href={calculatorPaths.mfo_checker} className="hover:underline">Проверка МФО ЦБ</Link>
              <Link href="/mfo" className="hover:underline">Реестр МФО</Link>
              <Link href={newsHubPath} className="hover:underline">Новости</Link>
              <Link href={documentBuilderPath} className="hover:underline">Конструктор заявлений</Link>
              <Link href={sitePaths.researchReform2027} className="hover:underline">Реформа МФО 2027</Link>
              <Link href={clusterPaths.mfo_intent} className="hover:underline">Займы</Link>
              <Link href={clusterPaths.bfl_city} className="hover:underline">Банкротство</Link>
              <Link href={clusterPaths.scenario} className="hover:underline">Инструкции</Link>
              <Link href={sitePaths.about} className="hover:underline">Дисклеймер</Link>
              <Link href={sitePaths.methodology} className="hover:underline">Методология</Link>
              <Link href={sitePaths.privacy} className="hover:underline">Политика конфиденциальности</Link>
              <Link href={sitePaths.contacts} className="hover:underline">Контакты</Link>
            </nav>
            <div className="space-y-2">
              <p>«Опора» — информационный агрегатор. Сервис не является МФО, банком или иной кредитной организацией и не выдаёт займы. Материалы и расчёты носят справочный характер и не заменяют индивидуальную консультацию.</p>
              <a href="https://www.cbr.ru/microfinance/registry/" className="font-medium text-teal-800 underline underline-offset-2">Государственный реестр МФО Банка России</a>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
