import { GoogleGenAI } from "@google/genai";

export const GEMINI_MODEL = process.env.GEMINI_MEAL_MODEL?.trim() || "gemini-flash-lite-latest";

export function getGeminiApiKey(): string | null {
  const key = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  return key.length > 0 ? key : null;
}

export function isGeminiConfigured(): boolean {
  return getGeminiApiKey() !== null;
}

export type GeminiInputBlock =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mime_type: string };

/**
 * Runs a stateless Gemini Interactions API request with strict JSON schema output.
 * Always passes `store: false` so user menu/query payloads are not retained server-side.
 */
export async function runGeminiJson<T>(params: {
  systemInstruction: string;
  input: string | GeminiInputBlock[];
  schema: Record<string, unknown>;
}): Promise<{ ok: true; data: T } | { ok: false; configured: boolean; error: string }> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return {
      ok: false,
      configured: false,
      error: "Custom meal recommendations are temporarily unavailable.",
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      system_instruction: params.systemInstruction,
      generation_config: { max_output_tokens: 800 },
      input: params.input,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: params.schema,
      },
      store: false,
    }, { timeout_ms: 6000, retries: { strategy: "none" } });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      return { ok: false, configured: true, error: "Empty response returned by Gemini." };
    }

    const parsed = JSON.parse(raw) as T;
    return { ok: true, data: parsed };
  } catch {
    return {
      ok: false,
      configured: true,
      error: "Custom meal recommendations are temporarily unavailable.",
    };
  }
}
