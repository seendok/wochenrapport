# Wochen-Rapport – Rapporto settimanale

A small web app for filling out the weekly work report (*Wochen-Rapport*) **in Italian** on an iPhone. It translates the report **into German** with DeepL, creates an **A4 PDF** like the paper form and sends it to **rapport@alne.ch** via Gmail.

- No accounts, no database, no tracking. Report data exists only in the browser's memory and disappears when the page is refreshed or closed.
- No build step: plain HTML/CSS/JavaScript. The only library is **jsPDF**, stored in the repo.
- The **frontend** runs on **GitHub Pages**. Translation goes through a small **Cloudflare Worker**, so the DeepL key never reaches the browser.

```
wochenrapport/
├── README.md
├── docs/                      ← the website (published by GitHub Pages)
│   ├── index.html
│   ├── manifest.webmanifest   ← PWA (add to home screen)
│   ├── sw.js                  ← service worker (caches app files only, never report data)
│   ├── css/style.css
│   ├── js/
│   │   ├── config.js          ← ★ the only file you edit: Worker URL + recipient
│   │   ├── app.js             ← form, validation, totals, preview, workflow
│   │   ├── translate.js       ← calls the Worker
│   │   ├── pdf.js             ← A4 PDF layout (auto row heights, page fitting)
│   │   └── share.js           ← iPhone share sheet, download, Gmail compose
│   ├── vendor/jspdf.umd.min.js  (jsPDF 4.2.1, MIT)
│   └── icons/
└── worker/                    ← Cloudflare Worker (DeepL proxy)
    ├── src/index.js
    └── wrangler.toml
```

---

## 1. Get a DeepL API key

1. Go to <https://www.deepl.com/pro-api> and create an **API** account. Choose **DeepL API Free** (500,000 characters a month, which is much more than enough) or **DeepL API Pro**.
2. In your DeepL account, open **API Keys** and copy the key. Free keys end in `:fx`, and the Worker picks the right DeepL server on its own.

> Privacy: the app sends DeepL only the workplace, work descriptions and remarks. It never sends the name, dates or hours. DeepL Free and Pro have different data-handling terms, so check DeepL's current terms. If the reports are confidential, Pro is the safer choice.

## 2. Upload the project to GitHub

**Using the website (no tools needed):**

1. Sign in at <https://github.com>, click **+ → New repository** and name it e.g. `wochenrapport`. Choose **Public**: GitHub Pages is free for public repos. The repo contains no secrets.
2. Click **uploading an existing file**, then drag in the **contents** of the `wochenrapport` folder (`README.md`, `docs`, `worker`), keeping the folder structure.
3. Click **Commit changes**.

**Using git:**

```bash
cd wochenrapport
git init && git add . && git commit -m "Wochen-Rapport app"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/wochenrapport.git
git push -u origin main
```

## 3. Enable GitHub Pages

1. In the repo, open **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **Deploy from a branch**.
3. For **Branch**, choose `main` and the folder **`/docs`**, then click **Save**.
4. After about 1 minute the site is live at
   `https://YOUR-USERNAME.github.io/wochenrapport/`

## 4. Set up the translation Worker (Cloudflare, free)

### Option A – in the browser (easiest)

1. Create a free account at <https://dash.cloudflare.com>.
2. Go to **Workers & Pages → Create → Create Worker**. Name it `wochenrapport-translate` and click **Deploy**.
3. Click **Edit code**. Delete everything in the editor, paste the full contents of `worker/src/index.js` and click **Deploy**.
4. Go to the Worker's **Settings → Variables and Secrets → Add** and add these:

   | Type   | Name              | Value                                            |
   |--------|-------------------|--------------------------------------------------|
   | Secret | `DEEPL_API_KEY`   | your DeepL key                                   |
   | Text   | `ALLOWED_ORIGINS` | `https://YOUR-USERNAME.github.io` (no path, no `/` at the end) |
   | Text   | `SWISS_SPELLING`  | `true` (writes "ss" instead of "ß")              |

   Click **Deploy** again.
5. Copy the Worker address shown on its page, for example
   `https://wochenrapport-translate.YOUR-SUBDOMAIN.workers.dev`

### Option B – command line (wrangler)

```bash
cd worker
# edit ALLOWED_ORIGINS in wrangler.toml first
npx wrangler login
npx wrangler secret put DEEPL_API_KEY     # paste the key when asked
npx wrangler deploy
```

### Connect the website to the Worker

On GitHub, edit `docs/js/config.js` (pencil icon), add `/translate` to the end of your Worker address, and commit:

```js
TRANSLATE_URL: "https://wochenrapport-translate.YOUR-SUBDOMAIN.workers.dev/translate",
```

**Security:** the key exists only as an encrypted Worker secret. The Worker accepts requests only from your GitHub Pages address (`ALLOWED_ORIGINS`). It limits the size of each request and keeps no logs of the texts (observability is off). Under Cloudflare's **Security → WAF → Rate limiting rules** you can also add a limit such as 30 requests per minute.

## 5. Install and test on the iPhone

1. Open `https://YOUR-USERNAME.github.io/wochenrapport/` in **Safari**.
2. Tap **Share → Add to Home Screen → Add**. The app will open full screen like a normal app.
3. Test run:
   - Enter a name, check the dates (they default to the current week, Monday to Sunday) and fill in a day. Tap **+ Aggiungi lavoro** to add a second job on the same day.
   - Type hours as `8`, `8,5`, `8.5` or `7:30`. The total updates automatically.
   - Tap **Traduci in tedesco**. A spinner appears and then the German preview.
   - Tap **PDF per E-Mail senden** and choose **Gmail**. The PDF is already attached. In the "To" field type `rapport` and choose `rapport@alne.ch` (after the first time Gmail suggests it on its own), then tap Send.
   - Also try the alternative: **1. Scarica il PDF** and then **2. Apri Gmail**. Recipient, subject and text are already filled in. Tap 📎 and attach the PDF from **Files → Downloads**.
   - Refresh the page. Everything should be empty.

### About sending e-mail (important)

A website cannot send an e-mail on its own. The app never claims that anything was sent, because your father always taps **Send** in Gmail himself. There are two ways, and each has one limitation:

| Way | PDF attached automatically | Recipient + subject filled in |
|---|---|---|
| **PDF per E-Mail senden** (iPhone share sheet → Gmail) | ✅ | ❌ iOS doesn't let a website set these. Type `rapport` and Gmail suggests the address. A "Copia indirizzo" button is there too. |
| **Alternative**: download + **Apri Gmail** | ❌ attach with 📎 from Downloads | ✅ |

On a computer, or wherever file sharing isn't supported, the main button automatically downloads the PDF and opens Gmail with everything filled in.

## 6. Updating

- Change the recipient in `docs/js/config.js` (`RECIPIENT`).
- After changing any file in `docs/`, increase `VERSION` in `docs/sw.js` (e.g. `v1.0.1`) so phones load the new version.

## 7. What was tested

- **Browser:** automated tests in Chromium with iPhone 13 emulation and at 320 px width. They cover required fields, invalid hours, multiple jobs per day, daily and weekly totals, the bottom bar hiding while typing, and no horizontal scrolling. They also check that only the texts to translate are sent (not the name, dates or hours), that a failed translation shows an error, that the Italian is kept after going back, that sharing produces a real PDF with the right file name and subject, the Gmail links, and that nothing is stored in local/session storage, cookies or IndexedDB and everything is gone after refreshing.
- **PDF:** a normal week fits on one A4 page. An extreme week (28 jobs with very long descriptions) wraps cleanly onto several pages, repeats the header and never cuts text off.
- **Worker:** unit tests with a simulated DeepL. They cover the translation, the Free/Pro server choice, Swiss spelling, blocking other websites, size limits and DeepL error/quota handling.
- **Not tested here:** real Safari/WebKit on an iPhone, the real share sheet and Gmail, and live DeepL translation (no DeepL key was available while building this). Please do the iPhone test run in section 5 once.

## Privacy summary

- Report data lives only in JavaScript memory. Nothing is written to `localStorage`, `sessionStorage`, cookies or IndexedDB.
- The service worker caches only the app's own files, never reports or translations.
- No analytics, no external fonts, no CDNs. The page sends no referrer and is marked `noindex`.
