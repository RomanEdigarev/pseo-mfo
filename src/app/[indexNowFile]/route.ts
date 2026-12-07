import { getIndexNowKey } from '@/lib/env';

function serveIndexNowKey(key: string | null, filename: string) {
  if (!key || filename !== `${key}.txt`) return new Response(null, { status: 404 });
  return new Response(key, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

export async function GET(_request: Request, { params }: { params: Promise<{ indexNowFile: string }> }) {
  return serveIndexNowKey(getIndexNowKey(), (await params).indexNowFile);
}
