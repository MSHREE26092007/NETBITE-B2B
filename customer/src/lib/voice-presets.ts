export const GEMINI_LIVE_MODEL = "gemini-3.8-live";

export const VOICE_PRESETS = [
  { id: "Kore", label: "Priya (Warm & Clear)" },
  { id: "Aoede", label: "Ananya (Breezy)" },
  { id: "Zephyr", label: "Diya (Bright)" },
  { id: "Puck", label: "Vikram (Upbeat)" },
] as const;

export type VoicePresetName = (typeof VOICE_PRESETS)[number]["id"];

export function isSupportedVoiceName(name: string): name is VoicePresetName {
  return VOICE_PRESETS.some((v) => v.id === name);
}
