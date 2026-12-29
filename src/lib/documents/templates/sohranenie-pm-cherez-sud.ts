import { z } from 'zod';
import {
  formatRubAmount,
  formatRuDateInput,
  orPlaceholder,
  type DocumentAst,
} from '../types';

export const FEDERAL_WORKING_PM_2027_RUB = 22_047;
export const FEDERAL_CHILD_PM_2027_RUB = 19_620;

export const sohraneniePmCherezSudSchema = z.object({
  courtName: z.string().max(240).default(''),
  courtAddress: z.string().max(240).default(''),
  fsspDepartment: z.string().max(240).default(''),
  enforcementNumber: z.string().max(100).default(''),
  enforcementDate: z.string().max(20).default(''),
  claimantName: z.string().max(240).default(''),
  debtorFullName: z.string().max(160).default(''),
  debtorAddress: z.string().max(240).default(''),
  debtorPhone: z.string().max(40).default(''),
  monthlyIncomeRub: z.coerce.number().min(0).max(5_000_000).default(55_000),
  regionalPmRub: z.coerce.number().min(0).max(200_000).default(FEDERAL_WORKING_PM_2027_RUB),
  dependentsCount: z.coerce.number().int().min(1).max(5).default(1),
  dependentPmRub: z.coerce.number().min(0).max(200_000).default(FEDERAL_CHILD_PM_2027_RUB),
  dependentShare: z.enum(['full', 'half']).default('full'),
  dependentsSummary: z.string().max(300).default(''),
  bankName: z.string().max(160).default(''),
  bankAccountMask: z.string().max(64).default(''),
  signingDate: z.string().max(20).default(''),
});

export type SohraneniePmCherezSudInput = z.input<typeof sohraneniePmCherezSudSchema>;

export const sohraneniePmCherezSudDefaults: z.output<typeof sohraneniePmCherezSudSchema> = {
  courtName: '',
  courtAddress: '',
  fsspDepartment: '',
  enforcementNumber: '',
  enforcementDate: '',
  claimantName: '',
  debtorFullName: '',
  debtorAddress: '',
  debtorPhone: '',
  monthlyIncomeRub: 55_000,
  regionalPmRub: FEDERAL_WORKING_PM_2027_RUB,
  dependentsCount: 1,
  dependentPmRub: FEDERAL_CHILD_PM_2027_RUB,
  dependentShare: 'full',
  dependentsSummary: '',
  bankName: '',
  bankAccountMask: '',
  signingDate: '',
};

export interface PmCourtCalculation {
  effectiveDebtorPmRub: number;
  dependentsAllowanceRub: number;
  requestedProtectedRub: number;
  withheldWithoutCourtRub: number;
  withheldWithCourtRub: number;
}

export function calculatePmCourtProtection(
  input: Pick<
    z.output<typeof sohraneniePmCherezSudSchema>,
    'monthlyIncomeRub' | 'regionalPmRub' | 'dependentsCount' | 'dependentPmRub' | 'dependentShare'
  >,
): PmCourtCalculation {
  const effectiveDebtorPmRub = Math.max(FEDERAL_WORKING_PM_2027_RUB, Math.round(input.regionalPmRub));
  const multiplier = input.dependentShare === 'half' ? 0.5 : 1;
  const dependentsAllowanceRub = Math.round(
    input.dependentsCount * Math.round(input.dependentPmRub) * multiplier,
  );
  const requestedProtectedRub = effectiveDebtorPmRub + dependentsAllowanceRub;
  const withheldWithoutCourtRub = Math.round(input.monthlyIncomeRub * 0.5);
  const withheldWithCourtRub = Math.min(
    withheldWithoutCourtRub,
    Math.max(0, Math.round(input.monthlyIncomeRub) - requestedProtectedRub),
  );

  return {
    effectiveDebtorPmRub,
    dependentsAllowanceRub,
    requestedProtectedRub,
    withheldWithoutCourtRub,
    withheldWithCourtRub,
  };
}

export function buildSohraneniePmCherezSud(raw: unknown): DocumentAst {
  const data = sohraneniePmCherezSudSchema.parse(raw ?? {});
  const calc = calculatePmCourtProtection(data);

  const courtName = orPlaceholder(
    data.courtName,
    'В [наименование районного / городского суда или судебного участка]',
  );
  const courtAddress = orPlaceholder(data.courtAddress, '[адрес суда]');
  const fssp = orPlaceholder(data.fsspDepartment, '[наименование ОСП ФССП России, адрес]');
  const ipNum = orPlaceholder(data.enforcementNumber, '[номер ИП, например 12345/26/77001-ИП]');
  const ipDate = data.enforcementDate ? formatRuDateInput(data.enforcementDate) : '[дата возбуждения ИП]';
  const claimant = orPlaceholder(data.claimantName, '[наименование взыскателя]');
  const debtor = orPlaceholder(data.debtorFullName, '[Ваши ФИО полностью]');
  const debtorAddress = orPlaceholder(data.debtorAddress, '[адрес регистрации / проживания]');
  const debtorPhone = data.debtorPhone.trim();
  const dependentsSummary = orPlaceholder(
    data.dependentsSummary,
    `несовершеннолетние дети / нетрудоспособные члены семьи (всего ${data.dependentsCount} чел.)`,
  );
  const bankName = orPlaceholder(data.bankName, '[наименование банка]');
  const bankAccount = orPlaceholder(data.bankAccountMask, '[номер банковского счёта]');

  const shareText =
    data.dependentShare === 'half'
      ? '0,5 прожиточного минимума на каждого иждивенца (с учётом участия второго родителя)'
      : '1,0 прожиточного минимума на каждого иждивенца';

  const headerRightLines = [
    courtName,
    `Адрес: ${courtAddress}`,
    `Заявитель (должник): ${debtor}`,
    `Адрес: ${debtorAddress}`,
    ...(debtorPhone ? [`Телефон: ${debtorPhone}`] : []),
    `Заинтересованное лицо 1 (ФССП): ${fssp}`,
    `Заинтересованное лицо 2 (взыскатель): ${claimant}`,
    `Исполнительное производство № ${ipNum}`,
  ];

  const paragraphs: string[] = [
    `В производстве ${fssp} находится исполнительное производство № ${ipNum}, возбуждённое ${ipDate} о взыскании с меня задолженности в пользу ${claimant}.`,
    `Моим единственным регулярным источником средств к существованию является ежемесячный доход в размере ${formatRubAmount(data.monthlyIncomeRub)} после удержания НДФЛ, поступающий на счёт ${bankAccount} в ${bankName}. При удержании 50% дохода (${formatRubAmount(calc.withheldWithoutCourtRub)}) оставшихся средств недостаточно для обеспечения базовых жизненных потребностей меня и лиц, находящихся на моём иждивении.`,
    `На моём иждивении находятся: ${dependentsSummary} (количество иждивенцев: ${data.dependentsCount}). В силу ч. 5.2 ст. 69 Федерального закона от 02.10.2007 № 229-ФЗ «Об исполнительном производстве» при наличии лиц, находящихся на иждивении у должника-гражданина, должник вправе обратиться в суд с заявлением о сохранении заработной платы и иных доходов ежемесячно в размере, превышающем прожиточный минимум.`,
    `Расчёт запрашиваемой неприкосновенной суммы: 1) прожиточный минимум должника по ч. 1.1 ст. 99 ФЗ № 229-ФЗ (не ниже федерального ПМ трудоспособного населения на 2027 год — ${formatRubAmount(FEDERAL_WORKING_PM_2027_RUB)}) составляет ${formatRubAmount(calc.effectiveDebtorPmRub)}; 2) содержание иждивенцев (${data.dependentsCount} × ${formatRubAmount(data.dependentPmRub)}, доля ${shareText}) составляет ${formatRubAmount(calc.dependentsAllowanceRub)}. Итого минимально необходимая ежемесячно сохраняемая сумма составляет ${formatRubAmount(calc.requestedProtectedRub)}.`,
    'С учётом принципа неприкосновенности минимума имущества, необходимого для существования должника-гражданина и членов его семьи (ст. 446 ГПК РФ, ч. 5.2 ст. 69 ФЗ № 229-ФЗ, правовые позиции Конституционного Суда РФ), прошу сохранить указанный размер дохода на одном указанном банковском счёте.',
  ];

  const numberedItems: string[] = [
    `Сохранить за должником ${debtor} в рамках исполнительного производства № ${ipNum} заработную плату и иные доходы ежемесячно в размере ${formatRubAmount(calc.requestedProtectedRub)} (с учётом ${data.dependentsCount} иждивенцев).`,
    `Установить сохранение указанной суммы на банковском счёте № ${bankAccount} в ${bankName}.`,
    'Направить копию определения суда в подразделение судебных приставов и сторонам исполнительного производства.',
  ];

  const attachments: string[] = [
    'Копия постановления судебного пристава-исполнителя о возбуждении исполнительного производства.',
    'Копии свидетельств о рождении детей и (или) документов, подтверждающих нахождение лиц на иждивении (справка об инвалидности, обучении, отсутствии дохода второго родителя).',
    'Справка о доходах физического лица (2-НДФЛ / выписка СФР о размере пенсии / справка самозанятого) за последние 6 месяцев.',
    'Реквизиты одного банковского счёта, на который поступает регулярный доход.',
    'Почтовые квитанции / уведомления о направлении копии настоящего заявления взыскателю и в отдел ФССП.',
  ];

  const warnings: string[] = [];
  if (data.monthlyIncomeRub > 0 && calc.requestedProtectedRub >= data.monthlyIncomeRub) {
    warnings.push(
      `Запрашиваемая сумма защиты (${formatRubAmount(calc.requestedProtectedRub)}) превышает или равна вашему доходу (${formatRubAmount(data.monthlyIncomeRub)}) — при удовлетворении заявления удержание с данного счёта снизится до 0 руб.`,
    );
  }
  warnings.push(
    'По ч. 3.1 ст. 99 ФЗ № 229-ФЗ сохранение ПМ (в том числе через суд с иждивенцами) не применяется к долгам по алиментам, возмещению вреда здоровью, вреда в связи со смертью кормильца и ущерба от преступления.',
  );

  const signingDateLabel = data.signingDate
    ? formatRuDateInput(data.signingDate)
    : '«___» ____________ 202_ г.';

  const filingChecklist = [
    'Подавайте заявление в тот же суд, который выдал исполнительный лист или судебный приказ (по ч. 5.2 ст. 69 ФЗ № 229-ФЗ пристав сам не вправе увеличивать защищаемую сумму выше 1 ПМ).',
    'Перед подачей в суд отправьте копии заявления с приложениями взыскателю и в отдел ФССП (заказными письмами) и приложите почтовые чеки к экземпляру для суда.',
    'Госпошлина по заявлениям об изменении порядка исполнения / сохранении дохода свыше ПМ не взимается (проверьте актуальные реквизиты в суде).',
    'Если второй родитель трудоспособен, суд часто назначает 0,5 детского ПМ на ребёнка вместо 1,0 ПМ — приложите доказательства фактического содержания (справки о доходах, чеки, справку об алиментах или статусе единственного родителя).',
    'После вступления определения суда в силу передайте его копию судебному приставу через Госуслуги и убедитесь, что банк обновил лимит защищённой суммы на вашем счёте.',
  ];

  return {
    headerRightLines,
    title: 'ЗАЯВЛЕНИЕ',
    subtitle:
      'о сохранении заработной платы и иных доходов ежемесячно в размере, превышающем прожиточный минимум (ч. 5.2 ст. 69 ФЗ № 229-ФЗ)',
    paragraphs,
    numberedItems,
    attachments,
    footerDateLine: `Дата: ${signingDateLabel}`,
    signatureLine: `Подпись: ____________ / ${debtor} /`,
    filingChecklist,
    metaVariant: `dependents_${data.dependentsCount}_${data.dependentShare}`,
    warnings,
  };
}
