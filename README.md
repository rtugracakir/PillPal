# 📦 Kutu: your medicine cabinet, with sources

<p align="center"><img src="docs/demo.gif" alt="Kutu demo: today view, cabinet, FDA-sourced warnings, what can I take, family QR and doctor report" width="100%"></p>

<p align="center"><b><a href="https://rtugracakir.github.io/PillPal/">Open the app</a></b> · <a href="https://github.com/rtugracakir/PillPal/releases/latest">Android APK</a> · <a href="docs/Kutu-demo.mp4">▶ Watch the narrated video</a></p>

**Photograph your medicine boxes. Kutu tells you what's safe to take, what clashes, and what has expired. Every warning shows the exact sentence from the official FDA label it came from.**

*Kutu* means "box" in Turkish: the thing you photograph.

Built for **GenHacks 2026** · Track: **Healthcare & Environmental**

---

## The problem

- Older adults often take many medicines prescribed by different doctors, and nobody sees the whole list.
- Families keep a drawer full of half-used boxes: some expired, some with the same active ingredient under different brand names (e.g. *Parol* and a cold & flu sachet both contain paracetamol).
- More and more people ask general AI chatbots about their health. But a chatbot doesn't know what's in your cabinet, and it can't show where its answer came from.

## What makes Kutu different

| | Typical pill-reminder / cabinet apps | General AI chatbots | **Kutu** |
|---|---|---|---|
| Source for each warning | Proprietary database or AI text | None | **Exact FDA label sentence + link** |
| AI's role | Writes the content | Writes everything | **Only reads boxes & rewrites; never invents a warning** |
| Knows what you own | ✓ | ✗ | ✓ |
| "What can I take for…?" from *your* cabinet, filtered by *your* interactions | Rare | ✗ | ✓ |
| Non-US boxes (e.g. Turkish brands) | Mostly local DB only | ✓ (unverified) | ✓ mapped to US generic, then checked |
| Sharing with family | Account / cloud | ✗ | **QR code; data lives in the link, no server** |
| Account required | Usually | Usually | **No** |

## Features

- 📷 **Scan a whole drawer.** One photo, many boxes: names, active ingredients and **expiry dates** read automatically. You confirm before anything is saved.
- 🛡️ **Interaction check with receipts.** Each pair of medicines is checked against official FDA labels (openFDA) by drug name, brand name and pharmacologic class ("NSAIDs", "blood thinners"…). Every finding quotes the label and links to DailyMed.
- ♻️ **Hidden duplicates.** Flags two products with the same active ingredient, a common cause of accidental paracetamol overdose.
- 💬 **"What can I take?"** Type or *say* "my head hurts". Kutu looks only at your own cabinet and shows which medicines' labels list that use. It marks options that clash with your daily medicines or have expired, and lists warning signs that need a doctor (difficulty breathing, can't swallow, very high fever…).
- ⏰ **Daily doses.** Checklist, browser notifications and calendar export (.ics) so reminders work even when the app is closed.
- 👨‍👩‍👧 **Set up a parent's phone.** Enter the list on your phone and let them scan a QR code. The list is compressed into the link's `#fragment`, so it never reaches any server.
- 🔊 **Accessible.** Voice input, read-aloud answers, large-text mode, English and Turkish.
- 🖨️ **Doctor report.** One printable page: medicines, schedule, expiry and flagged interactions.
- 🔒 **Private.** No account. Data stays on the device, with JSON backup/restore. Installable as a PWA.

## How it works

```
Phone (Next.js PWA, localStorage)
 ├─ /api/identify  Claude vision: photo → [{name, ingredients (US generic), strength, expiry}]
 ├─ /api/label     openFDA label → interactions/warnings/uses sections (cached 7 days)
 ├─ lib/interactions.ts  deterministic pairwise search over label text (unit tested)
 ├─ lib/symptoms.ts      symptom (EN/TR) → label "Uses" matching + red-flag detection (unit tested)
 ├─ /api/explain   Claude: label excerpts → plain language (can't add findings)
 └─ /api/advise    Claude: refines "what can I take" using only your cabinet + evidence
```

Warnings come from deterministic, tested code. AI is used for reading messy packaging and for plain-language wording. Without an API key the app still works: you type names and see label text directly.

**Stack:** Next.js 16, React 19, TypeScript, openFDA, Anthropic Claude API, Web Speech API, CompressionStream, `qrcode`.

## Install on your phone

- **Web app (iPhone & Android):** open **https://rtugracakir.github.io/PillPal/** → Share → *Add to Home Screen*. It opens full-screen with its own icon.
- **Android app:** download **Kutu.apk** from the [latest release](https://github.com/rtugracakir/PillPal/releases/latest) and open it (allow "install unknown apps" when asked).

Both are built automatically by GitHub Actions on every push. They run without a server: openFDA is called straight from the phone. For photo recognition and plain-language explanations, paste your own Anthropic API key in *Settings*. It's stored only on the device.

## Run it

```bash
npm install
cp .env.example .env.local   # add ANTHROPIC_API_KEY
npm run dev                  # http://localhost:3000
npm test                     # 15 tests: interactions, symptoms, expiry
```

Tap **"Load demo list"** to see a realistic cabinet: warfarin, sertraline, atorvastatin, Parol, Advil and an expired cold & flu sachet.

## Deploy with a server key (optional)

For a public demo where visitors don't need their own key: import the repo at vercel.com/new and add `ANTHROPIC_API_KEY`. The app detects the server and uses it automatically.

`npm run build:static` builds the server-less version into `out/` (used for GitHub Pages and the Android app).

## Limitations

- Kutu only knows what US FDA labels say. Ingredients not sold in the US are shown as "not checked".
- Text matching can miss unusually worded interactions or flag a mention that isn't relevant, so every finding shows its source for a human to judge.
- Kutu is an information tool, not medical advice. It never gives doses and never tells anyone to stop a prescribed medicine.

## License

MIT
