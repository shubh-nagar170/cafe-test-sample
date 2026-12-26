import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { buildConfig, renderConfigModule } from "../scripts/build-config.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const appJsSource = await readFile(path.join(rootDir, "js", "app.js"), "utf8");

function createStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, val) => { map.set(String(key), String(val)); },
    removeItem: key => { map.delete(key); },
    clear: () => map.clear(),
    _dump: () => Object.fromEntries(map.entries())
  };
}

class FakeElement {
  constructor(tag, id = "") {
    this.tagName = tag.toUpperCase();
    this.id = id;
    this.className = "";
    this.textContent = "";
    this._innerHTML = "";
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.hidden = false;
    this.disabled = false;
    this.value = "";
    this.checked = false;
    this.href = "";
    this.src = "";
    this.alt = "";
    this.loading = "";
    this.decoding = "";
    this.scrollTop = 0;
    this.listeners = {};
    const classSet = new Set();
    this.classList = {
      add: (...cs) => cs.forEach(c => classSet.add(c)),
      remove: (...cs) => cs.forEach(c => classSet.delete(c)),
      toggle: (c, force) => {
        if (force === undefined) {
          if (classSet.has(c)) classSet.delete(c);
          else classSet.add(c);
        } else if (force) classSet.add(c);
        else classSet.delete(c);
      },
      contains: c => classSet.has(c)
    };
    this.style = {
      setProperty() {},
      transform: "",
      translate: "",
      clipPath: "",
      opacity: "",
      backgroundImage: ""
    };
    this.parentElement = { getBoundingClientRect: () => ({ top: 100 }) };
  }
  get innerHTML() { return this._innerHTML; }
  set innerHTML(v) {
    throw new Error("SECURITY VIOLATION: innerHTML was assigned in app.js: " + v);
  }
  appendChild(child) { this.children.push(child); child.parentElement = this; return child; }
  append(...nodes) { nodes.forEach(n => this.appendChild(n)); }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  getAttribute(k) { return this.attributes[k] || null; }
  removeAttribute(k) { delete this.attributes[k]; }
  addEventListener(type, fn) {
    (this.listeners[type] ||= []).push(fn);
  }
  async dispatch(type, event = {}) {
    const evt = {
      type,
      target: this,
      currentTarget: this,
      preventDefault() {},
      ...event
    };
    for (const fn of this.listeners[type] || []) {
      await fn(evt);
    }
  }
  focus() {}
  scrollIntoView() {}
  getBoundingClientRect() { return { top: 200 }; }
  querySelectorAll() { return []; }
  querySelector() { return null; }
  closest() { return null; }
}

function collectAllText(el) {
  const parts = [el.textContent || ""];
  for (const child of el.children || []) {
    parts.push(collectAllText(child));
  }
  return parts.join(" ");
}

function findButtonsByName(el, name) {
  const out = [];
  if (el.tagName === "BUTTON" && el.dataset && el.dataset.n === name) out.push(el);
  for (const child of el.children || []) out.push(...findButtonsByName(child, name));
  return out;
}

async function mountApp({
  search = "",
  hash = "",
  config = {},
  sessionStorage = createStorage(),
  localStorage = createStorage(),
  fetchImpl = null,
  onLine = true,
  now = 1_700_000_000_000
} = {}) {
  const ids = [
    "bar", "brand", "lg", "topOut", "tip", "tipyes", "tipno", "hero", "cup", "tag",
    "about", "menu", "menuNotice", "list", "offer", "offerText", "form",
    "pour", "stream", "fill", "address", "time", "phone", "insta", "map",
    "footerName", "wa", "cbar", "cn", "ct", "go", "sheet",
    "gatev", "gateTitle", "chooseTakeaway", "gateBack",
    "fv", "sheetTitle",
    "chkAcct", "chkUser", "chkOut",
    "sum", "ftotal", "orderForm", "payOnline", "payCounter", "err", "ok", "back",
    "lv", "profileTitle", "authSub", "acctCard", "acctAvatar", "acctName", "acctPhone",
    "editProfile", "out", "acctClose", "profileForm", "nm", "ph", "lerr", "save", "cancelEdit",
    "close", "rcv", "receiptTitle", "demoNote", "oid", "rn", "rpay", "rl", "rt",
    "paynote", "payRef", "paySampleBtn", "upi", "again",
    "pgv", "pgBrand", "pgOid", "pgAmt", "pgForm", "pgConfirm", "pgCancel"
  ];
  const elements = {};
  ids.forEach(id => { elements[id] = new FakeElement("div", id); });
  elements.nameHeading = new FakeElement("h1");
  elements.sheet.hidden = true;
  elements.gatev.hidden = true;
  elements.fv.hidden = true;
  elements.lv.hidden = true;
  elements.rcv.hidden = true;
  elements.pgv.hidden = true;
  elements.tip.hidden = true;
  elements.cbar.hidden = true;
  elements.menuNotice.hidden = true;
  elements.demoNote.hidden = true;
  elements.payOnline.checked = true;
  elements.payCounter.checked = false;
  elements.upi.hidden = true;
  elements.paynote.hidden = false;

  const consoleLogs = [];
  const fakeConsole = {
    log: (...args) => consoleLogs.push(args.join(" ")),
    info: (...args) => consoleLogs.push(args.join(" ")),
    warn: (...args) => consoleLogs.push(args.join(" ")),
    error: (...args) => consoleLogs.push(args.join(" ")),
    debug: (...args) => consoleLogs.push(args.join(" "))
  };

  const historyCalls = [];
  const windowListeners = {};
  const location = {
    href: "https://chaiapp.test/" + search + hash,
    pathname: "/",
    search,
    hash
  };
  const history = {
    replaceState(_state, _title, url) {
      historyCalls.push({ type: "replace", url });
      const parsed = new URL(url, "https://chaiapp.test");
      location.pathname = parsed.pathname;
      location.search = parsed.search;
      location.hash = parsed.hash;
      location.href = parsed.href;
    },
    pushState(state, _title, url) {
      historyCalls.push({ type: "push", state, url });
    },
    back() {
      historyCalls.push({ type: "back" });
    },
    go(delta) {
      historyCalls.push({ type: "go", delta });
    }
  };

  const fetchCalls = [];
  const defaultFetch = async (url, options = {}) => {
    fetchCalls.push({ url, options });
    if (options.method === "GET") {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          menu: [
            { c: "Chai", n: "Masala chai", d: "Garam kulhad chai", p: 20, i: "☕", img: "" }
          ]
        })
      };
    }
    const body = JSON.parse(options.body || "{}");
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        id: "ORD101",
        lines: body.items.map(it => ({ n: it.name, q: it.qty, a: it.qty * 20 })),
        total: body.items.reduce((s, it) => s + it.qty * 20, 0)
      })
    };
  };

  const document = {
    title: "",
    documentElement: { classList: { add() {} }, scrollHeight: 1500 },
    getElementById: id => elements[id] || null,
    querySelector: sel => (sel === "[data-name]" ? elements.nameHeading : null),
    querySelectorAll: () => [],
    createElement: tag => new FakeElement(tag),
    addEventListener() {}
  };

  class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }

  let timerId = 0;
  const windowObj = {
    CAFE_CONFIG: {
      name: "ChaiApp",
      apiUrl: "https://script.google.com/macros/s/test/exec",
      upi: "chai@upi",
      whatsapp: "919876543210",
      phone: "9876543210",
      address: "Main Road",
      timings: "9am-9pm",
      instagram: "https://instagram.com/chaiapp",
      offerText: "Free chai",
      formLink: "",
      mapLink: "",
      menu: {
        "Chai": [{ n: "Masala chai", p: 20, d: "Fallback chai", i: "☕", img: "" }]
      },
      ...config
    },
    location,
    history,
    sessionStorage,
    localStorage,
    innerHeight: 800,
    scrollY: 0,
    matchMedia: () => ({ matches: true }),
    addEventListener(type, fn) {
      (windowListeners[type] ||= []).push(fn);
    },
    setTimeout: (fn, ms) => { timerId += 1; return timerId; },
    clearTimeout() {},
    requestAnimationFrame() {},
    crypto: globalThis.crypto
  };

  const context = vm.createContext({
    window: windowObj,
    document,
    navigator: { onLine },
    location,
    history,
    sessionStorage,
    localStorage,
    URL,
    URLSearchParams,
    AbortController,
    Date: FakeDate,
    console: fakeConsole,
    fetch: fetchImpl || defaultFetch,
    Uint8Array
  });

  vm.runInContext(appJsSource, context, { filename: "js/app.js" });
  // Wait microtasks for async loadMenu
  await new Promise(r => setImmediate(r));

  async function addItem(name = "Masala chai") {
    const addBtns = findButtonsByName(elements.list, name);
    assert.ok(addBtns.length >= 1, name + " button should exist");
    await elements.list.dispatch("click", {
      target: {
        closest: sel => (sel === "button[data-n]" ? addBtns[0] : null)
      }
    });
  }

  async function placeOrder({ name = "Aarav", phone = "9876543210", payment = "Online Pay", chooseTakeaway = false } = {}) {
    await addItem("Masala chai");
    await elements.go.dispatch("click");
    if (chooseTakeaway && !elements.gatev.hidden) {
      await elements.chooseTakeaway.dispatch("click");
    }
    if (!elements.lv.hidden) {
      elements.nm.value = name;
      elements.ph.value = phone;
      await elements.profileForm.dispatch("submit");
    }
    elements.payOnline.checked = payment === "Online Pay";
    elements.payCounter.checked = payment === "Counter Pay";
    await elements.orderForm.dispatch("submit");
    await new Promise(r => setImmediate(r));
    const postCall = fetchCalls.filter(c => c.options.method === "POST").at(-1);
    return {
      postCall,
      payload: postCall ? JSON.parse(postCall.options.body) : null
    };
  }

  return {
    elements,
    sessionStorage,
    localStorage,
    location,
    historyCalls,
    fetchCalls,
    consoleLogs,
    document,
    addItem,
    placeOrder,
    triggerWindowEvent: async type => {
      for (const fn of windowListeners[type] || []) await fn({ type });
    }
  };
}

test("Table system: ?table=3 skips Order Gate, sends table '3', clears cart, and hides table everywhere", async () => {
  const app = await mountApp({ search: "?table=3" });
  assert.equal(app.location.search, "", "?table= should be stripped from address bar");

  await app.addItem("Masala chai");
  await app.elements.go.dispatch("click");
  // Table set, not logged in -> Order Gate skipped, Login screen shown first
  assert.equal(app.elements.gatev.hidden, true);
  assert.equal(app.elements.lv.hidden, false);

  app.elements.nm.value = "Aarav";
  app.elements.ph.value = "9876543210";
  await app.elements.profileForm.dispatch("submit");
  // After login -> Your Order opens cleanly (account strip + bill + payment only)
  assert.equal(app.elements.fv.hidden, false);
  assert.equal(app.elements.chkUser.textContent, "👤 Aarav · 9876543210");
  await app.elements.orderForm.dispatch("submit");
  await new Promise(r => setImmediate(r));

  const postCall = app.fetchCalls.filter(c => c.options.method === "POST").at(-1);
  const payload = JSON.parse(postCall.options.body);
  assert.equal(postCall.options.headers["Content-Type"], "text/plain");
  assert.equal(payload.table, "3");
  assert.equal(payload.consent, false);
  assert.ok(payload.rid && payload.rid.length >= 8, "rid should be generated");
  assert.deepEqual(payload.items, [{ name: "Masala chai", qty: 1 }]);

  // Cart MUST be empty after successful order (memory + UI + localStorage)
  assert.equal(app.elements.cbar.hidden, true);
  assert.equal(app.localStorage.getItem("ca_cart"), null);

  // Ensure table is NEVER visible to customer anywhere or stored in localStorage
  assert.ok(!app.document.title.includes("3"));
  assert.ok(!app.consoleLogs.join(" ").includes("3"));
  assert.ok(!JSON.stringify(app.localStorage._dump()).includes("table"));
  const receiptText = collectAllText(app.elements.rcv);
  assert.ok(!/table/i.test(receiptText), "Receipt must not mention table");
  assert.ok(!receiptText.includes("3"), "Receipt must not show table number");
});

test("Order Gate: ?table=abc shows scan/Takeaway gate and clears sessionStorage", async () => {
  const app = await mountApp({ search: "?table=abc" });
  assert.deepEqual(app.sessionStorage._dump(), {});

  await app.addItem("Masala chai");
  await app.elements.go.dispatch("click");
  assert.equal(app.elements.sheet.hidden, false);
  assert.equal(app.elements.gatev.hidden, false);
  assert.equal(app.elements.fv.hidden, true);

  await app.elements.chooseTakeaway.dispatch("click");
  assert.equal(app.elements.gatev.hidden, true);
  // Not logged in -> Login screen opens first, then straight to Your Order
  assert.equal(app.elements.lv.hidden, false);
  app.elements.nm.value = "Aarav";
  app.elements.ph.value = "9876543210";
  await app.elements.profileForm.dispatch("submit");
  assert.equal(app.elements.fv.hidden, false);
  await app.elements.orderForm.dispatch("submit");
  await new Promise(r => setImmediate(r));
  const payload = JSON.parse(app.fetchCalls.filter(c => c.options.method === "POST").at(-1).options.body);
  assert.equal(payload.table, "");
});

test("Order Gate: ?table=999 shows scan/Takeaway gate and sends empty string", async () => {
  const app = await mountApp({ search: "?table=999" });
  assert.deepEqual(app.sessionStorage._dump(), {});

  await app.addItem("Masala chai");
  await app.elements.go.dispatch("click");
  assert.equal(app.elements.gatev.hidden, false);
  assert.equal(app.elements.fv.hidden, true);

  const { payload } = await app.placeOrder({ chooseTakeaway: true });
  assert.equal(payload.table, "");
});

test("Order Gate: no table shows scan/Takeaway gate; Takeaway sends empty string", async () => {
  const app = await mountApp({ search: "" });
  await app.addItem("Masala chai");
  await app.elements.go.dispatch("click");
  assert.equal(app.elements.gatev.hidden, false);
  assert.equal(app.elements.fv.hidden, true);

  const { payload } = await app.placeOrder({ chooseTakeaway: true });
  assert.equal(payload.table, "");
});

test("Table & Cart: both persist across refresh within 3 hours and expire after 3 hours", async () => {
  const t0 = 1_700_000_000_000;
  const sharedSession = createStorage();
  const sharedLocal = createStorage();

  // First visit with ?table=7 and add item
  const first = await mountApp({ search: "?table=7", sessionStorage: sharedSession, localStorage: sharedLocal, now: t0 });
  await first.addItem("Masala chai");

  // Verify localStorage cart contains ONLY items ({name, qty}) and timestamp — NO name, phone, or table
  const savedCart = JSON.parse(sharedLocal.getItem("ca_cart"));
  assert.deepEqual(Object.keys(savedCart).sort(), ["items", "t"]);
  assert.deepEqual(savedCart.items, [{ name: "Masala chai", qty: 1 }]);
  assert.deepEqual(Object.keys(savedCart.items[0]).sort(), ["name", "qty"]);
  assert.equal("table" in savedCart, false);
  assert.equal("phone" in savedCart, false);
  assert.equal("name" in savedCart, false);

  // Refresh 2 hours later (no ?table= in URL) -> BOTH table and cart survive
  const after2h = await mountApp({ search: "", sessionStorage: sharedSession, localStorage: sharedLocal, now: t0 + 2 * 60 * 60 * 1000 });
  assert.equal(after2h.elements.cbar.hidden, false);
  assert.equal(after2h.elements.cn.textContent, "1 item");
  await after2h.elements.go.dispatch("click");
  // Table 7 survived so Order Gate is skipped (Login opens because user is not logged in yet)
  assert.equal(after2h.elements.gatev.hidden, true);
  assert.equal(after2h.elements.lv.hidden, false);

  // Refresh 3 hours + 1 second later -> BOTH table AND cart expired!
  const after3h = await mountApp({ search: "", sessionStorage: sharedSession, localStorage: sharedLocal, now: t0 + 3 * 60 * 60 * 1000 + 1000 });
  assert.equal(after3h.elements.cbar.hidden, true);
  assert.equal(sharedLocal.getItem("ca_cart"), null);
  assert.deepEqual(sharedSession._dump(), {});
});

test("Cart persists across new tab QR scan (fresh sessionStorage + shared localStorage)", async () => {
  const sharedLocal = createStorage();

  // Tab 1: no table, customer adds item to cart
  const tab1 = await mountApp({ search: "", sessionStorage: createStorage(), localStorage: sharedLocal });
  await tab1.addItem("Masala chai");
  assert.equal(tab1.elements.cn.textContent, "1 item");

  // Tab 2: QR opens ?table=8 in a brand new tab (empty sessionStorage, shared localStorage)
  const tab2 = await mountApp({ search: "?table=8", sessionStorage: createStorage(), localStorage: sharedLocal });
  assert.equal(tab2.elements.cbar.hidden, false);
  assert.equal(tab2.elements.cn.textContent, "1 item");

  await tab2.elements.go.dispatch("click");
  assert.equal(tab2.elements.gatev.hidden, true, "New tab with ?table=8 should skip Order Gate");
  assert.equal(tab2.elements.lv.hidden, false, "Not logged in -> Login screen shown first");
  tab2.elements.nm.value = "Neha";
  tab2.elements.ph.value = "9876543210";
  await tab2.elements.profileForm.dispatch("submit");
  assert.equal(tab2.elements.fv.hidden, false);
  await tab2.elements.orderForm.dispatch("submit");
  await new Promise(r => setImmediate(r));
  const payload = JSON.parse(tab2.fetchCalls.filter(c => c.options.method === "POST").at(-1).options.body);
  assert.equal(payload.table, "8");
  assert.deepEqual(payload.items, [{ name: "Masala chai", qty: 1 }]);
});

test("Table system: Table 5 overwritten by Table 2 QR (and invalid clears stale)", async () => {
  const sharedSession = createStorage();

  const visit1 = await mountApp({ search: "?table=5", sessionStorage: sharedSession });
  assert.equal((await visit1.placeOrder()).payload.table, "5");

  const visit2 = await mountApp({ search: "?table=2", sessionStorage: sharedSession });
  assert.equal((await visit2.placeOrder()).payload.table, "2");

  const visit3 = await mountApp({ search: "?table=999", sessionStorage: sharedSession });
  assert.equal((await visit3.placeOrder({ chooseTakeaway: true })).payload.table, "");
});

test("Login-first checkout: unauthenticated user logs in and goes straight to Your Order (no duplicate inputs)", async () => {
  const app = await mountApp({ search: "?table=11" });
  assert.equal(app.elements.lg.textContent, "Login");

  await app.addItem("Masala chai");
  await app.elements.go.dispatch("click");
  assert.equal(app.elements.gatev.hidden, true);
  assert.equal(app.elements.lv.hidden, false);
  assert.equal(app.elements.fv.hidden, true);

  app.elements.nm.value = "Kiran";
  app.elements.ph.value = "9123456789";
  await app.elements.profileForm.dispatch("submit");
  assert.equal(app.elements.fv.hidden, false);
  assert.equal(app.elements.chkAcct.hidden, false);
  assert.equal(app.elements.chkUser.textContent, "👤 Kiran · 9123456789");

  await app.elements.orderForm.dispatch("submit");
  await new Promise(r => setImmediate(r));
  const payload = JSON.parse(app.fetchCalls.filter(c => c.options.method === "POST").at(-1).options.body);
  assert.equal(payload.name, "Kiran");
  assert.equal(payload.phone, "9123456789");
  assert.equal(payload.table, "11");
  assert.equal(app.elements.rcv.hidden, false);
});

test("Logged-in customer scanning QR skips Login and opens clean Your Order directly", async () => {
  const sharedLocal = createStorage({ chaiUser: JSON.stringify({ name: "Meera", phone: "9988776655" }) });
  const app = await mountApp({ search: "?table=9", localStorage: sharedLocal });
  assert.equal(app.elements.lg.textContent, "👤 Meera");

  await app.addItem("Masala chai");
  await app.elements.go.dispatch("click");
  assert.equal(app.elements.gatev.hidden, true);
  assert.equal(app.elements.lv.hidden, true);
  assert.equal(app.elements.fv.hidden, false);
  assert.equal(app.elements.chkUser.textContent, "👤 Meera · 9988776655");

  await app.elements.orderForm.dispatch("submit");
  await new Promise(r => setImmediate(r));
  const payload = JSON.parse(app.fetchCalls.filter(c => c.options.method === "POST").at(-1).options.body);
  assert.equal(payload.name, "Meera");
  assert.equal(payload.phone, "9988776655");
  assert.equal(payload.table, "9");
});

test("XSS protection: malicious menu text and javascript: img URL are neutralized", async () => {
  const app = await mountApp({
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        menu: [
          {
            c: "Chai<script>alert(1)</script>",
            n: "Masala <img src=x onerror=alert(1)>",
            d: "<b onclick=evil()>Hot</b>",
            p: 25,
            i: "☕",
            img: "javascript:alert(1)"
          }
        ]
      })
    })
  });

  // innerHTML setter throws immediately if ever used, so reaching here confirms zero innerHTML!
  const renderedText = collectAllText(app.elements.list);
  assert.ok(renderedText.includes("Masala <img src=x onerror=alert(1)>"));
  assert.ok(renderedText.includes("<b onclick=evil()>Hot</b>"));

  // Ensure no <img> with javascript: src was created
  function findImgs(el) {
    const imgs = el.tagName === "IMG" ? [el] : [];
    for (const c of el.children || []) imgs.push(...findImgs(c));
    return imgs;
  }
  assert.equal(findImgs(app.elements.list).length, 0);
});

test("Menu API failure falls back to config menu with notice banner", async () => {
  const app = await mountApp({
    fetchImpl: async () => { throw new Error("Network down"); }
  });
  assert.equal(app.elements.menuNotice.hidden, false);
  const text = collectAllText(app.elements.list);
  assert.ok(text.includes("Masala chai"));
});

test("Demo mode: empty apiUrl shows fake receipt and demo note without fetch", async () => {
  const app = await mountApp({
    config: { apiUrl: "", upi: "" }
  });
  assert.equal(app.fetchCalls.length, 0);
  const { postCall } = await app.placeOrder({ chooseTakeaway: true });
  assert.equal(postCall, undefined);
  assert.equal(app.elements.rcv.hidden, false);
  assert.equal(app.elements.demoNote.hidden, false);
  assert.match(app.elements.oid.textContent, /^CA\d{4}$/);
});

test("Offline order shows friendly English error without sending fetch", async () => {
  const app = await mountApp({ onLine: false });
  await app.placeOrder({ chooseTakeaway: true });
  assert.match(app.elements.err.textContent, /offline/i);
  assert.equal(app.fetchCalls.filter(c => c.options.method === "POST").length, 0);
});

test("Each new order gets a distinct rid", async () => {
  const app = await mountApp({ search: "?table=2" });
  const first = await app.placeOrder();
  const second = await app.placeOrder();
  assert.notEqual(first.payload.rid, second.payload.rid);
});

test("Payment options: sends Online Pay and Counter Pay in POST payload and shows on receipt", async () => {
  const app = await mountApp({ search: "?table=5" });

  const online = await app.placeOrder({ payment: "Online Pay" });
  assert.equal(online.payload.payment, "Online Pay");
  assert.equal(online.payload.paymentStatus, "Pending (Online)");
  assert.equal(app.elements.rpay.textContent, "Payment: Online Pay · Pending");
  assert.equal(app.elements.paySampleBtn.hidden, false);
  assert.equal(app.elements.upi.hidden, false);

  // Open sample Razorpay-style payment sheet & complete sample payment
  await app.elements.paySampleBtn.dispatch("click");
  assert.equal(app.elements.pgv.hidden, false);
  app.elements.pgForm.querySelector = () => ({ value: "PhonePe / UPI" });
  await app.elements.pgForm.dispatch("submit");
  await new Promise(r => setImmediate(r));
  assert.equal(app.elements.rcv.hidden, false);
  assert.equal(app.elements.rpay.textContent, "Payment: Online Pay · Paid");
  assert.match(app.elements.payRef.textContent, /pay_DEMO\d{6}/);
  assert.equal(app.elements.paySampleBtn.hidden, true);
  const payUpdate = app.fetchCalls.filter(c => c.options.method === "POST").at(-1);
  assert.equal(JSON.parse(payUpdate.options.body).action, "payment");
  assert.equal(JSON.parse(payUpdate.options.body).paymentStatus, "Paid");

  const counter = await app.placeOrder({ payment: "Counter Pay" });
  assert.equal(counter.payload.payment, "Counter Pay");
  assert.equal(counter.payload.paymentStatus, "Pending (Counter)");
  assert.equal(app.elements.rpay.textContent, "Payment: Counter Pay · Pending");
  assert.equal(app.elements.paySampleBtn.hidden, true);
  assert.equal(app.elements.upi.hidden, true);
  assert.equal(app.elements.paynote.hidden, false);
  assert.match(app.elements.paynote.textContent, /pay at the counter/i);
});

test("Cart persists across login and refresh, and login opens checkout automatically", async () => {
  const sharedSession = createStorage();
  const sharedLocal = createStorage();
  const app = await mountApp({
    search: "?table=6",
    sessionStorage: sharedSession,
    localStorage: sharedLocal
  });

  // Add item BEFORE logging in
  await app.addItem("Masala chai");
  assert.equal(app.elements.cn.textContent, "1 item");
  assert.equal(app.elements.ct.textContent, "₹20");

  // Open login & save details -> table 6 is set, so checkout opens directly with cart preserved
  app.elements.nm.value = "Priya";
  app.elements.ph.value = "9876543210";
  await app.elements.profileForm.dispatch("submit");

  assert.equal(app.elements.sheet.hidden, false);
  assert.equal(app.elements.gatev.hidden, true);
  assert.equal(app.elements.fv.hidden, false);
  assert.equal(app.elements.chkUser.textContent, "👤 Priya · 9876543210");
  assert.ok(collectAllText(app.elements.sum).includes("Masala chai"));
  assert.equal(app.elements.ftotal.textContent, "₹20");

  // Simulate page refresh — cart is still restored!
  const refreshed = await mountApp({
    search: "",
    sessionStorage: sharedSession,
    localStorage: sharedLocal
  });
  assert.equal(refreshed.elements.cbar.hidden, false);
  assert.equal(refreshed.elements.cn.textContent, "1 item");
  assert.equal(refreshed.elements.ct.textContent, "₹20");
});

test("Login system: shows account card with Logout button, logs out cleanly, and keeps cart items", async () => {
  const sharedSession = createStorage();
  const sharedLocal = createStorage();
  const app = await mountApp({
    sessionStorage: sharedSession,
    localStorage: sharedLocal
  });

  // Logged out initially
  assert.equal(app.elements.lg.textContent, "Login");
  assert.equal(app.elements.topOut.hidden, true);
  assert.equal(app.elements.chkAcct.hidden, true);

  // Add item to cart and login
  const addBtns = findButtonsByName(app.elements.list, "Masala chai");
  await app.elements.list.dispatch("click", {
    target: { closest: sel => (sel === "button[data-n]" ? addBtns[0] : null) }
  });
  app.elements.nm.value = "Rohan";
  app.elements.ph.value = "9876543210";
  await app.elements.profileForm.dispatch("submit");

  // Top bar & checkout show logged-in state + Logout
  assert.equal(app.elements.lg.textContent, "👤 Rohan");
  assert.equal(app.elements.topOut.hidden, false);
  assert.equal(app.elements.chkAcct.hidden, false);

  // Clicking profile opens Account card (not form) with avatar + phone + Logout
  await app.elements.lg.dispatch("click");
  assert.equal(app.elements.acctCard.hidden, false);
  assert.equal(app.elements.profileForm.hidden, true);
  assert.equal(app.elements.acctAvatar.textContent, "R");
  assert.equal(app.elements.acctName.textContent, "Rohan");
  assert.equal(app.elements.acctPhone.textContent, "+91 9876543210");

  // Clicking Logout logs out cleanly while keeping cart intact!
  await app.elements.out.dispatch("click");
  assert.equal(app.elements.lg.textContent, "Login");
  assert.equal(app.elements.topOut.hidden, true);
  assert.equal(app.elements.chkAcct.hidden, true);
  assert.equal(app.localStorage.getItem("chaiUser"), null);
  assert.equal(app.elements.cn.textContent, "1 item");
});

test("Phone back button (popstate) closes Login/Cart/Payment sheets instead of leaving site", async () => {
  const app = await mountApp({ search: "?table=3" });

  // Open Login -> pushes history state (never leaks table number)
  await app.elements.lg.dispatch("click");
  assert.equal(app.elements.sheet.hidden, false);
  const lastPush = app.historyCalls.filter(c => c.type === "push").at(-1);
  assert.ok(lastPush, "pushState should be called when opening Login sheet");
  assert.ok(!JSON.stringify(lastPush).includes("3"), "history state must not leak table number");

  // Phone back button closes Login sheet instead of navigating away
  await app.triggerWindowEvent("popstate");
  assert.equal(app.elements.sheet.hidden, true);

  // Place Online Pay order -> open Payment popup -> Back goes to Receipt -> Back closes sheet
  await app.placeOrder({ payment: "Online Pay" });
  assert.equal(app.elements.rcv.hidden, false);
  await app.elements.paySampleBtn.dispatch("click");
  assert.equal(app.elements.pgv.hidden, false);

  await app.triggerWindowEvent("popstate");
  assert.equal(app.elements.pgv.hidden, true);
  assert.equal(app.elements.rcv.hidden, false);

  await app.triggerWindowEvent("popstate");
  assert.equal(app.elements.sheet.hidden, true);
});

test("build-config.mjs applies env overrides and keeps defaults when missing", () => {
  const defaults = buildConfig({});
  assert.equal(defaults.name, "ChaiApp");
  assert.ok(defaults.apiUrl.startsWith("https://script.google.com/macros/s/"));

  const overridden = buildConfig({
    API_URL: "https://script.google.com/macros/s/abc/exec",
    UPI_ID: "test@upi",
    WHATSAPP: "+91 98765 43210",
    CAFE_NAME: "Tapri Vibes"
  });
  assert.equal(overridden.apiUrl, "https://script.google.com/macros/s/abc/exec");
  assert.equal(overridden.upi, "test@upi");
  assert.equal(overridden.whatsapp, "919876543210");
  assert.equal(overridden.name, "Tapri Vibes");

  const code = renderConfigModule(overridden);
  assert.ok(code.includes("window.CAFE_CONFIG ="));
  assert.ok(code.includes('"Tapri Vibes"'));
});
