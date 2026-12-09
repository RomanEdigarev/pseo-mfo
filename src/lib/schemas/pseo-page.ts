import { z } from 'zod';
import { serializeEvidenceContext } from '../content/evidence';
import { MFO_LEGAL_LIMITS } from '../finance/mfo-cap';

export const pseoLocale = z.enum(['ru', 'uz', 'tg', 'ky']);

const capStartDate = '1 апреля 2026 года';
const currentMfoCap = MFO_LEGAL_LIMITS.CURRENT_ACCRUAL_CAP_RATIO * 100;
const previousMfoCap = MFO_LEGAL_LIMITS.PREVIOUS_ACCRUAL_CAP_RATIO * 100;

export const mfoAccrualCapDescription =
  `По ч. 24 ст. 5 353-ФЗ для обычных потребительских займов сроком не более года потолок начислений составляет ${currentMfoCap}% от суммы займа по договорам с ${capStartDate} и ${previousMfoCap}% по договорам с 1 июля 2023 года по 31 марта 2026 года.`;

export const PseoPageContentSchema = z.object({
  title: z.string().min(35).max(75),
  description: z.string().min(100).max(175),
  h1: z.string().min(15).max(85),
  introLead: z.string().min(120).max(450),
  keyTakeaways: z.array(z.string().min(20).max(180)).min(3).max(5),
  comparisonRows: z
    .array(
      z.object({
        criterion: z.string().min(3).max(60),
        mfcOption: z.string().min(3).max(120),
        courtOption: z.string().min(3).max(120),
      })
    )
    .min(3)
    .max(6),
  pitfalls: z.array(z.string().min(25).max(220)).min(3).max(5),
  faq: z
    .array(
      z.object({
        question: z.string().min(15).max(140),
        answer: z.string().min(50).max(420),
      })
    )
    .min(4)
    .max(6),
});

export type GeneratedPseoPage = z.infer<typeof PseoPageContentSchema>;

export const MfoIntentPageSchema = z.object({
  title: z.string().min(30).max(75),
  description: z.string().min(95).max(175),
  h1: z.string().min(15).max(85),
  introLead: z.string().min(110).max(420),
  selectionCriteria: z.array(z.string().min(20).max(180)).min(3).max(5),
  borrowingPitfalls: z.array(z.string().min(25).max(220)).min(3).max(5),
  faq: z
    .array(
      z.object({
        question: z.string().min(15).max(140),
        answer: z.string().min(50).max(420),
      })
    )
    .min(4)
    .max(6),
});

export type GeneratedMfoIntentPage = z.infer<typeof MfoIntentPageSchema>;

export const GuidePageSchema = MfoIntentPageSchema.pick({
  title: true, description: true, h1: true, introLead: true, faq: true,
}).extend({
  steps: z.array(z.string().min(25).max(260)).min(3).max(5),
  cautions: z.array(z.string().min(25).max(220)).min(2).max(4),
});

export function buildGuidePrompt(seed: { cluster: 'scenario' | 'calculator'; title: string; mainKeyword: string }, facts: string[]) {
  return {
    system: [
      'Ты редактор финансового справочника для жителей России. Пиши по-русски.',
      'Начни с конкретного действия или результата. Дай последовательный порядок действий, ограничения и четыре разных прикладных вопроса по данному запросу.',
      'Правовые утверждения, пороги и даты бери только из facts. Не обещай списание, одобрение, возврат денег или снятие ограничений. Не называй бренды, тарифы, сроки рассмотрения или лимиты, которых нет в facts.',
      'Для калькуляторов объясни входные сведения и интерпретацию результата. Не придумывай возможности сайта, официальных сервисов или рекламные предложения.',
      'Верни JSON: title (30–75 символов), description (95–175), h1 (15–85), introLead (110–420), steps (3–5 строк 25–260), cautions (2–4 строки 25–220), faq (4–6 пар question 15–140 и answer 50–420).',
      'Держи длины ближе к середине диапазонов. Вопросы и ответы должны относиться только к этому запросу, без общих вопросов об одобрении, документах и паспорте.',
    ].join('\n'),
    user: JSON.stringify({ seed, facts, immutableEvidence: serializeEvidenceContext() }),
  };
}


export function buildCityBflPrompt(city: {
  cityName: string;
  cityPrepositional: string;
  regionName: string;
  arbitrationCourtName: string;
  arbitrationCourtAddress: string;
  livingWageRub: number;
}, focus?: string) {
  return {
    system: [
      'Ты редактор юридическо-финансового справочника в РФ.',
      'Пиши сухим, ясным, полезным языком без канцелярита и ИИ-штампов ("в современном мире", "давайте разберёмся").',
      'ЖЕСТКИЕ ОГРАНИЧЕНИЯ:',
      '1. Запрещено выдумывать законы, адреса судов и суммы. Используй ТОЛЬКО переданные факты:',
      '   - Внесудебное БФЛ через МФЦ: долг от 25 000 до 1 000 000 ₽, срок 6 месяцев, бесплатно.',
      '   - Для МФЦ также должно выполняться одно из предусмотренных законом оснований.',
      '   - При добровольном обращении в суд учитываются признаки неплатёжеспособности или недостаточности имущества.',
      '   - Судебное БФЛ: депозит финансовому управляющему 25 000 ₽ за процедуру, госпошлина при подаче должником 0 ₽. Предусмотри расходы на публикации без фиксированной суммы.',
      `   - ${mfoAccrualCapDescription}`,
      '2. Опиши результат как зависящий от обстоятельств дела. Не используй формулировки о гарантии списания даже с отрицанием и не рекламируй конкретные банки или МФО.',
      'Сделай переданный практический вопрос основой страницы. Критерии в таблице формулируй как конкретные решения читателя. Описывай разные последствия в pitfalls и разные ситуации в FAQ.',
      'Не повторяй универсальные вступления, перечни плюсов, сроки и суммы в нескольких блоках. Не включай микрозаймы, ипотеку или сделки с имуществом в FAQ по умолчанию. Не приписывай городу особенности, которых нет в facts.',
      'В mfcOption и courtOption пиши 5–10 слов и не более 95 символов. Название и адрес суда ставь только в отдельном ответе FAQ, если они полезны для переданного вопроса.',
      '3. Верни JSON с полями title (35–75 символов), description (100–175), h1 (15–85), introLead (120–450).',
      '   keyTakeaways: 3–5 строк по 20–180 символов. pitfalls: 3–5 строк по 25–220 символов.',
      '   comparisonRows: 3–6 объектов со строками criterion (3–60), mfcOption и courtOption (3–120 каждая).',
      '   faq: 4–6 объектов со строками question (15–140) и answer (50–420).',
    ].join('\n'),
    user: JSON.stringify(
      {
        task: `Сгенерируй уникальную SEO-страницу о банкротстве физических лиц ${city.cityPrepositional}`,
        focus,
        facts: city,
        immutableEvidence: serializeEvidenceContext(),
      },
      null,
      2
    ),
  };
}

export function buildMfoIntentPrompt(intent: {
  slug: string;
  h1: string;
  intentGroup: string;
  targetAmountRub: number;
  targetTermDays: number;
  legalStandardReturnRub: number;
  legalMaxCapTotalRub: number;
  filterRules?: unknown;
  topic?: string;
  focus?: string;
  locale?: z.infer<typeof pseoLocale>;
  nonResident?: boolean;
  creditCard?: boolean;
}) {
  return {
    system: [
      'Ты редактор независимого финансового агрегатора в РФ.',
      `Пиши все текстовые поля на языке ${{ ru: 'русском', uz: 'узбекском (латиница)', tg: 'таджикском (кириллица)', ky: 'кыргызском (кириллица)' }[intent.locale ?? 'ru']}.`,
      ...(intent.nonResident ? ['Запрос относится к иностранному гражданину в России. Не утверждай, что документ, гражданство или вид на жительство гарантирует доступ к займу. Условия зависят от кредитора. Не объявляй МФО доступной без подтверждения.'] : []),
      ...(intent.creditCard ? ['Интент о кредитных картах: объясняй условия карты и грейс-периода. Не применяй ставку МФО к кредитной карте. Срок и сумма переданы как параметры сравнения, не как подтверждённые условия банков.'] : []),
      'Пиши конкретно, прагматично и без клише ("в современном мире", "выгодные условия для каждого").',
      'ЖЕСТКИЕ ОГРАНИЧЕНИЯ:',
      '1. Не обещай выдачу или одобрение займа и не выдумывай названия брендов МФО.',
      `2. ${mfoAccrualCapDescription} По обычному займу предельная ставка 0,8% в день. Для новых договоров базовый срок отказа от допуслуг составляет 30 календарных дней со дня согласия.`,
      'Если дан focus, сделай его основой вступления и всех примеров. Не используй типовые предупреждения про комиссии за перевод, платное продление и стоимость СМС; подбирай только характерные для focus.',
      '3. Свяжи риск просрочки и проверку договора именно с запросом из facts. Подбирай вопросы и ошибки, характерные для указанной суммы, срока либо способа получения. Условия filterRules описывают фильтр витрины, а наличие предложения не гарантировано.',
      'Вступление 150–300 символов, каждый риск 45–150 символов. Включи в начало один конкретный ответ по запросу. На близких страницах выбирай разные практические случаи по переданному ключевому запросу.',
      'Не используй универсальные FAQ о паспорте, страховке и 0% для всех интентов. Приводи разные практические ситуации в каждом блоке. Не повторяй в FAQ расчёт, уже приведённый в introLead.',
      'Держи длины около середины заданных диапазонов. Условия 0% описывай только как возможную акцию по договору.',
      '4. Все цифры расчёта бери строго из переданного объекта facts.',
      '   Расчёт примера относится к обычному займу с одним платежом без допуслуг и просрочки.',
      '5. Верни JSON с полями title (30–75 символов), description (95–175), h1 (15–85), introLead (110–420).',
      '   selectionCriteria: 3–5 строк по 20–180 символов. borrowingPitfalls: 3–5 строк по 25–220 символов.',
      '   faq: 4–6 объектов со строками question (15–140) и answer (50–420).',
    ].join('\n'),
    user: JSON.stringify(
      {
        task: `Сгенерируй полезную SEO-страницу под интент: ${intent.h1}`,
        facts: intent,
        immutableEvidence: serializeEvidenceContext(),
      },
      null,
      2
    ),
  };
}
