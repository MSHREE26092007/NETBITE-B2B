"use client";

import { refreshWhileVisible } from "../../../shared/order-flow";
import type { SupportTicketRecord } from "@/lib/support-ticket-types";

const LS_SUPPORT_TICKETS_KEY = "netbite_support_tickets_v1";
const BC_SUPPORT_CHANNEL = "netbite_support_tickets_realtime";

function readLocalTickets(): SupportTicketRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LS_SUPPORT_TICKETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SupportTicketRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalTickets(tickets: SupportTicketRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      LS_SUPPORT_TICKETS_KEY,
      JSON.stringify(tickets.slice(0, 50))
    );
  } catch {
    // Ignore quota errors
  }
}

export function saveSupportTicketLocally(ticket: SupportTicketRecord): void {
  if (typeof window === "undefined") return;
  const current = readLocalTickets();
  const next = [ticket, ...current.filter((t) => t.id !== ticket.id && t.ticket_code !== ticket.ticket_code)];
  writeLocalTickets(next);
  window.dispatchEvent(new CustomEvent("netbite_support_tickets_updated"));
  if ("BroadcastChannel" in window) {
    try {
      const ch = new BroadcastChannel(BC_SUPPORT_CHANNEL);
      ch.postMessage({ type: "TICKET_UPSERT", ticket });
      ch.close();
    } catch {
      // Ignore BroadcastChannel errors
    }
  }
}

export function getLocalSupportTickets(): SupportTicketRecord[] {
  return readLocalTickets().sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

export function subscribeToSupportTickets(
  onUpdate: (tickets: SupportTicketRecord[]) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const emit = () => onUpdate(getLocalSupportTickets());
  emit();
  let closed = false;
  let pending = false;
  async function refresh() {
    if (pending) return;
    pending = true;
    try {
      const response = await fetch("/api/support-tickets", { cache: "no-store" });
      if (!response.ok) return;
      const { tickets } = await response.json() as { tickets: SupportTicketRecord[] };
      if (closed) return;
      const merged = new Map(readLocalTickets().map(t => [t.id, t]));
      for (const ticket of tickets) merged.set(ticket.id, ticket);
      const rows = [...merged.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
      onUpdate(rows);
    } catch {
      // Keep the local view while disconnected.
    } finally {
      pending = false;
    }
  }
  void refresh();
  const stop = refreshWhileVisible(refresh, 15000);

  const ch =
    "BroadcastChannel" in window
      ? new BroadcastChannel(BC_SUPPORT_CHANNEL)
      : null;
  ch?.addEventListener("message", emit);
  window.addEventListener("storage", emit);
  window.addEventListener("netbite_support_tickets_updated", emit);

  return () => {
    closed = true;
    stop();
    ch?.removeEventListener("message", emit);
    ch?.close();
    window.removeEventListener("storage", emit);
    window.removeEventListener("netbite_support_tickets_updated", emit);
  };
}
