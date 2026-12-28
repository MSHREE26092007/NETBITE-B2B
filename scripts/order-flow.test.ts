import { test } from "node:test";
import assert from "node:assert/strict";
import { nextStatus, previousStatus, paymentLabel, refreshWhileVisible } from "../shared/order-flow";
import { priceExtra } from "../customer/src/lib/order-extras";
import { buildDeliveryOrder } from "../customer/src/lib/delivery-order";
import { BONDABITES_KITCHEN as kitchen, SPEED_UP_MENU_ITEM as priority, ALL_MENU_SIDES, sideOptionToMenuItem } from "../customer/src/lib/snack-builder-data";

test("dashboard transitions accept only the preceding state", () => {
  const states = ["new", "accepted", "preparing", "ready", "picked_up", "delivered"];
  states.forEach((state, index) => assert.equal(previousStatus(state), states[index - 1]));
  assert.equal(nextStatus.delivered, null);
  assert.equal(previousStatus("unknown"), undefined);
  assert.equal(paymentLabel("cod", "pending"), "Cash on delivery · pending");
  assert.equal(paymentLabel("upi_delivery", "paid"), "UPI on delivery · paid");
});

test("all checkout paths preserve the on-delivery choice and one platform fee", () => {
  const item = sideOptionToMenuItem(ALL_MENU_SIDES[0]);
  for (const paymentMethod of ["cod", "upi_delivery"] as const) {
    const order = buildDeliveryOrder([{ item, restaurant: kitchen, quantity: 2 }],
      { id: "omr", label: "OMR", landmark: "Test", lat: kitchen.lat, lng: kitchen.lng },
      { name: "TEST", phone: "9000000000", deliveryAddress: "Testing, OMR", paymentMethod });
    assert.equal(order.payment_method, paymentMethod);
    assert.equal(order.grand_total, 2 * item.offline_price + 15 + 25);
    assert.equal(order.restaurant_id, kitchen.id);
  }
});

test("extras use catalog prices, respect kitchen and quantity limits, and never double priority", () => {
  assert.equal(priceExtra("other", [], priority.id), null);
  assert.equal(priceExtra(kitchen.id, [], "unknown"), null);
  const first = priceExtra(kitchen.id, [], priority.id)!;
  assert.equal(first.price, 10);
  assert.equal(priceExtra(kitchen.id, first.items, priority.id), null);
  for (const side of ALL_MENU_SIDES) {
    const add = priceExtra(kitchen.id, first.items, side.id)!;
    assert.equal(add.price, side.price);
    const again = priceExtra(kitchen.id, add.items, side.id)!;
    assert.equal(again.items[1].quantity, 2);
    assert.equal(add.items[1].quantity, 1);
    assert.equal(priceExtra(kitchen.id, [{ ...add.items[1], quantity: 20 }], side.id), null);
  }
});

test("hidden tabs skip polling, then refresh on return and reconnect and clean up", () => {
  const page = Object.assign(new EventTarget(), { hidden: true });
  let tick = () => {};
  let cleared = false;
  const browser = Object.assign(new EventTarget(), {
    setInterval: (fn: () => void) => { tick = fn; return 3; },
    clearInterval: (id: number) => { cleared = id === 3; },
  });
  Object.assign(globalThis, { window: browser, document: page });
  let count = 0;
  const stop = refreshWhileVisible(() => count++, 100);
  tick();
  assert.equal(count, 0);
  page.hidden = false;
  page.dispatchEvent(new Event("visibilitychange"));
  browser.dispatchEvent(new Event("online"));
  tick();
  stop();
  browser.dispatchEvent(new Event("online"));
  assert.equal(count, 3);
  assert.ok(cleared);
});
