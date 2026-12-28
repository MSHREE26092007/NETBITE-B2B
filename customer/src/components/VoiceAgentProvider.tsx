"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  type FunctionResponseScheduling,
  type LiveServerMessage,
  type Session,
} from "@google/genai";
import {
  CHENNAI_ZONES,
  type ChennaiZone,
  type NetBiteMenuItem,
  type NetBiteRestaurant,
} from "@/lib/netbite-data";
import { MicStreamer, PcmAudioPlayer } from "@/lib/voice-audio";
import {
  GEMINI_LIVE_MODEL,
  type VoicePresetName,
} from "@/lib/voice-presets";
import {
  type VoiceActionCard,
} from "@/lib/voice-tools";
import { fetchCustomerOrderHistory } from "@/lib/supabase";
import { useCart } from "@/store/cart";

export type VoiceCallState =
  | "idle"
  | "connecting"
  | "active"
  | "ended"
  | "error";

export type VoiceTimelineEntry =
  | {
      id: string;
      kind: "message";
      role: "user" | "agent" | "system";
      text: string;
      timestamp: string;
    }
  | {
      id: string;
      kind: "tool";
      toolName: string;
      status: "running" | "done";
      timestamp: string;
    }
  | {
      id: string;
      kind: "card";
      card: VoiceActionCard;
      timestamp: string;
    };

export interface StorefrontVoiceBridge {
  restaurants: NetBiteRestaurant[];
  selectedZone: ChennaiZone;
  customerName?: string;
  cartSummary?: string;
  onAddItem?: (restaurant: NetBiteRestaurant, item: NetBiteMenuItem) => void;
  onApplySearch?: (query: string) => void;
  onOpenCart?: () => void;
}

interface VoiceAgentContextValue {
  isOpen: boolean;
  isMinimized: boolean;
  callState: VoiceCallState;
  configured: boolean | null;
  errorMessage: string | null;
  micMuted: boolean;
  speakerMuted: boolean;
  voiceName: VoicePresetName;
  micLevel: number;
  agentSpeaking: boolean;
  agentLevel: number;
  callSeconds: number;
  entries: VoiceTimelineEntry[];
  interimUserText: string;
  openCallModal: (initialPrompt?: string) => void;
  closeCallModal: () => void;
  setMinimized: (minimized: boolean) => void;
  setVoiceName: (voice: VoicePresetName) => void;
  startCall: (initialPrompt?: string) => Promise<void>;
  endCall: () => void;
  toggleMicMute: () => void;
  toggleSpeakerMute: () => void;
  sendTextInCall: (text: string) => void;
  addItemFromCard: (
    restaurantId: string,
    itemId: string
  ) => boolean;
  registerStorefrontBridge: (bridge: StorefrontVoiceBridge | null) => void;
}

const VoiceAgentContext = createContext<VoiceAgentContextValue | null>(null);

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

const TOOL_STATUS_LABELS: Record<string, string> = {
  lookup_order: "Checking NetBite orders",
  search_restaurants_and_menu: "Searching Chennai kitchens",
  calculate_savings_comparison: "Calculating savings breakdown",
  add_item_to_cart: "Adding dish to cart",
  filter_storefront: "Filtering storefront",
  create_support_ticket: "Logging support ticket",
  check_support_ticket: "Checking support ticket",
};

export function VoiceAgentProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [callState, setCallState] = useState<VoiceCallState>("idle");
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [voiceName, setVoiceName] = useState<VoicePresetName>("Kore");
  const [micLevel, setMicLevel] = useState(0);
  const [agentSpeaking, setAgentSpeaking] = useState(false);
  const [agentLevel, setAgentLevel] = useState(0);
  const [callSeconds, setCallSeconds] = useState(0);
  const [entries, setEntries] = useState<VoiceTimelineEntry[]>([]);
  const [interimUserText, setInterimUserText] = useState("");

  const sessionRef = useRef<Session | null>(null);
  const micRef = useRef<MicStreamer | null>(null);
  const playerRef = useRef<PcmAudioPlayer | null>(null);
  const bridgeRef = useRef<StorefrontVoiceBridge | null>(null);
  const fallbackCatalogRef = useRef<NetBiteRestaurant[]>([]);
  const resumeHandleRef = useRef<string | null>(null);
  const cancelledToolsRef = useRef<Set<string>>(new Set());
  const entriesRef = useRef<VoiceTimelineEntry[]>([]);
  const callStateRef = useRef<VoiceCallState>("idle");
  const intentionalCloseRef = useRef(false);

  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  const checkConfiguration = useCallback(async () => {
    try {
      const res = await fetch("/api/gemini/live-token", { cache: "no-store" });
      if (!res.ok) return null;
      const data = (await res.json()) as { configured?: boolean };
      if (typeof data.configured === "boolean") {
        setConfigured(data.configured);
        return data.configured;
      }
    } catch {
      // Ignore network errors on status check
    }
    return null;
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/gemini/live-token", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ configured?: boolean }>) : null))
      .then((data) => {
        if (!cancelled && data && typeof data.configured === "boolean") {
          setConfigured(data.configured);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (callState !== "active") return;
    const timer = window.setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [callState]);

  const cleanupHardwareAndSession = useCallback(() => {
    try {
      micRef.current?.stop();
    } catch {
      // Ignore mic cleanup errors
    }
    micRef.current = null;

    try {
      playerRef.current?.close();
    } catch {
      // Ignore audio player cleanup errors
    }
    playerRef.current = null;

    try {
      sessionRef.current?.close();
    } catch {
      // Ignore session close errors
    }
    sessionRef.current = null;
    setMicLevel(0);
    setAgentSpeaking(false);
    setAgentLevel(0);
    setInterimUserText("");
  }, []);

  useEffect(() => {
    return () => {
      intentionalCloseRef.current = true;
      cleanupHardwareAndSession();
    };
  }, [cleanupHardwareAndSession]);

  const appendOrMergeTranscript = useCallback(
    (role: "user" | "agent", chunk: string) => {
      const trimmed = chunk;
      if (!trimmed) return;
      setEntries((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.kind === "message" && last.role === role) {
          const needsSpace =
            last.text.length > 0 &&
            !last.text.endsWith(" ") &&
            !trimmed.startsWith(" ") &&
            !/^[.,!?;:]/.test(trimmed);
          const merged = `${last.text}${needsSpace ? " " : ""}${trimmed}`;
          return [
            ...prev.slice(0, -1),
            { ...last, text: merged },
          ];
        }
        return [
          ...prev,
          {
            id: makeId(),
            kind: "message",
            role,
            text: trimmed.trimStart(),
            timestamp: nowTimeLabel(),
          },
        ];
      });
    },
    []
  );

  const pushSystemMessage = useCallback((text: string) => {
    setEntries((prev) => [
      ...prev,
      {
        id: makeId(),
        kind: "message",
        role: "system",
        text,
        timestamp: nowTimeLabel(),
      },
    ]);
  }, []);

  const pushCard = useCallback((card: VoiceActionCard) => {
    setEntries((prev) => [
      ...prev,
      {
        id: makeId(),
        kind: "card",
        card,
        timestamp: nowTimeLabel(),
      },
    ]);
  }, []);

  const getRecentTranscriptText = useCallback((): string => {
    return entriesRef.current
      .filter(
        (e): e is Extract<VoiceTimelineEntry, { kind: "message" }> =>
          e.kind === "message" && e.role !== "system"
      )
      .slice(-10)
      .map((e) => `${e.role === "user" ? "Customer" : "Priya"}: ${e.text}`)
      .join("\n");
  }, []);

  const endCall = useCallback(() => {
    intentionalCloseRef.current = true;
    cleanupHardwareAndSession();
    if (callStateRef.current === "active" || callStateRef.current === "connecting") {
      setCallState("ended");
      pushSystemMessage("Call ended.");
    } else {
      setCallState("idle");
    }
  }, [cleanupHardwareAndSession, pushSystemMessage]);

  const startCall = useCallback(
    async (initialPrompt?: string) => {
      if (callStateRef.current === "connecting" || callStateRef.current === "active") {
        if (initialPrompt && sessionRef.current) {
          sessionRef.current.sendRealtimeInput({ text: initialPrompt });
          appendOrMergeTranscript("user", initialPrompt);
        }
        return;
      }

      intentionalCloseRef.current = false;
      cancelledToolsRef.current.clear();
      resumeHandleRef.current = null;
      setErrorMessage(null);
      setCallSeconds(0);
      setMicMuted(false);
      setSpeakerMuted(false);
      setEntries([]);
      setCallState("connecting");

      // Pre-warm playback AudioContext synchronously inside user click gesture
      const player = new PcmAudioPlayer((speaking, level) => {
        setAgentSpeaking(speaking);
        setAgentLevel(level);
      });
      player.warmUp();
      playerRef.current = player;

      try {
        const bridge = bridgeRef.current;
        const [{ orders: localOrders }, sdk, { executeVoiceTool }] = await Promise.all([
          fetchCustomerOrderHistory(),
          import("@google/genai"),
          import("@/lib/voice-tools"),
        ]);

        const zustandCart = useCart.getState();
        const cartSummary =
          bridge?.cartSummary ??
          (zustandCart.items.length > 0
            ? `${zustandCart.items.length} item(s) from ${zustandCart.restaurantName ?? "kitchen"}`
            : "");

        const tokenRes = await fetch("/api/gemini/live-token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            zoneLabel: bridge?.selectedZone.label ?? CHENNAI_ZONES[2].label,
            customerName: bridge?.customerName,
            voiceName,
            activeOrderCount: localOrders.length,
            cartSummary,
          }),
        });

        const tokenJson = (await tokenRes.json()) as {
          configured?: boolean;
          token?: string;
          model?: string;
          error?: string;
        };

        if (typeof tokenJson.configured === "boolean") {
          setConfigured(tokenJson.configured);
        }

        if (!tokenRes.ok || !tokenJson.token) {
          throw new Error(
            tokenJson.error ?? "Unable to initialize NetBite voice support."
          );
        }

        const mic = new MicStreamer(
          (base64Pcm16k) => {
            if (!sessionRef.current || callStateRef.current !== "active") return;
            try {
              sessionRef.current.sendRealtimeInput({
                audio: {
                  data: base64Pcm16k,
                  mimeType: "audio/pcm;rate=16000",
                },
              });
            } catch {
              // Ignore transient send after socket close
            }
          },
          (rms) => setMicLevel(rms)
        );
        micRef.current = mic;
        await mic.start();

        const ai = new sdk.GoogleGenAI({
          apiKey: tokenJson.token,
          httpOptions: { apiVersion: "v1beta" },
        });

        const connectModel = tokenJson.model || GEMINI_LIVE_MODEL;

        const session = await ai.live.connect({
          model: connectModel,
          config: {
            responseModalities: [sdk.Modality.AUDIO],
            sessionResumption: {},
          },
          callbacks: {
            onopen: () => {
              // Wait for setupComplete via connect() promise before flipping active
            },
            onmessage: (message: LiveServerMessage) => {
              if (message.sessionResumptionUpdate?.resumable && message.sessionResumptionUpdate.newHandle) {
                resumeHandleRef.current = message.sessionResumptionUpdate.newHandle;
              }

              if (message.toolCallCancellation?.ids) {
                for (const id of message.toolCallCancellation.ids) {
                  cancelledToolsRef.current.add(id);
                }
              }

              const content = message.serverContent;
              if (content) {
                if (content.interrupted) {
                  playerRef.current?.interrupt();
                }

                if (content.modelTurn?.parts) {
                  for (const part of content.modelTurn.parts) {
                    if (part.inlineData?.data) {
                      playerRef.current?.enqueueBase64Pcm24k(part.inlineData.data);
                    }
                  }
                }

                if (content.interimInputTranscription?.text) {
                  setInterimUserText(content.interimInputTranscription.text);
                }

                if (content.inputTranscription?.text) {
                  setInterimUserText("");
                  appendOrMergeTranscript("user", content.inputTranscription.text);
                }

                if (content.outputTranscription?.text) {
                  appendOrMergeTranscript("agent", content.outputTranscription.text);
                }
              }

              if (message.toolCall?.functionCalls && message.toolCall.functionCalls.length > 0) {
                const calls = message.toolCall.functionCalls;
                void (async () => {
                  const responses: Array<{
                    id?: string;
                    name?: string;
                    response: Record<string, unknown>;
                    scheduling: FunctionResponseScheduling;
                  }> = [];

                  for (const fc of calls) {
                    const callId = fc.id ?? makeId();
                    const fnName = fc.name ?? "unknown";
                    if (cancelledToolsRef.current.has(callId)) {
                      cancelledToolsRef.current.delete(callId);
                      continue;
                    }

                    const toolEntryId = makeId();
                    setEntries((prev) => [
                      ...prev,
                      {
                        id: toolEntryId,
                        kind: "tool",
                        toolName: TOOL_STATUS_LABELS[fnName] ?? fnName,
                        status: "running",
                        timestamp: nowTimeLabel(),
                      },
                    ]);

                    const activeBridge = bridgeRef.current;
                    let catalog =
                      activeBridge && activeBridge.restaurants.length > 0
                        ? activeBridge.restaurants
                        : fallbackCatalogRef.current;

                    if (
                      catalog.length === 0 &&
                      (fnName === "search_restaurants_and_menu" ||
                        fnName === "add_item_to_cart")
                    ) {
                      try {
                        const res = await fetch("/api/voice/catalog", {
                          cache: "no-store",
                        });
                        if (res.ok) {
                          const data = (await res.json()) as {
                            restaurants?: NetBiteRestaurant[];
                          };
                          if (data.restaurants?.length) {
                            fallbackCatalogRef.current = data.restaurants;
                            catalog = data.restaurants;
                          }
                        }
                      } catch {
                        // Fall through cleanly if offline
                      }
                    }

                    const result = await executeVoiceTool(
                      fnName,
                      (fc.args ?? {}) as Record<string, unknown>,
                      {
                        restaurants: catalog,
                        selectedZone:
                          activeBridge?.selectedZone ?? CHENNAI_ZONES[2],
                        recentTranscript: getRecentTranscriptText(),
                        onAddItem: activeBridge?.onAddItem,
                        onApplySearch: activeBridge?.onApplySearch,
                        onOpenCart: activeBridge?.onOpenCart,
                        onEmitCard: (card) => {
                          pushCard(card);
                        },
                      }
                    );

                    setEntries((prev) =>
                      prev.map((entry) =>
                        entry.id === toolEntryId && entry.kind === "tool"
                          ? { ...entry, status: "done" }
                          : entry
                      )
                    );

                    if (!cancelledToolsRef.current.has(callId)) {
                      responses.push({
                        id: fc.id,
                        name: fc.name,
                        response: result,
                        scheduling: sdk.FunctionResponseScheduling.WHEN_IDLE,
                      });
                    }
                  }

                  if (responses.length > 0 && sessionRef.current) {
                    sessionRef.current.sendToolResponse({
                      functionResponses: responses,
                    });
                  }
                })();
              }

              if (message.goAway) {
                pushSystemMessage(
                  "Voice session nearing time limit. Tap Restart Call if disconnected."
                );
              }
            },
            onerror: (ev: ErrorEvent) => {
              if (intentionalCloseRef.current) return;
              setErrorMessage(
                ev?.message || "Voice connection encountered a network error."
              );
              setCallState("error");
              cleanupHardwareAndSession();
            },
            onclose: (ev: CloseEvent) => {
              if (intentionalCloseRef.current) return;
              if (callStateRef.current === "active" || callStateRef.current === "connecting") {
                const reason = ev?.reason?.trim();
                if (ev?.code && ev.code !== 1000) {
                  setErrorMessage(
                    reason || `Call disconnected unexpectedly (code ${ev.code}).`
                  );
                  setCallState("error");
                } else {
                  setCallState("ended");
                  pushSystemMessage("Call ended.");
                }
                cleanupHardwareAndSession();
              }
            },
          },
        });

        if (intentionalCloseRef.current) {
          session.close();
          cleanupHardwareAndSession();
          return;
        }

        sessionRef.current = session;
        setCallState("active");
        pushSystemMessage("Connected to Priya · NetBite Support (EN · தமிழ் · हिंदी)");

        // Trigger initial spoken greeting (or respond immediately to preset topic)
        if (initialPrompt && initialPrompt.trim()) {
          appendOrMergeTranscript("user", initialPrompt.trim());
          session.sendRealtimeInput({ text: initialPrompt.trim() });
        } else {
          session.sendRealtimeInput({
            text: "[Customer just started the call] Greet the caller warmly in 1 short sentence as Priya from NetBite Chennai support and ask how you can help.",
          });
        }
      } catch (err) {
        cleanupHardwareAndSession();
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Could not start voice call. Check microphone permission."
        );
        setCallState("error");
      }
    },
    [
      appendOrMergeTranscript,
      cleanupHardwareAndSession,
      getRecentTranscriptText,
      pushCard,
      pushSystemMessage,
      voiceName,
    ]
  );

  const openCallModal = useCallback(
    (initialPrompt?: string) => {
      setIsOpen(true);
      setIsMinimized(false);
      void checkConfiguration();
      if (initialPrompt) {
        void startCall(initialPrompt);
      }
    },
    [checkConfiguration, startCall]
  );

  const closeCallModal = useCallback(() => {
    if (callStateRef.current === "active" || callStateRef.current === "connecting") {
      setIsMinimized(true);
      return;
    }
    setIsOpen(false);
    setIsMinimized(false);
  }, []);

  const toggleMicMute = useCallback(() => {
    setMicMuted((prev) => {
      const next = !prev;
      micRef.current?.setMuted(next);
      if (next && sessionRef.current) {
        try {
          sessionRef.current.sendRealtimeInput({ audioStreamEnd: true });
        } catch {
          // Ignore if session closing
        }
      }
      return next;
    });
  }, []);

  const toggleSpeakerMute = useCallback(() => {
    setSpeakerMuted((prev) => {
      const next = !prev;
      playerRef.current?.setOutputMuted(next);
      return next;
    });
  }, []);

  const sendTextInCall = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean || !sessionRef.current || callStateRef.current !== "active") {
        return;
      }
      appendOrMergeTranscript("user", clean);
      sessionRef.current.sendRealtimeInput({ text: clean });
    },
    [appendOrMergeTranscript]
  );

  const addItemFromCard = useCallback(
    (restaurantId: string, itemId: string): boolean => {
      const bridge = bridgeRef.current;
      const catalog =
        bridge && bridge.restaurants.length > 0
          ? bridge.restaurants
          : fallbackCatalogRef.current;

      const rest = catalog.find((r) => r.id === restaurantId);
      const item = rest?.items.find((it) => it.id === itemId);
      if (!rest || !item) return false;

      if (bridge?.onAddItem) {
        bridge.onAddItem(rest, item);
        return true;
      }

      const store = useCart.getState();
      store.setRestaurant({
        id: rest.id,
        name: rest.name,
        lat: rest.lat,
        lng: rest.lng,
        prepMins: rest.prep_mins,
      });
      store.addItem(
        {
          menu_item_id: item.id,
          name: item.name,
          offline_price: item.offline_price,
          is_veg: item.is_veg,
        },
        1
      );
      return true;
    },
    []
  );

  const registerStorefrontBridge = useCallback(
    (bridge: StorefrontVoiceBridge | null) => {
      bridgeRef.current = bridge;
    },
    []
  );

  return (
    <VoiceAgentContext.Provider
      value={{
        isOpen,
        isMinimized,
        callState,
        configured,
        errorMessage,
        micMuted,
        speakerMuted,
        voiceName,
        micLevel,
        agentSpeaking,
        agentLevel,
        callSeconds,
        entries,
        interimUserText,
        openCallModal,
        closeCallModal,
        setMinimized: setIsMinimized,
        setVoiceName,
        startCall,
        endCall,
        toggleMicMute,
        toggleSpeakerMute,
        sendTextInCall,
        addItemFromCard,
        registerStorefrontBridge,
      }}
    >
      {children}
    </VoiceAgentContext.Provider>
  );
}

export function useVoiceAgent(): VoiceAgentContextValue {
  const ctx = useContext(VoiceAgentContext);
  if (!ctx) {
    throw new Error("useVoiceAgent must be used inside VoiceAgentProvider");
  }
  return ctx;
}
