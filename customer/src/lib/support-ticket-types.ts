/**
 * Shared types and constants for NetBite Voice Support & Callback tickets.
 * Safe to import in both Server Route Handlers and Client Components.
 */

export type SupportTicketCategory =
  | "late_delivery"
  | "missing_item"
  | "wrong_item"
  | "quality_issue"
  | "payment_refund"
  | "callback_request"
  | "other";

export type SupportTicketResolution =
  | "refund"
  | "redelivery"
  | "callback"
  | "info";

export type SupportTicketPriority = "normal" | "urgent";

export type SupportTicketStatus = "open" | "in_progress" | "resolved";

export interface SupportTicketRecord {
  id: string;
  ticket_code: string;
  order_id: string | null;
  customer_id: string | null;
  customer_name: string;
  customer_phone: string;
  category: SupportTicketCategory;
  preferred_resolution: SupportTicketResolution;
  priority: SupportTicketPriority;
  language: string;
  summary: string;
  transcript_excerpt: string | null;
  status: SupportTicketStatus;
  admin_notes: string | null;
  created_at: string;
  updated_at: string;
}

export const SUPPORT_TICKET_CATEGORIES: readonly SupportTicketCategory[] = [
  "late_delivery",
  "missing_item",
  "wrong_item",
  "quality_issue",
  "payment_refund",
  "callback_request",
  "other",
] as const;

export const SUPPORT_TICKET_RESOLUTIONS: readonly SupportTicketResolution[] = [
  "refund",
  "redelivery",
  "callback",
  "info",
] as const;

export const SUPPORT_TICKET_PRIORITIES: readonly SupportTicketPriority[] = [
  "normal",
  "urgent",
] as const;

export const SUPPORT_TICKET_STATUSES: readonly SupportTicketStatus[] = [
  "open",
  "in_progress",
  "resolved",
] as const;

export const CATEGORY_LABELS: Record<SupportTicketCategory, string> = {
  late_delivery: "Late Delivery",
  missing_item: "Missing Item",
  wrong_item: "Wrong Item",
  quality_issue: "Food Quality",
  payment_refund: "Payment / Refund",
  callback_request: "Callback Request",
  other: "General Help",
};

export const RESOLUTION_LABELS: Record<SupportTicketResolution, string> = {
  refund: "Refund",
  redelivery: "Re-delivery",
  callback: "Team Callback",
  info: "Info / Resolved",
};

export function generateTicketCode(): string {
  const chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let suffix = "";
  for (let i = 0; i < 5; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `TKT-NB-${suffix}`;
}
