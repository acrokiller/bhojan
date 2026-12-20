import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const SD = createRequire(import.meta.url)("../site/logic.js");

test("parses amounts, units and plain names", () => {
  assert.deepEqual(pick(SD.parseLine("2 onions")), { name: "Onions", qty: 2, unit: "" });
  assert.deepEqual(pick(SD.parseLine("500 g chicken")), { name: "Chicken", qty: 500, unit: "g" });
  assert.deepEqual(pick(SD.parseLine("500g chicken thighs")), { name: "Chicken thighs", qty: 500, unit: "g" });
  assert.deepEqual(pick(SD.parseLine("1/2 cup milk")), { name: "Milk", qty: 0.5, unit: "cup" });
  assert.deepEqual(pick(SD.parseLine("chicken thighs 500g")), { name: "Chicken thighs", qty: 500, unit: "g" });
  assert.deepEqual(pick(SD.parseLine("- ginger")), { name: "Ginger", qty: null, unit: "" });
  assert.equal(SD.parseLine("   "), null);
});

test("singular and plural names share one shopping row", () => {
  assert.equal(SD.parseLine("2 onions").slug, SD.parseLine("1 onion").slug);
  assert.equal(SD.parseLine("3 tomatoes").slug, SD.parseLine("tomato").slug);
});

test("shopping list adds amounts with the same unit", () => {
  const recipes = SD.dict();
  recipes.a = { name: "A", ingredients: "2 onions\n500 g chicken\nginger" };
  recipes.b = { name: "B", ingredients: "1 onion\n250 g chicken\n1 can chicken" };
  const days = SD.dict(); days[0] = "a"; days[3] = "b";
  const items = SD.buildShop({ days }, recipes);
  const onion = items.find((i) => i.slug === "onion");
  assert.equal(SD.qtyText(onion), "3");
  assert.deepEqual(onion.dishes, ["A", "B"]);
  assert.equal(SD.qtyText(items.find((i) => i.slug === "chicken")), "750 g + 1 can");
  assert.equal(SD.qtyText(items.find((i) => i.slug === "ginger")), "");
});

test("ingredient names like object properties do not break the list", () => {
  const recipes = SD.dict();
  recipes.a = { name: "A", ingredients: "constructor\n__proto__\ntoString\nhasOwnProperty" };
  const days = SD.dict(); days[0] = "a";
  const items = SD.buildShop({ days }, recipes);
  assert.equal(items.length, 4);
});

test("recipe ids that could poison objects are rejected", () => {
  const evil = JSON.parse('{"__proto__":{"name":"x"},"constructor":{"name":"y"},"ok_1":{"name":"Fine","ingredients":"rice"},"bad id":{"name":"z"}}');
  const out = SD.sanitizeRecipes(evil);
  assert.deepEqual(Object.keys(out), ["ok_1"]);
  assert.equal(Object.getPrototypeOf(out), null);
  assert.equal({}.name, undefined);
});

test("recipe fields are cleaned and capped", () => {
  const r = SD.sanitizeRecipe({ name: "  Tea\u0000\u202E  ", ingredients: "a\r\nb" + "x".repeat(10000), updated: "no", example: "yes" });
  assert.equal(r.name, "Tea");
  assert.ok(r.ingredients.length <= SD.LIMITS.ingredients);
  assert.ok(!r.ingredients.includes("\r"));
  assert.equal(r.updated, 0);
  assert.equal(r.example, undefined);
  assert.equal(SD.sanitizeRecipe({ name: "   " }), null);
  assert.equal(SD.sanitizeRecipe("text"), null);
  assert.equal(SD.sanitizeRecipe([1]), null);
});

test("plans only keep valid weeks, nights, dishes and flags", () => {
  const plans = SD.sanitizePlans({
    "2026-12-20": { days: { 0: "r1", 1: "out", 2: "<img>", 9: "r2" }, have: { onion: true, "<x>": true, garlic: false } },
    "not-a-date": { days: {} },
    "__proto__": { days: {} }
  });
  assert.deepEqual(Object.keys(plans), ["2026-12-20"]);
  const p = plans["2026-12-20"];
  assert.deepEqual(Object.keys(p.days).sort(), ["0", "1"]);
  assert.deepEqual(Object.keys(p.have), ["onion"]);
});

test("backups: round trip, wrong app, junk and oversize are handled", () => {
  const state = SD.sanitizeAll({
    recipes: { r1: { name: "Dal", ingredients: "lentils" } },
    plans: { "2026-12-20": { days: { 0: "r1" } } },
    pantry: { items: { salt: true } }
  });
  const back = SD.parseBackup(SD.toBackup(state));
  assert.equal(back.recipes.r1.name, "Dal");
  assert.equal(back.plans["2026-12-20"].days[0], "r1");
  assert.equal(back.pantry.items.salt, true);
  assert.equal(SD.parseBackup('{"app":"other"}'), null);
  assert.equal(SD.parseBackup("not json"), null);
  assert.equal(SD.parseBackup("[]"), null);
  assert.equal(SD.parseBackup("x".repeat(SD.LIMITS.backupBytes + 1)), null);
});

test("weeks start on Sunday", () => {
  const sun = SD.sundayOf(new Date(2026, 11, 23)); // Wednesday
  assert.equal(SD.iso(sun), "2026-12-20");
  assert.equal(SD.rangeLabel(sun, new Date(2026, 5, 1)), "20 \u2013 26 Dec");
});

function pick(p) { return { name: p.name, qty: p.qty, unit: p.unit }; }
