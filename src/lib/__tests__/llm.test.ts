import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { generateStructured } from '../llm';

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('LLM_MOCK_MODE', undefined);
  vi.stubEnv('LLM_API_KEY', undefined);
  vi.stubEnv('POSTBACK_SECRET', undefined);
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network must not be called'));
});

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('LLM environment integration', () => {
  const params = { system: 'Return JSON', user: 'test', schema: z.object({ text: z.string().min(1) }) };

  it('uses the default mock setting and validates the result without network access', async () => {
    await expect(generateStructured({ ...params, mockData: { text: 'ok' } })).resolves.toEqual({ text: 'ok' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rejects missing mock data without falling through to a live call', async () => {
    await expect(generateStructured(params)).rejects.toThrow('Mock data is required');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('validates mock output with Zod', async () => {
    await expect(generateStructured({ ...params, mockData: { text: '' } })).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rejects live mode without a key before making a request', async () => {
    vi.stubEnv('LLM_MOCK_MODE', 'false');
    await expect(generateStructured(params)).rejects.toThrow('LLM_API_KEY');
    expect(fetch).not.toHaveBeenCalled();
  });
});
