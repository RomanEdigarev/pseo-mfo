import { NextRequest } from 'next/server';
import { buildMfoReformDataset, toReformDatasetCsv } from '@/lib/content/mfo-reform-dataset';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  const format = request.nextUrl.searchParams.get('format') ?? 'json';
  const dataset = buildMfoReformDataset();

  if (format === 'csv') {
    const csv = toReformDatasetCsv(dataset);
    return new Response(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="mfo-reform-2027.csv"',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  }

  if (format === 'json') {
    return Response.json(dataset, {
      status: 200,
      headers: {
        'Cache-Control': 'public, max-age=3600',
      },
    });
  }

  return Response.json({ error: 'Unsupported format. Use ?format=csv or ?format=json' }, { status: 400 });
}
