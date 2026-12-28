import { test } from "node:test";
import assert from "node:assert/strict";
import { BONDABITES_KITCHEN as kitchen, SPEED_UP_MENU_ITEM as priority } from "../customer/src/lib/snack-builder-data";
import { buildDeliveryOrder } from "../customer/src/lib/delivery-order";
import { CHENNAI_ZONES } from "../customer/src/lib/netbite-data";
import { configuredDish } from "../customer/src/lib/kitchen-checkout";

function storage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => map.set(k, v),
    removeItem: (k: string) => map.delete(k),
  };
}

const regular = { ...priority, name: "Chicken Keema Bonda", id: "12345678-0000-4000-8000-000000000001", offline_price: 59 };
const live = { ...kitchen, items: [regular] };
const baseId = "snacks-veg-M-base";
const base = { ...priority, id: baseId, ...configuredDish(kitchen.id, baseId)! };

test("a cart survives navigation and reload, and checks live prices and stock before delivery", async () => {
  Object.defineProperty(globalThis, "localStorage", { value: storage(), configurable: true });
  Object.defineProperty(globalThis, "window", { value: { localStorage }, configurable: true });
  const { useCart } = await import("../customer/src/store/cart");
  const { resolveCart } = await import("../customer/src/store/storefront-cart");
  const read = () => useCart.getState();
  read().addDish(live, regular);
  read().addPlate(kitchen, [base, priority]);
  read().addDish(kitchen, priority);
  assert.equal(read().itemCount(), 3);
  assert.equal(read().itemTotal(), 59 + 29 + 10);
  const saved = localStorage.getItem("localplate-cart")!;
  read().clear();
  localStorage.setItem("localplate-cart", saved);
  await useCart.persist.rehydrate();
  assert.equal(read().itemCount(), 3);
  const { cartLines, checkoutIssue } = resolveCart(read(), [live], false);
  assert.equal(checkoutIssue, "");
  assert.equal(cartLines[1].item.offline_price, 29);
  const customer = { name: "Test", phone: "9000000000", deliveryAddress: "Test, Velachery", paymentMethod: "cod" as const };
  assert.equal(buildDeliveryOrder(cartLines, CHENNAI_ZONES[3], customer).grand_total, 59 + 29 + 10 + 15 + 58);
  assert.equal(resolveCart(read(), [{ ...live, items: [{ ...regular, offline_price: 65 }] }], false).cartLines[0].item.offline_price, 65);
  assert.match(resolveCart(read(), [], false).checkoutIssue, /kitchen is unavailable/);
  assert.match(resolveCart(read(), [{ ...live, items: [] }], false).checkoutIssue, /unavailable item/);
  read().setQty(regular.id, 21);
  assert.equal(read().items[0].quantity, 20);
  read().setQty(regular.id, 0);
  read().setQty(baseId, 0);
  assert.match(resolveCart(read(), [live], false).checkoutIssue, /main dish/);
  read().clear();
  assert.equal(read().itemCount(), 0);
});

test("delivery area is shared, with only preset IDs persisted on a reload", async () => {
  Object.defineProperty(globalThis, "sessionStorage", { value: storage(), configurable: true });
  const { useDeliveryZone } = await import("../customer/src/store/delivery-zone");
  useDeliveryZone.getState().select(CHENNAI_ZONES[3]);
  assert.equal(useDeliveryZone.getState().zone?.label, "Velachery");
  await useDeliveryZone.persist.rehydrate();
  assert.equal(useDeliveryZone.getState().zone?.label, "Velachery");
  useDeliveryZone.getState().select({ ...CHENNAI_ZONES[3], id: "current", isDetected: true });
  assert.equal(useDeliveryZone.getState().zone?.isDetected, true);
  assert.doesNotMatch(sessionStorage.getItem("netbite-delivery-zone")!, /lat|lng|velachery/i);
});
