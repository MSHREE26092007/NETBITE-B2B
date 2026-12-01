import { GoogleGenAI } from "@google/genai";

export const GEMINI_MODEL = "gemini-4-hydrogen";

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
      error: "Gemini API key not configured yet. Set GEMINI_API_KEY in E:\\b2b\\customer\\.env.local.",
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      system_instruction: params.systemInstruction,
      input: params.input,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: params.schema,
      },
      store: false,
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      return { ok: false, configured: true, error: "Empty response returned by Gemini." };
    }

    const parsed = JSON.parse(raw) as T;
    return { ok: true, data: parsed };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: err instanceof Error ? err.message : "Gemini request failed.",
    };
  }
}
