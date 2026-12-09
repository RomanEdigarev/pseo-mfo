import { connection } from 'next/server';
import Link from 'next/link';
import { SchemaBreadcrumbs } from '@/components/pseo/schema-page';
import { canonicalMetadata, sitePaths } from '@/lib/pseo/urls';

export async function generateMetadata() {
  await connection();
  return {
    title: 'О сервисе и дисклеймер — Опора',
    description: 'Как работают калькуляторы Опоры, что означают их результаты и как устроены партнёрские предложения.',
    ...canonicalMetadata(sitePaths.about),
  };
}

export default function AboutPage() {
  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <SchemaBreadcrumbs items={[
        { name: 'Главная', path: '/' },
        { name: 'О сервисе', path: sitePaths.about },
      ]} />
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">О сервисе «Опора»</h1>
      <div className="mt-5 max-w-3xl space-y-7 leading-relaxed text-slate-700">
        <p>«Опора» помогает разобраться в долговой нагрузке, сравнить условия микрозаймов и предварительно оценить варианты банкротства. Инструменты доступны без регистрации.</p>
        <section aria-labelledby="editorial-process">
          <h2 id="editorial-process" className="text-2xl font-semibold text-slate-900">Кто готовит материалы и как проверяются расчёты</h2>
          <p className="mt-2">Материалы и справочники сервиса готовит редакция информационного проекта «Опора» без вымышленных экспертов и скрытых оценок. Работа разделена на три проверяемых контура:</p>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            <li><strong>Расчёты по законам:</strong> детерминированные формулы 353-ФЗ, 545-ФЗ, 41-ФЗ, 161-ФЗ и 127-ФЗ реализованы в коде калькуляторов и покрыты автоматическими тестами на пограничных значениях.</li>
            <li><strong>Условия кредиторов:</strong> суммы, сроки, ПСК, акции 0% и реквизиты сверяются с официальными документами кредиторов и реестром Банка России.</li>
            <li><strong>Текстовые пояснения:</strong> языковые модели могут использоваться только для подготовки черновиков с обязательной редакционной проверкой фактов, дат вступления законов в силу и расчётных примеров.</li>
          </ul>
        </section>
        <section aria-labelledby="review">
          <h2 id="review" className="text-2xl font-semibold text-slate-900">Проверка материалов</h2>
          <p className="mt-2">Редакционная сверка нормативных источников проведена <time dateTime="2026-12-07">7 декабря 2026 года</time>. Для материалов о займах проверены даты и условия применения 353-ФЗ, 545-ФЗ и 161-ФЗ по разъяснениям Банка России. Расчёты проверяются автоматическими тестами на пограничных значениях.</p>
          <p className="mt-2"><Link href={sitePaths.methodology} className="font-medium text-teal-900 underline underline-offset-2">Методология и источники</Link></p>
        </section>
        <section aria-labelledby="disclaimer">
          <h2 id="disclaimer" className="text-2xl font-semibold text-slate-900">Дисклеймер</h2>
          <p className="mt-2">Материалы и результаты расчётов носят справочный характер. Оценка переплаты зависит от условий договора и введённых данных. Для решения по конкретной ситуации может понадобиться консультация юриста.</p>
          <p className="mt-2">Решение о выдаче займа и окончательных условиях принимает кредитор. Результат процедуры банкротства зависит от обстоятельств дела и решения уполномоченного органа.</p>
        </section>
        <section aria-labelledby="offers">
          <h2 id="offers" className="text-2xl font-semibold text-slate-900">Партнёрские предложения</h2>
          <p className="mt-2">Партнёрские предложения помечены как реклама. Сервис может получить вознаграждение за целевое действие у партнёра. Актуальные условия и порядок оформления уточняйте у организации, указанной в карточке.</p>
        </section>
      </div>
    </main>
  );
}
