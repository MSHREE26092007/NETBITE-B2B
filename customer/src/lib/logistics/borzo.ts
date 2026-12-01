import { calcDeliveryFee, calcEtaMins } from "@/lib/pricing";
import { distanceKm } from "@/lib/geo";
import type {
  CourierAdapter,
  DispatchRequest,
  DispatchResult,
  EstimateRequest,
  EstimateResult,
} from "./types";

interface BorzoOrderResponse {
  is_successful?: boolean;
  errors?: string[];
  order?: {
    order_id?: number;
    payment_amount?: string | null;
    delivery_fee_amount?: string | null;
    tracking_url?: string | null;
    points?: Array<{
      tracking_url?: string | null;
    }>;
  };
}

/**
 * Borzo India Business API v1.8 adapter (self-serve instant sandbox & production tokens).
 * Set BORZO_AUTH_TOKEN (and optionally BORZO_BASE_URL) in .env.local to go live.
 * Sandbox URL: https://robotapitest-in.borzodelivery.com/api/business/1.8
 * Production URL: https://robot-in.borzodelivery.com/api/business/1.8
 */
export class BorzoAdapter implements CourierAdapter {
  readonly id = "borzo" as const;

  private get baseUrl() {
    return (
      process.env.BORZO_BASE_URL ??
      "https://robotapitest-in.borzodelivery.com/api/business/1.8"
    );
  }

  private get authToken() {
    return process.env.BORZO_AUTH_TOKEN ?? "";
  }

  async estimate(req: EstimateRequest): Promise<EstimateResult> {
    const distance = distanceKm(
      req.pickup.lat,
      req.pickup.lng,
      req.drop.lat,
      req.drop.lng
    );

    if (!this.authToken) {
      return {
        fee: calcDeliveryFee(distance),
        etaMins: calcEtaMins(distance, 0),
        distanceKm: Math.round(distance * 100) / 100,
        provider: "borzo",
        currency: "INR",
      };
    }

    const res = await fetch(`${this.baseUrl}/calculate-order`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "X-DV-Auth-Token": this.authToken,
      },
      body: JSON.stringify({
        type: "standard",
        matter: "Food parcel",
        vehicle_type_id: 8,
        total_weight_kg: Math.max(1, Math.round(req.packageWeightKg ?? 1)),
        points: [
          {
            address: `${req.pickup.lat.toFixed(6)}, ${req.pickup.lng.toFixed(6)}`,
            latitude: req.pickup.lat,
            longitude: req.pickup.lng,
          },
          {
            address: `${req.drop.lat.toFixed(6)}, ${req.drop.lng.toFixed(6)}`,
            latitude: req.drop.lat,
            longitude: req.drop.lng,
          },
        ],
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      throw new Error(`Borzo estimate failed: ${res.status}`);
    }

    const data = (await res.json()) as BorzoOrderResponse;
    if (!data.is_successful || !data.order) {
      throw new Error(`Borzo estimate rejected: ${(data.errors ?? []).join(", ")}`);
    }

    const rawAmount = data.order.payment_amount ?? data.order.delivery_fee_amount;
    const fee = Math.round(Number(rawAmount ?? 0));
    if (!Number.isFinite(fee) || fee <= 0) {
      throw new Error("Borzo returned invalid amount");
    }

    return {
      fee,
      etaMins: calcEtaMins(distance, 0),
      distanceKm: Math.round(distance * 100) / 100,
      provider: "borzo",
      currency: "INR",
    };
  }

  async dispatch(req: DispatchRequest): Promise<DispatchResult> {
    if (!this.authToken) {
      throw new Error(
        "BORZO_AUTH_TOKEN not configured. Get a free sandbox token at apitest.borzodelivery.com or keep LOGISTICS_PROVIDER=mock."
      );
    }

    const res = await fetch(`${this.baseUrl}/create-order`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "X-DV-Auth-Token": this.authToken,
      },
      body: JSON.stringify({
        type: "standard",
        matter: "Food parcel",
        vehicle_type_id: 8,
        points: [
          {
            address: req.pickup.address,
            latitude: req.pickup.lat,
            longitude: req.pickup.lng,
            client_order_id: req.orderId,
            contact_person: {
              name: req.pickup.contactName,
              phone: req.pickup.contactPhone.replace(/\s+/g, ""),
            },
            note: `Pickup OTP: ${req.pickupOtp}`,
          },
          {
            address: req.drop.address,
            latitude: req.drop.lat,
            longitude: req.drop.lng,
            contact_person: {
              name: req.drop.contactName,
              phone: req.drop.contactPhone.replace(/\s+/g, ""),
            },
            note: req.notes,
          },
        ],
      }),
      signal: AbortSignal.timeout(7000),
    });

    if (!res.ok) {
      throw new Error(`Borzo dispatch failed: ${res.status}`);
    }

    const data = (await res.json()) as BorzoOrderResponse;
    if (!data.is_successful || !data.order?.order_id) {
      throw new Error(`Borzo dispatch rejected: ${(data.errors ?? []).join(", ")}`);
    }

    return {
      externalTrackingId: String(data.order.order_id),
      trackingUrl:
        data.order.tracking_url ??
        data.order.points?.[1]?.tracking_url ??
        undefined,
      provider: "borzo",
      status: "requested",
    };
  }

  async cancel(externalTrackingId: string): Promise<void> {
    if (!this.authToken) return;
    await fetch(`${this.baseUrl}/cancel-order`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "X-DV-Auth-Token": this.authToken,
      },
      body: JSON.stringify({ order_id: Number(externalTrackingId) }),
    });
  }
}
