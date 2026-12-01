import type { NextRequest } from 'next/server';
import { mfoPilotCampaign, mfoPilotCookie } from '@/lib/mfo/pilot-attribution';
import { clickAttribution, positiveDatabaseInteger, readQueryFields } from '@/lib/partner-tracking';
import { recordPartnerClick } from '@/lib/partner-tracking-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };

export async function GET(request: NextRequest, { params }: { params: Promise<{ offerId: string }> }): Promise<Response> {
  const id = positiveDatabaseInteger.safeParse((await params).offerId);
  const fields = readQueryFields(new URL(request.url).searchParams, ['pageSlug', 'calcSegment', 'pos']);
  const attribution = clickAttribution.safeParse(fields);
  if (!id.success || !attribution.success) return new Response(null, { status: 400, headers });

  try {
    const campaign = request.cookies.get(mfoPilotCookie)?.value === mfoPilotCampaign ? mfoPilotCampaign : undefined;
    const destination = await recordPartnerClick(id.data, attribution.data, campaign);
    if (!destination) return new Response(null, { status: 404, headers });
    return new Response(null, { status: 302, headers: { ...headers, Location: destination.href } });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}

export function HEAD(): Response {
  return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET' } });
}
