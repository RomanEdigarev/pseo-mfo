import Link from 'next/link';
import { connection } from 'next/server';
import { SchemaBreadcrumbs } from '@/components/pseo/schema-page';
import { complaintsReport } from '@/lib/mfo/cbr-complaints';
import { calculatorPaths, canonicalMetadata, sitePaths } from '@/lib/pseo/urls';

export async function generateMetadata() {
  await connection();
  return {
    title: 'Как «Опора» отбирает и сравнивает МФО',
    description: 'Проверка условий и реестра МФО, расчёт переплаты, показатель жалоб Банка России и порядок предложений.',
    ...canonicalMetadata(sitePaths.methodology),
  };
}

export default function MethodologyPage() {
  const linkStyle = 'font-medium text-teal-900 underline underline-offset-2';
  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <SchemaBreadcrumbs items={[
        { name: 'Главная', path: '/' },
        { name: 'Методология', path: sitePaths.methodology },
      ]} />
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Методология отбора МФО</h1>
      <div className="mt-6 max-w-3xl space-y-7 leading-relaxed text-slate-700">
        <section>
          <h2 className="text-2xl font-semibold text-slate-900">Проверка кредитора и условий</h2>
          <p className="mt-2">При подготовке карточки сверяем реквизиты кредитора с реестром, а сумму, сроки, ПСК и правила акции — с документами кредитора. В опубликованной карточке указываем рекламные реквизиты и даём ссылку на официальные условия.</p>
          <p className="mt-2"><a className={linkStyle} href="https://www.cbr.ru/finorg/">Проверить организацию в реестрах Банка России</a></p>
        </section>
        <section>
          <h2 className="text-2xl font-semibold text-slate-900">Порядок предложений и отказ от искусственных рейтингов</h2>
          <p className="mt-2">«Опора» не использует искусственные процентные рейтинги или условные баллы качества. На витрине показываются только проверяемые факты: соответствие выбранным сумме и сроку, подтверждённые условия акции 0% и дата сверки с реестром ЦБ РФ.</p>
          <p className="mt-2">Порядок карточек определяется сочетанием трёх факторов: соответствия параметрам запроса пользователя, наличия подтверждённых официальных условий и коммерческого партнёрства (вознаграждения за целевой переход). Окончательные условия сообщает кредитор.</p>
        </section>
        <section>
          <h2 className="text-2xl font-semibold text-slate-900">Жалобы на 100 тыс. договоров</h2>
          <p className="mt-2">Сопоставляем ИНН кредитора с двумя таблицами за {complaintsReport.year} год. Показатель учитывает обоснованные жалобы, поступившие в Банк России и финансовому уполномоченному. В таблицы попали компании с двумя и более такими жалобами за период.</p>
          <ul className="mt-3 list-disc space-y-1 pl-5">
            <li>Зелёный цвет — показатель меньше 1,0 или ИНН отсутствует в таблицах.</li>
            <li>Жёлтый цвет — от 1,0 до 5,0 включительно.</li>
            <li>Красный цвет — выше 5,0.</li>
          </ul>
          <p className="mt-2">Отсутствие ИНН в отчёте не означает, что жалоб не было. Цветовые границы установлены «Опорой» для чтения показателя. Компании с аномально высоким уровнем обоснованных жалоб в отчётах ЦБ РФ исключаются из активной витрины.</p>
          <p className="mt-2"><a className={linkStyle} href={complaintsReport.url}>Отчёт и методика Банка России</a></p>
        </section>
        <section>
          <h2 className="text-2xl font-semibold text-slate-900">Проверка расчётов</h2>
          <p className="mt-2">Для расчёта переплаты используем дату договора и применимый предел начислений. Чекер онлайн-займов учитывает отдельные даты вступления в силу правил по ПСК и биометрии.</p>
          <p className="mt-2"><Link className={linkStyle} href={calculatorPaths.mfo_cap}>Калькулятор переплаты</Link> · <Link className={linkStyle} href={calculatorPaths.mfo_eligibility}>Чекер ограничений онлайн-займа</Link> · <Link className={linkStyle} href={sitePaths.researchReform2027}>Исследование реформы МФО 2026–2027 и открытый датасет</Link></p>
        </section>
      </div>
    </main>
  );
}
