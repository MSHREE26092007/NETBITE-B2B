import { calcDeliveryFee, calcEtaMins } from "@/lib/pricing";
import { distanceKm } from "@/lib/geo";
import type {
  CourierAdapter,
  DispatchRequest,
  DispatchResult,
  EstimateRequest,
  EstimateResult,
} from "./types";

/**
 * Shiprocket Quick adapter stub.
 * Wire SHIPROCKET_API_KEY + SHIPROCKET_BASE_URL to go live.
 */
export class ShiprocketQuickAdapter implements CourierAdapter {
  readonly id = "shiprocket_quick" as const;

  private get baseUrl() {
    return (
      process.env.SHIPROCKET_BASE_URL ??
      "https://apiv2.shiprocket.in/v1/external/hyperlocal"
    );
  }

  private get apiKey() {
    return process.env.SHIPROCKET_API_KEY ?? "";
  }

  async estimate(req: EstimateRequest): Promise<EstimateResult> {
    if (!this.apiKey) {
      const distance = distanceKm(
        req.pickup.lat,
        req.pickup.lng,
        req.drop.lat,
        req.drop.lng
      );
      return {
        fee: calcDeliveryFee(distance),
        etaMins: calcEtaMins(distance, 0),
        distanceKm: Math.round(distance * 100) / 100,
        provider: "shiprocket_quick",
        currency: "INR",
      };
    }

    const res = await fetch(`${this.baseUrl}/serviceability`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        pickup_latitude: req.pickup.lat,
        pickup_longitude: req.pickup.lng,
        delivery_latitude: req.drop.lat,
        delivery_longitude: req.drop.lng,
      }),
    });

    if (!res.ok) {
      throw new Error(`Shiprocket estimate failed: ${res.status}`);
    }

    const data = (await res.json()) as {
      rate: number;
      etd_mins: number;
      distance: number;
    };

    return {
      fee: data.rate,
      etaMins: data.etd_mins,
      distanceKm: data.distance,
      provider: "shiprocket_quick",
      currency: "INR",
    };
  }

  async dispatch(req: DispatchRequest): Promise<DispatchResult> {
    if (!this.apiKey) {
      throw new Error(
        "SHIPROCKET_API_KEY not configured. Set LOGISTICS_PROVIDER=mock for sandbox."
      );
    }

    const res = await fetch(`${this.baseUrl}/orders/create`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        order_id: req.orderId,
        pickup: req.pickup,
        drop: req.drop,
        otp: req.pickupOtp,
      }),
    });

    if (!res.ok) {
      throw new Error(`Shiprocket dispatch failed: ${res.status}`);
    }

    const data = (await res.json()) as {
      awb: string;
      track_url?: string;
    };

    return {
      externalTrackingId: data.awb,
      trackingUrl: data.track_url,
      provider: "shiprocket_quick",
      status: "requested",
    };
  }
}
