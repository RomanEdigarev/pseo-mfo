import { createHash, timingSafeEqual } from 'node:crypto';
import { getEnv } from '@/lib/env';
import { leadgidPostback, readQueryFields } from '@/lib/partner-tracking';
import { recordLeadgidPostback } from '@/lib/partner-tracking-store';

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
  const auth = request.headers.get('authorization');
  const secretInQuery = request.method === 'GET' ? readQueryFields(query, ['secret'])?.secret : undefined;
  const candidate = auth === null ? secretInQuery : /^Bearer (.+)$/i.exec(auth)?.[1];

  try {
    const secret = getEnv().POSTBACK_SECRET;
    if (!secret) return result(503);
    if (!authorized(secret, candidate)) return result(401);

    const fields: unknown = request.method === 'GET'
      ? readQueryFields(query, ['aff_sub', 'lead_id', 'goal_id', 'status', 'payout', 'currency'])
      : await request.json().catch(() => null);
    const event = leadgidPostback.safeParse(fields);
    if (!event.success) return result(400);

    const status = await recordLeadgidPostback(event.data);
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
