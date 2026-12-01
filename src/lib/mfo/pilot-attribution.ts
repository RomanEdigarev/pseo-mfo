export const mfoPilotCampaign = 'opora-mfo-pilot';
export const mfoPilotCookie = 'opora_mfo_campaign';

const landingPaths = new Set([
  '/zaimy/bez-strahovki-i-podpisok',
  '/zaimy/na-30-dney',
  '/zaimy/po-sbp',
  '/zaimy/s-prosrochkami-proverka',
]);

const pilotTags = {
  utm_source: 'yandex',
  utm_medium: 'cpc',
  utm_campaign: mfoPilotCampaign,
};

export function isMfoPilotArrival(pathname: string, search: URLSearchParams): boolean {
  const [yclid, duplicateYclid] = search.getAll('yclid');
  return landingPaths.has(pathname) &&
    duplicateYclid === undefined && /^[0-9]{1,32}$/.test(yclid ?? '') &&
    Object.entries(pilotTags).every(([key, expected]) => {
      const [tag, duplicate] = search.getAll(key);
      return tag === expected && duplicate === undefined;
    });
}
