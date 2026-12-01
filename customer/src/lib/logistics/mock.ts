import { calcDeliveryFee, calcEtaMins } from "@/lib/pricing";
import { distanceKm } from "@/lib/geo";
import { uid } from "@/lib/utils";
import type {
  CourierAdapter,
  DispatchRequest,
  DispatchResult,
  EstimateRequest,
  EstimateResult,
} from "./types";

const MOCK_RIDERS = [
  { name: "Ravi Kumar", phone: "+91 98765 43210" },
  { name: "Sneha Patil", phone: "+91 99887 66554" },
  { name: "Arjun Nair", phone: "+91 91234 56789" },
  { name: "Meera Iyer", phone: "+91 90000 11122" },
];

/**
 * Sandbox courier that simulates rider assignment after ~5 seconds.
 * Used when LOGISTICS_PROVIDER=mock or no real API keys are set.
 */
export class MockCourierAdapter implements CourierAdapter {
  readonly id = "mock" as const;

  async estimate(req: EstimateRequest): Promise<EstimateResult> {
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
      provider: "mock",
      currency: "INR",
    };
  }

  async dispatch(req: DispatchRequest): Promise<DispatchResult> {
    const trackingId = uid("mock");
    const rider = MOCK_RIDERS[Math.floor(Math.random() * MOCK_RIDERS.length)];

    // Simulate network + dispatch latency (~5s) then "assign" rider
    await new Promise((r) => setTimeout(r, 5000));

    return {
      externalTrackingId: trackingId,
      riderName: rider.name,
      riderPhone: rider.phone,
      trackingUrl: `https://track.localplate.app/mock/${trackingId}?otp=${req.pickupOtp}`,
      provider: "mock",
      status: "rider_assigned",
    };
  }

  async cancel(externalTrackingId: string): Promise<void> {
    console.info(`[MockCourier] cancelled ${externalTrackingId}`);
  }
}
