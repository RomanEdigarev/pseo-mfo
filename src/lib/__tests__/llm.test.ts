import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  extractJsonFromLlmText,
  generateStructured,
  generateStructuredWithGrounding,
} from '../llm';

const { createCompletion } = vi.hoisted(() => ({ createCompletion: vi.fn() }));
vi.mock('openai', () => ({
  default: class {
    chat = { completions: { create: createCompletion } };
  },
}));

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('LLM_PROVIDER', undefined);
  vi.stubEnv('LLM_MOCK_MODE', undefined);
  vi.stubEnv('LLM_API_KEY', undefined);
  vi.stubEnv('LLM_BASE_URL', undefined);
  vi.stubEnv('LLM_MODEL', undefined);
  vi.stubEnv('GEMINI_API_KEY', undefined);
  vi.stubEnv('GEMINI_BASE_URL', undefined);
  vi.stubEnv('GEMINI_MODEL', undefined);
  vi.stubEnv('POSTBACK_SECRET', undefined);
  createCompletion.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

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

  it('calls native Google AI Studio (Gemini) API with x-goog-api-key header when GEMINI_API_KEY is set', async () => {
    vi.stubEnv('LLM_MOCK_MODE', 'false');
    vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key');
    vi.stubEnv('GEMINI_MODEL', 'gemini-2.5-flash');

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: { parts: [{ text: '{"text":"gemini-ok"}' }] },
            },
          ],
          usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 8 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const usageCalls: Array<{ inputTokens: number; outputTokens: number }> = [];
    const result = await generateStructured({
      ...params,
      onUsage: (u) => usageCalls.push(u),
    });

    expect(result).toEqual({ text: 'gemini-ok' });
    expect(createCompletion).not.toHaveBeenCalled();
    expect(usageCalls).toEqual([{ inputTokens: 12, outputTokens: 8 }]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchSpy.mock.calls[0]!;
    expect(String(calledUrl)).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    );
    expect(String(calledUrl)).not.toContain('test-gemini-key');
    expect((calledInit?.headers as Record<string, string>)['x-goog-api-key']).toBe('test-gemini-key');
    const sentBody = JSON.parse(String(calledInit?.body)) as Record<string, unknown>;
    expect(sentBody.tools).toBeUndefined();
    expect((sentBody.generationConfig as Record<string, unknown>).responseMimeType).toBe(
      'application/json',
    );
  });

  it('enables Google Search Grounding (google_search tool) and extracts groundingMetadata & fenced JSON', async () => {
    vi.stubEnv('LLM_MOCK_MODE', 'false');
    vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key');
    vi.stubEnv('GEMINI_BASE_URL', 'https://gemini-proxy.example/v1beta');

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: 'Вот результат поиска:\n```json\n{"text":"grounded-ok"}\n```' }],
              },
              groundingMetadata: {
                webSearchQueries: ['ЦБ РФ 545-ФЗ 2026'],
                groundingChunks: [
                  { web: { uri: 'https://www.cbr.ru/press/event/?id=1', title: 'Банк России' } },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const { data, grounding } = await generateStructuredWithGrounding({
      ...params,
      webSearch: true,
    });

    expect(data).toEqual({ text: 'grounded-ok' });
    expect(grounding.provider).toBe('gemini');
    expect(grounding.usedWebSearch).toBe(true);
    expect(grounding.searchQueries).toEqual(['ЦБ РФ 545-ФЗ 2026']);
    expect(grounding.sources).toEqual([
      { title: 'Банк России', url: 'https://www.cbr.ru/press/event/?id=1' },
    ]);

    const [calledUrl, calledInit] = fetchSpy.mock.calls[0]!;
    expect(String(calledUrl)).toBe(
      'https://gemini-proxy.example/v1beta/models/gemini-2.5-flash:generateContent',
    );
    const sentBody = JSON.parse(String(calledInit?.body)) as Record<string, unknown>;
    expect(sentBody.tools).toEqual([{ google_search: {} }]);
    expect((sentBody.generationConfig as Record<string, unknown>).responseMimeType).toBeUndefined();
    expect(extractJsonFromLlmText('Preface {"a": 1, "b": {"c": 2}} trailing')).toBe(
      '{"a": 1, "b": {"c": 2}}',
    );
  });
});
