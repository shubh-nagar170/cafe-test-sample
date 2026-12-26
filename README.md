# ChaiApp Cafe ☕

Mobile-first cafe ordering website — plain HTML, CSS aur JS (koi framework nahi, koi extra package nahi), Vercel pe deploy karne ke liye ready.

## Folder Structure

```text
.
├── index.html              # Main cafe page (semantic HTML, SEO, OG tags)
├── 404.html                # Branded 404 page
├── css/
│   └── style.css           # Saari styling, animations, skeleton, mobile-first layout
├── js/
│   ├── config.js           # Client ki public details (build-config.mjs se generate hota hai)
│   └── app.js              # Menu API, fallback, table system, cart, order flow, animations
├── assets/
│   ├── icons/favicon.svg   # Kulhad favicon
│   └── images/             # Cafe hero aur menu photos yahan rakho
├── backend/
│   └── Code.gs             # Apna existing Google Apps Script file yahan rakho (edit mat karna)
├── scripts/
│   └── build-config.mjs    # Env vars se js/config.js banata hai
├── tests/
│   └── app.test.mjs        # Table system, XSS, rid, aur order payload tests
├── package.json
├── vercel.json             # Strict CSP aur security headers
├── .env.example            # Public env variable placeholders
├── .gitignore
├── robots.txt
└── README.md
```

> **Note:** Is repo mein `backend/Code.gs` blank folder ke saath chhoda gaya hai kyunki source file is workspace mein nahi thi. Apna existing `Code.gs` bina badle `backend/Code.gs` mein paste/copy kar do.

---

## 1. Local Run (Apne computer par chalana)

1. Config build karo (optional — defaults ke saath `js/config.js` bana dega):
   ```bash
   npm run build
   ```
2. Local server chalao:
   ```bash
   npx serve .
   ```
3. Browser mein kholo:
   - Normal (Demo mode agar `API_URL` khali ho): `http://localhost:3000`
   - QR Table test: `http://localhost:3000/?table=3`
   - Birthday offer direct link: `http://localhost:3000/#offer`

Automated tests chalane ke liye:
```bash
npm test
```

---

## 2. Environment Variables (`.env`)

`.env.example` ko reference ki tarah dekho. Ye **saari PUBLIC values** hain jo browser mein `js/config.js` ke through jaati hain:

| Variable | Kya hai | Default |
|---|---|---|
| `API_URL` | Google Apps Script Web App `/exec` URL (khali = Demo Mode) | `""` |
| `UPI_ID` | Cafe ka UPI ID (receipt pe pay button ke liye) | `""` |
| `WHATSAPP` | WhatsApp number `91` ke saath (bina `+` ya space) | `"91XXXXXXXXXX"` |
| `CAFE_NAME` | Cafe ka naam | `"ChaiApp"` |

> **Security rule:** Kabhi bhi koi secret key, password, token ya private credential frontend `.env` ya `config.js` mein mat daalo.

Local testing ke liye agar custom values chahiye to terminal se pass karo:
```powershell
# PowerShell
$env:CAFE_NAME="Mera Chai Cafe"; $env:UPI_ID="meracafe@upi"; npm run build
```

Baaki client details (about, tagline, address, timings, phone, instagram, offerText, formLink, mapLink, fallback menu) `scripts/build-config.mjs` ke `DEFAULT_CONFIG` mein update karo aur `npm run build` chalao.

---

## 3. Code.gs ko Google Apps Script mein kaise lagayein

1. Apni Google Sheet kholo jismein Menu aur Orders tabs hain.
2. Menu se **Extensions → Apps Script** pe jao.
3. `backend/Code.gs` ka poora code copy karke Apps Script editor mein paste karo aur **Save** karo.
4. Upar right mein **Deploy → New deployment** click karo.
5. Type select karo: **Web app**.
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
6. **Deploy** pe click karo aur permissions allow karo.
7. Jo `/exec` URL mile (jaise `https://script.google.com/macros/s/.../exec`), use copy karke `API_URL` env variable mein daalo.

Backend contract jo frontend expect karta hai:
- `GET {apiUrl}?action=menu` → `{ menu: [ { c, n, d, p, i, img } ] }`
- `POST {apiUrl}` (`Content-Type: text/plain`, taaki preflight na ho)
  - Body: `{ name, phone, table, consent, rid, items: [ { name, qty } ] }`
  - Response: `{ ok, id, lines: [ { n, q, a } ], total }` ya `{ error }`

---

## 4. Vercel Deploy Steps

1. Ye folder GitHub repository pe push karo (`.env` aur `node_modules/` `.gitignore` mein hain).
2. [Vercel](https://vercel.com) pe login karke **Add New → Project** click karo aur repo select karo.
3. Build settings (automatically `vercel.json` se pick hongi):
   - **Framework Preset:** `Other`
   - **Build Command:** `npm run build`
   - **Output Directory:** `.`
4. **Environment Variables** section mein add karo:
   - `API_URL` (Apps Script `/exec` URL)
   - `UPI_ID` (optional)
   - `WHATSAPP`
   - `CAFE_NAME`
5. **Deploy** click karo!
6. Deploy ke baad Vercel automatic HTTPS aur `vercel.json` ke saare security headers (CSP, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, frame-ancestors none, HSTS) apply kar dega.

---

## 5. Test Checklist (Deploy ke baad zaroor check karo)

- [ ] **QR Table Tests**
  - [ ] `/?table=3` kholo → refresh karo → order karo → Google Sheet mein table `3` save ho.
  - [ ] Customer ko table number kahin NA dikhe (na page, na URL bar refresh ke baad, na receipt, na browser title, na console).
  - [ ] `/?table=abc` → order Takeaway (`""`) jaye.
  - [ ] `/?table=999` → order Takeaway (`""`) jaye.
  - [ ] Bina `?table=` (fresh tab) → order Takeaway (`""`) jaye.
  - [ ] Pehle `/?table=3`, phir `/?table=12` → order mein `12` jaye (overwrite).
  - [ ] 3 ghante baad purana table expire ho kar Takeaway bane.
- [ ] **Menu & XSS**
  - [ ] Live API se menu aata hai, loading skeleton dikhta hai.
  - [ ] API block/fail hone par friendly notice aur fallback menu dikhta hai.
  - [ ] Sheet mein agar item naam/description mein `<img onerror=...>` ya `<script>` ho to wo plain text ki tarah dikhe, code run na ho.
- [ ] **Order Flow**
  - [ ] Empty naam ya <10 digit phone pe friendly Hinglish error aaye.
  - [ ] Double-tap karne par button disable rahe aur duplicate order na bane.
  - [ ] Internet band hone par offline Hinglish message aaye.
  - [ ] `API_URL` khali ho to demo mode receipt dikhe.
- [ ] **UI & Quality**
  - [ ] Mobile viewport (360px–430px) pe kulhad, bento menu, cart bar, WhatsApp button aur sheet cleanly fit hon.
  - [ ] Browser DevTools console mein **0 CSP errors**.
  - [ ] Invalid path (jaise `/kuch-bhi`) pe branded `404.html` khule.
  - [ ] Reduced motion setting on hone par animations band hon.
