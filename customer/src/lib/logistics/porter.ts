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
 * Porter hyperlocal adapter stub.
 * Wire PORTER_API_KEY + PORTER_BASE_URL to go live.
 */
export class PorterAdapter implements CourierAdapter {
  readonly id = "porter" as const;

  private get baseUrl() {
    return process.env.PORTER_BASE_URL ?? "https://api.porter.in/v1";
  }

  private get apiKey() {
    return process.env.PORTER_API_KEY ?? "";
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
        provider: "porter",
        currency: "INR",
      };
    }

    // Live Porter quote endpoint (placeholder path)
    const res = await fetch(`${this.baseUrl}/quotes`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        pickup: req.pickup,
        drop: req.drop,
        vehicle: "2wheeler",
      }),
    });

    if (!res.ok) {
      throw new Error(`Porter estimate failed: ${res.status}`);
    }

    const data = (await res.json()) as {
      fare: number;
      eta_mins: number;
      distance_km: number;
    };

    return {
      fee: data.fare,
      etaMins: data.eta_mins,
      distanceKm: data.distance_km,
      provider: "porter",
      currency: "INR",
    };
  }

  async dispatch(req: DispatchRequest): Promise<DispatchResult> {
    if (!this.apiKey) {
      throw new Error(
        "PORTER_API_KEY not configured. Set LOGISTICS_PROVIDER=mock for sandbox."
      );
    }

    const res = await fetch(`${this.baseUrl}/orders`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        external_id: req.orderId,
        pickup: req.pickup,
        drop: req.drop,
        otp: req.pickupOtp,
        notes: req.notes,
      }),
    });

    if (!res.ok) {
      throw new Error(`Porter dispatch failed: ${res.status}`);
    }

    const data = (await res.json()) as {
      tracking_id: string;
      tracking_url?: string;
    };

    return {
      externalTrackingId: data.tracking_id,
      trackingUrl: data.tracking_url,
      provider: "porter",
      status: "requested",
    };
  }
}
