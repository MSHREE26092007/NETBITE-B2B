import { test } from "node:test";
import assert from "node:assert/strict";
import { QUICK_PROMPTS, quickMeal } from "../customer/src/lib/quick-meal";
import { CHENNAI_ZONES } from "../customer/src/lib/netbite-data";
import { BONDABITES_KITCHEN as kitchen, SPEED_UP_MENU_ITEM } from "../customer/src/lib/snack-builder-data";

const veg = { ...SPEED_UP_MENU_ITEM, id: "one", name: "Bonda", is_veg: true, offline_price: 29, description: "Snacks · Menu" };
const meat = { ...veg, id: "two", name: "Chicken Biryani", is_veg: false, offline_price: 189, description: "Lunch · Menu" };
const menu = [{ ...kitchen, items: [veg, meat] }];
const answer = (s: string) => quickMeal(s, menu, CHENNAI_ZONES[2]);

test("quick meal buttons use current dish IDs, diet, category, and the savings calculator", () => {
  const [vegResult, lunch, savings] = QUICK_PROMPTS.map(answer);
  assert.deepEqual(vegResult?.recommendations.map(d => d.itemId), ["one"]);
  assert.match(vegResult!.recommendations[0].reason, /Mixed kitchen/);
  assert.deepEqual(lunch?.recommendations.map(d => d.itemId), ["two"]);
  assert.match(savings!.reply, /₹315.*₹435.*₹120/);
  assert.equal(quickMeal(QUICK_PROMPTS[0], [], CHENNAI_ZONES[2])?.recommendations.length, 0);
});
test("budget boundaries are explicit and custom questions remain available for Gemini", () => {
  assert.equal(answer("veg under ₹29")?.recommendations.length, 0);
  assert.equal(answer("bonda up to ₹29")?.recommendations[0].offlinePrice, 29);
  assert.equal(answer("non-veg lunch under 200")?.recommendations[0].itemId, "two");
  assert.equal(answer("Best pure veg dishes under ₹150 near me")?.recommendations[0].itemId, "one");
  assert.equal(answer("Which of these items should we share?"), null);
});

test("fee questions use NetBite billing constants without any AI service", () => {
  assert.match(answer("What is the flat platform fee for one order?")!.reply, /₹15.*₹25/);
  assert.match(answer("How much is delivery charge?")!.reply, /₹25/);
  assert.equal(answer("Can I get a platform fee refund?"), null);
});
