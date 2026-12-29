import { z } from 'zod';
import {
  formatRubAmount,
  formatRuDateInput,
  orPlaceholder,
  type DocumentAst,
} from '../types';

export const otmenaSudebnogoPrikazaSchema = z.object({
  courtName: z.string().max(240).default(''),
  courtAddress: z.string().max(240).default(''),
  caseNumber: z.string().max(80).default(''),
  orderDate: z.string().max(20).default(''),
  claimantName: z.string().max(240).default(''),
  debtAmountRub: z.coerce.number().min(0).max(50_000_000).default(0),
  debtorFullName: z.string().max(160).default(''),
  debtorAddress: z.string().max(240).default(''),
  debtorPhone: z.string().max(40).default(''),
  receivedDate: z.string().max(20).default(''),
  missedDeadline: z.boolean().default(false),
  missedReason: z.string().max(400).default(''),
  signingDate: z.string().max(20).default(''),
});

export type OtmenaSudebnogoPrikazaInput = z.input<typeof otmenaSudebnogoPrikazaSchema>;

export const otmenaSudebnogoPrikazaDefaults: z.output<typeof otmenaSudebnogoPrikazaSchema> = {
  courtName: '',
  courtAddress: '',
  caseNumber: '',
  orderDate: '',
  claimantName: '',
  debtAmountRub: 35_000,
  debtorFullName: '',
  debtorAddress: '',
  debtorPhone: '',
  receivedDate: '',
  missedDeadline: false,
  missedReason: '',
  signingDate: '',
};

export function buildOtmenaSudebnogoPrikaza(raw: unknown): DocumentAst {
  const data = otmenaSudebnogoPrikazaSchema.parse(raw ?? {});

  const courtName = orPlaceholder(
    data.courtName,
    'Мировому судье судебного участка № [укажите номер и район]',
  );
  const courtAddress = orPlaceholder(data.courtAddress, '[адрес судебного участка]');
  const caseNumber = orPlaceholder(data.caseNumber, '[№ дела, например 2-123/2026]');
  const orderDate = data.orderDate
    ? formatRuDateInput(data.orderDate)
    : '[дата вынесения приказа]';
  const claimant = orPlaceholder(data.claimantName, '[наименование взыскателя — МФО, банка или коллектора]');
  const debtor = orPlaceholder(data.debtorFullName, '[Ваши ФИО полностью]');
  const debtorAddress = orPlaceholder(data.debtorAddress, '[адрес регистрации / для корреспонденции]');
  const debtorPhone = data.debtorPhone.trim();
  const receivedDate = data.receivedDate
    ? formatRuDateInput(data.receivedDate)
    : '[дата фактического получения копии приказа или списания ФССП]';
  const amountClause =
    data.debtAmountRub > 0
      ? ` на сумму ${formatRubAmount(data.debtAmountRub)}`
      : ' на сумму [укажите сумму из приказа]';

  const headerRightLines = [
    courtName,
    `Адрес: ${courtAddress}`,
    `Взыскатель: ${claimant}`,
    `Должник: ${debtor}`,
    `Адрес должника: ${debtorAddress}`,
    ...(debtorPhone ? [`Телефон: ${debtorPhone}`] : []),
    `Дело № ${caseNumber}`,
  ];

  const paragraphs: string[] = [
    `${orderDate} мировым судьёй по делу № ${caseNumber} вынесен судебный приказ о взыскании с меня в пользу ${claimant} задолженности${amountClause}.`,
    `Копию указанного судебного приказа я получил(а) ${receivedDate}. С вынесенным судебным приказом, расчётом задолженности, начисленными процентами и неустойками я не согласен(на) в полном объёме и возражаю относительно его исполнения.`,
    'В соответствии со статьёй 128 ГПК РФ должник вправе представить возражения относительно исполнения судебного приказа в течение десяти дней со дня получения приказа. Согласно статье 129 ГПК РФ при поступлении в установленный срок возражений должника судья отменяет судебный приказ без исследования мотивов несогласия.',
  ];

  const numberedItems: string[] = [];
  const attachments: string[] = [
    'Копия судебного приказа (при наличии).',
  ];
  const warnings: string[] = [];

  if (data.missedDeadline) {
    const reasonText = orPlaceholder(
      data.missedReason,
      'копию судебного приказа по адресу регистрации я не получал(а), о его вынесении узнал(а) только после получения уведомления ФССП / списания денежных средств со счёта',
    );
    paragraphs.push(
      `Ходатайство о восстановлении процессуального срока (ст. 112 ГПК РФ): установленный 10-дневный срок подачи возражений пропущен по уважительной причине — ${reasonText}. В силу ст. 112 ГПК РФ и разъяснений п. 33–34 Постановления Пленума Верховного Суда РФ от 27.12.2016 № 62 пропуск срока по причинам, не зависящим от должника, является основанием для его восстановления и отмены судебного приказа.`,
    );
    numberedItems.push(
      'Восстановить пропущенный процессуальный срок для подачи возражений относительно исполнения судебного приказа на основании ст. 112 ГПК РФ.',
    );
    attachments.push(
      'Документы, подтверждающие уважительность пропуска срока (почтовый конверт с трек-номером, выписка с Госуслуг о возбуждении ИП, справка о командировке/лечении или временной регистрации).',
    );
    warnings.push(
      'Обязательно приложите доказательство уважительной причины пропуска 10-дневного срока (конверт со штемпелем, распечатку трек-номера Почты России или выписку Госуслуг о дате, когда вы узнали о приказе).',
    );
  } else {
    attachments.push(
      'Копия почтового конверта или распечатка трек-номера Почты России / уведомления Госуслуг, подтверждающая дату получения приказа.',
    );
  }

  numberedItems.push(
    `Отменить судебный приказ от ${orderDate} по делу № ${caseNumber} о взыскании задолженности с ${debtor} в пользу ${claimant}.`,
    'Направить копию определения об отмене судебного приказа в мой адрес.',
  );

  const signingDateLabel = data.signingDate
    ? formatRuDateInput(data.signingDate)
    : '«___» ____________ 202_ г.';

  const filingChecklist = [
    'Подайте возражение тем же мировому судье, который вынес приказ (госпошлина не уплачивается — 0 ₽).',
    'Способ 1 (онлайн): через портал ГАС «Правосудие» (ej.sudrf.ru) или личный кабинет мировых судей вашего региона с подтверждённой учётной записью Госуслуг.',
    'Способ 2 (Почта РФ): отправьте заказным письмом с описью вложения на адрес судебного участка; сохраните чек и опись — срок считается по дате отправки письма.',
    'Способ 3 (лично): принесите 2 экземпляра в канцелярию судебного участка и попросите поставить штамп о принятии с датой на вашем экземпляре.',
    'После получения определения об отмене судебного приказа направьте его копию судебному приставу-исполнителю (через Госуслуги) с ходатайством о прекращении исполнительного производства по ч. 2 ст. 43 ФЗ № 229-ФЗ.',
    'Если деньги уже успели списать по приказу — после отмены подайте мировому судье отдельное заявление о повороте исполнения решения суда (ст. 443–444 ГПК РФ).',
  ];

  return {
    headerRightLines,
    title: 'ВОЗРАЖЕНИЯ',
    subtitle: data.missedDeadline
      ? 'относительно исполнения судебного приказа и ходатайство о восстановлении процессуального срока (ст. 112, 128–129 ГПК РФ)'
      : 'относительно исполнения судебного приказа (ст. 128–129 ГПК РФ)',
    paragraphs,
    numberedItems,
    attachments,
    footerDateLine: `Дата: ${signingDateLabel}`,
    signatureLine: `Подпись: ____________ / ${debtor} /`,
    filingChecklist,
    metaVariant: data.missedDeadline ? 'with_deadline_restore' : 'within_10_days',
    warnings,
  };
}
