import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { generateStructured } from '../llm';

const { createCompletion } = vi.hoisted(() => ({ createCompletion: vi.fn() }));
vi.mock('openai', () => ({
  default: class {
    chat = { completions: { create: createCompletion } };
  },
}));

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('LLM_MOCK_MODE', undefined);
  vi.stubEnv('LLM_API_KEY', undefined);
  vi.stubEnv('POSTBACK_SECRET', undefined);
  createCompletion.mockReset();
});

afterEach(() => vi.unstubAllEnvs());

describe('LLM environment integration', () => {
  const params = { system: 'Return JSON', user: 'test', schema: z.object({ text: z.string().min(1) }) };

  it('uses the default mock setting and validates the result without network access', async () => {
    await expect(generateStructured({ ...params, mockData: { text: 'ok' } })).resolves.toEqual({ text: 'ok' });
    expect(createCompletion).not.toHaveBeenCalled();
  });

  it('rejects missing mock data without falling through to a live call', async () => {
    await expect(generateStructured(params)).rejects.toThrow('Mock data is required');
    expect(createCompletion).not.toHaveBeenCalled();
  });

  it('validates mock output with Zod', async () => {
    await expect(generateStructured({ ...params, mockData: { text: '' } })).rejects.toThrow();
    expect(createCompletion).not.toHaveBeenCalled();
  });

  it('rejects live mode without a key before making a request', async () => {
    vi.stubEnv('LLM_MOCK_MODE', 'false');
    await expect(generateStructured(params)).rejects.toThrow('LLM_API_KEY');
    expect(createCompletion).not.toHaveBeenCalled();
  });

  it('omits custom temperature for Luna and retains it for other models', async () => {
    vi.stubEnv('LLM_MOCK_MODE', 'false');
    vi.stubEnv('LLM_API_KEY', 'test-credential');
    vi.stubEnv('LLM_MODEL', 'gpt-6-luna');
    createCompletion.mockResolvedValue({ choices: [{ message: { content: '{"text":"ok"}' } }] });

    await expect(generateStructured(params)).resolves.toEqual({ text: 'ok' });
    expect(createCompletion).toHaveBeenLastCalledWith(expect.objectContaining({
      model: 'gpt-6-luna', temperature: undefined, response_format: { type: 'json_object' },
    }));

    await generateStructured({ ...params, model: 'gpt-4o-mini', temperature: 0.2 });
    expect(createCompletion).toHaveBeenLastCalledWith(expect.objectContaining({
      model: 'gpt-4o-mini', temperature: 0.2,
    }));
  });
});
