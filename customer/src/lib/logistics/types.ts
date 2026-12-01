export type LogisticsProviderId =
  | "mock"
  | "borzo"
  | "porter"
  | "shiprocket_quick"
  | "rapido"
  | "pidge";

export interface LatLng {
  lat: number;
  lng: number;
}

export interface EstimateRequest {
  pickup: LatLng;
  drop: LatLng;
  packageWeightKg?: number;
}

export interface EstimateResult {
  fee: number;
  etaMins: number;
  distanceKm: number;
  provider: LogisticsProviderId;
  currency: "INR";
}

export interface DispatchRequest {
  orderId: string;
  pickup: LatLng & { address: string; contactName: string; contactPhone: string };
  drop: LatLng & { address: string; contactName: string; contactPhone: string };
  pickupOtp: string;
  notes?: string;
}

export interface DispatchResult {
  externalTrackingId: string;
  riderName?: string;
  riderPhone?: string;
  trackingUrl?: string;
  provider: LogisticsProviderId;
  status: "requested" | "rider_assigned";
}

export interface CourierAdapter {
  readonly id: LogisticsProviderId;
  estimate(req: EstimateRequest): Promise<EstimateResult>;
  dispatch(req: DispatchRequest): Promise<DispatchResult>;
  cancel?(externalTrackingId: string): Promise<void>;
}
