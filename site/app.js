/* Bhojan: UI. All data stays in this browser's localStorage. No network requests are made. */
(function () {
  "use strict";
  var SD = window.SD;
  var STORE_KEY = "bhojan:v1";
  var $ = function (s) { return document.querySelector(s); };
  /* Every value that reaches innerHTML goes through esc(). */
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };

  var S = { recipes: SD.dict(), plans: SD.dict(), pantry: { items: SD.dict() } };
  var weekStart = SD.sundayOf(new Date());
  var askedPersist = false;

  /* ---------- storage ---------- */
  function copyDict(o) {
    var n = SD.dict();
    Object.keys(o).forEach(function (k) { n[k] = o[k]; });
    return n;
  }
  function exampleRecipes() {
    var ex = [
      ["Dal bhat", "250 g lentils\n3 cups rice\n2 onions\n4 cloves garlic\nginger\n2 tomatoes\n1 tsp turmeric\n2 tbsp ghee\nspinach"],
      ["Chicken curry", "500 g chicken\n2 onions\n3 cloves garlic\nginger\n1 can tomatoes\n1 tsp turmeric\n2 tbsp oil\ncoriander\nrice"],
      ["Vegetable momo", "300 g flour\n250 g cabbage\n2 carrots\n1 onion\n3 cloves garlic\nginger\n2 tbsp oil\nsoy sauce"],
      ["Pasta aglio e olio", "400 g spaghetti\n6 cloves garlic\n4 tbsp olive oil\nchilli flakes\nparsley"],
      ["Egg fried rice", "3 cups rice\n4 eggs\n2 carrots\n1 onion\n2 cloves garlic\n2 tbsp oil\nsoy sauce\nspring onions"]
    ];
    var out = SD.dict();
    ex.forEach(function (e, i) {
      out["ex" + (i + 1)] = SD.sanitizeRecipe({ name: e[0], ingredients: e[1], example: true, updated: 0 });
    });
    return out;
  }
  function loadState() {
    var raw = null;
    try { raw = localStorage.getItem(STORE_KEY); } catch (e) { raw = null; }
    if (raw === null) {
      S = { recipes: exampleRecipes(), plans: SD.dict(), pantry: { items: SD.dict() } };
      return;
    }
    try {
      var data = JSON.parse(raw);
      if (!data || data.app !== "bhojan") throw new Error("not ours");
      S = SD.sanitizeAll(data);
    } catch (e) {
      try { localStorage.setItem(STORE_KEY + ":corrupt", raw); } catch (e2) { /* ignore */ }
      S = { recipes: SD.dict(), plans: SD.dict(), pantry: { items: SD.dict() } };
      banner("Saved data could not be read, so the app started empty. The unreadable copy is kept on this device.");
    }
  }
  function persist() {
    try {
      localStorage.setItem(STORE_KEY, SD.toBackup(S));
    } catch (e) {
      toast("Couldn't save. This device's storage may be full or blocked.");
      return false;
    }
    if (!askedPersist && navigator.storage && navigator.storage.persist) {
      askedPersist = true;
      navigator.storage.persist().catch(function () { /* best effort */ });
    }
    return true;
  }
  function commit() { persist(); renderAll(); }

  function planKey() { return SD.iso(weekStart); }
  function planDoc() { return S.plans[planKey()] || SD.sanitizePlan(null); }
  function savePlan(mut) {
    var cur = SD.sanitizePlan(S.plans[planKey()]);
    mut(cur);
    cur.updated = Date.now();
    S.plans = copyDict(S.plans);
    S.plans[planKey()] = SD.sanitizePlan(cur);
    commit();
  }
  function newId() { return "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }

  /* ---------- ui helpers ---------- */
  var toastTimer;
  function toast(msg) {
    var t = $("#toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3000);
  }
  function banner(msg) {
    var b = $("#banner");
    if (msg) { b.textContent = msg; b.hidden = false; } else { b.hidden = true; }
  }
  function twoStep(btn, label, fn) {
    if (btn.dataset.armed) {
      clearTimeout(btn._t); delete btn.dataset.armed; btn.textContent = btn.dataset.label; fn(); return;
    }
    btn.dataset.armed = "1"; btn.dataset.label = btn.textContent; btn.textContent = label;
    btn._t = setTimeout(function () { delete btn.dataset.armed; btn.textContent = btn.dataset.label; }, 3000);
  }

  /* ---------- derived data ---------- */
  function sortedRecipes() {
    return Object.keys(S.recipes).map(function (id) { return { id: id, r: S.recipes[id] }; })
      .sort(function (a, b) { return String(a.r.name).localeCompare(String(b.r.name)); });
  }
  function haveSet() { return { plan: planDoc().have, pantry: S.pantry.items }; }
  function isHave(hs, slug) { return !!(hs.pantry[slug] || hs.plan[slug]); }
  function plannedCount() {
    var d = planDoc().days, n = 0;
    for (var i = 0; i < 7; i++) { if (d[i] && S.recipes[d[i]]) n++; }
    return n;
  }
  function shopCount() {
    var hs = haveSet();
    return SD.buildShop(planDoc(), S.recipes).filter(function (it) { return !isHave(hs, it.slug); }).length;
  }
  function previewText(id) {
    var r = id ? S.recipes[id] : null;
    if (!r) return "";
    var names = SD.parseIngredients(r.ingredients).map(function (i) { return i.name.toLowerCase(); });
    if (!names.length) return "No ingredients listed yet.";
    var shown = names.slice(0, 5).join(", ");
    return names.length > 5 ? shown + " +" + (names.length - 5) + " more" : shown;
  }

  /* ---------- plan view ---------- */
  var rowsSig = "", planDirty = false;
  function optionsHTML(sel) {
    var h = '<option value="">Not planned</option><option value="out"' + (sel === "out" ? " selected" : "") + ">Eating out</option>";
    var rs = sortedRecipes();
    if (rs.length) {
      h += '<optgroup label="Recipe bank">';
      rs.forEach(function (x) {
        h += '<option value="' + esc(x.id) + '"' + (sel === x.id ? " selected" : "") + ">" + esc(x.r.name) + "</option>";
      });
      h += "</optgroup>";
    }
    return h;
  }
  function renderPlan() {
    $("#weekLabel").textContent = SD.rangeLabel(weekStart);
    var days = planDoc().days, n = plannedCount(), buy = shopCount();
    var today = new Date(), sum = $("#planSummary");
    var isThisWeek = planKey() === SD.iso(SD.sundayOf(today));
    if (!Object.keys(S.recipes).length) {
      sum.innerHTML = 'Add a few dishes in <a href="#recipes">Recipes</a> first, then plan your week here.';
    } else if (n === 0) {
      sum.textContent = (isThisWeek && today.getDay() === 0 ? "It's Sunday. " : "") + "Pick a dinner for each night. The shopping list builds itself.";
    } else {
      sum.innerHTML = n + (n === 1 ? " dinner" : " dinners") + " planned. " +
        (buy ? '<a href="#shop">' + buy + (buy === 1 ? " item" : " items") + " to buy</a>." : "Nothing to buy yet.");
    }
    var sig = planKey() + "#" + sortedRecipes().map(function (x) { return x.id + ":" + x.r.name; }).join("|");
    var rows = $("#planRows");
    var focused = document.activeElement && document.activeElement.matches && document.activeElement.matches("#planRows select");
    if (sig !== rowsSig && !focused) {
      rowsSig = sig; planDirty = false;
      var h = "";
      for (var i = 0; i < 7; i++) {
        var d = SD.addDays(weekStart, i), isToday = SD.iso(d) === SD.iso(today);
        h += '<li class="day' + (isToday ? " today" : "") + '"><div class="dl"><span class="dow">' + SD.DOW[i] + '</span><span class="dom">' + d.getDate() + "</span>" +
          (isToday ? '<span class="today-tag">Today</span>' : "") + "</div>" +
          '<div class="pick"><select data-day="' + i + '" aria-label="Dinner on ' + SD.DOWF[i] + " " + d.getDate() + " " + SD.MON[d.getMonth()] + '">' +
          optionsHTML(days[i] || "") + '</select><p class="ing" data-ing="' + i + '"></p></div></li>';
      }
      rows.innerHTML = h;
    } else if (sig !== rowsSig) { planDirty = true; }
    rows.querySelectorAll("select").forEach(function (sel) {
      var i = sel.dataset.day;
      if (document.activeElement !== sel) sel.value = days[i] || "";
      var p = rows.querySelector('[data-ing="' + i + '"]');
      if (p) p.textContent = previewText(days[i]);
    });
  }

  /* ---------- recipes view ---------- */
  var editingId = null;
  function renderRecipes() {
    var all = sortedRecipes();
    $("#recCount").textContent = all.length + (all.length === 1 ? " dish in the bank" : " dishes in the bank");
    var q = $("#recSearch").value.trim().toLowerCase();
    var list = all.filter(function (x) {
      return !q || x.r.name.toLowerCase().indexOf(q) >= 0 || x.r.ingredients.toLowerCase().indexOf(q) >= 0;
    });
    var el = $("#recList");
    $("#removeExamples").hidden = !all.some(function (x) { return x.r.example; });
    if (!all.length) { el.innerHTML = '<div class="empty"><strong>No dishes yet</strong>Add a dish with its ingredients. The planner picks from this bank.</div>'; return; }
    if (!list.length) { el.innerHTML = '<div class="empty">No dish matches "' + esc(q) + '".</div>'; return; }
    el.innerHTML = list.map(function (x) {
      var ings = SD.parseIngredients(x.r.ingredients);
      return '<article class="rec"><div><h3>' + esc(x.r.name) + (x.r.example ? '<span class="chip">Example</span>' : "") + "</h3>" +
        '<p class="ings">' + esc(ings.map(function (i) { return i.name.toLowerCase(); }).join(", ") || "No ingredients listed") + "</p>" +
        '<p class="meta">' + ings.length + (ings.length === 1 ? " ingredient" : " ingredients") + "</p></div>" +
        '<div class="ra"><button class="btn small" data-edit="' + esc(x.id) + '">Edit</button><button class="btn small danger" data-del="' + esc(x.id) + '">Delete</button></div></article>';
    }).join("");
  }
  function openForm(id) {
    editingId = id || null;
    var r = id ? S.recipes[id] : null;
    $("#recName").value = r ? r.name : "";
    $("#recIngs").value = r ? r.ingredients : "";
    $("#recForm").hidden = false;
    $("#recName").focus();
    $("#recForm").scrollIntoView({ block: "nearest" });
  }
  function closeForm() { $("#recForm").hidden = true; editingId = null; }

  /* ---------- shopping view ---------- */
  function itemRow(it, have, pinned) {
    return '<label class="item' + (have ? " have" : "") + '"><input type="checkbox" data-key="' + esc(it.slug) + '"' + (have ? " checked" : "") + ' aria-label="Already have ' + esc(it.name) + '">' +
      '<span class="nm">' + esc(it.name) + '</span><span class="qt">' + esc(SD.qtyText(it)) + "</span>" +
      (have ? '<button type="button" class="pin" data-pin="' + esc(it.slug) + '" aria-pressed="' + (pinned ? "true" : "false") + '">Always at home</button>' : "") +
      '<span class="for">' + esc(it.dishes.join(", ")) + "</span></label>";
  }
  function renderShop() {
    $("#shopWeek").textContent = SD.rangeLabel(weekStart);
    var items = SD.buildShop(planDoc(), S.recipes), hs = haveSet(), body = $("#shopBody");
    if (!items.length) {
      body.innerHTML = '<div class="empty"><strong>Nothing to shop for yet</strong>Pick dinners on the <a href="#plan">Plan</a> page and the ingredients appear here.</div>';
      return;
    }
    var buy = [], have = [];
    items.forEach(function (it) { (isHave(hs, it.slug) ? have : buy).push(it); });
    var h = '<div class="group"><h3>To buy <span>' + buy.length + "</span></h3>" +
      (buy.length ? '<div class="items">' + buy.map(function (it) { return itemRow(it, false, false); }).join("") + "</div>" : '<p class="empty tight">You have everything you need.</p>') + "</div>";
    if (have.length) {
      h += '<div class="group"><h3>At home <span>' + have.length + '</span></h3><div class="items">' +
        have.map(function (it) { return itemRow(it, true, !!hs.pantry[it.slug]); }).join("") + "</div></div>";
    }
    h += '<p class="foot">Tick an item you already have. Pin staples like salt and oil as "Always at home" and they stay off every week\'s list.</p>';
    body.innerHTML = h;
  }
  function shopText() {
    var hs = haveSet();
    var lines = SD.buildShop(planDoc(), S.recipes).filter(function (it) { return !isHave(hs, it.slug); }).map(function (it) {
      var q = SD.qtyText(it);
      return "- " + it.name + (q ? " (" + q + ")" : "");
    });
    return "Shopping, " + SD.rangeLabel(weekStart) + "\n" + lines.join("\n");
  }

  /* ---------- routing + render ---------- */
  function currentView() { var h = location.hash.slice(1); return ["plan", "recipes", "shop"].indexOf(h) >= 0 ? h : "plan"; }
  function renderNav() {
    var v = currentView();
    ["plan", "recipes", "shop"].forEach(function (n) { $("#v-" + n).hidden = n !== v; });
    document.querySelectorAll("nav a").forEach(function (a) {
      if (a.dataset.nav === v) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }
  function renderAll() { renderNav(); renderPlan(); renderRecipes(); renderShop(); }

  /* ---------- events ---------- */
  window.addEventListener("hashchange", function () { renderNav(); window.scrollTo(0, 0); });
  window.addEventListener("storage", function (e) {
    if (e.key === STORE_KEY) { loadState(); renderAll(); }
  });
  $("#prev").addEventListener("click", function () { weekStart = SD.addDays(weekStart, -7); renderAll(); });
  $("#next").addEventListener("click", function () { weekStart = SD.addDays(weekStart, 7); renderAll(); });
  $("#thisWeek").addEventListener("click", function () { weekStart = SD.sundayOf(new Date()); renderAll(); });

  $("#planRows").addEventListener("change", function (e) {
    var sel = e.target.closest("select[data-day]");
    if (!sel) return;
    var day = sel.dataset.day, val = sel.value;
    if (val && val !== "out" && !S.recipes[val]) return;
    savePlan(function (p) { if (val) p.days[day] = val; else delete p.days[day]; });
  });
  $("#planRows").addEventListener("focusout", function () {
    setTimeout(function () { if (planDirty) renderPlan(); }, 0);
  });
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  $("#fill").addEventListener("click", function () {
    var rs = sortedRecipes();
    if (!rs.length) { toast("Add some dishes first."); return; }
    var days = planDoc().days, empty = [], used = {};
    for (var i = 0; i < 7; i++) { if (!days[i]) empty.push(i); else used[days[i]] = 1; }
    if (!empty.length) { toast("Every night already has a plan."); return; }
    var pool = shuffle(rs.map(function (x) { return x.id; }).filter(function (id) { return !used[id]; }));
    var all = shuffle(rs.map(function (x) { return x.id; }));
    savePlan(function (p) {
      empty.forEach(function (d, k) { p.days[d] = pool.length ? pool.shift() : all[k % all.length]; });
    });
  });
  $("#clear").addEventListener("click", function (e) {
    twoStep(e.currentTarget, "Tap again to clear", function () {
      savePlan(function (p) { p.days = SD.dict(); p.have = SD.dict(); });
    });
  });

  $("#addRec").addEventListener("click", function () { openForm(null); });
  $("#cancelRec").addEventListener("click", closeForm);
  $("#recSearch").addEventListener("input", renderRecipes);
  $("#recForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var rec = SD.sanitizeRecipe({ name: $("#recName").value, ingredients: $("#recIngs").value, updated: Date.now() });
    if (!rec) { toast("Give the dish a name."); $("#recName").focus(); return; }
    var id = editingId && S.recipes[editingId] ? editingId : newId();
    if (Object.keys(S.recipes).length >= SD.LIMITS.recipes && !S.recipes[id]) { toast("The recipe bank is full."); return; }
    var wasEdit = !!editingId;
    S.recipes = copyDict(S.recipes);
    S.recipes[id] = rec;
    commit();
    closeForm();
    toast(wasEdit ? "Dish updated." : "Dish added.");
  });
  $("#recList").addEventListener("click", function (e) {
    var ed = e.target.closest("[data-edit]");
    if (ed) { openForm(ed.dataset.edit); return; }
    var dl = e.target.closest("[data-del]");
    if (dl) {
      twoStep(dl, "Confirm delete", function () {
        S.recipes = copyDict(S.recipes);
        delete S.recipes[dl.dataset.del];
        commit();
        toast("Dish deleted.");
      });
    }
  });
  $("#removeExamples").addEventListener("click", function (e) {
    twoStep(e.currentTarget, "Tap again to remove", function () {
      var next = SD.dict();
      Object.keys(S.recipes).forEach(function (id) { if (!S.recipes[id].example) next[id] = S.recipes[id]; });
      S.recipes = next;
      commit();
      toast("Example dishes removed.");
    });
  });

  $("#shopBody").addEventListener("change", function (e) {
    var cb = e.target.closest("input[data-key]");
    if (!cb) return;
    var slug = cb.dataset.key, checked = cb.checked;
    if (S.pantry.items[slug] && !checked) {
      var items = copyDict(S.pantry.items); delete items[slug];
      S.pantry = { items: items }; commit(); return;
    }
    savePlan(function (p) { if (checked) p.have[slug] = true; else delete p.have[slug]; });
  });
  $("#shopBody").addEventListener("click", function (e) {
    var pin = e.target.closest("[data-pin]");
    if (!pin) return;
    e.preventDefault();
    var slug = pin.dataset.pin, items = copyDict(S.pantry.items);
    if (items[slug]) delete items[slug]; else items[slug] = true;
    S.pantry = SD.sanitizePantry({ items: items });
    commit();
  });
  $("#copyList").addEventListener("click", function () {
    var text = shopText(), box = $("#copyBox");
    function fallback() { box.hidden = false; box.value = text; box.focus(); box.select(); toast("Select and copy the list."); }
    try {
      navigator.clipboard.writeText(text).then(function () { box.hidden = true; toast("List copied."); }, fallback);
    } catch (err) { fallback(); }
  });

  /* ---------- backup and restore ---------- */
  $("#backupBtn").addEventListener("click", function () {
    var blob = new Blob([SD.toBackup(S)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = "bhojan-backup-" + SD.iso(new Date()) + ".json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    toast("Backup saved to your downloads.");
  });
  $("#restoreBtn").addEventListener("click", function () { $("#restoreFile").click(); });
  $("#restoreFile").addEventListener("change", function (e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > SD.LIMITS.backupBytes) { toast("That file is too large to be a backup."); return; }
    f.text().then(function (t) {
      var d = SD.parseBackup(t);
      if (!d) { toast("That isn't a Bhojan backup."); return; }
      var rec = copyDict(S.recipes), plans = copyDict(S.plans), items = copyDict(S.pantry.items);
      Object.keys(d.recipes).forEach(function (k) { rec[k] = d.recipes[k]; });
      Object.keys(d.plans).forEach(function (k) { plans[k] = d.plans[k]; });
      Object.keys(d.pantry.items).forEach(function (k) { items[k] = true; });
      S = SD.sanitizeAll({ recipes: rec, plans: plans, pantry: { items: items } });
      commit();
      toast("Restored " + Object.keys(d.recipes).length + " dishes and " + Object.keys(d.plans).length + " weeks.");
    }, function () { toast("Couldn't read that file."); });
  });

  /* ---------- start ---------- */
  loadState();
  renderAll();
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("./sw.js").catch(function () { /* app still works online */ });
    });
  }
})();
