import { describe, expect, it, vi } from 'vitest';
import {
  chunkIndexNowBatches,
  computeIndexNowQueue,
  submitIndexNowQueue,
  type LastSuccessfulIndexNowEvent,
} from '../indexnow-queue';

describe('indexnow-queue', () => {
  it('enqueues only NEW, UPDATED, and DELETED URLs and ignores unchanged contentHash', () => {
    const last200 = new Map<string, LastSuccessfulIndexNowEvent>([
      ['/zaimy/unchanged', { canonicalPath: '/zaimy/unchanged', eventType: 'NEW', contentHash: 'hash-1' }],
      ['/zaimy/updated', { canonicalPath: '/zaimy/updated', eventType: 'NEW', contentHash: 'hash-old' }],
      ['/zaimy/removed', { canonicalPath: '/zaimy/removed', eventType: 'NEW', contentHash: 'hash-rem' }],
    ]);

    const queue = computeIndexNowQueue(
      [
        { canonicalPath: '/zaimy/unchanged', contentHash: 'hash-1', isPublished: true },
        { canonicalPath: '/zaimy/updated', contentHash: 'hash-new', isPublished: true },
        { canonicalPath: '/zaimy/brand-new', contentHash: 'hash-2', isPublished: true },
        { canonicalPath: '/zaimy/removed', contentHash: 'hash-rem', isPublished: false },
      ],
      last200,
    );

    expect(queue).toEqual([
      { canonicalPath: '/zaimy/brand-new', eventType: 'NEW', contentHash: 'hash-2' },
      { canonicalPath: '/zaimy/removed', eventType: 'DELETED', contentHash: 'hash-rem' },
      { canonicalPath: '/zaimy/updated', eventType: 'UPDATED', contentHash: 'hash-new' },
    ]);
  });

  it('sends zero HTTP requests in default --dry-run mode', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const recordMock = vi.fn();

    const result = await submitIndexNowQueue({
      events: [{ canonicalPath: '/zaimy/na-30-dney', eventType: 'NEW', contentHash: 'h1' }],
      origin: 'https://opora-dolg.ru',
      key: '1234567890abcdef',
      request: fetchMock,
      recordEvents: recordMock,
    });

    expect(result.dryRun).toBe(true);
    expect(result.totalQueued).toBe(1);
    expect(result.batches[0]?.httpStatus).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(recordMock).not.toHaveBeenCalled();
  });

  it('throws on --execute without HUMAN_APPROVAL=true', async () => {
    const fetchMock = vi.fn<typeof fetch>();

    await expect(
      submitIndexNowQueue({
        events: [{ canonicalPath: '/zaimy/na-30-dney', eventType: 'NEW', contentHash: 'h1' }],
        origin: 'https://opora-dolg.ru',
        key: '1234567890abcdef',
        execute: true,
        humanApproval: false,
        request: fetchMock,
      }),
    ).rejects.toThrow(/HUMAN_APPROVAL=true/);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('batches <= 1000 URLs and executes HTTP POST when --execute and HUMAN_APPROVAL=true', async () => {
    const events = Array.from({ length: 1005 }, (_, i) => ({
      canonicalPath: `/zaimy/page-${i}`,
      eventType: 'NEW' as const,
      contentHash: `h-${i}`,
    }));

    const batches = chunkIndexNowBatches(events);
    expect(batches).toHaveLength(2);
    expect(batches[0]).toHaveLength(1000);
    expect(batches[1]).toHaveLength(5);

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('.txt')) {
        return new Response('1234567890abcdef', { status: 200 });
      }
      return new Response('', { status: 200 });
    });
    const recordMock = vi.fn(async () => {});

    const result = await submitIndexNowQueue({
      events,
      origin: 'https://opora-dolg.ru',
      key: '1234567890abcdef',
      execute: true,
      humanApproval: 'true',
      request: fetchMock,
      recordEvents: recordMock,
    });

    expect(result.dryRun).toBe(false);
    expect(result.batches).toHaveLength(2);
    expect(result.batches.every((b) => b.httpStatus === 200)).toBe(true);
    expect(recordMock).toHaveBeenCalledTimes(2);
  });
});
