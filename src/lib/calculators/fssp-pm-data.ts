export type DebtorGroup = 'working' | 'pensioner';

export type AppliedPmSource = 'federal_working' | 'regional' | 'custom';

export interface RegionPm2027 {
  readonly code: string;
  readonly name: string;
  readonly working: number;
  readonly pensioner: number;
  readonly child: number;
  readonly legalSource: string;
}

export interface FsspPmDataset2027 {
  readonly year: 2027;
  readonly effectiveFrom: '2027-01-01';
  readonly verifiedAt: string;
  readonly federalLegalSource: string;
  readonly federal: {
    readonly perCapita: number;
    readonly working: number;
    readonly pensioner: number;
    readonly child: number;
  };
  readonly regions: readonly RegionPm2027[];
}

export const FEDERAL_REGION_CODE = 'RU-FED' as const;

export const FSSP_PM_DATASET_2027: FsspPmDataset2027 = {
  year: 2027,
  effectiveFrom: '2027-01-01',
  verifiedAt: '2026-12-29',
  federalLegalSource:
    'Федеральный закон от 30.11.2026 № 358-ФЗ «О федеральном бюджете на 2027 год и на плановый период 2028 и 2029 годов»',
  federal: {
    perCapita: 20_227,
    working: 22_047,
    pensioner: 17_395,
    child: 19_620,
  },
  regions: [
    {
      code: 'RU-MOW',
      name: 'Москва',
      working: 30_184,
      pensioner: 19_787,
      child: 22_845,
      legalSource: 'Постановление Правительства Москвы от 10.11.2026 № 3004-ПП',
    },
    {
      code: 'RU-SPE',
      name: 'Санкт-Петербург',
      working: 24_031,
      pensioner: 18_960,
      child: 21_386,
      legalSource: 'Постановление Правительства Санкт-Петербурга от 06.11.2026 № 933',
    },
    {
      code: 'RU-MOS',
      name: 'Московская область',
      working: 23_195,
      pensioner: 18_301,
      child: 20_642,
      legalSource: 'Постановление Правительства Московской области от 29.10.2026 № 1442-ПП',
    },
    {
      code: 'RU-CHU',
      name: 'Чукотский автономный округ',
      working: 57_543,
      pensioner: 45_401,
      child: 51_208,
      legalSource: 'Постановление Правительства Чукотского АО от 16.11.2026 № 417',
    },
    {
      code: 'RU-KAM',
      name: 'Камчатский край',
      working: 38_804,
      pensioner: 30_616,
      child: 34_532,
      legalSource: 'Постановление Правительства Камчатского края от 14.12.2026 № 590-П',
    },
    {
      code: 'RU-MAG',
      name: 'Магаданская область',
      working: 38_363,
      pensioner: 30_268,
      child: 34_139,
      legalSource: 'Постановление Правительства Магаданской области от 13.11.2026 № 622-пп',
    },
    {
      code: 'RU-SA',
      name: 'Республика Саха (Якутия)',
      working: 33_292,
      pensioner: 26_267,
      child: 29_627,
      legalSource: 'Постановление Правительства Республики Саха (Якутия) от 03.11.2026 № 392 (в целом по республике)',
    },
    {
      code: 'RU-YAN',
      name: 'Ямало-Ненецкий автономный округ',
      working: 30_205,
      pensioner: 23_831,
      child: 26_880,
      legalSource: 'Постановление Правительства ЯНАО от 22.10.2026 № 542-П',
    },
    {
      code: 'RU-SAK',
      name: 'Сахалинская область',
      working: 29_985,
      pensioner: 23_658,
      child: 26_684,
      legalSource: 'Постановление Правительства Сахалинской области от 11.11.2026 № 416',
    },
    {
      code: 'RU-MUR',
      name: 'Мурманская область',
      working: 29_934,
      pensioner: 23_617,
      child: 26_638,
      legalSource: 'Постановление Правительства Мурманской области от 11.11.2026 № 713-ПП',
    },
    {
      code: 'RU-KHM',
      name: 'Ханты-Мансийский автономный округ — Югра',
      working: 25_055,
      pensioner: 19_830,
      child: 23_022,
      legalSource: 'Постановление Правительства ХМАО — Югры от 09.11.2026 № 373-п',
    },
    {
      code: 'RU-SVE',
      name: 'Свердловская область',
      working: 21_827,
      pensioner: 17_222,
      child: 19_424,
      legalSource: 'Постановление Правительства Свердловской области от 29.10.2026 № 667-ПП',
    },
    {
      code: 'RU-NVS',
      name: 'Новосибирская область',
      working: 21_606,
      pensioner: 17_047,
      child: 19_227,
      legalSource: 'Постановление Правительства Новосибирской области от 19.10.2026 № 516-п',
    },
    {
      code: 'RU-KDA',
      name: 'Краснодарский край',
      working: 21_166,
      pensioner: 16_699,
      child: 18_835,
      legalSource: 'Постановление Губернатора Краснодарского края от 06.11.2026 № 740',
    },
    {
      code: 'RU-TA',
      name: 'Республика Татарстан',
      working: 18_740,
      pensioner: 14_786,
      child: 16_677,
      legalSource: 'Постановление Кабинета Министров Республики Татарстан от 14.11.2026 № 1256',
    },
  ],
};

export interface EffectivePmResolution {
  readonly effectivePmRub: number;
  readonly appliedSource: AppliedPmSource;
  readonly federalWorkingRub: number;
  readonly regionalGroupPmRub: number | null;
  readonly dependentPmRub: number;
  readonly regionCode: string;
  readonly regionName: string;
  readonly legalSource: string;
}

export function findRegionPm2027(
  regionCode: string,
  dataset: FsspPmDataset2027 = FSSP_PM_DATASET_2027,
): RegionPm2027 | undefined {
  return dataset.regions.find((region) => region.code === regionCode);
}

/**
 * Определяет применимый прожиточный минимум строго по ч. 1.1 ст. 99 ФЗ № 229-ФЗ:
 * сохраняется наибольшая из двух величин — федеральный ПМ трудоспособного населения
 * либо региональный ПМ соответствующей социально-демографической группы должника.
 */
export function resolveEffectivePmRub(params: {
  group: DebtorGroup;
  regionCode: string;
  customPmRub?: number;
  dataset?: FsspPmDataset2027;
}): EffectivePmResolution {
  const dataset = params.dataset ?? FSSP_PM_DATASET_2027;
  const federalWorkingRub = dataset.federal.working;
  const region = params.regionCode !== FEDERAL_REGION_CODE
    ? findRegionPm2027(params.regionCode, dataset)
    : undefined;

  if (params.customPmRub !== undefined && Number.isFinite(params.customPmRub) && params.customPmRub >= 0) {
    const customRounded = Math.round(params.customPmRub);
    const usesCustom = customRounded > federalWorkingRub;
    return {
      effectivePmRub: Math.max(federalWorkingRub, customRounded),
      appliedSource: usesCustom ? 'custom' : 'federal_working',
      federalWorkingRub,
      regionalGroupPmRub: customRounded,
      dependentPmRub: region?.child ?? dataset.federal.child,
      regionCode: region?.code ?? FEDERAL_REGION_CODE,
      regionName: region?.name ?? 'Пользовательский ПМ',
      legalSource: usesCustom
        ? 'Введённое пользователем значение регионального ПМ (ч. 1.1 ст. 99 ФЗ № 229-ФЗ)'
        : dataset.federalLegalSource,
    };
  }

  if (region) {
    const regionalGroupPmRub = params.group === 'pensioner' ? region.pensioner : region.working;
    const usesRegional = regionalGroupPmRub > federalWorkingRub;
    return {
      effectivePmRub: Math.max(federalWorkingRub, regionalGroupPmRub),
      appliedSource: usesRegional ? 'regional' : 'federal_working',
      federalWorkingRub,
      regionalGroupPmRub,
      dependentPmRub: region.child,
      regionCode: region.code,
      regionName: region.name,
      legalSource: usesRegional ? region.legalSource : dataset.federalLegalSource,
    };
  }

  return {
    effectivePmRub: federalWorkingRub,
    appliedSource: 'federal_working',
    federalWorkingRub,
    regionalGroupPmRub: null,
    dependentPmRub: dataset.federal.child,
    regionCode: FEDERAL_REGION_CODE,
    regionName: 'Федеральный ПМ (вся РФ)',
    legalSource: dataset.federalLegalSource,
  };
}
