/* Bhojan: pure logic (no DOM, no network). Loaded by index.html and by the tests. */
(function (root) {
  "use strict";

  /* ---------- limits (everything read from storage or a backup file is checked against these) ---------- */
  var LIMITS = {
    recipes: 1000,
    weeks: 520,
    pantry: 500,
    name: 120,
    ingredients: 4000,
    ingredientLines: 100,
    backupBytes: 1024 * 1024
  };
  var BAD_KEYS = { "__proto__": 1, "constructor": 1, "prototype": 1 };

  /* ---------- dates ---------- */
  var DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var DOWF = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function sundayOf(d) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() - x.getDay());
    return x;
  }
  function addDays(d, n) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() + n);
    return x;
  }
  function iso(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function rangeLabel(s, now) {
    var e = addDays(s, 6), y = (now || new Date()).getFullYear();
    var a = s.getMonth() === e.getMonth() ? String(s.getDate()) : s.getDate() + " " + MON[s.getMonth()];
    var t = a + " \u2013 " + e.getDate() + " " + MON[e.getMonth()];
    return e.getFullYear() !== y ? t + " " + e.getFullYear() : t;
  }

  /* ---------- ingredient parsing ---------- */
  var UNITS = {
    g: "g", gram: "g", grams: "g", kg: "kg", kilo: "kg", kilos: "kg", ml: "ml", l: "l",
    litre: "l", litres: "l", liter: "l", liters: "l",
    tsp: "tsp", teaspoon: "tsp", teaspoons: "tsp", tbsp: "tbsp", tablespoon: "tbsp", tablespoons: "tbsp",
    cup: "cup", cups: "cup", oz: "oz", lb: "lb", lbs: "lb", pinch: "pinch",
    can: "can", cans: "can", tin: "can", tins: "can", clove: "clove", cloves: "clove",
    bunch: "bunch", bunches: "bunch", pack: "pack", packs: "pack", packet: "pack", packets: "pack"
  };
  function unitFor(w) {
    var k = String(w).toLowerCase();
    return Object.prototype.hasOwnProperty.call(UNITS, k) ? UNITS[k] : "";
  }
  function num(s) {
    s = String(s).replace(/\s/g, "").replace(",", ".");
    var m = s.match(/^(\d+)\/(\d+)$/);
    if (m) return +m[2] ? (+m[1]) / (+m[2]) : null;
    var n = parseFloat(s);
    return isFinite(n) ? n : null;
  }
  function singular(s) {
    if (/ies$/.test(s) && s.length > 4) return s.slice(0, -3) + "y";
    if (/(ss|us|is)$/.test(s) || s.length <= 3) return s;
    if (/oes$/.test(s)) return s.slice(0, -2);
    return s.replace(/s$/, "");
  }
  function parseLine(raw) {
    var s = String(raw).trim().replace(/^[-*\u2022\u00b7]\s*/, "").replace(/\s+/g, " ");
    if (!s) return null;
    var qty = null, unit = "", name = s, m;
    if ((m = s.match(/^(\d+\s?\/\s?\d+|\d+(?:[.,]\d+)?)\s*([A-Za-z]+)?\.?\s*(.*)$/))) {
      var q = num(m[1]), w = m[2] || "", rest = m[3] || "";
      if (q != null) {
        qty = q;
        if (w && unitFor(w)) {
          if (rest) { unit = unitFor(w); name = rest.replace(/^of\s+/i, ""); } else { name = w; }
        } else {
          name = w ? (w + (rest ? " " : "") + rest) : rest;
        }
      }
    } else if ((m = s.match(/^(.*?)[,:]?\s+(\d+(?:[.,]\d+)?)\s*([A-Za-z]+)?$/))) {
      var q2 = num(m[2]), w2 = m[3] || "";
      if (q2 != null && (!w2 || unitFor(w2))) { qty = q2; unit = unitFor(w2); name = m[1]; }
    }
    name = name.replace(/\(.*?\)/g, "").replace(/[,;:]+\s*$/, "").replace(/\s+/g, " ").trim();
    if (!name) return null;
    var base = singular(name.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").trim());
    var slug = base.replace(/ /g, "_").slice(0, 80) || "item";
    return { name: name.charAt(0).toUpperCase() + name.slice(1), qty: qty, unit: unit, slug: slug };
  }
  function parseIngredients(text) {
    var out = [];
    String(text || "").split(/\n/).slice(0, LIMITS.ingredientLines).forEach(function (l) {
      var p = parseLine(l);
      if (p) out.push(p);
    });
    return out;
  }
  function fmtQty(q, u) {
    var n = Number(q.toFixed(2));
    return u ? n + " " + u : String(n);
  }

  /* ---------- shopping list ---------- */
  function buildShop(plan, recipes) {
    var days = (plan && plan.days) || {}, items = new Map();
    for (var i = 0; i < 7; i++) {
      var id = days[i], r = id ? recipes[id] : null;
      if (!r) continue;
      parseIngredients(r.ingredients).forEach(function (ing) {
        var it = items.get(ing.slug);
        if (!it) { it = { slug: ing.slug, name: ing.name, parts: new Map(), dishes: [] }; items.set(ing.slug, it); }
        if (ing.qty != null) it.parts.set(ing.unit, (it.parts.get(ing.unit) || 0) + ing.qty);
        if (it.dishes.indexOf(r.name) < 0) it.dishes.push(r.name);
      });
    }
    return Array.from(items.values()).sort(function (a, b) { return a.name.localeCompare(b.name); });
  }
  function qtyText(it) {
    var out = [];
    it.parts.forEach(function (q, u) { out.push(fmtQty(q, u)); });
    return out.join(" + ");
  }

  /* ---------- validation: nothing from storage or a file is trusted ---------- */
  function dict() { return Object.create(null); }
  function isSafeId(id) {
    return typeof id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(id) && !BAD_KEYS[id];
  }
  function cleanText(s, max, keepNewlines) {
    if (typeof s !== "string") return "";
    var re = keepNewlines ? /[\u0000-\u0008\u000B-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g : /[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;
    return s.replace(/\r\n?/g, "\n").replace(re, "").slice(0, max);
  }
  function sanitizeRecipe(r) {
    if (!r || typeof r !== "object" || Array.isArray(r)) return null;
    var name = cleanText(r.name, LIMITS.name, false).trim();
    if (!name) return null;
    var out = {
      name: name,
      ingredients: cleanText(r.ingredients, LIMITS.ingredients, true).replace(/\s+$/, ""),
      updated: Number.isFinite(r.updated) ? r.updated : 0
    };
    if (r.example === true) out.example = true;
    return out;
  }
  function sanitizeRecipes(obj) {
    var out = dict();
    if (!obj || typeof obj !== "object") return out;
    var n = 0;
    Object.keys(obj).forEach(function (id) {
      if (n >= LIMITS.recipes || !isSafeId(id)) return;
      var r = sanitizeRecipe(obj[id]);
      if (r) { out[id] = r; n++; }
    });
    return out;
  }
  function sanitizePlan(p) {
    var out = { days: dict(), have: dict(), updated: 0 };
    if (!p || typeof p !== "object") return out;
    if (p.days && typeof p.days === "object") {
      for (var i = 0; i < 7; i++) {
        var v = p.days[i];
        if (v === "out" || isSafeId(v)) out.days[i] = v;
      }
    }
    if (p.have && typeof p.have === "object") {
      var n = 0;
      Object.keys(p.have).forEach(function (k) {
        if (n < LIMITS.pantry && p.have[k] === true && /^[\p{L}\p{N}_]{1,80}$/u.test(k) && !BAD_KEYS[k]) { out.have[k] = true; n++; }
      });
    }
    out.updated = Number.isFinite(p.updated) ? p.updated : 0;
    return out;
  }
  function sanitizePlans(obj) {
    var out = dict();
    if (!obj || typeof obj !== "object") return out;
    var n = 0;
    Object.keys(obj).forEach(function (k) {
      if (n >= LIMITS.weeks || !/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
      out[k] = sanitizePlan(obj[k]);
      n++;
    });
    return out;
  }
  function sanitizePantry(obj) {
    var items = dict(), n = 0;
    var src = obj && obj.items && typeof obj.items === "object" ? obj.items : {};
    Object.keys(src).forEach(function (k) {
      if (n < LIMITS.pantry && src[k] === true && /^[\p{L}\p{N}_]{1,80}$/u.test(k) && !BAD_KEYS[k]) { items[k] = true; n++; }
    });
    return { items: items };
  }
  function sanitizeAll(data) {
    var d = data && typeof data === "object" ? data : {};
    return {
      recipes: sanitizeRecipes(d.recipes),
      plans: sanitizePlans(d.plans),
      pantry: sanitizePantry(d.pantry)
    };
  }
  /* Parse text from storage or a backup file; returns null when it is not a valid Bhojan backup. */
  function parseBackup(text) {
    if (typeof text !== "string" || text.length > LIMITS.backupBytes) return null;
    var data;
    try { data = JSON.parse(text); } catch (e) { return null; }
    if (!data || typeof data !== "object" || Array.isArray(data) || data.app !== "bhojan") return null;
    return sanitizeAll(data);
  }
  function toBackup(state) {
    return JSON.stringify({
      app: "bhojan",
      version: 1,
      exported: new Date().toISOString(),
      recipes: state.recipes,
      plans: state.plans,
      pantry: state.pantry
    }, null, 2);
  }

  var api = {
    LIMITS: LIMITS, DOW: DOW, DOWF: DOWF, MON: MON,
    sundayOf: sundayOf, addDays: addDays, iso: iso, rangeLabel: rangeLabel,
    parseLine: parseLine, parseIngredients: parseIngredients, fmtQty: fmtQty,
    buildShop: buildShop, qtyText: qtyText,
    isSafeId: isSafeId, cleanText: cleanText,
    sanitizeRecipe: sanitizeRecipe, sanitizeRecipes: sanitizeRecipes,
    sanitizePlan: sanitizePlan, sanitizePlans: sanitizePlans, sanitizePantry: sanitizePantry,
    sanitizeAll: sanitizeAll, parseBackup: parseBackup, toBackup: toBackup, dict: dict
  };
  root.SD = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
