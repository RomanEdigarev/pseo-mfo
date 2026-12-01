import { NextResponse, type NextRequest } from 'next/server';
import { isMfoPilotArrival, mfoPilotCampaign, mfoPilotCookie } from '@/lib/mfo/pilot-attribution';

export function middleware(request: NextRequest) {
  const response = NextResponse.next();
  const { pathname, searchParams, protocol } = request.nextUrl;
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  const isHttps = protocol === 'https:' || forwardedProto === 'https';
  if (isMfoPilotArrival(pathname, searchParams)) {
    response.cookies.set(mfoPilotCookie, mfoPilotCampaign, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttps,
      path: '/api/go',
      maxAge: 30 * 60,
    });
  }
  return response;
}

export const config = { matcher: '/zaimy/:slug' };
