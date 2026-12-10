# 💊 PillPal

**Snap a photo of a medicine box. PillPal checks it against every other medicine you take using official FDA label data, explains any risks in plain language, reminds you to take your doses, and prints a one-page summary for your doctor.**

Built for **GenHacks 2026** · Track: **Healthcare & Environmental**

---

## The problem

Many older adults take five or more medicines prescribed by different doctors. Nobody sees the full list, boxes come in different languages and brand names, and interaction warnings are buried in long package inserts. Caregivers (often family members) end up guessing.

## What PillPal does

| Feature | How it works |
|---|---|
| 📷 **Photo → medicine** | Take a photo of a box, blister or prescription. A vision model reads it and maps any brand from any country (e.g. Turkish *Parol*) to its US generic active ingredient (*acetaminophen*). You confirm before saving. |
| 🛡️ **Interaction check with evidence** | For every pair of medicines, PillPal searches each drug's **official FDA label** (via openFDA) for the other drug's name, brand names and pharmacologic class (e.g. "NSAIDs", "blood thinners"). Every warning shows the **exact label sentence** it came from, with a link to the full label on DailyMed. |
| ♻️ **Duplicate detection** | Flags two products with the same active ingredient (a common cause of acetaminophen overdose) and two drugs from the same class. |
| 🗣️ **Plain-language explanations** | The AI rewrites the label evidence for non-experts (English or Turkish). It's only allowed to explain the evidence it receives, so it doesn't add interactions of its own. |
| ⏰ **Reminders** | Daily checklist with progress, browser notifications, and a one-tap **.ics export** that puts recurring reminders into Google, Apple or Outlook Calendar so they work even when the app is closed. |
| 🖨️ **Doctor report** | A printable one-page summary (medicines, schedule, flagged interactions). Save it as a PDF or print it. |
| 🔒 **Private by design** | No account. All data stays on the device (localStorage), with backup/restore as a JSON file. |
| 📱 **Installable** | A PWA: "Add to Home Screen" on iOS and Android. |

### Why it's trustworthy
The **detection is deterministic**: plain text search over FDA labels, covered by unit tests. AI handles only the parts where it's strongest (reading messy packaging, rewriting in plain language) and is never the source of a warning. Without an AI key the app still works fully; you type names and see the raw label text.

## Architecture

```
Browser (Next.js PWA, localStorage)
 ├─ /api/identify  → Claude vision: photo/brand name → active ingredients (JSON)
 ├─ /api/label     → openFDA drug label API → trimmed label (cached 7 days)
 ├─ lib/interactions.ts  → pairwise evidence search (runs in the browser)
 └─ /api/explain   → Claude: label excerpts → plain-language title/explanation/what to do
```

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, hand-written CSS
- **Data:** [openFDA Drug Label API](https://open.fda.gov/apis/drug/label/)
- **AI:** Anthropic Claude API (vision + text), called only from the server so the key stays secret
- **Tests:** Node's built-in test runner (`npm test`)

## Run it locally

```bash
git clone https://github.com/<you>/pillpal.git
cd pillpal
npm install
cp .env.example .env.local     # add your ANTHROPIC_API_KEY
npm run dev                    # http://localhost:3000
npm test                       # interaction engine tests
```

Try **"Load demo list"** on the first screen to see warfarin + sertraline + ibuprofen + atorvastatin.

## Deploy (free)

1. Push to GitHub.
2. Import the repo at [vercel.com/new](https://vercel.com/new).
3. Add `ANTHROPIC_API_KEY` under *Environment Variables*, then deploy.
4. Open the URL on your phone → Share → *Add to Home Screen*.

## Limitations & safety

- PillPal only knows what is written in US FDA labels. Drugs not sold in the US (e.g. metamizole) are reported as "not checked".
- Text matching can miss interactions described in unusual wording, and can occasionally flag a mention that isn't clinically relevant. Every finding shows its source so a human can judge.
- It is an information tool, not medical advice. The app says this on first launch and on every report.

## What's next

- Dose-level checks (maximum daily dose of acetaminophen across products)
- Caregiver sharing (end-to-end encrypted)
- Local drug databases (e.g. Turkey's TİTCK) for non-US medicines

## License

MIT
