import { timingSafeEqual } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getRevalidateSecret } from '@/lib/env';
import { invalidateMfoDirectoryCache } from '@/lib/mfo/directory-store';

const bodySchema = z
  .object({
    slugs: z.array(z.string().regex(/^[a-z0-9-]{1,80}$/)).max(500).optional(),
  })
  .strict()
  .optional();

function matchesBearerSecret(authHeader: string | null, expectedSecret: string): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice('Bearer '.length).trim();
  const a = Buffer.from(token, 'utf8');
  const b = Buffer.from(expectedSecret, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const secret = getRevalidateSecret();
  if (!secret) {
    return NextResponse.json(
      { error: 'Revalidation secret is not configured' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (!matchesBearerSecret(request.headers.get('authorization'), secret)) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let rawBody: unknown = undefined;
  const contentType = request.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON body' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      );
    }
  }

  const parsed = bodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid payload' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  invalidateMfoDirectoryCache();

  const paths = [
    '/mfo',
    '/mfo/mfk',
    '/mfo/mkk',
    '/mfo/bez-zhalob',
    '/mfo/s-ebs',
    '/sitemap-mfo.xml',
  ];

  for (const p of paths) {
    revalidatePath(p);
  }
  revalidatePath('/mfo/[slug]', 'page');
  revalidatePath('/mfo/page/[page]', 'page');

  const revalidatedSlugs: string[] = [];
  for (const slug of parsed.data?.slugs ?? []) {
    revalidatePath(`/mfo/${slug}`);
    revalidatedSlugs.push(slug);
  }

  return NextResponse.json(
    {
      revalidated: true,
      paths,
      slugsCount: revalidatedSlugs.length,
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}
