// ====== SETTINGS (edit only here) ======
var CAFE_NAME = "ChaiApp";
var OWNER_EMAIL = "";          // Blank = your own Gmail (the account that owns this script)
var MAX_TABLE = 50;            // Total number of tables
var MAX_ORDERS_PER_HOUR = 5;   // Max orders per phone number per hour
// =======================================

var DEFAULT_MENU = {
  "Chai": [
    ["Masala chai", 20, "☕", "Hot kulhad spiced milk tea."],
    ["Adrak chai", 25, "🫚", "Freshly crushed ginger tea."],
    ["Elaichi chai", 25, "🍵", "Fragrant green cardamom tea."]
  ],
  "Coffee": [
    ["Hot coffee", 50, "☕", "Classic creamy hot coffee."],
    ["Cappuccino", 90, "☕", "Rich espresso with frothy milk."],
    ["Cold coffee", 80, "🧋", "Chilled, thick, and chocolaty."]
  ],
  "Cold drinks": [
    ["Coke", 40, "🥤", "Served chilled."],
    ["Lemon soda", 40, "🍋", "Sweet & salty fresh lime."],
    ["Mango shake", 90, "🥭", "Thick mango delight."]
  ],
  "Pizza": [
    ["Margherita pizza", 149, "🍕", "Classic cheese & basil."],
    ["Veg loaded pizza", 199, "🍕", "Crunchy veggies & mozzarella."],
    ["Paneer tikka pizza", 229, "🍕", "Smoky paneer & spices."]
  ],
  "Burger": [
    ["Aloo tikki burger", 60, "🍔", "Crispy tikki with house sauce."],
    ["Veg cheese burger", 90, "🍔", "Melted cheese & fresh salad."],
    ["Paneer burger", 120, "🍔", "Spiced paneer patty."]
  ],
  "Fast food": [
    ["French fries", 80, "🍟", "Golden salted crispy fries."],
    ["Veg momos", 90, "🥟", "Steamed momos with spicy chutney."],
    ["White sauce pasta", 130, "🍝", "Creamy cheesy penne."],
    ["Masala Maggi", 60, "🍜", "Hot hill-station style noodles."]
  ],
  "Snacks": [
    ["Bun maska", 40, "🍞", "Soft bun with generous butter."],
    ["Veg sandwich", 70, "🥪", "Grilled chutney veggie sandwich."],
    ["Samosa", 20, "🔺", "Crispy potato samosa with chutney."]
  ]
};

var ORDER_HEADERS = [
  "Time",
  "Order ID",
  "Table",
  "Name",
  "Phone",
  "Items",
  "Total",
  "Status",
  "Payment Mode",
  "Payment Status",
  "Payment Method",
  "Payment Ref",
  "RID"
];

var MENU_HEADERS = [
  "Category",
  "Item",
  "Price",
  "Description",
  "Available",
  "Emoji",
  "Photo"
];

// Run once after pasting into Apps Script: creates/initializes Menu and Orders tabs
function setup() {
  ensureMenuSheet_();
  ensureOrdersSheet_();
}

function ensureMenuSheet_() {
  var ss = SpreadsheetApp.getActive();
  var menu = ss.getSheetByName("Menu");
  if (!menu) {
    menu = ss.insertSheet("Menu");
  }
  if (menu.getLastRow() === 0) {
    menu.appendRow(MENU_HEADERS);
    var rows = [];
    Object.keys(DEFAULT_MENU).forEach(function (cat) {
      DEFAULT_MENU[cat].forEach(function (it) {
        rows.push([cat, it[0], it[1], it[3] || "", "Yes", it[2], ""]);
      });
    });
    menu.getRange(2, 1, rows.length, MENU_HEADERS.length).setValues(rows);
    menu.setFrozenRows(1);
  }
  return menu;
}

function ensureOrdersSheet_() {
  var ss = SpreadsheetApp.getActive();
  var orders = ss.getSheetByName("Orders");
  if (!orders) {
    orders = ss.insertSheet("Orders");
  }
  if (orders.getLastRow() === 0) {
    orders.appendRow(ORDER_HEADERS);
    orders.setFrozenRows(1);
  } else if (orders.getLastColumn() < ORDER_HEADERS.length) {
    // Ensure new payment columns exist on an existing Orders sheet without deleting old rows
    orders.getRange(1, 1, 1, ORDER_HEADERS.length).setValues([ORDER_HEADERS]);
    orders.setFrozenRows(1);
  }
  return orders;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(msg) {
  throw new Error("USER:" + msg);
}

// Prevent Google Sheets formula injection when saving user-supplied strings
function safeCell_(val) {
  var s = String(val === null || val === undefined ? "" : val).trim();
  if (s && /^[=+\-@\t\r]/.test(s)) {
    return "'" + s;
  }
  return s;
}

// GET ?action=menu  ->  { menu: [ {c, n, d, p, i, img} ] }
function doGet(e) {
  var action = e && e.parameter && e.parameter.action;
  if (action === "menu") return json_({ menu: readMenu_() });
  return json_({ ok: true, service: CAFE_NAME + " API" });
}

// POST (text/plain JSON)  ->  { ok, id, lines, total }  or  { error }
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      fail_("Empty request body.");
    }
    var o = JSON.parse(e.postData.contents);
    if (o && o.action === "payment") {
      return json_(recordPayment_(o));
    }
    return json_(placeOrder_(o));
  } catch (err) {
    var m = String(err.message || "");
    if (m.indexOf("USER:") === 0) return json_({ error: m.substring(5) });
    Logger.log(err);
    return json_({ error: "Server error. Please try again in a moment." });
  }
}

function readMenu_() {
  var sh = ensureMenuSheet_();
  var v = sh.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < v.length; i++) {
    var name = String(v[i][1] || "").trim();
    var price = Number(String(v[i][2] || "").replace(/[^\d.]/g, ""));
    var avail = String(v[i][4] || "").trim().toLowerCase();
    if (!name || !price || avail !== "yes") continue;
    var img = String(v[i][6] || "").trim();
    out.push({
      c: String(v[i][0] || "").trim() || "Menu",
      n: name,
      d: String(v[i][3] || ""),
      p: price,
      i: String(v[i][5] || "") || "🍽️",
      img: img.indexOf("https://") === 0 ? img : ""
    });
  }
  return out;
}

function placeOrder_(o) {
  // Always read prices from the Sheet — never trust browser prices
  var menu = readMenu_();
  var price = {};
  menu.forEach(function (m) { price[m.n] = m.p; });

  var name = String(o.name || "").trim().slice(0, 60);
  var phone = String(o.phone || "").replace(/\D/g, "");
  var items = Array.isArray(o.items) ? o.items : [];
  var rid = String(o.rid || "").replace(/[^\w-]/g, "").slice(0, 64);

  if (name.length < 2) fail_("Please enter your name (at least 2 characters).");
  if (phone.length !== 10) fail_("Please enter a valid 10-digit phone number.");
  if (!items.length || items.length > 30) fail_("Your cart is empty.");

  // Payment option (no consent checkbox required)
  var payment = o.payment === "Counter Pay" ? "Counter Pay" : "Online Pay";
  var paymentStatus = payment === "Counter Pay" ? "Pending (Counter)" : "Pending (Online)";

  // Table comes silently from QR link. Blank = Takeaway.
  var t = String(o.table || "").replace(/\D/g, "");
  var table = "Takeaway";
  if (t !== "") {
    var tn = parseInt(t, 10);
    if (tn >= 1 && tn <= MAX_TABLE) table = tn;
    else fail_("Invalid table link. Please scan the QR code again.");
  }

  var cache = CacheService.getScriptCache();

  // Prevent duplicate orders from double-tap / retry
  if (rid) {
    var done = cache.get("rid_" + rid);
    if (done) return JSON.parse(done);
  }

  // Per-phone hourly rate limit (spam protection)
  var key = "rl_" + phone;
  var count = parseInt(cache.get(key) || "0", 10);
  if (count >= MAX_ORDERS_PER_HOUR) fail_("Too many orders from this number. Please try again later.");

  var lines = [];
  var total = 0;
  items.forEach(function (it) {
    var q = parseInt(it.qty, 10);
    var nm = String(it.name || "");
    if (!price.hasOwnProperty(nm) || !(q >= 1 && q <= 20)) fail_("Menu has changed. Please refresh the page.");
    var amt = price[nm] * q;
    lines.push({ n: nm, q: q, a: amt });
    total += amt;
  });

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  var id;
  try {
    var sh = ensureOrdersSheet_();
    var rowNum = sh.getLastRow() + 1;
    id = "CA" + (1000 + sh.getLastRow());
    var itemsText = lines.map(function (l) { return l.n + " x " + l.q; }).join(", ");
    sh.appendRow([
      new Date(),
      id,
      table,
      safeCell_(name),
      phone,
      safeCell_(itemsText),
      total,
      "New",
      payment,
      paymentStatus,
      "",
      "",
      rid
    ]);
    // Keep Phone column as plain text
    sh.getRange(rowNum, 5).setNumberFormat("@").setValue(phone);
  } finally {
    lock.releaseLock();
  }

  cache.put(key, String(count + 1), 3600);

  try {
    var to = OWNER_EMAIL || Session.getEffectiveUser().getEmail();
    var body =
      "Table: " + table +
      "\nName: " + name +
      "\nPhone: " + phone +
      "\nPayment: " + payment + " (" + paymentStatus + ")" +
      "\n\n" +
      lines.map(function (l) { return l.n + " x " + l.q + " = Rs " + l.a; }).join("\n") +
      "\n\nTotal: Rs " + total;
    MailApp.sendEmail(to, "New Order " + id + " (Table " + table + " | " + payment + ")", body);
  } catch (err) {
    Logger.log("Email fail: " + err);
  }

  // Never send the table number back to the customer
  var result = { ok: true, id: id, lines: lines, total: total };
  if (rid) cache.put("rid_" + rid, JSON.stringify(result), 300);
  return result;
}

function recordPayment_(o) {
  var orderId = String(o.id || "").trim().slice(0, 32);
  if (!orderId) fail_("Missing Order ID.");

  var paymentStatus = o.paymentStatus === "Paid" ? "Paid" : "Pending (Online)";
  var paymentMethod = safeCell_(String(o.paymentMethod || "").slice(0, 40));
  var paymentRef = String(o.paymentRef || "").replace(/[^\w-]/g, "").slice(0, 64);

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = ensureOrdersSheet_();
    var rows = sh.getDataRange().getValues();
    var found = false;
    for (var i = rows.length - 1; i >= 1; i--) {
      if (String(rows[i][1]) === orderId) {
        sh.getRange(i + 1, 10, 1, 3).setValues([[
          paymentStatus,
          paymentMethod,
          paymentRef
        ]]);
        found = true;
        break;
      }
    }
    if (!found) fail_("Order not found.");
  } finally {
    lock.releaseLock();
  }

  return { ok: true, id: orderId, paymentStatus: paymentStatus };
}
