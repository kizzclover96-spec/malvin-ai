import { isRecord } from './http.ts';

export type GeminiContent = {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
};

export async function generateGeminiContent(input: {
  apiKey: string;
  model: string;
  systemInstruction: string;
  contents: GeminiContent[];
  generationConfig: Record<string, unknown>;
  signal?: AbortSignal;
}) {
  const provider = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(input.model)}:generateContent?key=${encodeURIComponent(input.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: input.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: input.systemInstruction }] },
        contents: input.contents,
        generationConfig: input.generationConfig,
      }),
    },
  );
  if (!provider.ok) {
    throw Object.assign(new Error('Cloud AI provider could not complete this request.'), {
      status: 502,
      code: 'CLOUD_PROVIDER_FAILED',
    });
  }
  let result: unknown;
  try { result = await provider.json(); }
  catch {
    throw Object.assign(new Error('Cloud AI provider returned an invalid response.'), {
      status: 502,
      code: 'CLOUD_PROVIDER_FAILED',
    });
  }
  if (!isRecord(result)) {
    throw Object.assign(new Error('Cloud AI provider returned an invalid response.'), {
      status: 502,
      code: 'CLOUD_PROVIDER_FAILED',
    });
  }
  return result;
}
