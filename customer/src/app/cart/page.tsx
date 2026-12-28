import { isRazorpayConfigured } from "@/lib/payments/razorpay";
import { isDemoMode } from "@/lib/demo/data";
import OnlineCart from "./online-cart";
import DeliveryCart from "./delivery-cart";

export default function CartPage() {
  return isRazorpayConfigured() || isDemoMode() ? <OnlineCart /> : <DeliveryCart />;
}
