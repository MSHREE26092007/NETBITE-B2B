"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Check,
  Headset,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneCall,
  PhoneOff,
  Plus,
  Send,
  TicketCheck,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { DietBadge } from "@/components/DietBadge";
import { useVoiceAgent } from "@/components/VoiceAgentProvider";
import { CATEGORY_LABELS } from "@/lib/support-ticket-types";
import { VOICE_PRESETS, type VoicePresetName } from "@/lib/voice-agent-config";

const QUICK_CALL_TOPICS = [
  "Check what food is inside my plate",
  "Where is my latest order?",
  "Best veg meals under ₹150",
  "Make my order instant & add cold coffee",
  "Ennoda order status sollunga",
];

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function VoiceCallWidget() {
  const {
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
    setMinimized,
    setVoiceName,
    startCall,
    endCall,
    toggleMicMute,
    toggleSpeakerMute,
    sendTextInCall,
    addItemFromCard,
  } = useVoiceAgent();

  const [textDraft, setTextDraft] = useState("");
  const [addedItemIds, setAddedItemIds] = useState<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [entries, interimUserText]);

  const isLive = callState === "active" || callState === "connecting";

  function handleSendText(e: React.FormEvent) {
    e.preventDefault();
    if (!textDraft.trim()) return;
    sendTextInCall(textDraft);
    setTextDraft("");
  }

  function handleAddCardItem(restaurantId: string, itemId: string) {
    const ok = addItemFromCard(restaurantId, itemId);
    if (ok) {
      setAddedItemIds((prev) => new Set(prev).add(itemId));
    }
  }

  return (
    <>
      {/* Floating Call Trigger / Minimized Active Call Pill */}
      <div className="fixed bottom-5 right-5 z-40 flex items-center gap-2">
        {isLive && isMinimized ? (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className="flex items-center gap-2 rounded-full border border-[#B8FF3B]/60 bg-[#161616]/95 p-1.5 pl-3.5 text-white shadow-[0_0_32px_rgba(184,255,59,0.25)] backdrop-blur-xl"
          >
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#B8FF3B] opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#B8FF3B]" />
            </span>
            <button
              type="button"
              onClick={() => setMinimized(false)}
              className="flex items-center gap-2 text-left"
            >
              <div>
                <p className="text-xs font-bold leading-none text-white">
                  Priya · {callState === "connecting" ? "Connecting…" : formatDuration(callSeconds)}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-[#B8FF3B]">
                  {agentSpeaking
                    ? "Speaking…"
                    : micMuted
                      ? "Mic Muted"
                      : "Listening"}
                </p>
              </div>
              <Maximize2 className="h-3.5 w-3.5 text-[#A1A1AA]" />
            </button>
            <button
              type="button"
              onClick={toggleMicMute}
              aria-label={micMuted ? "Unmute microphone" : "Mute microphone"}
              className={`rounded-full p-2 transition ${
                micMuted
                  ? "bg-amber-500/20 text-amber-300"
                  : "bg-[#262626] text-white hover:bg-[#333]"
              }`}
            >
              {micMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={endCall}
              aria-label="End call"
              className="rounded-full bg-rose-600 p-2 text-white transition hover:bg-rose-500"
            >
              <PhoneOff className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        ) : (
          (!isOpen || isMinimized) && (
            <motion.button
              type="button"
              onClick={() => openCallModal()}
              whileHover={{ scale: 1.04, y: -2 }}
              whileTap={{ scale: 0.96 }}
              aria-label="Call NetBite Voice Support"
              className="group flex items-center gap-2.5 rounded-full border border-[#B8FF3B]/50 bg-[#161616]/95 px-4 py-3 text-xs font-bold text-white shadow-[0_10px_34px_rgba(0,0,0,0.65),0_0_24px_rgba(184,255,59,0.2)] backdrop-blur-xl transition hover:border-[#B8FF3B]"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#B8FF3B] text-[#0D0D0D] shadow-[0_0_16px_rgba(184,255,59,0.45)]">
                <Headset className="h-4 w-4" />
              </span>
              <span className="flex flex-col items-start leading-none">
                <span className="text-xs font-bold text-white">
                  Call Support
                </span>
                <span className="mt-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-[#B8FF3B]">
                  Voice AI · EN · தமிழ் · हिंदी
                </span>
              </span>
            </motion.button>
          )
        )}
      </div>

      {/* Expandable Live Voice Call Sheet */}
      <AnimatePresence>
        {isOpen && !isMinimized && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeCallModal}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-end sm:justify-end sm:p-5"
          >
            <motion.div
              initial={{ opacity: 0, y: 28, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 28, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 340, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="netbite-voice-agent-title"
              className="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-3xl border border-[#262626] bg-[#161616] text-white shadow-2xl sm:max-w-md sm:rounded-3xl"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b border-[#262626] bg-[#0D0D0D]/80 px-5 py-4">
                <div className="flex items-center gap-3">
                  <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#B8FF3B]/40 bg-[#B8FF3B]/15 text-[#B8FF3B]">
                    {agentSpeaking ? (
                      <PhoneCall className="h-5 w-5 animate-pulse" />
                    ) : (
                      <Headset className="h-5 w-5" />
                    )}
                    {isLive && (
                      <span className="absolute -right-1 -top-1 flex h-3 w-3">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#B8FF3B] opacity-75" />
                        <span className="relative inline-flex h-3 w-3 rounded-full bg-[#B8FF3B]" />
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2
                        id="netbite-voice-agent-title"
                        className="text-sm font-bold text-white"
                      >
                        Priya · NetBite Voice Support
                      </h2>
                      <span className="rounded-full bg-[#B8FF3B]/15 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#B8FF3B]">
                        Gemini Live
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-[#A1A1AA]">
                      {callState === "connecting"
                        ? "Connecting encrypted audio line…"
                        : callState === "active"
                          ? `Live Call · ${formatDuration(callSeconds)} · ${
                              agentSpeaking
                                ? "Priya speaking"
                                : micMuted
                                  ? "Mic muted"
                                  : "Listening"
                            }`
                          : "EN · தமிழ் / Tanglish · हिंदी · 24×7"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {isLive && (
                    <button
                      type="button"
                      onClick={() => setMinimized(true)}
                      aria-label="Minimize call window"
                      title="Keep browsing while on the call"
                      className="rounded-xl border border-[#262626] bg-[#161616] p-2 text-[#A1A1AA] hover:border-[#B8FF3B] hover:text-white"
                    >
                      <Minimize2 className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closeCallModal}
                    aria-label={isLive ? "Minimize call" : "Close voice support"}
                    className="rounded-xl border border-[#262626] bg-[#161616] p-2 text-[#A1A1AA] hover:border-[#B8FF3B] hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Audio Visualizer Strip (shown during live/connecting call) */}
              {isLive && (
                <div className="border-b border-[#262626] bg-[#0D0D0D] px-5 py-3">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          agentSpeaking
                            ? "bg-[#B8FF3B]"
                            : micMuted
                              ? "bg-amber-400"
                              : "bg-[#FF5A1F]"
                        }`}
                      />
                      <span className="font-mono text-[11px] text-[#A1A1AA]">
                        {agentSpeaking
                          ? "Priya is speaking (speak anytime to interrupt)"
                          : micMuted
                            ? "Microphone muted — tap mic to speak"
                            : "Speak naturally in English, Tamil, or Hindi"}
                      </span>
                    </div>
                  </div>
                  {/* Reactive Voice Bars */}
                  <div className="mt-2.5 flex h-6 items-center justify-center gap-1">
                    {Array.from({ length: 18 }).map((_, idx) => {
                      const activeAmp = agentSpeaking
                        ? Math.max(0.2, agentLevel)
                        : micMuted
                          ? 0.08
                          : Math.max(0.12, micLevel);
                      const waveFactor = 0.45 + Math.abs(Math.sin(idx * 0.7 + (agentSpeaking ? 1 : 0))) * 0.55;
                      const heightPct = Math.min(100, Math.round(activeAmp * waveFactor * 100));
                      return (
                        <span
                          key={idx}
                          style={{ height: `${Math.max(18, heightPct)}%` }}
                          className={`w-1 rounded-full transition-all duration-75 ${
                            agentSpeaking
                              ? "bg-[#B8FF3B]"
                              : micMuted
                                ? "bg-[#262626]"
                                : "bg-[#FF5A1F]"
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Body */}
              <div
                ref={scrollRef}
                className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5"
              >
                {configured === false && (
                  <div className="flex items-start gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <span>
                      Live voice calls require a server{" "}
                      <code className="font-mono text-white">GEMINI_API_KEY</code>{" "}
                      configured in the deployment environment.
                    </span>
                  </div>
                )}

                {errorMessage && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-2xl border border-rose-500/50 bg-rose-950/90 p-3 text-xs text-rose-100"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                {/* Idle / Pre-Call Screen */}
                {(callState === "idle" || callState === "ended" || callState === "error") &&
                  entries.length === 0 && (
                    <div className="space-y-4">
                      <div className="rounded-2xl border border-[#262626] bg-[#0D0D0D] p-4">
                        <p className="text-xs font-semibold text-white">
                          Talk directly to NetBite Chennai Customer Care
                        </p>
                        <ul className="mt-2 space-y-1.5 text-[11px] text-[#A1A1AA]">
                          <li>
                            • Track live order status, courier ETA &amp; GST invoices
                          </li>
                          <li>
                            • Browse verified counter-price menus &amp; add items by voice
                          </li>
                          <li>
                            • Log late-delivery, refund, or callback tickets directly to Ops
                          </li>
                        </ul>
                      </div>

                      {/* Voice Persona Picker */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor="netbite-voice-select"
                          className="block font-mono text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]"
                        >
                          Agent Voice
                        </label>
                        <select
                          id="netbite-voice-select"
                          value={voiceName}
                          onChange={(e) =>
                            setVoiceName(e.target.value as VoicePresetName)
                          }
                          className="w-full rounded-2xl border border-[#262626] bg-[#0D0D0D] px-3.5 py-2.5 text-xs font-medium text-white outline-none focus:border-[#B8FF3B]"
                        >
                          {VOICE_PRESETS.map((preset) => (
                            <option key={preset.id} value={preset.id}>
                              {preset.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Quick Call Starters */}
                      <div className="space-y-1.5">
                        <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                          Tap to Call With Topic
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_CALL_TOPICS.map((topic) => (
                            <button
                              key={topic}
                              type="button"
                              disabled={configured === false}
                              onClick={() => void startCall(topic)}
                              className="rounded-full border border-[#262626] bg-[#0D0D0D] px-3 py-1.5 text-left text-[11px] font-medium text-[#A1A1AA] transition hover:border-[#B8FF3B] hover:text-white disabled:opacity-50"
                            >
                              {topic}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                {/* Call Timeline: Transcripts, Tool Runs & Rich Action Cards */}
                {entries.map((entry) => {
                  if (entry.kind === "message") {
                    if (entry.role === "system") {
                      return (
                        <div
                          key={entry.id}
                          className="text-center font-mono text-[10px] text-[#A1A1AA]"
                        >
                          {entry.text}
                        </div>
                      );
                    }
                    const isUser = entry.role === "user";
                    return (
                      <div
                        key={entry.id}
                        className={`flex flex-col ${
                          isUser ? "items-end" : "items-start"
                        }`}
                      >
                        <span className="mb-1 font-mono text-[9px] uppercase text-[#A1A1AA]">
                          {isUser ? "You" : "Priya · NetBite"} · {entry.timestamp}
                        </span>
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                            isUser
                              ? "rounded-tr-sm bg-[#B8FF3B] font-medium text-[#0D0D0D]"
                              : "rounded-tl-sm border border-[#262626] bg-[#0D0D0D] text-white"
                          }`}
                        >
                          {entry.text}
                        </div>
                      </div>
                    );
                  }

                  if (entry.kind === "tool") {
                    return (
                      <div
                        key={entry.id}
                        className="flex items-center justify-center gap-1.5 font-mono text-[10px] text-[#B8FF3B]"
                      >
                        {entry.status === "running" ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Check className="h-3 w-3" />
                        )}
                        <span>{entry.toolName}</span>
                      </div>
                    );
                  }

                  if (entry.card.kind === "order") {
                    const o = entry.card.order;
                    return (
                      <div
                        key={entry.id}
                        className="rounded-2xl border border-[#B8FF3B]/35 bg-[#0D0D0D] p-3.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-bold text-[#B8FF3B]">
                            Order #{o.shortCode}
                          </span>
                          <span className="rounded-full bg-[#B8FF3B]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#B8FF3B]">
                            {o.statusLabel}
                          </span>
                        </div>
                        <p className="mt-1 font-semibold text-white">
                          {o.restaurantName}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#A1A1AA]">
                          {o.itemsSummary}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[10px]">
                          <span
                            className={`rounded-full px-2 py-0.5 font-bold ${
                              o.isPaid
                                ? "bg-emerald-500/15 text-emerald-300"
                                : "bg-amber-500/15 text-amber-300"
                            }`}
                          >
                            {o.paymentLabel}
                          </span>
                          <span className="rounded-full bg-[#161616] px-2 py-0.5 text-[#A1A1AA]">
                            {o.prepLabel}
                          </span>
                        </div>
                        <div className="mt-2 flex items-center justify-between border-t border-[#262626] pt-2 font-mono text-[11px]">
                          <span className="text-[#A1A1AA]">
                            Total ₹{o.grandTotal} · {o.invoiceNumber}
                          </span>
                          <Link
                            href="/orders"
                            onClick={() => setMinimized(true)}
                            className="font-bold text-[#B8FF3B] hover:underline"
                          >
                            View Orders →
                          </Link>
                        </div>
                      </div>
                    );
                  }

                  if (entry.card.kind === "plate") {
                    const p = entry.card.plate;
                    return (
                      <div
                        key={entry.id}
                        className="space-y-2 rounded-2xl border border-[#FF5A1F]/45 bg-[#0D0D0D] p-3.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-[#FF5A1F]">
                            <DietBadge isVeg={p.isVegPlate} size="xs" />
                            {p.mealLabel} Plate ({p.size})
                          </span>
                          <span className="rounded-full bg-[#161616] px-2 py-0.5 font-mono text-[10px] font-bold text-[#B8FF3B]">
                            {p.addedToBag
                              ? "In Bag ✓"
                              : p.isCooked
                                ? "Cooked Ready"
                                : "Draft"}
                          </span>
                        </div>
                        <p className="font-semibold text-white">
                          {p.baseDishLabel} · {p.sizeLabel}
                        </p>
                        <p className="text-[11px] text-[#A1A1AA]">
                          Dishes Added on Leaf:{" "}
                          {p.addons.length > 0
                            ? p.addons.map((a) => a.name).join(", ")
                            : "Base dish only"}
                        </p>
                        <div className="flex items-center justify-between border-t border-[#262626] pt-2 font-mono text-[11px]">
                          <span className="font-bold text-[#B8FF3B]">
                            Counter Total ₹{p.totalWithAddons}
                          </span>
                          <span className="text-[#A1A1AA]">
                            Apps ~₹{p.otherAppsEstimate}
                          </span>
                        </div>
                      </div>
                    );
                  }

                  if (entry.card.kind === "menu") {
                    return (
                      <div
                        key={entry.id}
                        className="space-y-2 rounded-2xl border border-[#262626] bg-[#0D0D0D] p-3"
                      >
                        <p className="font-mono text-[10px] font-bold uppercase text-[#A1A1AA]">
                          Verified Counter-Price Matches
                        </p>
                        {entry.card.items.map((item) => {
                          const wasAdded = addedItemIds.has(item.itemId);
                          return (
                            <div
                              key={`${item.restaurantId}-${item.itemId}`}
                              className="flex items-center justify-between gap-2 rounded-xl border border-[#262626] bg-[#161616] px-2.5 py-2"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <DietBadge isVeg={item.isVeg} size="xs" />
                                  <span className="truncate text-xs font-bold text-white">
                                    {item.itemName}
                                  </span>
                                </div>
                                <p className="truncate text-[10px] text-[#A1A1AA]">
                                  {item.restaurantName} · {item.zone}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleAddCardItem(item.restaurantId, item.itemId)
                                }
                                className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 font-mono text-[11px] font-bold transition ${
                                  wasAdded
                                    ? "bg-emerald-500/20 text-emerald-300"
                                    : "bg-[#B8FF3B] text-[#0D0D0D] hover:brightness-105"
                                }`}
                              >
                                {wasAdded ? (
                                  <>
                                    <Check className="h-3 w-3" /> Added
                                  </>
                                ) : (
                                  <>
                                    <Plus className="h-3 w-3" /> ₹{item.offlinePrice}
                                  </>
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    );
                  }

                  const t = entry.card.ticket;
                  return (
                    <div
                      key={entry.id}
                      className="rounded-2xl border border-[#FF5A1F]/45 bg-[#FF5A1F]/10 p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-[#FF5A1F]">
                          <TicketCheck className="h-3.5 w-3.5" />
                          {t.ticket_code}
                        </span>
                        <span className="rounded-full bg-[#0D0D0D] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                          {t.status}
                        </span>
                      </div>
                      <p className="mt-1 font-semibold text-white">
                        {CATEGORY_LABELS[t.category] ?? t.category} ·{" "}
                        {t.preferred_resolution.toUpperCase()}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#A1A1AA]">
                        {t.summary}
                      </p>
                    </div>
                  );
                })}

                {interimUserText && (
                  <div className="flex flex-col items-end">
                    <div className="max-w-[85%] rounded-2xl rounded-tr-sm border border-[#B8FF3B]/40 bg-[#B8FF3B]/15 px-3.5 py-2 text-xs italic text-[#B8FF3B]">
                      {interimUserText}…
                    </div>
                  </div>
                )}
              </div>

              {/* Optional Text Input During Active Call */}
              {callState === "active" && (
                <form
                  onSubmit={handleSendText}
                  className="flex items-center gap-2 border-t border-[#262626] bg-[#0D0D0D] px-4 py-2.5"
                >
                  <input
                    type="text"
                    value={textDraft}
                    onChange={(e) => setTextDraft(e.target.value)}
                    placeholder="Type Order ID or message during call…"
                    className="flex-1 rounded-xl border border-[#262626] bg-[#161616] px-3 py-2 text-xs text-white placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#B8FF3B]"
                  />
                  <button
                    type="submit"
                    disabled={!textDraft.trim()}
                    aria-label="Send message to live call"
                    className="inline-flex items-center justify-center rounded-xl bg-[#B8FF3B] p-2 text-[#0D0D0D] transition hover:brightness-105 disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              )}

              {/* Bottom Call Action Bar */}
              <div className="flex items-center justify-between gap-3 border-t border-[#262626] bg-[#0D0D0D] px-5 py-4">
                {!isLive ? (
                  <button
                    type="button"
                    disabled={configured === false}
                    onClick={() => void startCall()}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#B8FF3B] py-3.5 text-sm font-bold text-[#0D0D0D] shadow-[0_0_28px_rgba(184,255,59,0.28)] transition hover:brightness-105 disabled:opacity-50"
                  >
                    <Phone className="h-4 w-4" />
                    {callState === "ended" || callState === "error"
                      ? "Call NetBite Support Again"
                      : "Start Live Voice Call"}
                  </button>
                ) : (
                  <>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={toggleMicMute}
                        aria-label={micMuted ? "Unmute microphone" : "Mute microphone"}
                        className={`inline-flex items-center gap-1.5 rounded-2xl border px-3.5 py-2.5 text-xs font-bold transition ${
                          micMuted
                            ? "border-amber-500/60 bg-amber-500/15 text-amber-300"
                            : "border-[#262626] bg-[#161616] text-white hover:border-[#B8FF3B]"
                        }`}
                      >
                        {micMuted ? (
                          <>
                            <MicOff className="h-4 w-4" /> Muted
                          </>
                        ) : (
                          <>
                            <Mic className="h-4 w-4 text-[#B8FF3B]" /> Mic On
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={toggleSpeakerMute}
                        aria-label={speakerMuted ? "Unmute speaker" : "Mute speaker"}
                        className={`inline-flex items-center gap-1.5 rounded-2xl border px-3.5 py-2.5 text-xs font-bold transition ${
                          speakerMuted
                            ? "border-amber-500/60 bg-amber-500/15 text-amber-300"
                            : "border-[#262626] bg-[#161616] text-white hover:border-[#B8FF3B]"
                        }`}
                      >
                        {speakerMuted ? (
                          <VolumeX className="h-4 w-4" />
                        ) : (
                          <Volume2 className="h-4 w-4 text-[#B8FF3B]" />
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={endCall}
                      className="inline-flex items-center gap-1.5 rounded-2xl bg-rose-600 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-rose-500"
                    >
                      <PhoneOff className="h-4 w-4" />
                      End Call
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
