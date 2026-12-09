import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { assertNoBlockedBrands } from '@/lib/firewall-guard';
import { GET } from './route';

describe('GET /api/datasets/mfo-reform-2027', () => {
  it('returns valid JSON dataset with sourceUrl, retrievedAt, and zero blocked brands', async () => {
    const req = new NextRequest('https://opora-dolg.ru/api/datasets/mfo-reform-2027?format=json');
    const res = GET(req);
    expect(res.status).toBe(200);

    const body = await res.json() as {
      attribution: string;
      facts: Array<{ sourceUrl: string; retrievedAt: string }>;
      cbrComplaints: Array<{ inn: string; sourceUrl: string; retrievedAt: string }>;
    };

    expect(body.attribution).toBe('https://opora-dolg.ru/issledovaniya/reforma-mfo-2026-2027');
    expect(body.facts.length).toBeGreaterThanOrEqual(10);
    expect(body.facts.every((f) => f.sourceUrl.startsWith('http') && f.retrievedAt.length > 0)).toBe(true);
    expect(body.cbrComplaints.length).toBeGreaterThan(0);
    expect(() => assertNoBlockedBrands(JSON.stringify(body), 'mfo-reform-2027-json')).not.toThrow();
  });

  it('returns UTF-8 BOM CSV with sourceUrl and retrievedAt', async () => {
    const req = new NextRequest('https://opora-dolg.ru/api/datasets/mfo-reform-2027?format=csv');
    const res = GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/csv');

    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
    expect(text.startsWith('\uFEFF')).toBe(true);
    expect(text).toContain('sourceUrl');
    expect(text).toContain('retrievedAt');
    expect(text).toContain('https://opora-dolg.ru/issledovaniya/reforma-mfo-2026-2027');
    expect(() => assertNoBlockedBrands(text, 'mfo-reform-2027-csv')).not.toThrow();
  });

  it('returns 400 for unsupported format', () => {
    const req = new NextRequest('https://opora-dolg.ru/api/datasets/mfo-reform-2027?format=xml');
    const res = GET(req);
    expect(res.status).toBe(400);
  });
});
