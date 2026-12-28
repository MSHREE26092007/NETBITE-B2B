"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Headset,
  Plus,
  Search,
  Send,
  Sparkles,
  Store,
  X,
} from "lucide-react";
import { useVoiceAgent } from "@/components/VoiceAgentProvider";
import type {
  ChennaiZone,
  NetBiteMenuItem,
  NetBiteRestaurant,
} from "@/lib/netbite-data";

import { quickMeal, QUICK_PROMPTS, type Recommendation } from "@/lib/quick-meal";

interface AssistantResponse {
  configured?: boolean;
  model?: string;
  reply?: string;
  suggestedSearch?: string;
  recommendations?: Recommendation[];
  error?: string;
}

interface GeminiCravingAssistantProps {
  open: boolean;
  menuLoading: boolean;
  onClose: () => void;
  restaurants: NetBiteRestaurant[];
  selectedZone: ChennaiZone;
  onAddItem: (restaurant: NetBiteRestaurant, item: NetBiteMenuItem) => void;
  onApplySearch: (q: string) => void;
}

export function GeminiCravingAssistant({
  open,
  menuLoading,
  onClose,
  restaurants,
  selectedZone,
  onAddItem,
  onApplySearch,
}: GeminiCravingAssistantProps) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const [suggestedSearch, setSuggestedSearch] = useState<string>("");
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const { openCallModal } = useVoiceAgent();

  useEffect(() => {
    if (!open) return;
    fetch("/api/gemini/assistant", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ configured?: boolean }>) : null))
      .then((d) => {
        if (d && typeof d.configured === "boolean") setConfigured(d.configured);
      })
      .catch(() => {});
  }, [open]);

  async function askGemini(promptText: string) {
    const clean = promptText.trim();
    if (!clean || busy || menuLoading) return;
    setQuery(clean);
    setError(null);
    setReply(null);
    setRecommendations([]);
    setSuggestedSearch("");

    const quick = quickMeal(clean, restaurants, selectedZone);
    if (quick) {
      setReply(quick.reply);
      setRecommendations(quick.recommendations);
      return;
    }
    setBusy(true);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch("/api/gemini/assistant", {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: clean,
          zoneLabel: selectedZone.label,
          restaurants: restaurants.map((r) => ({
            id: r.id,
            name: r.name,
            category: r.category,
            zone: r.zone,
            items: r.items.map((it) => ({
              id: it.id,
              name: it.name,
              offline_price: it.offline_price,
              is_veg: it.is_veg,
            })),
          })),
        }),
      });
      const data = (await res.json()) as AssistantResponse;
      if (typeof data.configured === "boolean") setConfigured(data.configured);
      if (!res.ok || !data.reply) throw new Error("No answer");
      setReply(data.reply ?? "");
      setSuggestedSearch(data.suggestedSearch ?? "");
      setRecommendations(data.recommendations ?? []);
    } catch {
      setError("Gemini couldn’t answer right now. The quick menu and savings buttons still work.");
    } finally {
      window.clearTimeout(timeout);
      setBusy(false);
    }
  }

  function handleAddRecommended(rec: Recommendation) {
    const rest = restaurants.find((r) => r.id === rec.restaurantId);
    const item = rest?.items.find((it) => it.id === rec.itemId);
    if (!rest || !item || item.offline_price !== rec.offlinePrice) {
      setError("The menu changed. Search again for availability and the latest price.");
      setRecommendations([]);
      return;
    }
    onAddItem(rest, item);
    onClose();
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 340, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="gemini-assistant-title"
            className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[#262626] bg-[#161616] text-white shadow-2xl sm:rounded-3xl"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[#262626] px-5 py-4">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B8FF3B]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#B8FF3B]">
                  <Sparkles className="h-3 w-3" /> Live menu · Gemini for custom questions
                </span>
                <h2 id="gemini-assistant-title" className="mt-1.5 text-lg font-bold">
                  NetBite Smart Meal &amp; Savings Finder
                </h2>
                <p className="text-xs text-[#A1A1AA]">
                  Ask naturally for meals near {selectedZone.label} — verified counter prices only.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    openCallModal();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8FF3B]/45 bg-[#B8FF3B]/10 px-2.5 py-2 text-[11px] font-bold text-[#B8FF3B] hover:bg-[#B8FF3B]/20"
                >
                  <Headset className="h-3.5 w-3.5" />
                  Voice Call
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Gemini assistant"
                  className="rounded-xl border border-[#262626] bg-[#0D0D0D] p-2 text-[#A1A1AA] hover:border-[#B8FF3B] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {configured === false && (
                <div className="flex items-start gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <span>
                    Custom AI answers are unavailable. You can still use the quick menu and savings buttons.
                  </span>
                </div>
              )}

              {/* Quick Suggestions */}
              <div className="space-y-1.5">
                <p className="font-mono text-[10px] font-bold uppercase text-[#A1A1AA]">
                  {menuLoading ? "Loading the menu…" : "Quick answers"}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PROMPTS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      disabled={menuLoading || busy}
                      onClick={() => void askGemini(p)}
                      className="rounded-full border border-[#262626] bg-[#0D0D0D] px-3 py-1.5 text-left text-[11px] font-medium text-[#A1A1AA] transition hover:border-[#B8FF3B] hover:text-white disabled:opacity-60"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-2xl border border-rose-400 bg-rose-950/90 p-3 text-xs text-rose-100"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              {reply && (
                <div className="space-y-3 rounded-2xl border border-[#B8FF3B]/35 bg-[#0D0D0D] p-4">
                  <p className="text-xs leading-relaxed text-white">{reply}</p>

                  {suggestedSearch && restaurants.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onApplySearch(suggestedSearch);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8FF3B]/45 bg-[#B8FF3B]/10 px-3 py-1.5 font-mono text-[11px] font-bold text-[#B8FF3B] hover:bg-[#B8FF3B]/20"
                    >
                      <Search className="h-3 w-3" />
                      Filter Storefront: &ldquo;{suggestedSearch}&rdquo;
                    </button>
                  )}

                  {recommendations.length > 0 && (
                    <div className="space-y-2 border-t border-[#262626] pt-3">
                      <p className="font-mono text-[10px] font-bold uppercase text-[#A1A1AA]">
                        Verified Picks
                      </p>
                      {recommendations.map((rec) => (
                        <div
                          key={`${rec.restaurantId}-${rec.itemId}`}
                          className="flex items-center justify-between gap-3 rounded-xl border border-[#262626] bg-[#161616] p-2.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-white">
                              {rec.itemName}
                            </p>
                            <p className="text-[11px] text-[#A1A1AA]">
                              <Store className="mr-1 inline h-3 w-3 text-[#FF5A1F]" />
                              {rec.restaurantName} · {rec.reason}
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label={`Add ${rec.itemName} for ₹${rec.offlinePrice}`}
                            onClick={() => handleAddRecommended(rec)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#B8FF3B] px-2.5 py-1.5 font-mono text-[11px] font-bold text-[#0D0D0D]"
                          >
                            <Plus className="h-3 w-3" /> ₹{rec.offlinePrice}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Prompt Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void askGemini(query);
              }}
              className="flex items-center gap-2 border-t border-[#262626] bg-[#0D0D0D] p-4"
            >
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                maxLength={500}
                placeholder="Ask Gemini: Spicy veg dinner under ₹200…"
                className="flex-1 rounded-2xl border border-[#262626] bg-[#161616] px-3.5 py-2.5 text-xs text-white placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#B8FF3B]"
              />
              <button
                type="submit"
                disabled={menuLoading || busy || !query.trim()}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-[#B8FF3B] px-4 py-2.5 text-xs font-bold text-[#0D0D0D] transition hover:brightness-105 disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                {busy ? "Thinking…" : "Ask"}
              </button>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
