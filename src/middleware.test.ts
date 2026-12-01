import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { mfoPilotCampaign, mfoPilotCookie } from '@/lib/mfo/pilot-attribution';
import { middleware } from './middleware';

const origin = 'https://opora.invalid';
const landing = '/zaimy/po-sbp';
const tags = `utm_source=yandex&utm_medium=cpc&utm_campaign=${mfoPilotCampaign}`;
const yclid = '16516632960151829035';

describe('MFO pilot attribution', () => {
  it('keeps only the campaign label in a short-lived first-party cookie for partner clicks', () => {
    const response = middleware(new NextRequest(`${origin}${landing}?${tags}&yclid=${yclid}`));
    expect(response.cookies.get(mfoPilotCookie)).toMatchObject({
      value: mfoPilotCampaign, path: '/api/go', maxAge: 1800, httpOnly: true, secure: true, sameSite: 'lax',
    });
    expect(response.headers.get('set-cookie')).not.toContain(yclid);
  });

  it.each([
    landing,
    `${landing}?${tags}`,
    `${landing}?yclid=${yclid}`,
    `${landing}?${tags}&yclid=${yclid}&utm_source=yandex`,
    `${landing}?${tags}&yclid=${yclid}&yclid=${yclid}`,
    `/zaimy/other?${tags}&yclid=${yclid}`,
  ])('does not store a campaign for %s', (path) => {
    const response = middleware(new NextRequest(origin + path));
    expect(response.cookies.get(mfoPilotCookie)).toBeUndefined();
  });
});
