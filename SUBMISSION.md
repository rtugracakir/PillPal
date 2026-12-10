# Devpost submission kit

## Name
PillPal: Snap, check and remember your medicines

## Tagline (short)
Photograph a medicine box and get FDA-backed interaction warnings in plain language, plus reminders and a doctor-ready summary.

## Track
Healthcare & Environmental

## Inspiration
*(Write your own personal story here. Judges remember it. E.g. "My grandmother takes 7 medicines from 4 different doctors. Last year…")*

## What it does
PillPal turns a photo of a medicine box into a checked, organized medication list. It identifies the active ingredients (even from non-US brands), checks every pair of medicines against official FDA drug labels, and shows each warning together with the exact label sentence it came from. AI then explains each warning in plain English or Turkish and suggests what to ask your doctor. PillPal also gives you a daily dose checklist, notifications, calendar reminders and a printable one-page summary for doctor visits. Everything stays on your phone.

## How we built it
- Next.js 16 + React 19 + TypeScript, installable as a PWA
- openFDA Drug Label API as the source of truth for interactions
- A deterministic interaction engine (TypeScript, unit tested) that searches each label's interactions, contraindications and warnings sections for the other drug's name, brand names and pharmacologic class, using a synonym map (e.g. "Vitamin K Antagonist" → "blood thinners")
- Claude (Anthropic) vision to read packaging and map brands to generic names, and Claude text to rewrite label excerpts in plain language. The AI never creates warnings, it only explains them.
- localStorage for privacy, plus .ics generation for calendar reminders

## Challenges we ran into
- FDA labels describe interactions inconsistently: sometimes by drug name, sometimes by class ("NSAIDs", "drugs that increase bleeding risk"). We built a class-to-wording synonym map.
- Brands differ by country. The vision model maps them to US generic names, and the user confirms them before saving.
- Keeping the AI honest: we send it only the evidence and validate its output against the finding IDs.

## Accomplishments we're proud of
- Every warning is traceable to an official source.
- Works without an account, and without AI if needed.
- Bilingual (EN/TR) from day one.

## What we learned
*(fill in)*

## What's next
Max-daily-dose checks, encrypted caregiver sharing, and non-US drug databases.

## Built with
nextjs, react, typescript, openfda, anthropic-claude, pwa, vercel

---

# 3-minute demo video script

| Time | Show | Say |
|---|---|---|
| 0:00–0:20 | Photo of a real pill organizer / a grandparent's meds (no faces needed) | "1 in 3 older adults takes 5+ medicines. Nobody sees the whole list. PillPal fixes that in one photo." |
| 0:20–0:55 | Phone: Add medicine → take photo of a real box (e.g. ibuprofen) → confirm screen | "I snap the box. PillPal reads it, even foreign brands, and finds the active ingredient. I confirm and pick when I take it." |
| 0:55–1:40 | Safety tab: red banner, tap a finding, open "Show FDA label text" | "Instantly: ibuprofen + warfarin, higher bleeding risk. This isn't the AI guessing. Here's the exact sentence from the FDA label, with a link to the full label." |
| 1:40–2:05 | Switch language to Türkçe | "Explanations work in English and Turkish, for families like mine." |
| 2:05–2:30 | Today tab: tick doses, enable reminders, Add to calendar | "Daily checklist, notifications, and calendar reminders that work even when the app is closed." |
| 2:30–2:50 | Report tab → Print / Save as PDF | "Before a doctor visit: one page with everything." |
| 2:50–3:00 | Logo + GitHub URL | "No account, data stays on your phone. PillPal." |

Tips: record your phone screen (iOS: Control Center → Screen Recording; Android: Quick settings → Screen record), keep it under 3:00, upload to YouTube as *Unlisted* with embedding allowed.
