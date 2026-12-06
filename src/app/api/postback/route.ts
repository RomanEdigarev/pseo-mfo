import { createHash, timingSafeEqual } from 'node:crypto';
import { getEnv, getPartnerPostback } from '@/lib/env';
import { partnerNetwork } from '@/lib/partner-networks';
import { leadgidPostback, partnerPostback, readQueryFields } from '@/lib/partner-tracking';
import { recordLeadgidPostback, recordPartnerPostback } from '@/lib/partner-tracking-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function result(status: number): Response {
  return Response.json({ ok: status === 200 }, { status, headers: { 'Cache-Control': 'no-store' } });
}

function authorized(secret: string, candidate: string | undefined): boolean {
  if (!candidate) return false;
  const expected = createHash('sha256').update(secret).digest();
  const supplied = createHash('sha256').update(candidate).digest();
  return timingSafeEqual(expected, supplied);
}

async function postback(request: Request): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const selection = readQueryFields(query, ['network']);
  const network = partnerNetwork.safeParse(selection?.network ?? 'leadgid');
  if (!selection || !network.success) return result(400);

  const auth = request.headers.get('authorization');
  const secretInQuery = request.method === 'GET' ? readQueryFields(query, ['secret'])?.secret : undefined;
  const candidate = auth === null ? secretInQuery : /^Bearer (.+)$/i.exec(auth)?.[1];

  try {
    const config = network.data === 'leadgid' ? null : getPartnerPostback(network.data);
    const secret = network.data === 'leadgid' ? getEnv().POSTBACK_SECRET : config?.secret;
    if (!secret) return result(503);
    if (!authorized(secret, candidate)) return result(401);

    const fields: unknown = request.method === 'GET'
      ? readQueryFields(query, ['aff_sub', 'lead_id', 'goal_id', 'status', 'payout', 'currency'])
      : await request.json().catch(() => null);
    const event = (network.data === 'leadgid' ? leadgidPostback : partnerPostback(config?.statusMap)).safeParse(fields);
    if (!event.success) return result(400);

    const status = network.data === 'leadgid'
      ? await recordLeadgidPostback(event.data)
      : await recordPartnerPostback(event.data, network.data);
    return result({ ok: 200, not_found: 404, missing_payout: 400, conflicting_click: 409 }[status]);
  } catch {
    return result(503);
  }
}

export const GET = postback;
export const POST = postback;

export function HEAD(): Response {
  return new Response(null, { status: 405, headers: { Allow: 'GET, POST', 'Cache-Control': 'no-store' } });
}
