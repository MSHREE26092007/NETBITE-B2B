import type { CartLine } from "../components/RestaurantGrid";
import type { CheckoutCustomerDetails } from "../components/CartDrawer";
import { calcCourierFee, calcZoneDistanceKm, NETBITE_FLAT_PLATFORM_FEE, type ChennaiZone, type NetBiteOrder } from "./netbite-data";

export function buildDeliveryOrder(cartLines: CartLine[], selectedZone: ChennaiZone, customer: CheckoutCustomerDetails): NetBiteOrder {
  if (!cartLines.length) throw new Error("Your cart is empty.");
  const rest = cartLines[0].restaurant;
  const itemTotal = cartLines.reduce(
    (s, l) => s + l.item.offline_price * l.quantity,
    0
  );
  const otherItemTotal = cartLines.reduce(
    (s, l) => s + l.item.other_app_price * l.quantity,
    0
  );
  const qtyTotal = cartLines.reduce((s, l) => s + l.quantity, 0);
  const distKm = calcZoneDistanceKm(
    selectedZone.lat,
    selectedZone.lng,
    rest.lat,
    rest.lng
  );
  const deliveryFee = calcCourierFee(distKm);
  const grandTotal = itemTotal + NETBITE_FLAT_PLATFORM_FEE + deliveryFee;
  const otherAppsTotal = otherItemTotal + qtyTotal * 12 + 45 + deliveryFee;

  const knownAreaMatch = [
    "Sholinganallur",
    "Thoraipakkam",
    "Perungudi",
    "Kelambakkam",
    "Vandalur",
    "Velachery",
    "Adyar",
    "Guindy",
    "OMR",
  ].find((area) =>
    customer.deliveryAddress.toLowerCase().includes(area.toLowerCase())
  );
  const parsedTail = customer.deliveryAddress
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length >= 2 && s.toLowerCase() !== "chennai")
    .pop();
  const dropLabel = knownAreaMatch ?? parsedTail ?? selectedZone.label;

  return {
    id: `NB-${Math.floor(1000 + Math.random() * 9000)}`,
    user_id: null,
    restaurant_id: rest.id,
    restaurant_name: rest.name,
    zone_label: dropLabel,
    customer_name: customer.name,
    customer_phone: customer.phone,
    delivery_address: customer.deliveryAddress,
    payment_method: customer.paymentMethod,
    items: cartLines.map((l) => ({
      menu_item_id: l.item.id,
      name: l.item.name,
      offline_price: l.item.offline_price,
      other_app_price: l.item.other_app_price,
      quantity: l.quantity,
      is_veg: l.item.is_veg,
    })),
    item_total: itemTotal,
    platform_fee: 15,
    markup_fee: 0,
    tip_fee: 0,
    delivery_fee: deliveryFee,
    grand_total: grandTotal,
    other_apps_total: otherAppsTotal,
    savings: Math.max(0, otherAppsTotal - grandTotal),
    status: "ORDER_CONFIRMED",
    live_status: "new",
    created_at: new Date().toISOString(),
  };
}
