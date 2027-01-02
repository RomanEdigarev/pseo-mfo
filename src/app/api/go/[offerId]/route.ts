import type { NextRequest } from 'next/server';
import { mfoPilotCampaign, mfoPilotCookie } from '@/lib/mfo/pilot-attribution';
import {
  clickAttribution,
  isBotUserAgent,
  positiveDatabaseInteger,
  readQueryFields,
} from '@/lib/partner-tracking';
import { recordPartnerClick } from '@/lib/partner-tracking-store';
import { createRateLimiter, extractClientIp } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
const goRateLimiter = createRateLimiter({ maxRequests: 20, windowMs: 60_000 });

export async function GET(request: NextRequest, { params }: { params: Promise<{ offerId: string }> }): Promise<Response> {
  if (isBotUserAgent(request.headers.get('user-agent'))) {
    return new Response(null, { status: 403, headers });
  }

  const rate = goRateLimiter.check(extractClientIp(request));
  if (!rate.allowed) {
    return new Response(null, {
      status: 429,
      headers: { ...headers, 'Retry-After': String(rate.retryAfterSec) },
    });
  }

  const id = positiveDatabaseInteger.safeParse((await params).offerId);
  const fields = readQueryFields(new URL(request.url).searchParams, ['pageSlug', 'calcSegment', 'pos']);
  const attribution = clickAttribution.safeParse(fields);
  if (!id.success || !attribution.success) return new Response(null, { status: 400, headers });

  try {
    const campaign = request.cookies.get(mfoPilotCookie)?.value === mfoPilotCampaign ? mfoPilotCampaign : undefined;
    const click = await recordPartnerClick(id.data, attribution.data, campaign);
    if (!click) return new Response(null, { status: 404, headers });

    // Nginx generates this ID and replaces any incoming value on the public route.
    const requestId = request.headers.get('x-request-id');
    if (requestId && /^[0-9a-f]{32}$/.test(requestId)) {
      console.info(JSON.stringify({
        event: 'partner_click_recorded', request_id: requestId, offer_id: id.data, click_id: click.clickId,
      }));
    }

    return new Response(null, { status: 302, headers: { ...headers, Location: click.destination.href } });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}

export function HEAD(): Response {
  return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET' } });
}
