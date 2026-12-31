import { buildNewsSitemapXml } from '@/lib/news/feeds-xml';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const xml = await buildNewsSitemapXml();
  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
