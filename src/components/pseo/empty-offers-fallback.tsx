'use client';

import { calculatorPaths, comparisonPath, documentBuilderPath } from '@/lib/pseo/urls';

export const emptyOffersContexts = ['non_resident', 'credit_card', 'refinance', 'bfl'] as const;
export type EmptyOffersContext = (typeof emptyOffersContexts)[number];
export const emptyOffersLocales = ['ru', 'uz', 'tg', 'ky'] as const;
export type EmptyOffersLocale = (typeof emptyOffersLocales)[number];

const linkClass = 'inline-flex min-h-11 items-center break-words font-semibold text-teal-800 underline underline-offset-4';

type Notice = {
  title: string;
  body: string;
  checklistTitle?: string;
  checklist?: readonly string[];
  memo?: string;
  links: readonly { href: string; label: string }[];
};

const nonResidentCopy: Record<EmptyOffersLocale, Notice> = {
  ru: {
    title: 'Проверенных предложений для нерезидентов сейчас нет',
    body: 'По 38-ФЗ реклама должна совпадать с реальным предложением. Поэтому на эту страницу не подставляются займы для граждан РФ и выдуманные офферы. Наличие подходящего займа не гарантировано: условия проверяет кредитор.',
    checklistTitle: 'Какие документы обычно спрашивают',
    checklist: [
      'Паспорт или другой документ, удостоверяющий личность.',
      'Миграционная карта, патент, вид на жительство или разрешение на временное проживание — тот документ, который у вас уже есть.',
    ],
    memo: 'До заявки проверьте реестр контролируемых лиц МВД (РКЛ). Ограничение на въезд или пребывание кредитор не отменяет.',
    links: [{ href: calculatorPaths.mfo_eligibility, label: 'Проверить ограничения по 545-ФЗ' }],
  },
  uz: {
    title: 'Norezidentlar uchun tekshirilgan takliflar hozir yo‘q',
    body: '38-FZ bo‘yicha reklama haqiqiy taklifga mos bo‘lishi kerak. Shuning uchun bu sahifaga Rossiya fuqarolari uchun mo‘ljallangan qarzlar va o‘ylab topilgan takliflar qo‘yilmaydi. Mos qarz borligi kafolatlanmaydi: shartlarni kreditor tekshiradi.',
    checklistTitle: 'Odatda so‘raladigan hujjatlar',
    checklist: [
      'Pasport yoki shaxsni tasdiqlovchi boshqa hujjat.',
      'Migratsiya kartasi, patent, yashash guvohnomasi (VNJ) yoki vaqtinchalik yashash ruxsati (RVP) — sizda mavjud hujjat.',
    ],
    memo: 'Arizadan oldin IIV nazoratidagi shaxslar reestrini (RKL) tekshiring. Kirish yoki turish cheklovini kreditor bekor qilmaydi.',
    links: [{ href: calculatorPaths.mfo_eligibility, label: '545-FZ cheklovlarini tekshirish' }],
  },
  tg: {
    title: 'Барои ғайрирезидентҳо айни ҳол таклифҳои санҷидашуда нест',
    body: 'Мувофиқи 38-ФЗ таблиғ бояд ба пешниҳоди воқеӣ мувофиқ бошад. Барои ҳамин ба ин саҳифа қарзҳои шаҳрвандони Русия ва таклифҳои ихтироъшуда гузошта намешаванд. Мавҷудияти қарзи мувофиқ кафолат дода намешавад: шартҳоро қарздиҳанда месанҷад.',
    checklistTitle: 'Ҳуҷҷатҳое, ки одатан мепурсанд',
    checklist: [
      'Шиноснома ё ҳуҷҷати дигари тасдиқкунандаи шахсият.',
      'Корти муҳоҷират, патент, иҷозати истиқомат (ВНЖ) ё иҷозати муваққатии истиқомат (РВП) — ҳуҷҷате, ки аллакай доред.',
    ],
    memo: 'Пеш аз дархост феҳристи шахсони назоратии ВКД (РКЛ)-ро санҷед. Маҳдудияти вуруд ё будубошро қарздиҳанда бекор намекунад.',
    links: [{ href: calculatorPaths.mfo_eligibility, label: 'Маҳдудиятҳои 545-ФЗ-ро санҷед' }],
  },
  ky: {
    title: 'Резидент эместер үчүн азыр текшерилген сунуштар жок',
    body: '38-ФЗ боюнча жарнама чыныгы сунушка дал келиши керек. Ошондуктан бул бетке РФ жарандары үчүн насыялар жана ойдон чыгарылган сунуштар коюлбайт. Туура келген насыянын бар экендиги кепилденбейт: шартты кредитор текшерет.',
    checklistTitle: 'Көбүнчө суралган документтер',
    checklist: [
      'Паспорт же инсандыгын тастыктаган башка документ.',
      'Миграциялык карта, патент, жашоого уруксат (ВНЖ) же убактылуу жашоого уруксат (РВП) — сизде бар документ.',
    ],
    memo: 'Арыздан мурун ИИМдин көзөмөлдөгү адамдар реестрин (РКЛ) текшериңиз. Кирүү же жүрүү чектөөсүн кредитор алып салбайт.',
    links: [{ href: calculatorPaths.mfo_eligibility, label: '545-ФЗ боюнча чектөөлөрдү текшерүү' }],
  },
};

const notices: Record<Exclude<EmptyOffersContext, 'non_resident'>, Notice> = {
  credit_card: {
    title: 'Проверенных кредитных карт на эту сумму сейчас нет',
    body: 'Мы не добавляем выдуманные карты и не обещаем одобрение. Грейс-период и переплату по займу можно посчитать отдельно и сверить с тарифом банка или МФО.',
    links: [
      { href: comparisonPath, label: 'Рассчитать грейс-период' },
      { href: calculatorPaths.mfo_cap, label: 'Посчитать переплату по займу' },
    ],
  },
  refinance: {
    title: 'Проверенных предложений по рефинансированию на эту сумму сейчас нет',
    body: 'Новый заём не закрывает старый долг сам. Сверьте полную стоимость и посмотрите, подходят ли кредитные каникулы.',
    links: [
      { href: calculatorPaths.mfo_cap, label: 'Посчитать переплату' },
      { href: documentBuilderPath, label: 'Собрать заявление на кредитные каникулы (353-ФЗ) или о лимите переплаты 100%' },
    ],
  },
  bfl: {
    title: 'Проверенных партнёров по банкротству сейчас нет',
    body: 'Мы не показываем компании без подтверждённых условий. Сравните внесудебную процедуру через МФЦ и судебное банкротство по 127-ФЗ. Калькулятор не заменяет решение суда или МФЦ.',
    checklistTitle: 'Что подготовить для оценки',
    checklist: [
      'Паспорт.',
      'Список кредиторов и остатки долгов.',
      'Сведения о доходе за последние месяцы.',
      'Документы на имущество, если оно есть.',
      'Исполнительные документы, если взыскание уже начато.',
    ],
    links: [{ href: calculatorPaths.bfl, label: 'Открыть калькулятор: МФЦ или суд' }],
  },
};

function noticeFor(context: EmptyOffersContext, locale: EmptyOffersLocale): Notice {
  return context === 'non_resident' ? nonResidentCopy[locale] : notices[context];
}

export function EmptyOffersFallback({ context, locale = 'ru' }: {
  context: EmptyOffersContext;
  locale?: EmptyOffersLocale;
}) {
  const language = context === 'non_resident' ? locale : 'ru';
  const notice = noticeFor(context, language);
  const titleId = `empty-offers-${context}`;

  return (
    <section data-empty-offers={context} lang={language} aria-labelledby={titleId} className="min-w-0 max-w-full rounded-2xl border border-slate-200 bg-white p-4 text-sm leading-relaxed text-slate-800">
      <p id={titleId} className="text-lg font-semibold text-slate-950">{notice.title}</p>
      <p className="mt-2">{notice.body}</p>
      {notice.checklist && notice.checklistTitle && (
        <>
          <h3 className="mt-4 text-base font-semibold text-slate-950">{notice.checklistTitle}</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {notice.checklist.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </>
      )}
      {notice.memo && <p className="mt-3">{notice.memo}</p>}
      <ul className="mt-3 flex max-w-full flex-col items-start gap-1">
        {notice.links.map((link) => (
          <li key={link.href} className="min-w-0 max-w-full">
            <a href={link.href} className={linkClass}>{link.label}</a>
          </li>
        ))}
      </ul>
    </section>
  );
}
