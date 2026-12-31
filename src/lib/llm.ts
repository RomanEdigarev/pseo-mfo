import OpenAI from 'openai';
import { z } from 'zod';
import { getEnv, resolveLlmProvider, type AppEnv } from './env';

export interface LlmGroundingSource {
  title: string;
  url: string;
}

export interface LlmGroundingMetadata {
  provider: 'gemini' | 'openai' | 'mock';
  usedWebSearch: boolean;
  searchQueries: string[];
  sources: LlmGroundingSource[];
}

export interface StructuredCallParams<T extends z.ZodTypeAny> {
  system: string;
  user: string;
  schema: T;
  model?: string;
  temperature?: number;
  maxCompletionTokens?: number;
  /** Включает Google Search Grounding (tools: [{ google_search: {} }]) при работе через Google AI Studio (Gemini). */
  webSearch?: boolean;
  onUsage?: (usage: { inputTokens: number; outputTokens: number }) => void;
  onGrounding?: (metadata: LlmGroundingMetadata) => void;
  mockData?: z.infer<T>;
  mockGrounding?: Partial<LlmGroundingMetadata>;
}

export interface StructuredCallResult<T> {
  data: T;
  grounding: LlmGroundingMetadata;
}

export function extractJsonFromLlmText(raw: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  const candidate = (fenced?.[1] ?? raw).trim();
  if (
    (candidate.startsWith('{') && candidate.endsWith('}')) ||
    (candidate.startsWith('[') && candidate.endsWith(']'))
  ) {
    return candidate;
  }

  const firstObj = candidate.indexOf('{');
  const firstArr = candidate.indexOf('[');
  let start = -1;
  let openChar = '{';
  let closeChar = '}';

  if (firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)) {
    start = firstObj;
    openChar = '{';
    closeChar = '}';
  } else if (firstArr !== -1) {
    start = firstArr;
    openChar = '[';
    closeChar = ']';
  }
  if (start === -1) return candidate;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < candidate.length; i += 1) {
    const ch = candidate[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === openChar) {
      depth += 1;
    } else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) {
        return candidate.slice(start, i + 1);
      }
    }
  }
  return candidate.slice(start);
}

interface GeminiResponseShape {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    groundingMetadata?: {
      webSearchQueries?: unknown;
      groundingChunks?: Array<{
        web?: {
          uri?: unknown;
          title?: unknown;
        };
      }>;
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

function resolveGeminiModel(env: AppEnv, requestedModel?: string): string {
  const raw =
    requestedModel ??
    (env.LLM_MODEL.toLowerCase().startsWith('gemini') || env.LLM_MODEL.toLowerCase().startsWith('models/gemini')
      ? env.LLM_MODEL
      : env.GEMINI_MODEL);
  return raw.replace(/^models\//i, '').trim() || 'gemini-2.5-flash';
}

function parseGeminiGrounding(
  rawMeta: NonNullable<NonNullable<GeminiResponseShape['candidates']>[number]['groundingMetadata']> | undefined,
  usedWebSearch: boolean,
): LlmGroundingMetadata {
  const searchQueries = Array.isArray(rawMeta?.webSearchQueries)
    ? rawMeta.webSearchQueries.filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
    : [];

  const sources: LlmGroundingSource[] = [];
  const seenUrls = new Set<string>();
  for (const chunk of rawMeta?.groundingChunks ?? []) {
    const uri = typeof chunk?.web?.uri === 'string' ? chunk.web.uri.trim() : '';
    const title = typeof chunk?.web?.title === 'string' ? chunk.web.title.trim() : uri;
    if (!uri || seenUrls.has(uri)) continue;
    seenUrls.add(uri);
    sources.push({ title: title || uri, url: uri });
  }

  return {
    provider: 'gemini',
    usedWebSearch,
    searchQueries,
    sources,
  };
}

async function callGeminiGenerateContent(params: {
  env: AppEnv;
  system: string;
  user: string;
  model?: string;
  temperature: number;
  maxCompletionTokens?: number;
  webSearch: boolean;
  onUsage?: (usage: { inputTokens: number; outputTokens: number }) => void;
}): Promise<{ rawText: string; grounding: LlmGroundingMetadata }> {
  const apiKey = params.env.GEMINI_API_KEY || params.env.LLM_API_KEY;
  if (!apiKey) {
    throw new Error('Missing GEMINI_API_KEY or LLM_API_KEY for Google AI Studio call');
  }

  const cleanModel = resolveGeminiModel(params.env, params.model);
  const baseUrl = params.env.GEMINI_BASE_URL.replace(/\/+$/, '');
  const endpoint = `${baseUrl}/models/${encodeURIComponent(cleanModel)}:generateContent`;

  const payload: Record<string, unknown> = {
    systemInstruction: {
      parts: [
        {
          text: `${params.system}\n\nОтвечай строго валидным JSON-объектом без markdown-разметки и пояснений вне JSON.`,
        },
      ],
    },
    contents: [
      {
        role: 'user',
        parts: [{ text: params.user }],
      },
    ],
    generationConfig: {
      temperature: params.temperature,
      ...(params.maxCompletionTokens ? { maxOutputTokens: params.maxCompletionTokens } : {}),
      // При включённом google_search часть версий Gemini v1beta отклоняет responseMimeType: application/json.
      ...(!params.webSearch ? { responseMimeType: 'application/json' } : {}),
    },
    ...(params.webSearch ? { tools: [{ google_search: {} }] } : {}),
  };

  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(60_000),
      });

      const body = (await res.json().catch(() => ({}))) as GeminiResponseShape;

      if (!res.ok) {
        const errStatus = body.error?.status ?? `HTTP_${res.status}`;
        const errMsg = body.error?.message ?? `Gemini API error (${res.status})`;
        const err = new Error(`Google AI Studio (${cleanModel}) failed [${errStatus}]: ${errMsg}`);
        if (res.status === 429 || res.status >= 500) {
          lastError = err;
          await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
          continue;
        }
        throw err;
      }

      if (body.usageMetadata && params.onUsage) {
        params.onUsage({
          inputTokens: body.usageMetadata.promptTokenCount ?? 0,
          outputTokens: body.usageMetadata.candidatesTokenCount ?? 0,
        });
      }

      const candidate = body.candidates?.[0];
      const parts = candidate?.content?.parts ?? [];
      const rawText = parts
        .map((p) => (typeof p.text === 'string' ? p.text : ''))
        .join('')
        .trim();

      if (!rawText) {
        throw new Error(`Google AI Studio (${cleanModel}) returned empty content`);
      }

      const grounding = parseGeminiGrounding(candidate?.groundingMetadata, params.webSearch);
      return { rawText, grounding };
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < 2 && /timeout|network|fetch failed/i.test(lastError.message)) {
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError ?? new Error('Google AI Studio call failed');
}

export async function generateStructuredWithGrounding<T extends z.ZodTypeAny>({
  system,
  user,
  schema,
  model,
  temperature = 0.35,
  maxCompletionTokens,
  webSearch = false,
  onUsage,
  onGrounding,
  mockData,
  mockGrounding,
}: StructuredCallParams<T>): Promise<StructuredCallResult<z.infer<T>>> {
  const env = getEnv();
  if (env.LLM_MOCK_MODE === 'true') {
    if (mockData === undefined) throw new Error('Mock data is required in LLM mock mode');
    const grounding: LlmGroundingMetadata = {
      provider: 'mock',
      usedWebSearch: mockGrounding?.usedWebSearch ?? webSearch,
      searchQueries: mockGrounding?.searchQueries ?? [],
      sources: mockGrounding?.sources ?? [],
    };
    onGrounding?.(grounding);
    return { data: schema.parse(mockData), grounding };
  }

  const provider = resolveLlmProvider(env, model);

  if (provider === 'gemini') {
    const { rawText, grounding } = await callGeminiGenerateContent({
      env,
      system,
      user,
      model,
      temperature,
      maxCompletionTokens,
      webSearch,
      onUsage,
    });
    onGrounding?.(grounding);
    const cleaned = extractJsonFromLlmText(rawText);
    const parsedJson: unknown = JSON.parse(cleaned);
    return { data: schema.parse(parsedJson), grounding };
  }

  const client = new OpenAI({
    apiKey: env.LLM_API_KEY,
    baseURL: env.LLM_BASE_URL,
    timeout: 40_000,
    maxRetries: 2,
  });

  const selectedModel = model ?? env.LLM_MODEL;
  const completion = await client.chat.completions.create({
    model: selectedModel,
    // Luna uses reasoning by default, which disallows a custom temperature.
    temperature: selectedModel === 'gpt-6-luna' ? undefined : temperature,
    ...(selectedModel === 'gpt-6-luna' && { reasoning_effort: 'low' }),
    max_completion_tokens: maxCompletionTokens,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: `${system}\n\nОтвечай строго валидным JSON-объектом без markdown-разметки и пояснений вне JSON.`,
      },
      { role: 'user', content: user },
    ],
  });

  if (completion.usage && onUsage) {
    onUsage({
      inputTokens: completion.usage.prompt_tokens,
      outputTokens: completion.usage.completion_tokens,
    });
  }
  const raw = completion.choices[0]?.message?.content;
  if (!raw) {
    throw new Error('LLM returned empty content');
  }

  const grounding: LlmGroundingMetadata = {
    provider: 'openai',
    usedWebSearch: false,
    searchQueries: [],
    sources: [],
  };
  onGrounding?.(grounding);

  const cleaned = extractJsonFromLlmText(raw);
  const parsedJson: unknown = JSON.parse(cleaned);
  return { data: schema.parse(parsedJson), grounding };
}

export async function generateStructured<T extends z.ZodTypeAny>(
  params: StructuredCallParams<T>,
): Promise<z.infer<T>> {
  const result = await generateStructuredWithGrounding(params);
  return result.data;
}
