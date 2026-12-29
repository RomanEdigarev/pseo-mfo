import type { Metadata } from 'next';
import { connection } from 'next/server';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { LoanPrescoring } from '@/components/calculators/loan-prescoring';
import { ProvenanceBadge } from '@/components/provenance-badge';
import { SchemaBreadcrumbs, SchemaPage, SchemaWebApplication } from '@/components/pseo/schema-page';
import { loadPrescoringOfferCatalog } from '@/lib/calculators/load-prescoring-offers';
import { getMetrikaCounterId } from '@/lib/env';
import { calculatorPaths, canonicalMetadata, clusterPaths } from '@/lib/pseo/urls';

const meta = {
  title: 'Подбор займа и онлайн-оценка шансов на одобрение (прескоринг)',
  description:
    'Бесплатный прескоринг и подбор займа онлайн без паспорта и запросов в БКИ: проверка ПДН, самозапрета, 161-ФЗ, ЕБС и 545-ФЗ, what-if расчёт суммы и срока.',
} satisfies Metadata;

const SCORING_FACTORS_TABLE = [
  {
    factor: 'Кредитная история',
    maxPoints: 26,
    note: 'Закрытые кредиты без просрочек дают максимум; открытая просрочка > 30 дн. обнуляет балл и в паре с арестом ФССП/высоким ПДН активирует комбинированный потолок.',
  },
  {
    factor: 'Расчётный ПДН (нагрузка)',
    maxPoints: 22,
    note: 'Пороги ЦБ РФ: до 35% (максимум), 35–50% (норма), 50–80% (риск снижения лимита), выше 80% (жёсткие макропруденциальные лимиты МФО и банков).',
  },
  {
    factor: 'Исполнительные производства ФССП',
    maxPoints: 14,
    note: 'Отсутствие долгов в базе приставов повышает оценку; арест счетов и крупные ИП резко снижают вероятность одобрения.',
  },
  {
    factor: 'Активные займы в других МФО',
    maxPoints: 12,
    note: 'Наличие 2 и более действующих микрозаймов указывает на долговую спираль и пересекается с поэтапными лимитами 545-ФЗ.',
  },
  {
    factor: 'Занятость и стабильность дохода',
    maxPoints: 10,
    note: 'Официальный доход, пенсия и самозанятость оцениваются выше неофициального заработка.',
  },
  {
    factor: 'Соотношение суммы к доходу',
    maxPoints: 8,
    note: 'Запрос до 15 000 ₽ и не выше 35% месячного дохода проходит скоринг значительно проще крупных сумм.',
  },
  {
    factor: 'Идентификация (Госуслуги и карта РФ)',
    maxPoints: 8,
    note: 'Подтверждённые Госуслуги и именная карта российского банка — базовое требование для легального онлайн-перевода.',
  },
] as const;

const FAQ_ITEMS = [
  {
    question: 'Влияет ли онлайн-прескоринг на кредитную историю в БКИ?',
    answer:
      'Нет. Оценка выполняется локально в вашем браузере без ввода ФИО, паспорта и номера телефона и без отправки запросов в бюро кредитных историй (НБКИ, ОКБ, Скоринг Бюро). На кредитный рейтинг это никак не влияет.',
  },
  {
    question: 'Гарантирует ли высокий балл прескоринга одобрение в МФО или банке?',
    answer:
      'Нет. Прескоринг показывает ориентировочный диапазон готовности по открытым правилам ЦБ РФ (ПДН, 545-ФЗ, ЕБС) и типовым критериям рынка. Окончательное решение и реальную вероятность одобрения определяет исключительно сама МФО, МКК или банк после проверки БКИ и собственного скоринга.',
  },
  {
    question: 'Что такое ПДН и почему пороги 50% и 80% так важны?',
    answer:
      'Показатель долговой нагрузки (ПДН) — отношение всех ежемесячных платежей по кредитам и займам (включая новый) к вашему доходу. Банк России устанавливает макропруденциальные лимиты для МФО и банков: при ПДН выше 50% и особенно выше 80% доля разрешённых выдач сильно ограничена, поэтому кредиторы чаще отказывают или снижают сумму.',
  },
  {
    question: 'Как биометрия ЕБС влияет на онлайн-займы в 2026–2027 годах?',
    answer:
      'По ФЗ № 545-ФЗ обязательная идентификация через Единую биометрическую систему (ЕБС) при дистанционной выдаче в МФК действует с 1 марта 2026 года, а для всех МКК становится обязательной с 1 марта 2027 года. Без ЕБС легально получить займ можно только очно в офисе либо оформив банковскую кредитную карту.',
  },
  {
    question: 'Что меняется по 545-ФЗ с 1 апреля 2027 года (правило «один дорогой заём»)?',
    answer:
      'С 1 апреля 2027 года вступает ограничение на одновременное оформление займов с ПСК свыше 100% годовых и вводится 3-дневный период охлаждения после погашения такого займа. Если у вас уже есть действующий дорогой заём, в новом онлайн-займе в другой МФО обязаны отказать.',
  },
  {
    question: 'Почему при активном самозапрете или блокировке по 161-ФЗ оценка падает почти до нуля?',
    answer:
      'Самозапрет на кредиты (ФЗ № 31-ФЗ) юридически запрещает легальным МФО и банкам заключать договор — сначала нужно снять его через Госуслуги (запрет снимается через 2 дня). Ограничение по базе ЦБ ФинЦЕРТ (161-ФЗ) блокирует дистанционные переводы до подачи заявления на исключение.',
  },
  {
    question: 'Как быстро повысить шансы перед подачей заявки?',
    answer:
      'Воспользуйтесь блоком What-if прямо в карточке результата: уменьшение запрашиваемой суммы (например, до 10 000–15 000 ₽) резко снижает расчётный ПДН. Также помогает сдача биометрии в ЕБС, погашение мелких штрафов ФССП и закрытие лишних активных МФО.',
  },
] as const;

function parsePositiveInt(raw: string | string[] | undefined): number | undefined {
  const str = Array.isArray(raw) ? raw[0] : raw;
  if (!str) return undefined;
  const parsed = Number.parseInt(str, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  return { ...meta, ...canonicalMetadata(calculatorPaths.mfo_scoring) };
}

export default async function MfoScoringPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const [resolvedParams, offers] = await Promise.all([
    searchParams ? searchParams : Promise.resolve<Record<string, string | string[] | undefined>>({}),
    loadPrescoringOfferCatalog(),
  ]);
  const initialAmountRub = parsePositiveInt(resolvedParams.amount);
  const initialTermDays = parsePositiveInt(resolvedParams.term);
  const todayIso = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
  const metrikaCounterId = getMetrikaCounterId();
  const h1 = 'Подбор займа и онлайн-оценка шансов на одобрение (прескоринг)';

  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <SchemaWebApplication
        name={h1}
        description={meta.description}
        path={calculatorPaths.mfo_scoring}
      />
      <SchemaPage title={meta.title} description={meta.description} faq={FAQ_ITEMS} />
      <SchemaBreadcrumbs
        items={[
          { name: 'Главная', path: '/' },
          { name: 'Калькуляторы', path: clusterPaths.calculator },
          { name: 'Подбор займа и прескоринг', path: calculatorPaths.mfo_scoring },
        ]}
      />

      <Link
        href={clusterPaths.calculator}
        className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-teal-800 hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> Все калькуляторы и инструменты
      </Link>

      <header className="mt-3 max-w-4xl">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">{h1}</h1>

        <section
          aria-label="Главное за 15 секунд"
          className="mt-4 rounded-xl border border-teal-800/15 bg-teal-50 p-4 text-sm leading-relaxed text-slate-800 sm:text-base"
        >
          <p className="font-semibold text-teal-950">Главное за 15 секунд</p>
          <p className="mt-1">
            Прескоринг оценивает профиль в 2 слоя прямо в браузере — без ФИО, паспорта и запросов в
            БКИ: сначала проверяет жёсткие стоп-факторы 2026–2027 (самозапрет, база ЦБ 161-ФЗ,
            биометрия ЕБС с <strong>01.03.2027</strong>, лимит 545-ФЗ с <strong>01.04.2027</strong>,
            банкротство), затем считает <strong>7 весовых факторов на 100 баллов</strong> и
            расчётный <strong>ПДН</strong> с интерактивным подбором оптимальной суммы и срока.
          </p>
        </section>
      </header>

      {/* Интерактивный 2-слойный прескоринг */}
      <LoanPrescoring
        todayIso={todayIso}
        metrikaCounterId={metrikaCounterId}
        initialAmountRub={initialAmountRub}
        initialTermDays={initialTermDays}
        offers={offers}
      />

      <div className="mt-10 max-w-4xl space-y-10">
        {/* Таблица 7 факторов и правил ЦБ 2026-2027 */}
        <section aria-labelledby="scoring-factors-heading">
          <h2 id="scoring-factors-heading" className="text-2xl font-semibold">
            7 факторов прескоринга и правила Банка России (2026–2027)
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-700">
            Сумма весов 7 факторов составляет ровно <strong>100 баллов</strong>. Поверх них
            применяются регуляторные потолки ЦБ РФ: самозапрет (<strong>0/100</strong>), база
            161-ФЗ и банкротство (до <strong>5/100</strong>), отсутствие именной карты РФ и активный
            лимит 545-ФЗ с 01.04.2027 (до <strong>10/100</strong>), отсутствие ЕБС с 01.03.2027 (до{' '}
            <strong>15/100</strong>).
          </p>

          <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full min-w-[540px] border-collapse text-left text-sm">
              <thead className="bg-teal-50 text-slate-900">
                <tr>
                  <th scope="col" className="p-3 font-semibold">Фактор оценки</th>
                  <th scope="col" className="p-3 text-right font-semibold">Макс. балл</th>
                  <th scope="col" className="p-3 font-semibold">Как учитывается в модели</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {SCORING_FACTORS_TABLE.map((row) => (
                  <tr key={row.factor} className="align-top">
                    <td className="p-3 font-medium text-slate-900">{row.factor}</td>
                    <td className="p-3 text-right font-semibold text-teal-900">{row.maxPoints}</td>
                    <td className="p-3 text-xs leading-relaxed text-slate-700">{row.note}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-semibold">
                  <td className="p-3 text-slate-900">Итого по 7 факторам</td>
                  <td className="p-3 text-right text-teal-950">100</td>
                  <td className="p-3 text-xs text-slate-600">
                    Далее применяется потолок слоя 1 (стоп-факторы, гражданство и комбинированный риск)
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* FAQ */}
        <section aria-labelledby="prescoring-faq-heading">
          <h2 id="prescoring-faq-heading" className="text-2xl font-semibold">
            Частые вопросы о прескоринге и подборе займа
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

        <ProvenanceBadge verifiedAt="2026-12-29" />
      </div>
    </main>
  );
}
