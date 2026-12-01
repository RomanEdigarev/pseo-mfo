import '../src/lib/load-env';
import fs from 'node:fs';
import { z } from 'zod';
import cities from '../src/db/seed-cities.json';
import intents from '../src/db/seed-mfo-intents.json';
import { generateStructured, type StructuredCallParams } from '../src/lib/llm';
import { assertNoBlockedBrands } from '../src/lib/firewall-guard';
import { estimateNewStandardMfoRepayment } from '../src/lib/finance/mfo-cap';
import {
  PseoPageContentSchema,
  MfoIntentPageSchema,
  buildCityBflPrompt,
  buildMfoIntentPrompt,
  mfoAccrualCapDescription,
} from '../src/lib/schemas/pseo-page';
import { pageFilterRulesSchema } from '../src/lib/pseo/page-record';
import { cityPreviewFile, mfoPreviewFile, parsePageBatch, previewPath, validatePseoData,
  type CityPreview, type MfoPreview } from './pseo-batch';

async function generatePage<T extends z.ZodType>(slug: string, params: StructuredCallParams<T>): Promise<z.infer<T>> {
  try {
    return await generateStructured(params);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const fields = error.issues.map((issue) => issue.path.join('.') || 'record');
      throw new Error(`Invalid generated content for ${slug}: ${fields.join(', ')}`);
    }
    throw new Error(`Content generation failed for ${slug}. Check the LLM settings and response format.`);
  }
}

async function generateBflCities() {
  const output: CityPreview[] = [];

  for (const city of cities) {
    const slug = `bankrotstvo-${city.slug}`;
    const { system, user } = buildCityBflPrompt(city);
    const mockData = {
      title: `Банкротство физлиц ${city.cityPrepositional} — калькулятор списания долгов`,
      description: `Банкротство ${city.cityPrepositional}: анонимная проверка условий МФЦ и суда, оценка обязательных расходов и рисков по 127-ФЗ.`,
      h1: `Банкротство физических лиц ${city.cityPrepositional}`,
      introLead: `Проверьте, подходит ли банкротство через МФЦ или через суд. Для бесплатной процедуры в МФЦ долг должен составлять от 25 000 до 1 000 000 ₽ и должно выполняться хотя бы одно из условий закона. Судебные дела рассматривает ${city.arbitrationCourtName}.`,
      keyTakeaways: [
        `Дела о судебном банкротстве рассматривает ${city.arbitrationCourtName}.`,
        'При подаче заявления самим должником госпошлина составляет 0 ₽, обязательный депозит управляющему — 25 000 ₽.',
        'Единственное пригодное для проживания жильё обычно защищено от взыскания. Для ипотечного жилья действуют особые правила.',
      ],
      comparisonRows: [
        { criterion: 'Сумма долга', mfcOption: '25 000 – 1 000 000 ₽', courtOption: 'При добровольной подаче учитываются признаки неплатёжеспособности или недостаточности имущества' },
        { criterion: 'Обязательные затраты', mfcOption: '0 ₽', courtOption: '25 000 ₽ управляющему за процедуру и расходы, в том числе на публикации' },
        { criterion: 'Срок процедуры', mfcOption: '6 месяцев при штатном завершении', courtOption: 'Зависит от процедур и обстоятельств дела' },
      ],
      pitfalls: [
        'Продажа или дарение автомобиля и недвижимости родственникам за последние 3 года часто оспариваются в суде.',
        'Алименты и возмещение вреда здоровью списанию не подлежат даже после завершения процедуры.',
        'Наличие закрытого исполнительного производства ФССП по п. 4 ч. 1 ст. 46 обязательно для базового сценария МФЦ.',
      ],
      faq: [
        {
          question: `Куда подавать заявление на судебное банкротство ${city.cityPrepositional}?`,
          answer: `Заявление подаётся в ${city.arbitrationCourtName} по адресу: ${city.arbitrationCourtAddress}. Подать пакет документов можно лично, почтой или онлайн через систему «Мой Арбитр».`,
        },
        {
          question: 'Сколько денег оставляют должнику во время процедуры?',
          answer: `При реализации имущества учитывают прожиточный минимум должника и иждивенцев. Сумма ${city.livingWageRub.toLocaleString('ru-RU')} ₽ приведена как региональный ориентир.`,
        },
        {
          question: 'Списываются ли долги по микрозаймам МФО?',
          answer: `Задолженность по микрозаймам может быть списана при банкротстве. ${mfoAccrualCapDescription}`,
        },
        {
          question: 'Заберут ли единственную квартиру?',
          answer: 'Единственное пригодное жильё обычно защищено от взыскания. Если оно в ипотеке, кредитор может обратить на него взыскание. В отдельных случаях жильё позволяет сохранить соглашение с залоговым кредитором.',
        },
      ],
    };

    const generated = await generatePage(slug, {
      system,
      user,
      schema: PseoPageContentSchema,
      mockData,
    });

    output.push({
      slug,
      cluster: 'bfl_city',
      geoSlug: city.slug,
      data: { kind: 'bfl', ...generated },
    });
  }

  return output;
}

async function generateMfoIntents() {
  const output: MfoPreview[] = [];

  for (const intent of intents) {
    const slug = `zaimy-${intent.slug}`;
    const filterRules = validatePseoData(pageFilterRulesSchema, intent.filterRules, slug);
    const amount = intent.targetAmountRub;
    const term = intent.targetTermDays;
    const {
      estimatedReturnRub: legalStandardReturnRub,
      legalMaxCapTotalRub,
    } = estimateNewStandardMfoRepayment(amount, term);

    const { system, user } = buildMfoIntentPrompt({
      slug: intent.slug,
      h1: intent.h1,
      intentGroup: intent.intentGroup,
      targetAmountRub: amount,
      targetTermDays: term,
      legalStandardReturnRub,
      legalMaxCapTotalRub,
    });

    const mockData = {
      title: `${intent.h1} — скоринг и подбор`,
      description: `${intent.h1}. Проверьте шансы на одобрение, сравните условия и рассчитайте сумму к возврату.`,
      h1: intent.h1,
      introLead: `Сравните условия для суммы ${amount.toLocaleString('ru-RU')} ₽ на ${term} дн. Для обычного займа с одним платежом при ставке 0,8% в день расчётная сумма к возврату без просрочки и допуслуг составляет ${legalStandardReturnRub.toLocaleString('ru-RU')} ₽. Перед заявкой проверьте ставку и график в договоре.`,
      selectionCriteria: [
        'Проверьте кредитора в реестре Банка России и сравните полную стоимость кредита (ПСК) в договорах.',
        'При подборе учитываются сумма, срок, способ получения и применимость условий к вашей заявке.',
        `По новому обычному займу на ${amount.toLocaleString('ru-RU')} ₽ сроком не более года лимит по договору с учётом основного долга составляет ${legalMaxCapTotalRub.toLocaleString('ru-RU')} ₽.`,
      ],
      borrowingPitfalls: [
        'Снимайте предустановленные галочки страховок, телемедицины и платного СМС-информирования на этапе подписания СМС-кодом.',
        'При просрочке льготная ставка может перестать действовать. Проверьте условия акции и порядок начисления процентов в договоре.',
        'Если уже есть несколько просроченных займов, проверьте, хватит ли бюджета на новый платёж. Калькулятор банкротства поможет оценить основания по 127-ФЗ.',
      ],
      faq: [
        {
          question: `Сколько реально придётся вернуть при сумме ${amount.toLocaleString('ru-RU')} ₽ на ${term} дн.?`,
          answer: `При действующей акции 0%, своевременном погашении и без допуслуг нужно вернуть ${amount.toLocaleString('ru-RU')} ₽. При 0,8% в день расчёт для обычного займа с одним платежом без допуслуг и просрочки даёт ${legalStandardReturnRub.toLocaleString('ru-RU')} ₽.`,
        },
        {
          question: 'Что делать, если МФО списала деньги за навязанную страховку или подписку?',
          answer: 'По ст. 7 353-ФЗ для новых займов предусмотрено 30 календарных дней со дня согласия на допуслугу, чтобы подать заявление об отказе. Сумма возврата зависит от вида услуги и объёма её оказания.',
        },
        {
          question: 'Передаёт ли сайт мои паспортные данные в МФО?',
          answer: 'Нет. Скоринг и калькулятор переплаты на сайте полностью анонимны — ФИО, паспорт и телефон вы вводите только на официальном сайте выбранной МФО.',
        },
        {
          question: 'Какую максимальную сумму МФО может начислить при просрочке?',
          answer: `${mfoAccrualCapDescription} По новому договору на ${amount.toLocaleString('ru-RU')} ₽ предел с основным долгом составляет ${legalMaxCapTotalRub.toLocaleString('ru-RU')} ₽.`,
        },
      ],
    };

    const generated = await generatePage(slug, {
      system,
      user,
      schema: MfoIntentPageSchema,
      mockData,
    });

    output.push({
      slug,
      cluster: 'mfo_intent',
      filterRules,
      data: {
        kind: 'mfo_intent',
        ...generated,
        costExample: {
          amountRub: amount,
          termDays: term,
          zeroPercentReturnRub: amount,
          standardRateReturnRub: legalStandardReturnRub,
          legalMaxCapTotalRub,
        },
      },
    });
  }

  return output;
}

async function main() {
  assertNoBlockedBrands(JSON.stringify({ cities, intents }), 'pSEO seeds');
  const bflPages = await generateBflCities();
  const mfoPages = await generateMfoIntents();
  parsePageBatch(bflPages, mfoPages);

  fs.writeFileSync(previewPath(cityPreviewFile), `${JSON.stringify(bflPages, null, 2)}\n`, 'utf8');
  fs.writeFileSync(previewPath(mfoPreviewFile), `${JSON.stringify(mfoPages, null, 2)}\n`, 'utf8');

  console.log(
    `Generated and validated ${bflPages.length} BFL city pages and ${mfoPages.length} MFO intent pages.`
  );
}

main().catch((error: unknown) => {
  console.error('pSEO generation failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
