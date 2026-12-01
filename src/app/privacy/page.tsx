import { connection } from 'next/server';
import { canonicalMetadata, sitePaths } from '@/lib/pseo/urls';

export async function generateMetadata() {
  await connection();
  return {
    title: 'Политика конфиденциальности — Опора',
    description: 'Какие данные обрабатываются в калькуляторах Опоры и что происходит при переходе на сайт партнёра.',
    ...canonicalMetadata(sitePaths.privacy),
  };
}

export default function PrivacyPage() {
  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Политика конфиденциальности</h1>
      <div className="mt-5 max-w-3xl space-y-7 leading-relaxed text-slate-700">
        <section aria-labelledby="calculator-data">
          <h2 id="calculator-data" className="text-2xl font-semibold text-slate-900">Ответы в калькуляторах</h2>
          <p className="mt-2">Калькуляторы и скоринг работают анонимно и без регистрации. При расчётах сервис не запрашивает и не собирает фамилию, имя, отчество, номер телефона или паспортные данные. Ответы и результаты обрабатываются в браузере без отправки на сервер сервиса. Технические данные посещений описаны ниже с учётом Федерального закона № 152-ФЗ «О персональных данных».</p>
        </section>
        <section aria-labelledby="technical-data">
          <h2 id="technical-data" className="text-2xl font-semibold text-slate-900">Посещения страниц</h2>
          <p className="mt-2">При открытии страницы браузер передаёт серверу технические данные запроса, например IP-адрес и сведения о браузере. Если подключена Яндекс Метрика, счётчик использует cookie и получает сведения о посещённых страницах и рекламных метках. При завершении расчёта передаётся только название события. Ответы и результаты расчёта в Метрику не передаются.</p>
        </section>
        <section aria-labelledby="partner-data">
          <h2 id="partner-data" className="text-2xl font-semibold text-slate-900">Переходы к партнёрам</h2>
          <p className="mt-2">При переходе по рекламной ссылке сервис сохраняет служебный идентификатор перехода, страницу, позицию предложения и метку источника. Партнёрская сеть может вернуть идентификатор целевого действия, его статус и сумму вознаграждения.</p>
          <p className="mt-2">При входе с объявления пилота сервис на 30 минут сохраняет в cookie общий код кампании. При переходе к МФО сервис записывает этот код вместе с переходом.</p>
          <p className="mt-2">Заявка оформляется на сайте партнёра. Там действуют его правила обработки данных. Перед заполнением заявки ознакомьтесь с ними.</p>
        </section>
      </div>
    </main>
  );
}
