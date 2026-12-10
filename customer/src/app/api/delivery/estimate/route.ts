import { NextRequest, NextResponse } from "next/server";
import {
  BorzoAdapter,
  PorterAdapter,
  ShiprocketQuickAdapter,
} from "@/lib/logistics";
import { signDeliveryQuote } from "@/lib/order-access";
import { estimateCourierRates } from "@/lib/pricing";
import { getRoadRoute } from "@/lib/road-routing";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      restaurantLat,
      restaurantLng,
      customerLat,
      customerLng,
      prepMins = 20,
    } = body as {
      restaurantLat: number;
      restaurantLng: number;
      customerLat: number;
      customerLng: number;
      prepMins?: number;
    };

    if (
      [restaurantLat, restaurantLng, customerLat, customerLng].some(
        (v) => typeof v !== "number" || Number.isNaN(v)
      )
    ) {
      return NextResponse.json(
        { error: "Invalid coordinates" },
        { status: 400 }
      );
    }

    // Fetch actual OpenStreetMap road distance & travel time via keyless OSRM
    const road = await getRoadRoute(
      restaurantLat,
      restaurantLng,
      customerLat,
      customerLng
    );

    const modeledRates = estimateCourierRates(road.distanceKm);
    const modeledFees: number[] = Object.values(modeledRates);
    const liveFees: number[] = [];

    const quoteReq = {
      pickup: { lat: restaurantLat, lng: restaurantLng },
      drop: { lat: customerLat, lng: customerLng },
    };

    const enabledAdapters = [
      process.env.BORZO_AUTH_TOKEN ? new BorzoAdapter() : null,
      process.env.PORTER_API_KEY ? new PorterAdapter() : null,
      process.env.SHIPROCKET_API_KEY ? new ShiprocketQuickAdapter() : null,
    ].filter((a): a is NonNullable<typeof a> => a !== null);

    if (enabledAdapters.length > 0) {
      await Promise.allSettled(
        enabledAdapters.map(async (adapter) => {
          try {
            const q = await adapter.estimate(quoteReq);
            if (typeof q.fee === "number" && q.fee > 0) {
              liveFees.push(q.fee);
            }
          } catch {
            // Fall back to modeled rates if partner quote fails
          }
        })
      );
    }

    const hasLivePartnerQuote = liveFees.length > 0;
    const bestFee = hasLivePartnerQuote
      ? Math.min(...liveFees)
      : Math.min(...modeledFees);

    const rideEtaMins = road.rideMins;
    const totalEtaMins = rideEtaMins + Number(prepMins);
    const quoteToken = signDeliveryQuote({
      restaurantLat,
      restaurantLng,
      customerLat,
      customerLng,
      deliveryFee: bestFee,
      distanceKm: road.distanceKm,
      rideEtaMins,
    });

    return NextResponse.json({
      deliveryFee: bestFee,
      distanceKm: road.distanceKm,
      rideEtaMins,
      totalEtaMins,
      pickupStreet: road.pickupStreet,
      dropStreet: road.dropStreet,
      routeSource: road.source,
      quoteToken,
      isEstimated: !hasLivePartnerQuote,
      note: hasLivePartnerQuote
        ? "Live partner rate + street route applied"
        : road.source === "osrm"
        ? "Best rate calculated on live OpenStreetMap road distance"
        : "Best estimated delivery rate applied",
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Estimate failed" }, { status: 500 });
  }
}
