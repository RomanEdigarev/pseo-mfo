import { NextResponse } from 'next/server';
import { getReleaseInfo } from '@/lib/env';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { releaseSha, buildTime } = getReleaseInfo();
  return NextResponse.json(
    {
      status: 'ok',
      releaseSha,
      buildTime,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    },
  );
}
