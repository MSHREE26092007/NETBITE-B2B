export type EmbeddedPaymentMethod = "upi_delivery" | "cod" | "razorpay";
export type EmbeddedPaymentStatus = "pending" | "paid" | "failed" | "refunded";

export interface EmbeddedOrderMeta {
  payment_method?: EmbeddedPaymentMethod;
  payment_status?: EmbeddedPaymentStatus;
  prep_mins?: number;
  prep_mode?: "real" | "standard" | "instant";
  delivery_fee?: number;
  gst_amount?: number;
  accepted_at?: string;
  ready_at?: string;
  order_status?: string;
  cancelled_at?: string;
  cancel_reason?: string;
}

/**
 * Attaches NetBite payment/prep metadata cleanly onto the first element of the `items` JSONB
 * array so order fields persist reliably in Supabase even before optional columns are migrated.
 */
export function packItemsWithOrderMeta<T extends object>(
  items: T[],
  meta: EmbeddedOrderMeta
): Array<T & { _nb_meta?: EmbeddedOrderMeta }> {
  const cleanMeta: EmbeddedOrderMeta = {};
  if (meta.payment_method) cleanMeta.payment_method = meta.payment_method;
  if (meta.payment_status) cleanMeta.payment_status = meta.payment_status;
  if (typeof meta.prep_mins === "number" && Number.isFinite(meta.prep_mins)) {
    cleanMeta.prep_mins = meta.prep_mins;
  }
  if (meta.prep_mode) cleanMeta.prep_mode = meta.prep_mode;
  if (typeof meta.delivery_fee === "number" && Number.isFinite(meta.delivery_fee)) {
    cleanMeta.delivery_fee = meta.delivery_fee;
  }
  if (typeof meta.gst_amount === "number" && Number.isFinite(meta.gst_amount)) {
    cleanMeta.gst_amount = meta.gst_amount;
  }
  if (meta.accepted_at) cleanMeta.accepted_at = meta.accepted_at;
  if (meta.ready_at) cleanMeta.ready_at = meta.ready_at;
  if (meta.order_status) cleanMeta.order_status = meta.order_status;
  if (meta.cancelled_at) cleanMeta.cancelled_at = meta.cancelled_at;
  if (meta.cancel_reason) cleanMeta.cancel_reason = meta.cancel_reason;

  return items.map((item, idx) => {
    const rest = { ...(item as Record<string, unknown>) };
    delete rest._nb_meta;
    if (idx === 0 && Object.keys(cleanMeta).length > 0) {
      return { ...(rest as T), _nb_meta: cleanMeta };
    }
    return rest as T;
  });
}

/**
 * Extracts clean line items (stripping internal `_nb_meta`) and resolves authoritative
 * payment/prep metadata from either top-level SQL columns or embedded JSONB metadata.
 */
export function unpackOrderRowMetadata<T extends object>(
  rawRow: unknown
): {
  items: T[];
  meta: EmbeddedOrderMeta;
} {
  const row = (rawRow && typeof rawRow === "object" ? rawRow : {}) as Record<
    string,
    unknown
  >;
  const rawItems = Array.isArray(row.items)
    ? (row.items as Array<Record<string, unknown>>)
    : [];

  let embedded: EmbeddedOrderMeta = {};
  const cleanItems: T[] = rawItems.map((entry, idx) => {
    const copy = { ...(entry ?? {}) };
    if (idx === 0 && copy._nb_meta && typeof copy._nb_meta === "object") {
      embedded = copy._nb_meta as EmbeddedOrderMeta;
    }
    delete copy._nb_meta;
    return copy as T;
  });

  const paymentMethodRaw = row.payment_method ?? embedded.payment_method;
  const payment_method: EmbeddedPaymentMethod | undefined =
    paymentMethodRaw === "cod" ||
    paymentMethodRaw === "razorpay" ||
    paymentMethodRaw === "upi_delivery"
      ? paymentMethodRaw
      : undefined;

  const paymentStatusRaw = row.payment_status ?? embedded.payment_status;
  const payment_status: EmbeddedPaymentStatus | undefined =
    paymentStatusRaw === "paid" ||
    paymentStatusRaw === "failed" ||
    paymentStatusRaw === "refunded" ||
    paymentStatusRaw === "pending"
      ? paymentStatusRaw
      : undefined;

  const rawPrep = row.prep_mins ?? embedded.prep_mins;
  const prep_mins =
    typeof rawPrep === "number" && Number.isFinite(rawPrep) ? rawPrep : undefined;

  const rawFee = row.delivery_fee ?? embedded.delivery_fee;
  const delivery_fee =
    typeof rawFee === "number" && Number.isFinite(rawFee) ? rawFee : undefined;

  const rawGst = row.gst_amount ?? embedded.gst_amount;
  const gst_amount =
    typeof rawGst === "number" && Number.isFinite(rawGst) ? rawGst : undefined;

  return {
    items: cleanItems,
    meta: {
      payment_method,
      payment_status,
      prep_mins,
      prep_mode: embedded.prep_mode,
      delivery_fee,
      gst_amount,
      accepted_at:
        typeof row.accepted_at === "string"
          ? row.accepted_at
          : embedded.accepted_at,
      ready_at:
        typeof row.ready_at === "string" ? row.ready_at : embedded.ready_at,
      order_status:
        typeof row.order_status === "string"
          ? row.order_status
          : embedded.order_status,
      cancelled_at:
        typeof row.cancelled_at === "string"
          ? row.cancelled_at
          : embedded.cancelled_at,
      cancel_reason:
        typeof row.cancel_reason === "string"
          ? row.cancel_reason
          : embedded.cancel_reason,
    },
  };
}
