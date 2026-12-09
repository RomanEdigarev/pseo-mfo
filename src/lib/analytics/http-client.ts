import { z } from 'zod';

export class AnalyticsAuthError extends Error {
  readonly status: number;
  readonly source: string;

  constructor(source: string, status: number, message: string) {
    super(message);
    this.name = 'AnalyticsAuthError';
    this.source = source;
    this.status = status;
  }
}

export class AnalyticsSchemaError extends Error {
  readonly source: string;

  constructor(source: string, message: string) {
    super(message);
    this.name = 'AnalyticsSchemaError';
    this.source = source;
  }
}

export class AnalyticsHttpError extends Error {
  readonly status: number;
  readonly source: string;

  constructor(source: string, status: number, message: string) {
    super(message);
    this.name = 'AnalyticsHttpError';
    this.source = source;
    this.status = status;
  }
}

export function maskSecret(value: string): string {
  if (!value) return '[empty]';
  if (value.length <= 8) return '***';
  return `${value.slice(0, 3)}***${value.slice(-3)}`;
}

export function redactSecrets(input: string, secrets: readonly string[]): string {
  let output = input;
  for (const secret of secrets) {
    if (secret && secret.length >= 4) {
      output = output.split(secret).join(maskSecret(secret));
    }
  }
  return output;
}

export type FetchFn = (input: string | URL, init?: RequestInit) => Promise<Response>;

export type HttpClientOptions = {
  source: string;
  fetchFn?: FetchFn;
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  minIntervalMs?: number;
  secrets?: readonly string[];
  sleepFn?: (ms: number) => Promise<void>;
  randomFn?: () => number;
};

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

export class AnalyticsHttpClient {
  private readonly source: string;
  private readonly fetchFn: FetchFn;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  private readonly minIntervalMs: number;
  private readonly secrets: readonly string[];
  private readonly sleepFn: (ms: number) => Promise<void>;
  private readonly randomFn: () => number;
  private lastRequestAt = 0;

  constructor(options: HttpClientOptions) {
    this.source = options.source;
    this.fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.maxRetries = options.maxRetries ?? 3;
    this.baseDelayMs = options.baseDelayMs ?? 300;
    this.minIntervalMs = options.minIntervalMs ?? 0;
    this.secrets = options.secrets ?? [];
    this.sleepFn = options.sleepFn ?? defaultSleep;
    this.randomFn = options.randomFn ?? Math.random;
  }

  private async pace(): Promise<void> {
    if (this.minIntervalMs <= 0) return;
    const elapsed = Date.now() - this.lastRequestAt;
    if (elapsed < this.minIntervalMs) {
      await this.sleepFn(this.minIntervalMs - elapsed);
    }
    this.lastRequestAt = Date.now();
  }

  private computeBackoffMs(attempt: number): number {
    const exp = this.baseDelayMs * Math.pow(2, attempt);
    const jitter = Math.floor(this.randomFn() * Math.max(50, this.baseDelayMs));
    return exp + jitter;
  }

  async requestJson<T>(url: string, init: RequestInit, schema: z.ZodType<T>): Promise<T> {
    let lastError: unknown;

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      await this.pace();
      try {
        const response = await this.fetchFn(url, {
          ...init,
          signal: init.signal ?? AbortSignal.timeout(this.timeoutMs),
        });

        if (response.status === 401 || response.status === 403) {
          throw new AnalyticsAuthError(
            this.source,
            response.status,
            redactSecrets(`${this.source}: authorization failed with HTTP ${response.status}`, this.secrets),
          );
        }

        if (!response.ok) {
          const message = redactSecrets(`${this.source}: HTTP ${response.status}`, this.secrets);
          if (isRetryableStatus(response.status) && attempt < this.maxRetries) {
            await this.sleepFn(this.computeBackoffMs(attempt));
            continue;
          }
          throw new AnalyticsHttpError(this.source, response.status, message);
        }

        let rawJson: unknown;
        try {
          rawJson = await response.json();
        } catch (err) {
          throw new AnalyticsSchemaError(
            this.source,
            redactSecrets(
              `${this.source}: invalid JSON response (${err instanceof Error ? err.message : 'parse error'})`,
              this.secrets,
            ),
          );
        }

        const parsed = schema.safeParse(rawJson);
        if (!parsed.success) {
          throw new AnalyticsSchemaError(
            this.source,
            redactSecrets(
              `${this.source}: response schema mismatch (${parsed.error.issues.map((i) => i.path.join('.')).join(', ')})`,
              this.secrets,
            ),
          );
        }

        return parsed.data;
      } catch (error) {
        if (error instanceof AnalyticsAuthError || error instanceof AnalyticsSchemaError || error instanceof AnalyticsHttpError) {
          throw error;
        }
        lastError = error;
        if (attempt < this.maxRetries) {
          await this.sleepFn(this.computeBackoffMs(attempt));
          continue;
        }
      }
    }

    const msg = lastError instanceof Error ? lastError.message : 'network error';
    throw new AnalyticsHttpError(this.source, 0, redactSecrets(`${this.source}: request failed (${msg})`, this.secrets));
  }
}
