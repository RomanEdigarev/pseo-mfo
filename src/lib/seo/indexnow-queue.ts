import { randomUUID } from 'node:crypto';
import { notifyIndexNow } from '@/lib/pseo/index-now';

export type IndexNowEventType = 'NEW' | 'UPDATED' | 'DELETED';

export interface IndexNowPageState {
  canonicalPath: string;
  contentHash: string;
  isPublished: boolean;
}

export interface LastSuccessfulIndexNowEvent {
  canonicalPath: string;
  eventType: IndexNowEventType;
  contentHash: string;
}

export interface QueuedIndexNowEvent {
  canonicalPath: string;
  eventType: IndexNowEventType;
  contentHash: string;
}

export interface IndexNowBatchResult {
  batchId: string;
  urlsCount: number;
  httpStatus: number | null;
  dryRun: boolean;
  events: QueuedIndexNowEvent[];
}

export interface SubmitIndexNowQueueResult {
  dryRun: boolean;
  totalQueued: number;
  batches: IndexNowBatchResult[];
}

export const INDEXNOW_MAX_BATCH_SIZE = 1000;

export function computeIndexNowQueue(
  currentPages: readonly IndexNowPageState[],
  lastHttp200Events: ReadonlyMap<string, LastSuccessfulIndexNowEvent>,
): QueuedIndexNowEvent[] {
  const queue: QueuedIndexNowEvent[] = [];
  const seenPaths = new Set<string>();

  for (const page of currentPages) {
    seenPaths.add(page.canonicalPath);
    const prev = lastHttp200Events.get(page.canonicalPath);

    if (page.isPublished) {
      if (!prev || prev.eventType === 'DELETED') {
        queue.push({
          canonicalPath: page.canonicalPath,
          eventType: 'NEW',
          contentHash: page.contentHash,
        });
      } else if (prev.contentHash !== page.contentHash) {
        queue.push({
          canonicalPath: page.canonicalPath,
          eventType: 'UPDATED',
          contentHash: page.contentHash,
        });
      }
    } else if (prev && prev.eventType !== 'DELETED') {
      queue.push({
        canonicalPath: page.canonicalPath,
        eventType: 'DELETED',
        contentHash: page.contentHash,
      });
    }
  }

  for (const [canonicalPath, prev] of lastHttp200Events.entries()) {
    if (!seenPaths.has(canonicalPath) && prev.eventType !== 'DELETED') {
      queue.push({
        canonicalPath,
        eventType: 'DELETED',
        contentHash: prev.contentHash,
      });
    }
  }

  return queue.sort((a, b) => a.canonicalPath.localeCompare(b.canonicalPath));
}

export function chunkIndexNowBatches(
  events: readonly QueuedIndexNowEvent[],
  maxBatchSize = INDEXNOW_MAX_BATCH_SIZE,
): QueuedIndexNowEvent[][] {
  if (maxBatchSize < 1 || maxBatchSize > INDEXNOW_MAX_BATCH_SIZE) {
    throw new Error(`IndexNow batch size must be between 1 and ${INDEXNOW_MAX_BATCH_SIZE}`);
  }
  const batches: QueuedIndexNowEvent[][] = [];
  for (let i = 0; i < events.length; i += maxBatchSize) {
    batches.push(events.slice(i, i + maxBatchSize));
  }
  return batches;
}

export async function submitIndexNowQueue(options: {
  events: readonly QueuedIndexNowEvent[];
  origin: string;
  key?: string | null;
  execute?: boolean;
  humanApproval?: string | boolean;
  maxBatchSize?: number;
  request?: typeof fetch;
  recordEvents?: (batchId: string, events: readonly QueuedIndexNowEvent[], httpStatus: number) => Promise<void>;
}): Promise<SubmitIndexNowQueueResult> {
  const execute = options.execute === true;
  const approved = options.humanApproval === true || options.humanApproval === 'true';

  if (execute && !approved) {
    throw new Error('Refusing --execute without HUMAN_APPROVAL=true');
  }

  const dryRun = !execute;
  const batches = chunkIndexNowBatches(options.events, options.maxBatchSize ?? INDEXNOW_MAX_BATCH_SIZE);
  const results: IndexNowBatchResult[] = [];

  for (const batch of batches) {
    const batchId = randomUUID();
    if (dryRun) {
      results.push({
        batchId,
        urlsCount: batch.length,
        httpStatus: null,
        dryRun: true,
        events: batch,
      });
      continue;
    }

    if (!options.key) {
      throw new Error('INDEXNOW_KEY is required when --execute is set');
    }

    const paths = batch.map((e) => e.canonicalPath);
    const httpStatus = await notifyIndexNow(options.origin, options.key, paths, options.request);
    if (options.recordEvents) {
      await options.recordEvents(batchId, batch, httpStatus);
    }

    results.push({
      batchId,
      urlsCount: batch.length,
      httpStatus,
      dryRun: false,
      events: batch,
    });
  }

  return {
    dryRun,
    totalQueued: options.events.length,
    batches: results,
  };
}
