import { test } from "node:test";
import assert from "node:assert/strict";
import {
  configuredDish,
  kitchenLocation,
} from "../customer/src/lib/kitchen-checkout";
import {
  BONDABITES_KITCHEN as kitchen,
  MEAL_COURSES,
} from "../customer/src/lib/snack-builder-data";

test("builder uses a database ID and server prices for every meal size", () => {
  assert.match(
    kitchen.id,
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
  );
  for (const course of Object.values(MEAL_COURSES)) {
    for (const variant of [course, course.nonVegVariant]) {
      const tag = variant === course ? "veg" : "nv";
      for (const size of Object.values(variant.sizes)) {
        const key = [course.id, tag, size.id, "base"].join("-");
        assert.equal(
          configuredDish(kitchen.id, key)?.offline_price,
          size.basePrice,
        );
        assert.equal(configuredDish("other", key), undefined);
      }
    }
  }
  assert.equal(
    configuredDish(kitchen.id, "snacks-veg-M-onion")?.offline_price,
    35,
  );
  assert.equal(configuredDish(kitchen.id, "snacks-veg-M-fake"), undefined);
});
test("checkout shares pickup coordinates with storefront", () => {
  assert.equal(kitchenLocation({ id: kitchen.id }).lat, kitchen.lat);
  assert.equal(
    kitchenLocation({ id: "other", area: "Vandalur", lat: 0, lng: 0 }).lat,
    12.8926,
  );
  assert.equal(kitchenLocation({ id: "other", lat: 13, lng: 80 }).lat, 13);
});
