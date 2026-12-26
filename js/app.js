(() => {
  "use strict";

  const C = window.CAFE_CONFIG || {};
  const $ = id => document.getElementById(id);

  const MENU_TIMEOUT_MS = 12000;
  const ORDER_TIMEOUT_MS = 15000;
  const CTX_KEY = "ca_ctx";
  const CTX_TTL_MS = 3 * 60 * 60 * 1000; // 3 ghante
  const TABLE_MIN = 1;
  const TABLE_MAX = 50;
  const USER_KEY = "chaiUser";
  const CART_KEY = "ca_cart";

  const ALLOWED_FORM_HOSTS = ["docs.google.com"];
  const ALLOWED_MAP_HOSTS = ["www.google.com", "maps.google.com", "google.com"];

  const calm = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;

  /* ===== URL aur data safety helpers (XSS protection) ===== */
  function safeExternalUrl(raw) {
    if (typeof raw !== "string") return "";
    const trimmed = raw.trim();
    if (!trimmed) return "";
    try {
      const parsed = new URL(trimmed, window.location.href);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.href;
      }
    } catch (_) {
      return "";
    }
    return "";
  }

  function safeImageUrl(raw) {
    if (typeof raw !== "string") return "";
    const trimmed = raw.trim();
    if (!trimmed) return "";
    // Relative safe paths (block protocol-relative // and dangerous schemes)
    if (!trimmed.startsWith("//") && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
      return trimmed;
    }
    return safeExternalUrl(trimmed);
  }

  function safeEmbedUrl(raw, allowedHosts) {
    if (typeof raw !== "string") return "";
    const trimmed = raw.trim();
    if (!trimmed) return "";
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:") return "";
      const host = parsed.hostname.toLowerCase();
      if (!allowedHosts.includes(host)) return "";
      return parsed.href;
    } catch (_) {
      return "";
    }
  }

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  /* ===== Silent context system (QR link -> sessionStorage, 3 ghante TTL) ===== */
  /* Kabhi bhi UI, receipt, title ya console mein print nahi hota. */
  function parseTable(raw) {
    if (raw === null || raw === undefined) return "";
    const trimmed = String(raw).trim();
    if (!trimmed || trimmed.startsWith("-")) return "";
    const digits = trimmed.replace(/\D/g, "");
    if (!digits) return "";
    const num = Number.parseInt(digits, 10);
    if (!Number.isInteger(num) || num < TABLE_MIN || num > TABLE_MAX) return "";
    return String(num);
  }

  function clearStoredTable() {
    try {
      window.sessionStorage.removeItem(CTX_KEY);
    } catch (_) {}
  }

  function saveStoredTable(value) {
    try {
      window.sessionStorage.setItem(CTX_KEY, JSON.stringify({ v: value, t: Date.now() }));
    } catch (_) {}
  }

  function readStoredTable() {
    try {
      const raw = window.sessionStorage.getItem(CTX_KEY);
      if (!raw) return "";
      const saved = JSON.parse(raw);
      if (!saved || typeof saved.t !== "number") {
        clearStoredTable();
        return "";
      }
      const age = Date.now() - saved.t;
      if (age < 0 || age > CTX_TTL_MS) {
        clearStoredTable();
        return "";
      }
      const parsed = parseTable(saved.v);
      if (!parsed) {
        clearStoredTable();
        return "";
      }
      return parsed;
    } catch (_) {
      clearStoredTable();
      return "";
    }
  }

  function initTableFromUrl() {
    const params = new URLSearchParams(window.location.search);
    if (params.has("table")) {
      const parsed = parseTable(params.get("table"));
      if (parsed) {
        saveStoredTable(parsed);
      } else {
        // Naya invalid ?table= aaye to purana overwrite/clear karo
        clearStoredTable();
      }
      // Address bar se ?table= hata do taaki customer ko kahin na dikhe
      try {
        params.delete("table");
        const nextQuery = params.toString();
        const nextUrl = window.location.pathname + (nextQuery ? "?" + nextQuery : "") + window.location.hash;
        window.history.replaceState(null, "", nextUrl);
      } catch (_) {}
      return parsed;
    }
    return readStoredTable();
  }

  function getActiveTable() {
    return readStoredTable();
  }

  // Run immediately on load (never logged, never rendered)
  initTableFromUrl();

  /* ===== Random Order Request ID (double-tap / duplicate protection) ===== */
  function generateRid() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === "function") {
        return window.crypto.randomUUID();
      }
      if (window.crypto && typeof window.crypto.getRandomValues === "function") {
        const bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
      }
    } catch (_) {}
    return "r-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
  }

  /* ===== Client details render (safe textContent) ===== */
  const cafeName = typeof C.name === "string" && C.name.trim() ? C.name.trim() : "ChaiApp";
  document.title = cafeName + " Cafe";
  const nameEl = document.querySelector("[data-name]");
  if (nameEl) nameEl.textContent = cafeName;
  if ($("brand")) $("brand").textContent = cafeName;
  if ($("footerName")) $("footerName").textContent = cafeName + " Cafe";
  if ($("tag")) $("tag").textContent = C.tagline || "";
  if ($("about")) $("about").textContent = C.about || "";
  if ($("offerText")) $("offerText").textContent = C.offerText || "";
  if ($("address")) $("address").textContent = C.address || "";
  if ($("time")) $("time").textContent = C.timings || "";

  const heroPhoto = safeImageUrl(C.heroPhoto);
  if (heroPhoto && $("hero")) {
    const safeCssUrl = heroPhoto.replace(/"/g, "%22").replace(/\)/g, "%29").replace(/\(/g, "%28");
    $("hero").style.backgroundImage = `linear-gradient(#0007,#0007),url("${safeCssUrl}")`;
    $("hero").classList.add("has-photo");
  }

  const phoneText = typeof C.phone === "string" ? C.phone : "";
  if ($("phone")) {
    $("phone").textContent = phoneText;
    const dial = phoneText.replace(/[^\d+]/g, "");
    if (dial.length >= 7) {
      $("phone").href = "tel:" + dial;
    } else {
      $("phone").removeAttribute("href");
    }
  }

  const instaUrl = safeExternalUrl(C.instagram);
  if ($("insta")) {
    if (instaUrl) {
      $("insta").href = instaUrl;
    } else {
      $("insta").removeAttribute("href");
    }
  }

  const waDigits = String(C.whatsapp || "").replace(/\D/g, "");
  if ($("wa")) {
    if (waDigits.length >= 10) {
      $("wa").href = "https://wa.me/" + waDigits;
    } else {
      $("wa").hidden = true;
    }
  }

  /* ===== Safe iframe embeds (Google Forms & Google Maps only) ===== */
  function mountEmbed(slotId, url, allowedHosts, title, lazy) {
    const slot = $(slotId);
    if (!slot) return;
    const safe = safeEmbedUrl(url, allowedHosts);
    if (!safe) return;
    const iframe = document.createElement("iframe");
    iframe.src = safe;
    iframe.title = title;
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    if (lazy) iframe.loading = "lazy";
    slot.textContent = "";
    slot.classList.add("has-embed");
    slot.appendChild(iframe);
  }

  mountEmbed("form", C.formLink, ALLOWED_FORM_HOSTS, "Birthday offer form", true);
  mountEmbed("map", C.mapLink, ALLOWED_MAP_HOSTS, "Cafe location map", true);

  /* ===== State ===== */
  let menuCategories = []; // [ { category, items: [ { n, d, p, i, img } ] } ]
  let priceMap = {};
  const cart = {};
  let currentRid = generateRid();
  let isSubmitting = false;
  let lastTriggerEl = null;
  let user = null;
  let lastOrder = null;
  let activeView = null;
  let sheetHistoryDepth = 0;
  let ignoreNextPop = false;
  let orderMode = null; // "takeaway" when user explicitly selects Takeaway in Order Gate

  // Restore saved cart from localStorage (3h TTL, ONLY items {name, qty} + timestamp — no name/phone/table)
  function clearSavedCart() {
    try {
      window.localStorage.removeItem(CART_KEY);
    } catch (_) {}
  }

  function saveCart() {
    try {
      const items = Object.keys(cart)
        .filter(name => Number.isInteger(cart[name]) && cart[name] > 0)
        .map(name => ({ name, qty: cart[name] }));
      if (items.length) {
        window.localStorage.setItem(CART_KEY, JSON.stringify({ items, t: Date.now() }));
      } else {
        clearSavedCart();
      }
    } catch (_) {}
  }

  function loadSavedCart() {
    try {
      const raw = window.localStorage.getItem(CART_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved.t !== "number") {
        clearSavedCart();
        return;
      }
      const age = Date.now() - saved.t;
      if (age < 0 || age > CTX_TTL_MS) {
        clearSavedCart();
        return;
      }
      if (Array.isArray(saved.items)) {
        saved.items.forEach(entry => {
          if (!entry || typeof entry !== "object") return;
          const name = typeof entry.name === "string" ? entry.name.trim() : "";
          const qty = Number(entry.qty);
          if (name && Number.isInteger(qty) && qty > 0 && qty <= 99) {
            cart[name] = qty;
          }
        });
      } else {
        clearSavedCart();
      }
    } catch (_) {
      clearSavedCart();
    }
  }

  loadSavedCart();

  try {
    const parsedUser = JSON.parse(window.localStorage.getItem(USER_KEY) || "null");
    if (parsedUser && typeof parsedUser.name === "string" && typeof parsedUser.phone === "string") {
      user = { name: parsedUser.name, phone: parsedUser.phone };
    }
  } catch (_) {}

  /* ===== Reveal observer ===== */
  let io = null;
  if ("IntersectionObserver" in window) {
    document.documentElement.classList.add("js");
    io = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add("show");
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.15 });
  }

  function observeReveals(root = document) {
    if (!io) return;
    root.querySelectorAll(".rv:not(.show)").forEach(el => io.observe(el));
  }

  observeReveals(document);

  /* ===== Menu normalization (API & Fallback) ===== */
  function normalizeItem(raw) {
    if (!raw) return null;
    // Support API object { c, n, d, p, i, img }
    if (typeof raw === "object" && !Array.isArray(raw)) {
      const n = String(raw.n || "").trim();
      const p = Number(raw.p);
      if (!n || !Number.isFinite(p) || p < 0) return null;
      return {
        c: String(raw.c || "Menu").trim() || "Menu",
        n,
        d: String(raw.d || "").trim(),
        p,
        i: String(raw.i || "☕").trim() || "☕",
        img: safeImageUrl(raw.img)
      };
    }
    // Support tuple fallback [naam, price, emoji, img, desc]
    if (Array.isArray(raw)) {
      const n = String(raw[0] || "").trim();
      const p = Number(raw[1]);
      if (!n || !Number.isFinite(p) || p < 0) return null;
      return {
        c: "Menu",
        n,
        d: String(raw[4] || "").trim(),
        p,
        i: String(raw[2] || "☕").trim() || "☕",
        img: safeImageUrl(raw[3])
      };
    }
    return null;
  }

  function normalizeApiMenu(list) {
    if (!Array.isArray(list)) return [];
    const grouped = new Map();
    list.forEach(raw => {
      const item = normalizeItem(raw);
      if (!item) return;
      if (!grouped.has(item.c)) grouped.set(item.c, []);
      grouped.get(item.c).push(item);
    });
    return Array.from(grouped.entries()).map(([category, items]) => ({ category, items }));
  }

  function normalizeFallbackMenu(menuObj) {
    if (Array.isArray(menuObj)) return normalizeApiMenu(menuObj);
    if (!menuObj || typeof menuObj !== "object") return [];
    return Object.entries(menuObj)
      .map(([cat, arr]) => {
        const items = (Array.isArray(arr) ? arr : [])
          .map(raw => {
            const item = normalizeItem(raw);
            if (!item) return null;
            return { ...item, c: cat };
          })
          .filter(Boolean);
        return { category: cat, items };
      })
      .filter(group => group.items.length > 0);
  }

  /* ===== Menu rendering (100% XSS-safe DOM nodes) ===== */
  function showMenuNotice(message, showRetry) {
    const notice = $("menuNotice");
    if (!notice) return;
    if (!message) {
      notice.hidden = true;
      notice.textContent = "";
      return;
    }
    notice.textContent = "";
    notice.appendChild(createEl("span", "", message));
    if (showRetry) {
      const btn = createEl("button", "btn-retry", "Retry");
      btn.type = "button";
      btn.addEventListener("click", loadMenu);
      notice.appendChild(btn);
    }
    notice.hidden = false;
  }

  function renderSkeleton() {
    const listEl = $("list");
    if (!listEl) return;
    listEl.setAttribute("aria-busy", "true");
    listEl.textContent = "";

    const chips = createEl("div", "skel-chips");
    for (let i = 0; i < 4; i++) {
      chips.appendChild(createEl("div", "skel skel-chip"));
    }
    listEl.appendChild(chips);

    const title = createEl("div", "skel skel-title");
    listEl.appendChild(title);

    const row = createEl("div", "row");
    for (let i = 0; i < 3; i++) {
      const card = createEl("div", "skel skel-card");
      card.setAttribute("aria-hidden", "true");
      row.appendChild(card);
    }
    listEl.appendChild(row);
  }

  function buildControl(itemName) {
    const qty = cart[itemName] || 0;
    if (qty > 0) {
      const stepper = createEl("div", "st");
      const minus = createEl("button", "", "−");
      minus.type = "button";
      minus.dataset.n = itemName;
      minus.dataset.d = "-1";
      minus.setAttribute("aria-label", "Decrease quantity of " + itemName);

      const count = createEl("b", "", qty);
      count.setAttribute("aria-live", "polite");

      const plus = createEl("button", "", "+");
      plus.type = "button";
      plus.dataset.n = itemName;
      plus.dataset.d = "1";
      plus.setAttribute("aria-label", "Increase quantity of " + itemName);

      stepper.append(minus, count, plus);
      return stepper;
    }
    const addBtn = createEl("button", "btn", "Add");
    addBtn.type = "button";
    addBtn.dataset.n = itemName;
    addBtn.dataset.d = "1";
    addBtn.setAttribute("aria-label", "Add " + itemName);
    return addBtn;
  }

  function renderMenu(categories) {
    menuCategories = categories;
    priceMap = {};
    categories.forEach(group => {
      group.items.forEach(item => {
        priceMap[item.n] = item.p;
      });
    });

    // Drop any cart items no longer present in updated menu (only re-save if changed so TTL stays accurate)
    let cartChanged = false;
    Object.keys(cart).forEach(name => {
      if (!(name in priceMap)) {
        delete cart[name];
        cartChanged = true;
      }
    });
    if (cartChanged) saveCart();

    const listEl = $("list");
    if (!listEl) return;
    listEl.textContent = "";
    listEl.setAttribute("aria-busy", "false");

    if (!categories.length) {
      listEl.appendChild(createEl("p", "", "Menu is currently unavailable. Please check back shortly."));
      cartBar();
      return;
    }

    const chips = createEl("div", "chips");
    chips.setAttribute("role", "navigation");
    chips.setAttribute("aria-label", "Menu categories");
    categories.forEach((group, i) => {
      const a = createEl("a", i === 0 ? "on" : "", group.category);
      a.href = "#cat-" + i;
      chips.appendChild(a);
    });
    listEl.appendChild(chips);

    categories.forEach((group, i) => {
      const heading = createEl("h3", "cat", group.category);
      heading.id = "cat-" + i;
      listEl.appendChild(heading);

      const row = createEl("div", "row");
      group.items.forEach(item => {
        const card = createEl("article", "item rv");

        const photo = createEl("div", "photo");
        if (item.img) {
          const img = document.createElement("img");
          img.src = item.img;
          img.alt = item.n;
          img.loading = "lazy";
          img.decoding = "async";
          img.addEventListener("error", () => {
            photo.textContent = item.i || "☕";
          }, { once: true });
          photo.appendChild(img);
        } else {
          photo.textContent = item.i || "☕";
          photo.setAttribute("aria-hidden", "true");
        }

        const info = createEl("div", "info");
        info.appendChild(createEl("h3", "", item.n));
        if (item.d) {
          info.appendChild(createEl("p", "desc", item.d));
        }
        info.appendChild(createEl("b", "", "₹" + item.p));

        const ctl = createEl("div", "ctl");
        ctl.dataset.c = item.n;
        ctl.appendChild(buildControl(item.n));

        card.append(photo, info, ctl);
        row.appendChild(card);
      });
      listEl.appendChild(row);
    });

    observeReveals(listEl);
    cartBar();
    onScroll();
  }

  async function fetchWithTimeout(url, options, timeoutMs) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      window.clearTimeout(timer);
    }
  }

  async function loadMenu() {
    const apiUrl = typeof C.apiUrl === "string" ? C.apiUrl.trim() : "";
    if (!apiUrl) {
      showMenuNotice("", false);
      renderMenu(normalizeFallbackMenu(C.menu));
      return;
    }

    renderSkeleton();
    showMenuNotice("", false);

    try {
      const sep = apiUrl.includes("?") ? "&" : "?";
      const res = await fetchWithTimeout(
        apiUrl + sep + "action=menu",
        { method: "GET" },
        MENU_TIMEOUT_MS
      );
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      const categories = normalizeApiMenu(data && data.menu);
      if (!categories.length) throw new Error("Empty menu");
      renderMenu(categories);
    } catch (_) {
      const fallback = normalizeFallbackMenu(C.menu);
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      showMenuNotice(
        offline
          ? "You appear to be offline — showing the default menu."
          : "Could not load the live menu — showing the default menu.",
        true
      );
      renderMenu(fallback);
    }
  }

  /* ===== Cart & Order Helpers ===== */
  function calcTotals() {
    let count = 0;
    let total = 0;
    for (const name of Object.keys(cart)) {
      const qty = cart[name];
      const p = priceMap[name] || 0;
      count += qty;
      total += qty * p;
    }
    return { count, total };
  }

  function cartBar() {
    const { count, total } = calcTotals();
    if ($("cbar")) $("cbar").hidden = count === 0;
    if ($("cn")) $("cn").textContent = count + (count === 1 ? " item" : " items");
    if ($("ct")) $("ct").textContent = "₹" + total;
  }

  function localLines() {
    return Object.keys(cart).map(n => ({
      n,
      q: cart[n],
      a: cart[n] * (priceMap[n] || 0)
    }));
  }

  function renderRows(container, lines) {
    if (!container) return;
    container.textContent = "";
    lines.forEach(line => {
      const row = createEl("div", "rw");
      row.appendChild(createEl("span", "", line.n + " × " + line.q));
      row.appendChild(createEl("span", "", "₹" + line.a));
      container.appendChild(row);
    });
  }

  function setError(id, msg) {
    const el = $(id);
    if (el) el.textContent = msg || "";
  }

  function updateUserButton() {
    if ($("lg")) $("lg").textContent = user ? "👤 " + user.name : "Login";
    if ($("topOut")) $("topOut").hidden = !user;
    if ($("chkAcct")) $("chkAcct").hidden = !user;
    if ($("chkUser")) $("chkUser").textContent = user ? "👤 " + user.name + " · " + user.phone : "";
  }

  function logoutUser(stayInCheckout) {
    user = null;
    try {
      window.localStorage.removeItem(USER_KEY);
    } catch (_) {}
    if ($("onm")) $("onm").value = "";
    if ($("oph")) $("oph").value = "";
    if ($("nm")) $("nm").value = "";
    if ($("ph")) $("ph").value = "";
    updateUserButton();
    if (stayInCheckout) {
      openProfile();
      setError("lerr", "Logged out. You can log in again anytime.");
    } else {
      closeSheet();
    }
  }

  function persistUser(name, phone) {
    user = { name, phone };
    try {
      window.localStorage.setItem(USER_KEY, JSON.stringify(user));
    } catch (_) {}
    updateUserButton();
  }

  function clearAllControls() {
    document.querySelectorAll(".ctl").forEach(ctl => {
      ctl.textContent = "";
      ctl.appendChild(buildControl(ctl.dataset.c));
    });
  }

  /* ===== Modal / Sheet management & accessibility ===== */
  const VIEW_TITLE_IDS = {
    gatev: "gateTitle",
    fv: "sheetTitle",
    lv: "profileTitle",
    rcv: "receiptTitle",
    pgv: "pgBrand"
  };

  function pushSheetHistory(viewId, targetDepth) {
    try {
      if (window.history && typeof window.history.pushState === "function") {
        window.history.pushState({ caSheet: targetDepth, view: viewId }, "", window.location.href);
        sheetHistoryDepth = targetDepth;
      }
    } catch (_) {}
  }

  function showView(viewId, triggerEl, opts = {}) {
    const fromPop = Boolean(opts.fromPop);
    const sheet = $("sheet");
    const wasHidden = !sheet || sheet.hidden;

    if (triggerEl) lastTriggerEl = triggerEl;

    if (!fromPop) {
      if (wasHidden) {
        pushSheetHistory(viewId, 1);
      } else if (viewId === "pgv" && activeView === "rcv") {
        pushSheetHistory(viewId, 2);
      } else if (viewId === "rcv" && activeView === "pgv" && sheetHistoryDepth === 2) {
        sheetHistoryDepth = 1;
        ignoreNextPop = true;
        try {
          if (window.history && typeof window.history.back === "function") {
            window.history.back();
          } else {
            ignoreNextPop = false;
          }
        } catch (_) {
          ignoreNextPop = false;
        }
      }
    }

    ["gatev", "fv", "lv", "rcv", "pgv"].forEach(id => {
      if ($(id)) $(id).hidden = id !== viewId;
    });
    activeView = viewId;
    if (sheet) {
      sheet.setAttribute("aria-labelledby", VIEW_TITLE_IDS[viewId] || "sheetTitle");
      sheet.hidden = false;
      sheet.scrollTop = 0;
    }
    const titleEl = $(VIEW_TITLE_IDS[viewId]);
    if (titleEl) {
      titleEl.setAttribute("tabindex", "-1");
      titleEl.focus();
    }
  }

  function closeSheet(opts = {}) {
    const fromPop = Boolean(opts.fromPop);
    if ($("sheet")) $("sheet").hidden = true;
    activeView = null;
    if (lastTriggerEl && typeof lastTriggerEl.focus === "function") {
      lastTriggerEl.focus();
      lastTriggerEl = null;
    }
    if (fromPop) {
      sheetHistoryDepth = 0;
    } else if (sheetHistoryDepth > 0) {
      const depth = sheetHistoryDepth;
      sheetHistoryDepth = 0;
      ignoreNextPop = true;
      try {
        if (window.history && typeof window.history.go === "function") {
          window.history.go(-depth);
        } else {
          ignoreNextPop = false;
        }
      } catch (_) {
        ignoreNextPop = false;
      }
    }
  }

  window.addEventListener("popstate", () => {
    if (ignoreNextPop) {
      ignoreNextPop = false;
      return;
    }
    if ($("sheet") && !$("sheet").hidden) {
      if (activeView === "pgv" && lastOrder) {
        sheetHistoryDepth = 1;
        showView("rcv", null, { fromPop: true });
        return;
      }
      closeSheet({ fromPop: true });
    }
  });

  function openCheckoutForm(triggerEl) {
    const lines = localLines();
    if (!lines.length) return;
    renderRows($("sum"), lines);
    if ($("ftotal")) $("ftotal").textContent = "₹" + calcTotals().total;
    if (user) {
      if ($("onm") && !$("onm").value.trim()) $("onm").value = user.name;
      if ($("oph") && !$("oph").value.trim()) $("oph").value = user.phone;
    }
    setError("err", "");
    if ($("tip")) $("tip").hidden = true;
    showView("fv", triggerEl);
  }

  function openCheckout(triggerEl) {
    if (!localLines().length) return;
    // Order Gate: if no table QR is active and user hasn't picked Takeaway, ask first
    if (!getActiveTable() && orderMode !== "takeaway") {
      if ($("tip")) $("tip").hidden = true;
      showView("gatev", triggerEl);
      return;
    }
    openCheckoutForm(triggerEl);
  }

  function renderProfileView(editing) {
    const loggedIn = Boolean(user);
    if (loggedIn && !editing) {
      if ($("profileTitle")) $("profileTitle").textContent = "My Account";
      if ($("authSub")) $("authSub").hidden = true;
      if ($("acctCard")) $("acctCard").hidden = false;
      if ($("profileForm")) $("profileForm").hidden = true;
      if ($("acctAvatar")) $("acctAvatar").textContent = (user.name.trim()[0] || "U").toUpperCase();
      if ($("acctName")) $("acctName").textContent = user.name;
      if ($("acctPhone")) $("acctPhone").textContent = "+91 " + user.phone;
    } else {
      if ($("profileTitle")) $("profileTitle").textContent = loggedIn ? "Edit Details" : "Login";
      if ($("authSub")) {
        $("authSub").hidden = loggedIn;
        $("authSub").textContent = "Enter your name and phone number for faster ordering.";
      }
      if ($("acctCard")) $("acctCard").hidden = true;
      if ($("profileForm")) $("profileForm").hidden = false;
      if ($("save")) $("save").textContent = loggedIn ? "Save Changes" : "Login";
      if ($("cancelEdit")) $("cancelEdit").hidden = !loggedIn;
      if ($("close")) $("close").hidden = loggedIn;
      if ($("nm")) $("nm").value = user ? user.name : "";
      if ($("ph")) $("ph").value = user ? user.phone : "";
    }
  }

  function openProfile(triggerEl) {
    setError("lerr", "");
    renderProfileView(false);
    if ($("tip")) $("tip").hidden = true;
    showView("lv", triggerEl);
  }

  /* ===== Events ===== */
  if ($("list")) {
    $("list").addEventListener("click", e => {
      const btn = e.target.closest("button[data-n]");
      if (!btn) return;
      const name = btn.dataset.n;
      const delta = Number(btn.dataset.d);
      if (!Number.isFinite(delta)) return;
      cart[name] = (cart[name] || 0) + delta;
      if (cart[name] <= 0) delete cart[name];
      saveCart();
      // Cart badla to naya order request ID banao
      currentRid = generateRid();
      const ctl = btn.closest(".ctl");
      if (ctl) {
        ctl.textContent = "";
        ctl.appendChild(buildControl(name));
        const nextFocus = ctl.querySelector(delta > 0 ? 'button[data-d="1"]' : 'button[data-d="-1"], button.btn');
        if (nextFocus) nextFocus.focus();
      }
      cartBar();
    });
  }

  if ($("lg")) $("lg").addEventListener("click", e => openProfile(e.currentTarget));
  if ($("topOut")) $("topOut").addEventListener("click", () => logoutUser(false));
  if ($("chkOut")) $("chkOut").addEventListener("click", () => logoutUser(true));
  if ($("go")) $("go").addEventListener("click", e => openCheckout(e.currentTarget));
  if ($("tipyes")) $("tipyes").addEventListener("click", e => openProfile(e.currentTarget));
  if ($("tipno")) $("tipno").addEventListener("click", () => { if ($("tip")) $("tip").hidden = true; });
  if ($("close")) $("close").addEventListener("click", closeSheet);
  if ($("acctClose")) $("acctClose").addEventListener("click", closeSheet);
  if ($("back")) $("back").addEventListener("click", closeSheet);
  if ($("gateBack")) $("gateBack").addEventListener("click", closeSheet);
  if ($("chooseTakeaway")) $("chooseTakeaway").addEventListener("click", () => {
    orderMode = "takeaway";
    openCheckoutForm();
  });
  if ($("editProfile")) $("editProfile").addEventListener("click", () => {
    setError("lerr", "");
    renderProfileView(true);
    if ($("nm")) $("nm").focus();
  });
  if ($("cancelEdit")) $("cancelEdit").addEventListener("click", () => {
    setError("lerr", "");
    renderProfileView(false);
  });

  if ($("out")) {
    $("out").addEventListener("click", () => logoutUser(false));
  }

  if ($("profileForm")) {
    $("profileForm").addEventListener("submit", e => {
      e.preventDefault();
      const name = ($("nm").value || "").trim();
      const phone = ($("ph").value || "").replace(/\D/g, "");
      if (name.length < 2) return setError("lerr", "Please enter your name (at least 2 characters).");
      if (phone.length !== 10) return setError("lerr", "Please enter a valid 10-digit phone number.");
      setError("lerr", "");
      persistUser(name, phone);
      if ($("onm")) $("onm").value = name;
      if ($("oph")) $("oph").value = phone;
      // Agar customer ne pehle se items select kiye hain, seedha checkout khol do
      if (calcTotals().count > 0) {
        openCheckout();
      } else {
        closeSheet();
      }
    });
  }

  if ($("again")) {
    $("again").addEventListener("click", () => {
      for (const k of Object.keys(cart)) delete cart[k];
      clearSavedCart();
      lastOrder = null;
      orderMode = null;
      currentRid = generateRid();
      clearAllControls();
      cartBar();
      closeSheet();
    });
  }

  if ($("paySampleBtn")) {
    $("paySampleBtn").addEventListener("click", () => {
      if (!lastOrder) return;
      if ($("pgBrand")) $("pgBrand").textContent = cafeName + " Pay";
      if ($("pgOid")) $("pgOid").textContent = lastOrder.id;
      if ($("pgAmt")) $("pgAmt").textContent = "₹" + lastOrder.total;
      if ($("pgConfirm")) $("pgConfirm").textContent = "Pay ₹" + lastOrder.total;
      showView("pgv");
    });
  }

  if ($("pgCancel")) {
    $("pgCancel").addEventListener("click", () => showView("rcv"));
  }

  if ($("pgForm")) {
    $("pgForm").addEventListener("submit", async e => {
      e.preventDefault();
      if (!lastOrder) return;
      const methodInput = $("pgForm").querySelector('input[name="pgMethod"]:checked');
      const paymentMethod = methodInput ? methodInput.value : "PhonePe / UPI";
      const paymentRef = "pay_DEMO" + Math.floor(100000 + Math.random() * 900000);

      lastOrder.paymentStatus = "Paid";
      lastOrder.paymentMethod = paymentMethod;
      lastOrder.paymentRef = paymentRef;

      if ($("rpay")) {
        $("rpay").textContent = "Payment: Online Pay · Paid";
        $("rpay").classList.add("rpay-paid");
      }
      if ($("payRef")) {
        $("payRef").textContent = "Ref: " + paymentRef + " · " + paymentMethod;
        $("payRef").hidden = false;
      }
      if ($("paySampleBtn")) $("paySampleBtn").hidden = true;
      if ($("paynote")) {
        $("paynote").hidden = false;
        $("paynote").textContent = "Payment successful. Thank you for your order!";
      }

      // Live API configured: send payment status update to Google Sheet (non-blocking)
      const apiUrl = typeof C.apiUrl === "string" ? C.apiUrl.trim() : "";
      if (apiUrl && (typeof navigator === "undefined" || navigator.onLine !== false)) {
        try {
          await fetchWithTimeout(
            apiUrl,
            {
              method: "POST",
              headers: { "Content-Type": "text/plain" },
              body: JSON.stringify({
                action: "payment",
                id: lastOrder.id,
                table: getActiveTable(),
                payment: "Online Pay",
                paymentMethod,
                paymentStatus: "Paid",
                paymentRef
              })
            },
            ORDER_TIMEOUT_MS
          );
        } catch (_) {}
      }

      showView("rcv");
    });
  }

  function friendlyOrderError(err) {
    if (err && err.name === "AbortError") {
      return "Your order is taking longer than expected (15s timeout). Please check your connection and try again.";
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return "You appear to be offline. Please check your internet connection and try again.";
    }
    if (err && typeof err.message === "string" && err.message.trim() && !/^(Failed to fetch|NetworkError|Load failed)/i.test(err.message)) {
      return err.message.trim();
    }
    return "Could not place your order. Please try again in a moment.";
  }

  if ($("orderForm")) {
    $("orderForm").addEventListener("submit", async e => {
      e.preventDefault();
      if (isSubmitting) return;

      const items = Object.keys(cart).map(name => ({ name, qty: cart[name] }));
      if (!items.length) return setError("err", "Your cart is empty. Please add an item first.");

      const activeTable = getActiveTable();
      // If table expired while on the form and user didn't choose Takeaway, show Order Gate
      if (!activeTable && orderMode !== "takeaway") {
        showView("gatev");
        return;
      }

      const name = ($("onm").value || "").trim();
      const phone = ($("oph").value || "").replace(/\D/g, "");
      const consent = false;
      const payment = ($("payCounter") && $("payCounter").checked) ? "Counter Pay" : "Online Pay";

      if (name.length < 2) {
        $("onm").focus();
        return setError("err", "Please enter your name (at least 2 characters).");
      }
      if (phone.length !== 10) {
        $("oph").focus();
        return setError("err", "Please enter a valid 10-digit phone number.");
      }

      const apiUrl = typeof C.apiUrl === "string" ? C.apiUrl.trim() : "";
      if (apiUrl && typeof navigator !== "undefined" && navigator.onLine === false) {
        return setError("err", "You appear to be offline. Please check your internet connection and try again.");
      }

      persistUser(name, phone);
      setError("err", "");
      isSubmitting = true;
      const submitBtn = $("ok");
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Placing order...";
      }

      const paymentStatus = payment === "Online Pay" ? "Pending (Online)" : "Pending (Counter)";
      const payload = {
        name,
        phone,
        table: activeTable, // "" when Takeaway (server saves "Takeaway")
        consent,
        payment,
        paymentStatus,
        rid: currentRid,
        items
      };

      try {
        let result;
        let isDemo = false;

        if (apiUrl) {
          // Content-Type: text/plain taaki browser CORS preflight na bheje
          const res = await fetchWithTimeout(
            apiUrl,
            {
              method: "POST",
              headers: { "Content-Type": "text/plain" },
              body: JSON.stringify(payload)
            },
            ORDER_TIMEOUT_MS
          );
          if (!res.ok) {
            throw new Error("Server error (" + res.status + "). Please try again.");
          }
          try {
            result = await res.json();
          } catch (_) {
            throw new Error("Unexpected response from server. Please try again.");
          }
          if (!result || result.error) {
            throw new Error((result && result.error) || "Could not save your order. Please try again.");
          }
          if (!result.id) {
            throw new Error("Missing Order ID. Please try again.");
          }
        } else {
          // Demo mode (apiUrl khali hai)
          isDemo = true;
          result = {
            ok: true,
            id: "CA" + Math.floor(1000 + Math.random() * 9000),
            lines: localLines(),
            total: calcTotals().total
          };
        }

        const lines = Array.isArray(result.lines) && result.lines.length
          ? result.lines.map(l => ({
              n: String(l.n || ""),
              q: Number(l.q) || 0,
              a: Number(l.a) || 0
            }))
          : localLines();
        const total = Number.isFinite(Number(result.total)) ? Number(result.total) : calcTotals().total;

        // Receipt — koi table number kabhi nahi dikhta!
        const orderId = String(result.id);
        lastOrder = { id: orderId, total, payment, paymentStatus };
        if ($("oid")) $("oid").textContent = orderId;
        if ($("rn")) $("rn").textContent = name;
        if ($("rpay")) {
          $("rpay").textContent = "Payment: " + payment + " · Pending";
          $("rpay").classList.remove("rpay-paid");
        }
        if ($("payRef")) {
          $("payRef").hidden = true;
          $("payRef").textContent = "";
        }
        renderRows($("rl"), lines);
        if ($("rt")) $("rt").textContent = "₹" + total;
        if ($("demoNote")) $("demoNote").hidden = !isDemo;

        const upiId = typeof C.upi === "string" ? C.upi.trim() : "";
        const isOnline = payment === "Online Pay";
        if ($("paySampleBtn")) {
          $("paySampleBtn").hidden = !isOnline;
          if (isOnline) $("paySampleBtn").textContent = "Pay ₹" + total;
        }
        if ($("upi")) {
          $("upi").hidden = !(isOnline && upiId);
          if (isOnline && upiId) {
            $("upi").href =
              "upi://pay?pa=" + encodeURIComponent(upiId) +
              "&pn=" + encodeURIComponent(cafeName) +
              "&am=" + encodeURIComponent(String(total)) +
              "&cu=INR&tn=" + encodeURIComponent(orderId);
          }
        }
        if ($("paynote")) {
          if (isOnline) {
            $("paynote").hidden = false;
            $("paynote").textContent = "Tap below to complete your online payment.";
          } else {
            $("paynote").hidden = false;
            $("paynote").textContent = "Please pay at the counter.";
          }
        }

        // Order successful: clear cart completely (memory + localStorage + UI controls) and prep fresh rid
        for (const k of Object.keys(cart)) delete cart[k];
        clearSavedCart();
        clearAllControls();
        cartBar();
        orderMode = null;
        currentRid = generateRid();
        showView("rcv");
      } catch (err) {
        setError("err", friendlyOrderError(err));
      } finally {
        isSubmitting = false;
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Place Order";
        }
      }
    });
  }

  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && $("sheet") && !$("sheet").hidden) {
      closeSheet();
    }
  });

  // Initial user UI
  updateUserButton();
  if (!user && $("tip")) $("tip").hidden = false;

  /* ===== Scroll animations & sticky category highlight ===== */
  const clamp = v => Math.max(0, Math.min(1, v));

  function onScroll() {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if ($("bar")) {
      $("bar").style.transform = `scaleX(${max > 0 ? window.scrollY / max : 0})`;
    }

    let now = 0;
    document.querySelectorAll(".cat").forEach((h, i) => {
      if (h.getBoundingClientRect().top < 185) now = i;
    });
    document.querySelectorAll(".chips a").forEach((a, i) => {
      a.classList.toggle("on", i === now);
    });

    if (calm) return;

    document.querySelectorAll(".glass").forEach(g => {
      const top = g.parentElement.getBoundingClientRect().top;
      const speed = Number(g.dataset.speed || 0);
      g.style.translate = `0 ${top * speed}px`;
    });

    document.querySelectorAll(".squiggle").forEach(q => {
      const d = clamp((window.innerHeight - q.getBoundingClientRect().top) / (window.innerHeight * 0.5));
      q.style.clipPath = `inset(0 ${100 - d * 100}% 0 0)`;
    });

    const pour = $("pour");
    const fill = $("fill");
    const stream = $("stream");
    if (pour && fill && stream) {
      const f = clamp((window.innerHeight - pour.getBoundingClientRect().top) / (window.innerHeight * 0.7));
      fill.setAttribute("transform", `translate(0 ${236 - 125 * f})`);
      stream.style.opacity = f > 0 && f < 1 ? "1" : "0";
    }
  }

  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // Kulhad dheere se scroll ke peeche aata hai (smooth)
  let cupY = 0;
  function moveCup() {
    const cup = $("cup");
    if (!cup) return;
    cupY += (Math.min(window.scrollY, 600) - cupY) * 0.07;
    cup.style.transform = `translate3d(0,${cupY * 0.18}px,0) rotate(${cupY * 0.012}deg)`;
    window.requestAnimationFrame(moveCup);
  }
  if (!calm) moveCup();

  // QR (#offer) se aane par seedha form wale section pe le jao
  window.addEventListener("load", () => {
    if (window.location.hash === "#offer" && $("offer")) {
      $("offer").scrollIntoView();
    }
  });

  // Load menu (live API -> fallback)
  loadMenu();
})();
