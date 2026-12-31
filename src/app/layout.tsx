import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { Scale } from 'lucide-react';
import { MetrikaCounter } from '@/components/metrika-counter';
import { SchemaSiteRoot } from '@/components/pseo/schema-page';
import { getMetrikaCounterId } from '@/lib/env';
import {
  calculatorPaths,
  clusterPaths,
  documentBuilderPath,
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
        <header className="site-header border-b border-slate-200">
          <div className="page-container flex flex-wrap items-center justify-between gap-4 py-5">
            <Link href="/" aria-label="Опора — главная" className="inline-flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900">
              <Scale aria-hidden="true" className="h-7 w-7 text-teal-800" />
              опора<span className="text-teal-700">.</span>
            </Link>
            <nav aria-label="Основная навигация" className="site-navigation flex flex-wrap gap-x-3 gap-y-2 text-sm font-medium text-slate-600 sm:gap-x-5">
              <Link href={clusterPaths.calculator} className="hover:text-teal-800">Инструменты</Link>
              <Link href={clusterPaths.mfo_intent} className="hover:text-teal-800">Займы</Link>
              <Link href={clusterPaths.bfl_city} className="hover:text-teal-800">Банкротство</Link>
              <Link href={sitePaths.about} className="site-navigation-about hover:text-teal-800">О сервисе</Link>
            </nav>
          </div>
        </header>
        {children}
        <footer className="mt-16 border-t border-slate-200 py-8 text-sm leading-relaxed text-slate-600">
          <div className="page-container grid gap-4 sm:grid-cols-[1fr_2fr]">
            <nav aria-label="Информация о сервисе" className="flex flex-wrap gap-x-5 gap-y-2 font-medium text-teal-800">
              <Link href={clusterPaths.calculator} className="hover:underline">Инструменты</Link>
              <Link href={calculatorPaths.fssp_pm} className="hover:underline">Калькулятор ФССП и ПМ</Link>
              <Link href={calculatorPaths.mfo_checker} className="hover:underline">Проверка МФО ЦБ</Link>
              <Link href="/mfo" className="hover:underline">Реестр МФО</Link>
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
