# Devpost submission kit

## Name
Kutu: your medicine cabinet, with sources

## Tagline
Photograph your medicine boxes. Kutu tells you what's safe to take, what clashes and what has expired, and shows the official label sentence behind every warning.

## Track
Healthcare & Environmental

## Inspiration
*(Write your own story here. Judges remember it. Example shape: "Last winter my grandmother had a headache and took a pill from the kitchen drawer. It was an ibuprofen. She also takes a blood thinner. Nobody in the family knew that was a problem until her pharmacist told us…")*

## What it does
Kutu turns the chaos in a medicine drawer into a checked, organized cabinet. Take one photo of a drawer and it reads every box: name, active ingredients (even foreign brands) and expiry date. It checks every pair of medicines against official FDA drug labels and quotes the exact label sentence behind each warning. It also catches hidden duplicates like two products that both contain paracetamol.

When you feel unwell, you can type or say "my head hurts". Kutu looks only at what you own and shows which medicines list that use on their label. It marks the ones that clash with your daily medicines or have expired, and lists warning signs that need a doctor rather than a pill.

Families can set up a parent's phone with a QR code, and no account or server is involved. Kutu also offers daily dose reminders, calendar export, read-aloud, large text, English and Turkish, and a one-page printable report for the doctor.

## How we built it
- Next.js 16 + React 19 + TypeScript, installable as a PWA
- openFDA Drug Label API as the single source of truth for warnings and uses
- A deterministic, unit-tested engine that searches each label's interactions, contraindications, warnings and uses sections, with a class-synonym map (e.g. "Vitamin K Antagonist" → "blood thinners") and an English/Turkish symptom map
- Claude (Anthropic) vision to read packaging (including multiple boxes and expiry dates) and Claude text to rewrite evidence in plain language. The AI is never the source of a warning and its output is validated against the findings.
- Web Speech API for voice input and read-aloud
- CompressionStream + QR codes to share a list through the URL fragment with no backend storage

## Challenges
- FDA labels describe interactions inconsistently (by drug, by class, by effect).
- Brand names differ by country, so we normalize them to US generic names with user confirmation.
- Keeping the AI honest: it only sees evidence, and its output is filtered against known IDs.
- Deciding what's "safe to suggest": we never give doses, never suggest buying anything, and always surface warning signs first.

## Accomplishments
- Every warning is traceable to an official source.
- Works without an account and without a server database, and degrades gracefully without AI.
- Built for the person who actually manages the drawer: the caregiver.

## What we learned
*(fill in)*

## What's next
Maximum-daily-dose checks across products, local drug databases (e.g. Turkey's TİTCK), and pharmacist review mode.

## Built with
nextjs, react, typescript, openfda, anthropic-claude, web-speech-api, pwa, vercel

---

# 3-minute demo video script

| Time | Show | Say |
|---|---|---|
| 0:00–0:20 | A real, messy medicine drawer | "Every home has one of these. Half the boxes are expired, two contain the same drug under different names, and grandma takes a blood thinner. Meet Kutu." |
| 0:20–0:50 | One photo of the drawer → review list with expiry dates → add | "One photo, every box: name, active ingredient, expiry date. Even Turkish brands." |
| 0:50–1:30 | Safety tab → open a warning → label text + DailyMed link | "Ibuprofen plus warfarin: bleeding risk. This isn't an AI guess. Here's the exact sentence from the FDA label, with a link." |
| 1:30–2:10 | Ask tab: tap mic, say "Başım ağrıyor" / "My head hurts" → results → Read aloud | "When she has a headache, she just asks. Kutu checks only what's in her cabinet: Parol is fine, but don't combine it with the cold sachet, which has the same ingredient and is expired anyway. Ibuprofen is out because of her blood thinner." |
| 2:10–2:35 | Cabinet → "Set up a family member's phone" → QR → second phone scans | "I set it up on my phone; she scans once. No account, nothing stored on a server." |
| 2:35–2:50 | Report → Save as PDF | "Before a doctor visit: one page with everything." |
| 2:50–3:00 | Logo | "Kutu: your medicine cabinet, with sources." |

Record your phone screen, keep it under 3:00, and upload to YouTube as *Unlisted* with embedding allowed.
