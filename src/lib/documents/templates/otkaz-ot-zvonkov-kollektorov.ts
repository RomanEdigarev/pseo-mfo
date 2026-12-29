import { z } from 'zod';
import { formatRuDateInput, orPlaceholder, type DocumentAst } from '../types';

export const otkazOtZvonkovKollektorovSchema = z.object({
  mode: z.enum(['third_parties', 'debtor_refusal_4m']).default('third_parties'),
  creditorName: z.string().max(240).default(''),
  creditorAddress: z.string().max(240).default(''),
  collectorName: z.string().max(240).default(''),
  contractNumber: z.string().max(80).default(''),
  contractDate: z.string().max(20).default(''),
  overdueStartDate: z.string().max(20).default(''),
  referenceDate: z.string().max(20).default(''),
  debtorFullName: z.string().max(160).default(''),
  debtorAddress: z.string().max(240).default(''),
  debtorPhone: z.string().max(40).default(''),
  debtorEmail: z.string().max(120).default(''),
  signingDate: z.string().max(20).default(''),
});

export type OtkazOtZvonkovKollektorovInput = z.input<typeof otkazOtZvonkovKollektorovSchema>;

export const otkazOtZvonkovKollektorovDefaults: z.output<typeof otkazOtZvonkovKollektorovSchema> = {
  mode: 'third_parties',
  creditorName: '',
  creditorAddress: '',
  collectorName: '',
  contractNumber: '',
  contractDate: '',
  overdueStartDate: '',
  referenceDate: '',
  debtorFullName: '',
  debtorAddress: '',
  debtorPhone: '',
  debtorEmail: '',
  signingDate: '',
};

export interface FourMonthEligibility {
  eligible: boolean;
  earliestEligibleDateIso: string | null;
}

export function checkFourMonthOverdueEligibility(
  overdueStartDate: string,
  referenceDate: string,
): FourMonthEligibility {
  const startMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(overdueStartDate.trim());
  const refMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(referenceDate.trim());
  if (!startMatch || !refMatch) {
    return { eligible: true, earliestEligibleDateIso: null };
  }

  const startYear = Number(startMatch[1]);
  const startMonth = Number(startMatch[2]) - 1;
  const startDay = Number(startMatch[3]);

  // Add 4 calendar months preserving month-end clamping
  const targetMonthIndex = startMonth + 4;
  const targetYear = startYear + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = targetMonthIndex % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const targetDay = Math.min(startDay, lastDayOfTargetMonth);

  const earliestMs = Date.UTC(targetYear, normalizedMonth, targetDay);
  const refMs = Date.UTC(Number(refMatch[1]), Number(refMatch[2]) - 1, Number(refMatch[3]));
  const earliestIso = `${String(targetYear).padStart(4, '0')}-${String(normalizedMonth + 1).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;

  return {
    eligible: refMs >= earliestMs,
    earliestEligibleDateIso: earliestIso,
  };
}

export function buildOtkazOtZvonkovKollektorov(raw: unknown): DocumentAst {
  const data = otkazOtZvonkovKollektorovSchema.parse(raw ?? {});

  const effectiveRefDate =
    data.referenceDate.trim() ||
    data.signingDate.trim() ||
    new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);

  const creditorName = orPlaceholder(data.creditorName, '[наименование кредитора — МФО или банка]');
  const creditorAddress = orPlaceholder(data.creditorAddress, '[юридический адрес кредитора]');
  const collectorLine = data.collectorName.trim()
    ? `Представитель кредитора (ПКО): ${data.collectorName.trim()}`
    : null;
  const contractNum = orPlaceholder(data.contractNumber, '[номер договора]');
  const contractDate = data.contractDate ? formatRuDateInput(data.contractDate) : '[дата договора]';
  const debtor = orPlaceholder(data.debtorFullName, '[Ваши ФИО полностью]');
  const debtorAddress = orPlaceholder(data.debtorAddress, '[адрес регистрации / для почтовых уведомлений]');
  const debtorPhone = data.debtorPhone.trim();
  const debtorEmail = data.debtorEmail.trim();
  const signingDateLabel = data.signingDate
    ? formatRuDateInput(data.signingDate)
    : formatRuDateInput(effectiveRefDate);

  const headerRightLines = [
    `Кому: ${creditorName}`,
    `Адрес: ${creditorAddress}`,
    ...(collectorLine ? [collectorLine] : []),
    `От должника: ${debtor}`,
    `Адрес: ${debtorAddress}`,
    ...(debtorPhone ? [`Телефон: ${debtorPhone}`] : []),
    ...(debtorEmail ? [`E-mail: ${debtorEmail}`] : []),
    `По договору № ${contractNum} от ${contractDate}`,
  ];

  if (data.mode === 'third_parties') {
    const paragraphs: string[] = [
      `Между мной и ${creditorName} заключён договор займа (кредита) № ${contractNum} от ${contractDate}.`,
      'В соответствии с частями 5–7 статьи 4 Федерального закона от 03.07.2016 № 230-ФЗ «О защите прав и законных интересов физических лиц при осуществлении деятельности по возврату просроченной задолженности» должник вправе в любое время отозвать согласие на осуществление направленного на возврат просроченной задолженности взаимодействия с третьими лицами (членами семьи, родственниками, соседями, коллегами, работодателем и иными лицами).',
      'Настоящим я полностью отзываю ранее данное согласие на взаимодействие с любыми третьими лицами по вопросам возврата задолженности по договору № ' +
        `${contractNum} от ${contractDate} и запрещаю передачу сведений о моей задолженности третьим лицам (ст. 6, ст. 4 ФЗ № 230-ФЗ, ст. 7 ФЗ № 152-ФЗ «О персональных данных»).`,
    ];

    const numberedItems: string[] = [
      'С момента получения настоящего заявления прекратить любые звонки, СМС-сообщения, сообщения в мессенджерах, письма и личные встречи с третьими лицами (родственниками, коллегами, работодателем, контактными лицами).',
      'Уведомить всех привлечённых представителей и коллекторские организации о поступившем отзыве согласия.',
      'Направить письменное подтверждение прекращения взаимодействия с третьими лицами по указанному выше адресу.',
    ];

    const attachments: string[] = [
      'Копия уведомления о задолженности или реквизиты договора (при наличии).',
    ];

    const filingChecklist = [
      'Отзыв согласия на взаимодействие с третьими лицами можно подать в ЛЮБОЙ момент — ждать 4 месяца просрочки НЕ требуется (ч. 7 ст. 4 ФЗ № 230-ФЗ).',
      'Направьте заявление кредитору (и в коллекторское агентство, если долг передан в работу) способом, предусмотренным ч. 7 ст. 4 ФЗ № 230-ФЗ: заказным письмом с уведомлением о вручении, через нотариуса либо вручением под расписку в офисе.',
      'Кредитор и коллектор обязаны прекратить контакты с третьими лицами незамедлительно после получения отзыва (обычно не позднее следующего рабочего дня).',
      'Если звонки родственникам или на работу продолжатся после вручения заявления — зафиксируйте детализацию/запись звонка и подайте жалобу в ФССП России (через Госуслуги), штраф по ст. 14.57 КоАП РФ достигает 500 000 ₽.',
    ];

    return {
      headerRightLines,
      title: 'ЗАЯВЛЕНИЕ',
      subtitle:
        'об отзыве согласия на взаимодействие с третьими лицами при возврате просроченной задолженности (ч. 5–7 ст. 4 ФЗ № 230-ФЗ)',
      paragraphs,
      numberedItems,
      attachments,
      footerDateLine: `Дата: ${signingDateLabel}`,
      signatureLine: `Подпись: ____________ / ${debtor} /`,
      filingChecklist,
      metaVariant: 'third_parties',
      warnings: [],
    };
  }

  // Mode: debtor_refusal_4m (st. 8 FZ-230, FSSP Order No. 6)
  const eligibility = checkFourMonthOverdueEligibility(data.overdueStartDate, effectiveRefDate);
  const overdueDateLabel = data.overdueStartDate
    ? formatRuDateInput(data.overdueStartDate)
    : '[дата возникновения просроченной задолженности]';

  const warnings: string[] = [];
  if (!eligibility.eligible && eligibility.earliestEligibleDateIso) {
    warnings.push(
      `Внимание: с даты просрочки (${overdueDateLabel}) ещё не прошло 4 полных календарных месяца. По ч. 6 ст. 8 ФЗ № 230-ФЗ заявление об отказе от взаимодействия можно подать не ранее ${formatRuDateInput(eligibility.earliestEligibleDateIso)} — до этой даты оно считается недействительным. Пока 4 месяца не истекли, используйте вкладку «Отзыв согласия на звонки 3-м лицам» (подаётся в любой день).`,
    );
  } else if (!data.overdueStartDate.trim()) {
    warnings.push(
      'Укажите дату возникновения просрочки, чтобы проверить соблюдение обязательного 4-месячного срока по ч. 6 ст. 8 ФЗ № 230-ФЗ.',
    );
  }

  const paragraphs: string[] = [
    `В соответствии со статьёй 8 Федерального закона от 03.07.2016 № 230-ФЗ «О защите прав и законных интересов физических лиц при осуществлении деятельности по возврату просроченной задолженности» (форма, утверждённая Приказом ФССП России от 18.01.2024 № 6) я, ${debtor}, заявляю об отказе от взаимодействия, направленного на возврат просроченной задолженности по договору № ${contractNum} от ${contractDate}.`,
    `Просроченная задолженность по указанному обязательству возникла ${overdueDateLabel}. На дату направления настоящего заявления прошло не менее четырёх месяцев со дня возникновения просрочки (ч. 6 ст. 8 ФЗ № 230-ФЗ).`,
    'Прошу прекратить непосредственное взаимодействие со мной способами, предусмотренными пунктами 1 и 2 части 1 статьи 4 Федерального закона № 230-ФЗ (личные встречи, телефонные переговоры, телеграфные сообщения, текстовые, голосовые и иные сообщения, передаваемые по сетям электросвязи, включая СМС и мессенджеры). Допустимый способ связи после получения заявления — почтовые отправления по адресу регистрации (указанному выше).',
  ];

  const numberedItems: string[] = [
    'Прекратить любые личные встречи, телефонные звонки, СМС-сообщения, голосовые и текстовые сообщения в мессенджерах по договору № ' +
      `${contractNum} от ${contractDate}.`,
    'При передаче долга новому кредитору или привлечении коллекторского агентства уведомить их о поступившем отказе от взаимодействия.',
    `Направлять дальнейшие юридически значимые уведомления исключительно почтовыми отправлениями по адресу: ${debtorAddress}.`,
  ];

  const attachments: string[] = [
    'Копия уведомления о задолженности или сведения о договоре (при наличии).',
  ];

  const filingChecklist = [
    'Проверьте срок: по ч. 6 ст. 8 ФЗ № 230-ФЗ отказ от взаимодействия с самим должником можно направить НЕ РАНЕЕ чем через 4 месяца со дня возникновения просрочки.',
    'Направьте заявление строго предусмотренным законом способом (ч. 4 ст. 8 ФЗ № 230-ФЗ): через нотариуса, по почте заказным письмом с уведомлением о вручении либо путём вручения под расписку в офисе кредитора / ПКО.',
    'При направлении заявления не забудьте перенести данные при необходимости в официальный бланк Приказа ФССП России от 18.01.2024 № 6 (содержание настоящего документа полностью соответствует обязательным реквизитам формы).',
    'Кредитор и коллектор обязаны прекратить звонки и СМС после получения заявления. Примечание: после вступления в силу решения суда о взыскании действие отказа приостанавливается на 2 месяца (ч. 8 ст. 8 ФЗ № 230-ФЗ).',
    'При нарушении запрета приложите чек/уведомление о вручении и детализацию вызовов к жалобе в ФССП России через портал Госуслуг.',
  ];

  return {
    headerRightLines,
    title: 'ЗАЯВЛЕНИЕ ДОЛЖНИКА',
    subtitle:
      'об отказе от взаимодействия (ст. 8 ФЗ № 230-ФЗ, по реквизитам формы Приказа ФССП России от 18.01.2024 № 6)',
    paragraphs,
    numberedItems,
    attachments,
    footerDateLine: `Дата: ${signingDateLabel}`,
    signatureLine: `Подпись: ____________ / ${debtor} /`,
    filingChecklist,
    metaVariant: eligibility.eligible ? 'debtor_4m_eligible' : 'debtor_4m_early',
    warnings,
  };
}
