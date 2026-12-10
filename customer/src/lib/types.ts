export type UserRole = "customer" | "partner" | "admin";

export type OrderStatus =
  | "ORDER_PLACED"
  | "RESTAURANT_ACCEPTED"
  | "PREPARING"
  | "RIDER_ASSIGNED"
  | "PICKED_UP"
  | "DELIVERED"
  | "CANCELLED";

export type PaymentStatus = "pending" | "paid" | "failed" | "refunded";

export type DeliveryProvider =
  | "borzo"
  | "porter"
  | "rapido"
  | "shiprocket_quick"
  | "mock"
  | "pidge";

export type DispatchStatus =
  | "pending"
  | "requested"
  | "rider_assigned"
  | "picked_up"
  | "delivered"
  | "cancelled"
  | "failed";

export interface Address {
  label?: string;
  line1: string;
  line2?: string;
  area: string;
  city: string;
  pincode?: string;
  lat: number;
  lng: number;
}

export interface User {
  id: string;
  auth_id?: string | null;
  name: string;
  phone?: string | null;
  role: UserRole;
  saved_addresses: Address[];
  created_at?: string;
  updated_at?: string;
}

export interface Restaurant {
  id: string;
  owner_id?: string | null;
  name: string;
  cuisine_tags: string[];
  address: string;
  lat: number;
  lng: number;
  is_open: boolean;
  avg_prep_mins: number;
  fssai_number?: string | null;
  phone?: string | null;
  commission_rate?: number;
  image_url?: string | null;
  distance_km?: number;
  source?: "partner" | "osm_nearby";
  rating?: number;
  rating_count?: number;
  min_price?: number;
  is_pure_veg?: boolean;
  offer_tag?: string;
  popular_dishes?: string[];
  pocket_deals?: Array<{
    id: string;
    name: string;
    price: number;
    image_url?: string | null;
    is_veg: boolean;
  }>;
  created_at?: string;
  updated_at?: string;
}

export interface MenuItem {
  id: string;
  restaurant_id: string;
  name: string;
  description?: string | null;
  category: string;
  offline_price: number;
  is_veg: boolean;
  is_available: boolean;
  prep_mins?: number;
  image_url?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface OrderItem {
  menu_item_id: string;
  name: string;
  offline_price: number;
  other_app_price?: number;
  image_url?: string;
  description?: string;
  quantity: number;
  is_veg: boolean;
}

export interface Order {
  id: string;
  customer_id?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  delivery_address?: string | null;
  restaurant_id: string;
  items: OrderItem[];
  item_total: number;
  gst_amount: number;
  delivery_fee: number;
  platform_fee: number;
  grand_total: number;
  payment_status: PaymentStatus;
  payment_method?: "upi_delivery" | "cod" | "razorpay" | null;
  razorpay_order_id?: string | null;
  razorpay_payment_id?: string | null;
  order_status: OrderStatus;
  pickup_otp?: string | null;
  prep_mins?: number | null;
  accepted_at?: string | null;
  drop_address: Address;
  customer_lat?: number | null;
  customer_lng?: number | null;
  estimated_savings?: number;
  created_at?: string;
  updated_at?: string;
  restaurant?: Restaurant;
  delivery?: Delivery | null;
}

export interface Delivery {
  id: string;
  order_id: string;
  provider: DeliveryProvider;
  external_tracking_id?: string | null;
  rider_name?: string | null;
  rider_phone?: string | null;
  tracking_url?: string | null;
  dispatch_status: DispatchStatus;
  estimated_fee?: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface AggregatorEstimate {
  name: string;
  itemTotal: number;
  deliveryFee: number;
  packagingFee: number;
  platformFee: number;
  gst: number;
  total: number;
}

export interface BillBreakdown {
  itemTotal: number;
  gstAmount: number;
  deliveryFee: number;
  platformFee: number;
  grandTotal: number;
  estimatedSavings: number;
  aggregatorCompareTotal: number;
  distanceKm: number;
  etaMins: number;
  comparisons?: {
    swiggy: AggregatorEstimate;
    zomato: AggregatorEstimate;
  };
}
