import { z } from 'zod';
import {
  formatRubAmount,
  formatRuDateInput,
  orPlaceholder,
  type DocumentAst,
} from '../types';

export const vozvratPodpiskiBrokeraSchema = z.object({
  documentMode: z.enum(['broker_refund', 'bank_chargeback']).default('broker_refund'),
  brokerName: z.string().max(240).default(''),
  brokerSite: z.string().max(160).default(''),
  brokerContact: z.string().max(240).default(''),
  bankName: z.string().max(200).default(''),
  cardLast4: z.string().max(10).default(''),
  chargeDates: z.string().max(200).default(''),
  totalChargedRub: z.coerce.number().min(0).max(1_000_000).default(1_999),
  debtorFullName: z.string().max(160).default(''),
  debtorAddress: z.string().max(240).default(''),
  debtorPhone: z.string().max(40).default(''),
  bankAccountDetails: z.string().max(300).default(''),
  signingDate: z.string().max(20).default(''),
});

export type VozvratPodpiskiBrokeraInput = z.input<typeof vozvratPodpiskiBrokeraSchema>;

export const vozvratPodpiskiBrokeraDefaults: z.output<typeof vozvratPodpiskiBrokeraSchema> = {
  documentMode: 'broker_refund',
  brokerName: '',
  brokerSite: '',
  brokerContact: '',
  bankName: '',
  cardLast4: '',
  chargeDates: '',
  totalChargedRub: 1_999,
  debtorFullName: '',
  debtorAddress: '',
  debtorPhone: '',
  bankAccountDetails: '',
  signingDate: '',
};

export function buildVozvratPodpiskiBrokera(raw: unknown): DocumentAst {
  const data = vozvratPodpiskiBrokeraSchema.parse(raw ?? {});

  const brokerName = orPlaceholder(data.brokerName, '[наименование сервиса / ИП / ООО из оферты или выписки банка]');
  const brokerSite = orPlaceholder(data.brokerSite, '[адрес сайта сервиса подбора займов]');
  const brokerContact = orPlaceholder(data.brokerContact, '[e-mail поддержки и юридический адрес сервиса]');
  const bankName = orPlaceholder(data.bankName, '[наименование вашего банка]');
  const cardDigits = data.cardLast4.replace(/\D+/g, '').slice(-4);
  const cardMask = cardDigits ? `**** ${cardDigits}` : '**** [4 последние цифры карты]';
  const chargeDates = orPlaceholder(data.chargeDates, '[даты и время списаний из банковской выписки]');
  const amountText =
    data.totalChargedRub > 0
      ? formatRubAmount(data.totalChargedRub)
      : '[общая сумма списаний]';
  const debtor = orPlaceholder(data.debtorFullName, '[Ваши ФИО полностью]');
  const debtorAddress = orPlaceholder(data.debtorAddress, '[адрес для ответа / e-mail]');
  const debtorPhone = data.debtorPhone.trim();
  const bankDetails = orPlaceholder(
    data.bankAccountDetails,
    '[БИК, наименование банка и номер счёта для возврата]',
  );

  const signingDateLabel = data.signingDate
    ? formatRuDateInput(data.signingDate)
    : '«___» ____________ 202_ г.';

  if (data.documentMode === 'bank_chargeback') {
    const headerRightLines = [
      `В ${bankName}`,
      `От клиента: ${debtor}`,
      `Адрес / e-mail: ${debtorAddress}`,
      ...(debtorPhone ? [`Телефон: ${debtorPhone}`] : []),
      `Банковская карта: ${cardMask}`,
    ];

    const paragraphs: string[] = [
      `С моей банковской карты ${cardMask}, выпущенной ${bankName}, были произведены регулярные (рекуррентные) списания в пользу платного сервиса подбора займов ${brokerName} (сайт: ${brokerSite}) в следующие даты: ${chargeDates}, на общую сумму ${amountText}.`,
      `Настоящим уведомляю банк, что я не давал(а) осознанного согласия на платную подписку за информационные услуги подбора, фактически услуги мне не оказывались (либо я направил(а) исполнителю официальный отказ от подписки и отзыв согласия на использование реквизитов карты).`,
      'В соответствии со статьёй 16.1 Закона РФ «О защите прав потребителей» (в редакции Федерального закона от 15.10.2025 № 376-ФЗ, вступившей в силу с 1 марта 2026 года) исполнитель не вправе использовать ранее предоставленные потребителем реквизиты банковского счёта или карты для списания периодических платежей после отказа потребителя от их использования. На основании ст. 9 Федерального закона № 161-ФЗ «О национальной платёжной системе» и правил платёжной системы прошу заблокировать дальнейшие списания данного мерчанта и инициировать процедуру оспаривания операций (чарджбэк).',
    ];

    const numberedItems: string[] = [
      `Немедленно отозвать акцепт (разрешение) на регулярные рекуррентные списания по карте ${cardMask} в пользу мерчанта ${brokerName} (${brokerSite}) и заблокировать соответствующий платёжный токен.`,
      `Инициировать процедуру оспаривания (чарджбэк / диспут) указанных операций от ${chargeDates} на общую сумму ${amountText} как операций, совершённых без добровольного согласия / после отказа потребителя от подписки.`,
      'Сообщить номер зарегистрированного обращения и мотивированный ответ по итогам проверки в установленный законом срок.',
    ];

    const attachments: string[] = [
      'Выписка по банковской карте (скриншоты операций) с указанием сумм, дат и наименования мерчанта.',
      'Копия заявления об отказе от подписки и возврате средств, направленного сервису подбора (со скриншотом отправки по e-mail).',
      'Скриншоты сайта / переписки с отказом или игнорированием требования о возврате.',
    ];

    const filingChecklist = [
      'Сначала в приложении банка отключите «Покупки в интернете» / лимит списаний или перевыпустите карту, чтобы остановить новые попытки списания.',
      'Направьте это заявление в чат поддержки банка и продублируйте на официальный e-mail / в отделение банка с фиксацией номера обращения.',
      'Обязательно приложите доказательство, что вы уже направили сервису-брокеру отказ от подписки (скриншот e-mail или формы отписки) — это ключевой документ для успешного чарджбэка.',
      'Срок рассмотрения заявления о спорной операции в банке — до 30 календарных дней (по трансграничным операциям — до 60 дней).',
    ];

    return {
      headerRightLines,
      title: 'ЗАЯВЛЕНИЕ В БАНК',
      subtitle:
        'об отзыве согласия на рекуррентные списания и оспаривании операций по карте (чарджбэк, ст. 16.1 ЗоЗПП ред. ФЗ № 376-ФЗ, ст. 9 ФЗ № 161-ФЗ)',
      paragraphs,
      numberedItems,
      attachments,
      footerDateLine: `Дата: ${signingDateLabel}`,
      signatureLine: `Подпись: ____________ / ${debtor} /`,
      filingChecklist,
      metaVariant: 'bank_chargeback',
      warnings: [
        'Для надёжной остановки повторных списаний сразу проверьте раздел «Подписки / Привязанные сервисы» в приложении банка или временно заблокируйте карту с перевыпуском.',
      ],
    };
  }

  // Default mode: broker_refund
  const headerRightLines = [
    `Кому: ${brokerName}`,
    `Сайт / контакты: ${brokerSite}; ${brokerContact}`,
    `От: ${debtor}`,
    `Адрес / e-mail: ${debtorAddress}`,
    ...(debtorPhone ? [`Телефон: ${debtorPhone}`] : []),
    `Карта списания: ${cardMask}`,
  ];

  const paragraphs: string[] = [
    `${chargeDates} с моей банковской карты ${cardMask} сервисом ${brokerName} (${brokerSite}) были списаны денежные средства на общую сумму ${amountText} за якобы подключённую платную подписку (услугу подбора предложений займов).`,
    'Настоящим я в одностороннем порядке отказываюсь от исполнения договора возмездного оказания услуг (подписки), требую немедленно удалить мой профиль и отзываю любое согласие на хранение и использование реквизитов моей банковской карты для рекуррентных (периодических) списаний, а также согласие на обработку персональных данных.',
    'Согласно статье 16.1 Закона РФ «О защите прав потребителей» (в редакции Федерального закона от 15.10.2025 № 376-ФЗ, действующей с 1 марта 2026 года) исполнителю прямо запрещено использовать ранее предоставленные потребителем реквизиты банковского счёта или карты для периодических списаний при отказе потребителя от их использования. В соответствии со ст. 10, ст. 16 и ст. 32 ЗоЗПП, а также ст. 782 ГК РФ потребитель вправе отказаться от услуги и потребовать возврата удержанных денежных средств, поскольку реальная услуга не заказывалась и фактически не оказывалась.',
    'В случае отказа в добровольном возврате средств в течение 10 календарных дней я обращусь в банк для инициирования процедуры оспаривания платежей (чарджбэк), а также направлю жалобы в Роспотребнадзор, Роскомнадзор и Банк России.',
  ];

  const numberedItems: string[] = [
    `Немедленно прекратить действие платной подписки на сайте ${brokerSite} и полностью удалить реквизиты карты ${cardMask} из платёжных систем и систем рекуррентных списаний (ст. 16.1 ЗоЗПП в ред. ФЗ № 376-ФЗ).`,
    `В течение 10 календарных дней вернуть неправомерно списанные денежные средства в размере ${amountText} на карту списания ${cardMask} либо по реквизитам: ${bankDetails}.`,
    'Направить письменное подтверждение отмены подписки, удаления платёжных данных и возврата средств на указанный выше e-mail / адрес.',
  ];

  const attachments: string[] = [
    'Скриншоты банковской выписки (СМС-уведомлений) о списаниях с карты.',
    'Копия письма / скриншот обращения в службу поддержки сайта (при наличии).',
  ];

  const filingChecklist = [
    'Найдите на сайте сервиса страницу «Отписаться» (обычно в подвале сайта) и пройдите отписку, сделав скриншот результата.',
    'Отправьте это заявление на официальный e-mail поддержки сервиса, указанный в оферте/подвале сайта (и продублируйте почтой, если указан юридический адрес).',
    'В приложении своего банка проверьте привязанные сервисы и временно установите лимит 0 ₽ на интернет-покупки (или перевыпустите карту), чтобы брокер не успел списать новый платёж.',
    'Если через 3–10 дней сервис не вернул деньги или проигнорировал письмо — переключите вкладку выше на «Заявление в банк (чарджбэк)» и подайте обращение в свой банк.',
  ];

  return {
    headerRightLines,
    title: 'ПРЕТЕНЗИЯ И ЗАЯВЛЕНИЕ',
    subtitle:
      'об отказе от платной подписки, отзыве согласия на рекуррентные списания и возврате денежных средств (ст. 16.1, 32 ЗоЗПП в ред. ФЗ № 376-ФЗ)',
    paragraphs,
    numberedItems,
    attachments,
    footerDateLine: `Дата: ${signingDateLabel}`,
    signatureLine: `Подпись: ____________ / ${debtor} /`,
    filingChecklist,
    metaVariant: 'broker_refund',
    warnings: [],
  };
}
