import { z } from 'zod';
import {
  formatRubAmount,
  formatRuDateInput,
  orPlaceholder,
  type DocumentAst,
} from '../types';

export const vozvratStrahovkiMfoSchema = z.object({
  recipientRole: z.enum(['creditor', 'insurer', 'provider']).default('creditor'),
  recipientName: z.string().max(240).default(''),
  recipientAddress: z.string().max(240).default(''),
  debtorFullName: z.string().max(160).default(''),
  debtorAddress: z.string().max(240).default(''),
  debtorPhone: z.string().max(40).default(''),
  loanContractNumber: z.string().max(80).default(''),
  loanContractDate: z.string().max(20).default(''),
  serviceName: z.string().max(240).default(''),
  serviceAmountRub: z.coerce.number().min(0).max(5_000_000).default(4_500),
  referenceDate: z.string().max(20).default(''),
  bankAccountDetails: z.string().max(300).default(''),
  signingDate: z.string().max(20).default(''),
});

export type VozvratStrahovkiMfoInput = z.input<typeof vozvratStrahovkiMfoSchema>;

export const vozvratStrahovkiMfoDefaults: z.output<typeof vozvratStrahovkiMfoSchema> = {
  recipientRole: 'creditor',
  recipientName: '',
  recipientAddress: '',
  debtorFullName: '',
  debtorAddress: '',
  debtorPhone: '',
  loanContractNumber: '',
  loanContractDate: '',
  serviceName: '',
  serviceAmountRub: 4_500,
  referenceDate: '',
  bankAccountDetails: '',
  signingDate: '',
};

export function calculateDaysSinceContract(
  loanContractDate: string,
  referenceDate: string,
): number | null {
  const startMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(loanContractDate.trim());
  const refMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(referenceDate.trim());
  if (!startMatch || !refMatch) return null;

  const startMs = Date.UTC(Number(startMatch[1]), Number(startMatch[2]) - 1, Number(startMatch[3]));
  const refMs = Date.UTC(Number(refMatch[1]), Number(refMatch[2]) - 1, Number(refMatch[3]));
  return Math.floor((refMs - startMs) / 86_400_000);
}

export function buildVozvratStrahovkiMfo(raw: unknown): DocumentAst {
  const data = vozvratStrahovkiMfoSchema.parse(raw ?? {});

  const effectiveRefDate =
    data.referenceDate.trim() ||
    data.signingDate.trim() ||
    new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);

  const daysElapsed = calculateDaysSinceContract(data.loanContractDate, effectiveRefDate);
  const withinCoolingPeriod = daysElapsed === null || (daysElapsed >= 0 && daysElapsed <= 30);

  const roleDefaultRecipient =
    data.recipientRole === 'insurer'
      ? 'В страховую организацию [наименование страховщика]'
      : data.recipientRole === 'provider'
        ? 'Поставщику дополнительной услуги [наименование организации]'
        : 'Кредитору [наименование МФО или банка]';

  const recipientName = orPlaceholder(data.recipientName, roleDefaultRecipient);
  const recipientAddress = orPlaceholder(data.recipientAddress, '[юридический адрес / e-mail организации]');
  const debtor = orPlaceholder(data.debtorFullName, '[Ваши ФИО полностью]');
  const debtorAddress = orPlaceholder(data.debtorAddress, '[адрес для ответа / e-mail]');
  const debtorPhone = data.debtorPhone.trim();
  const contractNum = orPlaceholder(data.loanContractNumber, '[номер договора займа / кредита]');
  const contractDate = data.loanContractDate
    ? formatRuDateInput(data.loanContractDate)
    : '[дата заключения договора]';
  const serviceName = orPlaceholder(
    data.serviceName,
    '[наименование страховки или платной допуслуги: телемедицина, СМС-информирование, юрпомощь и т. п.]',
  );
  const amountText =
    data.serviceAmountRub > 0
      ? formatRubAmount(data.serviceAmountRub)
      : '[сумма списанной платы]';
  const bankDetails = orPlaceholder(
    data.bankAccountDetails,
    '[укажите БИК, наименование банка и номер вашего расчётного счёта перед отправкой]',
  );

  const headerRightLines = [
    `Кому: ${recipientName}`,
    `Адрес: ${recipientAddress}`,
    `От: ${debtor}`,
    `Адрес: ${debtorAddress}`,
    ...(debtorPhone ? [`Телефон: ${debtorPhone}`] : []),
    `По договору № ${contractNum} от ${contractDate}`,
  ];

  const warnings: string[] = [];
  if (daysElapsed !== null && daysElapsed < 0) {
    warnings.push('Дата заключения договора указана позже даты подачи заявления — проверьте введённые даты.');
  }

  const paragraphs: string[] = [
    `${contractDate} при оформлении договора потребительского займа (кредита) № ${contractNum} мне была подключена и оплачена дополнительная платная услуга (страховой продукт): «${serviceName}» стоимостью ${amountText}.`,
  ];

  const numberedItems: string[] = [];

  if (withinCoolingPeriod) {
    const dayNote =
      daysElapsed !== null && daysElapsed >= 0
        ? ` (с даты выражения согласия прошло ${daysElapsed} календарн. дн., что укладывается в установленный законом 30-дневный «период охлаждения»)`
        : ' (в пределах установленного законом 30-дневного «периода охлаждения»)';

    paragraphs.push(
      `Настоящим я заявляю о полном отказе от указанной дополнительной услуги (страховки)${dayNote}.`,
      'В соответствии с частями 2.7–2.10 статьи 7 Федерального закона от 21.12.2013 № 353-ФЗ «О потребительском кредите (займе)» и статьёй 32 Закона РФ «О защите прав потребителей» заёмщик вправе отказаться от дополнительных платных услуг, оказанных при предоставлении займа (кредита), в течение тридцати календарных дней со дня выражения согласия и получить возврат уплаченной денежной суммы в полном объёме (за вычетом стоимости фактически оказанной части услуги до дня получения отказа) в срок не позднее семи рабочих дней со дня получения настоящего заявления.',
      'В случае невозврата денежных средств поставщиком услуги в течение 7 рабочих дней я оставляю за собой право в порядке ч. 2.10 ст. 7 ФЗ № 353-ФЗ потребовать возврата непосредственно от кредитора, а также направить жалобу в Банк России и финансовому уполномоченному.',
    );

    numberedItems.push(
      `Принять отказ от дополнительной услуги (страховки) «${serviceName}» по договору № ${contractNum} от ${contractDate} в рамках 30-дневного периода охлаждения (ч. 2.7–2.9 ст. 7 ФЗ № 353-ФЗ).`,
      `В течение 7 рабочих дней вернуть уплаченную сумму в размере ${amountText} по следующим банковским реквизитам: ${bankDetails}.`,
      'Направить письменное подтверждение прекращения услуги и копию платёжного поручения на указанный выше адрес.',
    );
  } else {
    paragraphs.push(
      `С даты заключения договора прошло ${daysElapsed} календарных дней (более 30-дневного периода охлаждения). Настоящим я заявляю об одностороннем отказе от дальнейшего исполнения договора об оказании указанной дополнительной услуги (страхования) на будущее время.`,
      'В соответствии со статьёй 32 Закона РФ «О защите прав потребителей», статьёй 782 ГК РФ (а при досрочном погашении займа и отказе от страховки — также ч. 12 ст. 11 ФЗ № 353-ФЗ и п. 3 ст. 958 ГК РФ) потребитель вправе отказаться от исполнения договора в любое время с возвратом неиспользованной части платы пропорционально неистекшему периоду действия услуги (полиса) за вычетом документально подтверждённых фактически понесённых расходов исполнителя.',
    );

    numberedItems.push(
      `Расторгнуть договор (согласие) на оказание дополнительной услуги / страхования «${serviceName}» по договору № ${contractNum} от ${contractDate} с даты получения настоящего заявления.`,
      `Вернуть неиспользованную часть уплаченной суммы (от ${amountText}) пропорционально оставшемуся сроку действия услуги по реквизитам: ${bankDetails}.`,
      'В случае удержания каких-либо сумм представить подробный письменный расчёт фактически понесённых расходов с приложением подтверждающих документов.',
    );

    warnings.push(
      `С даты договора прошло ${daysElapsed} дн. (> 30 дней): формулировка автоматически переключена на возврат неиспользованной части по ст. 32 ЗоЗПП (и ч. 12 ст. 11 ФЗ № 353-ФЗ при досрочном погашении). Проверьте, не влияет ли отказ от страховки на процентную ставку по договору.`,
    );
  }

  const attachments: string[] = [
    'Копия договора потребительского займа (кредита) и (или) заявления о подключении допуслуги / страхового полиса.',
    'Подтверждение оплаты услуги (выписка по счёту / квитанция / платёжное поручение).',
    'Банковские реквизиты счёта заявителя для возврата денежных средств.',
  ];

  const signingDateLabel = data.signingDate
    ? formatRuDateInput(data.signingDate)
    : formatRuDateInput(effectiveRefDate);

  const filingChecklist = [
    'Отправьте заявление поставщику услуги (или страховщику, если оформлен индивидуальный полис) либо непосредственно кредитору (при коллективном страховании или допуслуге самой МФО).',
    'Направьте документ способом, фиксирующим дату отправки: заказным письмом с описью вложения по юридическому адресу и дополнительно на официальный e-mail организации из договора.',
    'Сохраните почтовую квитанцию, опись вложения и скриншот отправки электронного письма — для 30-дневного срока важна дата отправки, а не дата прочтения.',
    'При отказе в 30-дневный срок деньги должны вернуть за 7 рабочих дней. Если поставщик услуги не вернул деньги, по ч. 2.10 ст. 7 ФЗ № 353-ФЗ направьте повторное требование самому кредитору (МФО/банку) через 30–180 дней.',
    'Если кредитор отказывает в возврате, подайте жалобу в Интернет-приёмную Банка России (cbr.ru/Reception/) и обращение к финансовому уполномоченному (finombudsman.ru).',
  ];

  return {
    headerRightLines,
    title: 'ЗАЯВЛЕНИЕ',
    subtitle: withinCoolingPeriod
      ? 'об отказе от дополнительной платной услуги (страховки) и возврате денежных средств в период охлаждения (ст. 7 ФЗ № 353-ФЗ, ст. 32 ЗоЗПП)'
      : 'об отказе от дополнительной услуги (страховки) и возврате неиспользованной части платы (ст. 32 ЗоЗПП, ст. 782 ГК РФ)',
    paragraphs,
    numberedItems,
    attachments,
    footerDateLine: `Дата: ${signingDateLabel}`,
    signatureLine: `Подпись: ____________ / ${debtor} /`,
    filingChecklist,
    metaVariant: withinCoolingPeriod ? 'cooling_30d' : 'after_30d',
    warnings,
  };
}
