import type { Metadata } from 'next';
import { connection } from 'next/server';
import Link from 'next/link';
import { MfoChecker } from '@/components/calculators/mfo-checker';
import { ProvenanceBadge } from '@/components/provenance-badge';
import { SchemaBreadcrumbs, SchemaPage, SchemaWebApplication } from '@/components/pseo/schema-page';
import { getCbrMarketSummary } from '@/lib/cbr/check-mfo';
import { getMetrikaCounterId } from '@/lib/env';
import { selectContextualOffers } from '@/lib/monetization/contextual-offers';
import { loadContextualOfferPool } from '@/lib/monetization/load-contextual-offers';
import {
  calculatorPaths,
  canonicalMetadata,
  clusterPaths,
  documentBuilderPath,
  documentBuilderPaths,
  sitePaths,
} from '@/lib/pseo/urls';

const numFmt = new Intl.NumberFormat('ru-RU');

const meta = {
  title: 'Проверка МФО по реестру и чёрному списку ЦБ РФ (2027)',
  description:
    'Бесплатная проверка МФО по официальному реестру и чёрному списку ЦБ РФ по ИНН, ОГРН, сайту или названию. Статус МФК/МКК и требования биометрии ЕБС-2027.',
} satisfies Metadata;

const FAQ_ITEMS = [
  {
    question: 'Как проверить МФО на легальность по реестру Банка России?',
    answer:
      'Введите в строку поиска ИНН (10 или 12 цифр), ОГРН (13 цифр), регистрационный номер из реестра ЦБ РФ, домен сайта или название компании. Инструмент одновременно проверяет Государственный реестр МФО (действующие и исключённые организации) и предупредительный список Банка России с признаками нелегальной деятельности.',
  },
  {
    question: 'Чем МФК отличается от МКК и как это влияет на биометрию ЕБС в 2027 году?',
    answer:
      'Микрофинансовые компании (МФК) имеют более высокий порог капитала и вправе выдавать физлицам займы до 1 млн ₽, а микрокредитные компании (МКК) — до 500 тыс. ₽. По ФЗ № 545-ФЗ обязательная биометрия ЕБС при выдаче онлайн-займов заработала для МФК с 1 марта 2026 года, а для МКК становится обязательной с 1 марта 2027 года. Без биометрии получить займ можно только при личном визите в офис.',
  },
  {
    question: 'Что делать, если сайта нет среди официальных доменов МФО в реестре ЦБ?',
    answer:
      'Даже если на сайте указаны реквизиты реальной МФО, но сам домен не совпадает с официальными сайтами из реестра ЦБ РФ, высок риск, что перед вами сайт-клон или платный сервис подбора займов (брокер). Переходите только на официальные домены из карточки организации в реестре ЦБ.',
  },
  {
    question: 'Как отличить легальную МФО от платного брокера подбора займов?',
    answer:
      'Легальная МФО выдаёт собственные деньги по договору потребительского займа, не берёт комиссию за подачу заявки и не подключает платные рекуррентные подписки за «подбор предложений». Платный брокер не входит в реестр МФО ЦБ РФ, просит привязать карту и регулярно списывает плату за рассылку анкеты.',
  },
  {
    question: 'Что означает статус «Организация исключена из реестра МФО»?',
    answer:
      'Исключение из реестра означает, что компания лишилась права выдавать новые микрозаймы. Однако ранее заключённые договоры займа продолжают действовать: долг не списывается автоматически и подлежит возврату компании или законному правопреемнику на прежних условиях.',
  },
  {
    question: 'Почему компания остаётся опасной, если в чёрном списке ЦБ РФ стоит отметка о закрытии?',
    answer:
      'В предупредительном списке Банка России встречаются проекты со статусом «закрыта / ликвидирована», однако организаторы нелегальных схем часто используют те же названия, домены-зеркала и Telegram-каналы повторно. Поэтому такие записи сохраняются в выдаче с красным предупреждением.',
  },
  {
    question: 'Можно ли проверить Telegram-канал или группу ВКонтакте на нелегального кредитора?',
    answer:
      'Да. Вставьте ссылку вида t.me/username, @username или vk.com/club... — инструмент проверит конкретный аккаунт или канал по массиву соцсетей из предупредительного списка Банка России, не смешивая его с корневыми доменами платформ.',
  },
  {
    question: 'Куда жаловаться, если вы столкнулись с нелегальным кредитором или платным брокером?',
    answer:
      'Зафиксируйте скриншоты сайта, реквизиты получателя списаний и направьте обращение в интернет-приёмную Банка России (cbr.ru/Reception/), а при несанкционированных списаниях — заблокируйте карту в банке и подайте заявление на отказ от платной подписки. Подготовить текст жалобы можно в нашем конструкторе заявлений.',
  },
] as const;

const GUIDE_STEPS = [
  {
    title: 'Сверьте статус в Государственном реестре МФО ЦБ РФ',
    detail:
      'У легального кредитора в карточке указан статус «Действующая МФК» или «Действующая МКК», регистрационный номер ЦБ РФ, ИНН и ОГРН. Если организация исключена из реестра — выдавать новые займы она не имеет права.',
  },
  {
    title: 'Проверьте точное совпадение домена сайта',
    detail:
      'Мошенники и брокеры часто копируют названия известных МФО, добавляя слова вроде «-online», «-zaim» или «-podbor». Оформляйте заявку только на домене, который прямо перечислен в поле официальных сайтов реестра ЦБ РФ.',
  },
  {
    title: 'Обратите внимание на требования биометрии ЕБС в 2026–2027 годах',
    detail:
      'Для МФК идентификация через ЕБС при онлайн-выдаче обязательна с 1 марта 2026 года, для МКК — с 1 марта 2027 года. Обещания перевести онлайн-займ «без ЕБС и проверок» после вступления нормы в силу — прямое указание на нелегала или брокера.',
  },
  {
    title: 'Проверьте отсутствие платных подписок за подбор',
    detail:
      'Перед вводом реквизитов карты прочитайте оферту под кнопкой оформления. Если там упоминается платная услуга «обработки заявки», «подбора предложений» или регулярные списания — перед вами не МФО, а брокер.',
  },
  {
    title: 'Проверьте сайт и соцсети по чёрному списку ЦБ РФ',
    detail:
      'Банк России ежедневно пополняет список нелегальных кредиторов и финансовых пирамид (более 28 тысяч записей, включая Telegram-каналы и группы соцсетей). Совпадение в этом списке означает высокий риск потери денег и персональных данных.',
  },
] as const;

function formatSyncedAt(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Europe/Moscow',
  }).format(date);
}

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  return { ...meta, ...canonicalMetadata(calculatorPaths.mfo_checker) };
}

export default async function CheckMfoPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const [summary, resolvedParams, offerPool] = await Promise.all([
    getCbrMarketSummary(),
    searchParams ? searchParams : Promise.resolve<Record<string, string | string[] | undefined>>({}),
    loadContextualOfferPool(),
  ]);

  const rawQ = resolvedParams.q;
  const initialQuery = typeof rawQ === 'string' ? rawQ.slice(0, 120) : '';
  const h1 = 'Проверка МФО по реестру и чёрному списку ЦБ РФ';
  const syncedDateLabel = formatSyncedAt(summary?.syncedAt ?? null);
  const verifiedAtDate = summary?.syncedAt ? summary.syncedAt.slice(0, 10) : '2026-12-29';
  const fallbackOffers = selectContextualOffers(offerPool, 'mfo_alternative', 3);
  const metrikaCounterId = getMetrikaCounterId();

  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <SchemaWebApplication
        name={h1}
        description={meta.description}
        path={calculatorPaths.mfo_checker}
      />
      <SchemaPage title={meta.title} description={meta.description} faq={FAQ_ITEMS} />
      <SchemaBreadcrumbs
        items={[
          { name: 'Главная', path: '/' },
          { name: 'Калькуляторы', path: clusterPaths.calculator },
          { name: 'Проверка МФО по реестру ЦБ РФ', path: calculatorPaths.mfo_checker },
        ]}
      />

      <nav aria-label="Хлебные крошки" className="text-sm text-slate-600">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-teal-900 hover:underline">
              Главная
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href={clusterPaths.calculator} className="hover:text-teal-900 hover:underline">
              Калькуляторы
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="font-medium text-slate-900">
            Проверка МФО по ЦБ РФ
          </li>
        </ol>
      </nav>

      <header className="mt-4 max-w-4xl">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">{h1}</h1>

        <section
          aria-label="Главное за 15 секунд"
          className="mt-4 rounded-xl border border-teal-800/15 bg-teal-50 p-4 text-sm leading-relaxed text-slate-800 sm:text-base"
        >
          <p className="font-semibold text-teal-950">Главное за 15 секунд</p>
          <p className="mt-1">
            Проверить легальность микрофинансовой организации можно по <strong>ИНН, ОГРН, регномеру ЦБ, домену или названию</strong>:
            сервис сопоставляет запрос сразу с Государственным реестром МФО (действующие и исключённые) и
            предупредительным списком нелегальных кредиторов Банка России. Для <strong>МФК</strong> онлайн-выдача
            требует биометрию ЕБС с <strong>1 марта 2026 года</strong>, для <strong>МКК</strong> — с{' '}
            <strong>1 марта 2027 года</strong>.
          </p>
        </section>
      </header>

      {/* Интерактивная форма проверки (выше линии сгиба) */}
      <MfoChecker
        initialQuery={initialQuery}
        partnerMfoOffers={offerPool.mfoOffers}
        fallbackOffers={fallbackOffers}
        metrikaCounterId={metrikaCounterId}
      />

      {/* SSR-виджет «Срез рынка МФО по данным ЦБ РФ» */}
      <section
        aria-labelledby="cbr-market-snapshot"
        className="mt-10 max-w-4xl rounded-2xl border border-slate-200 bg-white p-4 sm:p-6"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="cbr-market-snapshot" className="text-xl font-semibold text-slate-900">
            Срез рынка МФО по данным Банка России
          </h2>
          {syncedDateLabel && (
            <span className="text-xs font-medium text-slate-500">
              Обновлено по фидам ЦБ РФ: {syncedDateLabel}
            </span>
          )}
        </div>

        {summary ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
              <p className="text-xs font-medium text-emerald-900">Действующие МФК</p>
              <p className="mt-1 text-2xl font-bold text-emerald-950">
                {numFmt.format(summary.activeMfkCount)}
              </p>
              <p className="mt-0.5 text-xs text-slate-600">ЕБС онлайн с 01.03.2026</p>
            </div>
            <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3.5">
              <p className="text-xs font-medium text-teal-900">Действующие МКК</p>
              <p className="mt-1 text-2xl font-bold text-teal-950">
                {numFmt.format(summary.activeMkkCount)}
              </p>
              <p className="mt-0.5 text-xs text-slate-600">ЕБС онлайн с 01.03.2027</p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
              <p className="text-xs font-medium text-amber-900">Исключённые МФО</p>
              <p className="mt-1 text-2xl font-bold text-amber-950">
                {numFmt.format(summary.excludedCount)}
              </p>
              <p className="mt-0.5 text-xs text-slate-600">Новые займы запрещены</p>
            </div>
            <div className="rounded-xl border border-red-200 bg-red-50/60 p-3.5">
              <p className="text-xs font-medium text-red-900">Чёрный список ЦБ РФ</p>
              <p className="mt-1 text-2xl font-bold text-red-950">
                {numFmt.format(summary.warningListCount)}
              </p>
              <p className="mt-0.5 text-xs text-slate-600">Нелегальные проекты и сайты</p>
            </div>
          </div>
        ) : (
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            Счётчики действующих МФК/МКК, исключённых компаний и записей предупредительного списка
            автоматически синхронизируются с официальными открытыми файлами Банка России (`list_MFO.xlsx`
            и `BlackList.xml`) раз в сутки.
          </p>
        )}
      </section>

      <div className="mt-10 max-w-4xl space-y-10">
        {/* Гайд 2027 */}
        <section aria-labelledby="mfo-guide-2027">
          <h2 id="mfo-guide-2027" className="text-2xl font-semibold">
            Как отличить МФО от платного брокера и нелегала в 2027 году
          </h2>
          <ol className="mt-4 space-y-3">
            {GUIDE_STEPS.map((step, index) => (
              <li key={step.title} className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="font-semibold text-slate-900">
                  {index + 1}. {step.title}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-slate-700">{step.detail}</p>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-sm text-slate-700">
            Подробный разбор всех ограничений 545-ФЗ — в нашем{' '}
            <Link
              href={sitePaths.researchReform2027}
              className="font-semibold text-teal-800 underline underline-offset-4"
            >
              исследовании реформы МФО 2026–2027
            </Link>
            . Если платный брокер уже списал деньги с карты — соберите{' '}
            <Link
              href={documentBuilderPaths['vozvrat-podpiski-brokera']}
              className="font-semibold text-teal-800 underline underline-offset-4"
            >
              заявление на возврат подписки и чарджбэк (Word / PDF)
            </Link>{' '}
            или откройте{' '}
            <Link
              href={documentBuilderPath}
              className="font-semibold text-teal-800 underline underline-offset-4"
            >
              все шаблоны конструктора заявлений
            </Link>
            .
          </p>
        </section>

        {/* FAQ */}
        <section aria-labelledby="mfo-checker-faq">
          <h2 id="mfo-checker-faq" className="text-2xl font-semibold">
            Частые вопросы о проверке МФО
          </h2>
          <div className="mt-3 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
            {FAQ_ITEMS.map(({ question, answer }) => (
              <details key={question} className="px-4 sm:px-6">
                <summary className="min-h-11 cursor-pointer py-3 font-semibold text-teal-900">
                  {question}
                </summary>
                <p className="pb-4 text-sm leading-relaxed text-slate-700">{answer}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Дисклеймер и Provenance */}
        <div className="space-y-3">
          <ProvenanceBadge verifiedAt={verifiedAtDate} />
          <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
            Источник данных: открытые официальные реестры Банка России — Государственный реестр
            микрофинансовых организаций (
            <a
              href="https://cbr.ru/microfinance/registry/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              cbr.ru/microfinance/registry
            </a>
            ) и Список компаний с выявленными признаками нелегальной деятельности на финансовом рынке (
            <a
              href="https://cbr.ru/inside/warning-list/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              cbr.ru/inside/warning-list
            </a>
            ). Данные обновляются автоматически раз в сутки. Результат проверки носит справочный характер
            и не является официальным заключением Банка России; перед подписанием договора сверьте
            актуальный статус на сайте регулятора.
          </p>
        </div>
      </div>
    </main>
  );
}
