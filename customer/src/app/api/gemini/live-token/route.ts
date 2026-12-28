import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Modality } from "@google/genai";
import { getGeminiApiKey, isGeminiConfigured } from "@/lib/gemini";
import {
  buildVoiceSystemInstruction,
  GEMINI_LIVE_MODEL,
  isSupportedVoiceName,
  NETBITE_VOICE_TOOLS,
} from "@/lib/voice-agent-config";

export async function GET() {
  return NextResponse.json({
    configured: isGeminiConfigured(),
    model: GEMINI_LIVE_MODEL,
  });
}

export async function POST(req: NextRequest) {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return NextResponse.json(
      {
        configured: false,
        error:
          "Voice support is currently unavailable.",
      },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      zoneLabel?: string;
      customerName?: string;
      voiceName?: string;
      activeOrderCount?: number;
      cartSummary?: string;
    };

    const requestedVoice = (body.voiceName ?? "Kore").trim();
    const voiceName = isSupportedVoiceName(requestedVoice)
      ? requestedVoice
      : "Kore";

    const systemInstructionText = buildVoiceSystemInstruction({
      zoneLabel: body.zoneLabel,
      customerName: body.customerName,
      activeOrderCount:
        typeof body.activeOrderCount === "number" ? body.activeOrderCount : 0,
      cartSummary: body.cartSummary,
    });

    const client = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: "v1beta" },
    });

    const expireTime = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const newSessionExpireTime = new Date(
      Date.now() + 2 * 60 * 1000
    ).toISOString();

    const token = await client.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: {
          model: GEMINI_LIVE_MODEL,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
            systemInstruction: {
              parts: [{ text: systemInstructionText }],
            },
            tools: NETBITE_VOICE_TOOLS,
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            contextWindowCompression: {
              slidingWindow: {},
            },
          },
        },
        lockAdditionalFields: [],
      },
    });

    if (!token?.name) {
      return NextResponse.json(
        {
          configured: true,
          error: "Voice support is currently unavailable.",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      configured: true,
      token: token.name,
      model: GEMINI_LIVE_MODEL,
      voiceName,
      expiresAt: expireTime,
    });
  } catch {
    return NextResponse.json(
      {
        configured: true,
        error: "Voice support is currently unavailable. Please try again later.",
      },
      { status: 502 }
    );
  }
}
