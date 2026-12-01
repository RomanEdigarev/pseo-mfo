import OpenAI from 'openai';
import { z } from 'zod';
import { getEnv } from './env';

export interface StructuredCallParams<T extends z.ZodTypeAny> {
  system: string;
  user: string;
  schema: T;
  model?: string;
  temperature?: number;
  mockData?: z.infer<T>;
}

export async function generateStructured<T extends z.ZodTypeAny>({
  system,
  user,
  schema,
  model,
  temperature = 0.35,
  mockData,
}: StructuredCallParams<T>): Promise<z.infer<T>> {
  const env = getEnv();
  if (env.LLM_MOCK_MODE === 'true') {
    if (mockData === undefined) throw new Error('Mock data is required in LLM mock mode');
    return schema.parse(mockData);
  }

  const client = new OpenAI({
    apiKey: env.LLM_API_KEY,
    baseURL: env.LLM_BASE_URL,
    timeout: 40_000,
    maxRetries: 2,
  });

  const completion = await client.chat.completions.create({
    model: model ?? env.LLM_MODEL,
    temperature,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: `${system}\n\nОтвечай строго валидным JSON-объектом без markdown-разметки и пояснений вне JSON.`,
      },
      { role: 'user', content: user },
    ],
  });

  const raw = completion.choices[0]?.message?.content;
  if (!raw) {
    throw new Error('LLM returned empty content');
  }

  const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const parsedJson: unknown = JSON.parse(cleaned);
  return schema.parse(parsedJson);
}
