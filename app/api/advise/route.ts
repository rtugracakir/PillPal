import { NextResponse } from "next/server";
import { askClaude, extractJson, hasAiKey } from "@/lib/anthropic";
import { detectRedFlags } from "@/lib/symptoms";
import type { AdviceOption, Verdict } from "@/lib/types";

// "What can I take for my sore throat?" — reasons ONLY over the medicines the
// user already has, using their FDA "uses" text and known interactions, which the
// browser sends along. Never suggests medicines outside the list or doses.

interface MedIn {
  id: string;
  name: string;
  ingredients: string[];
  uses?: string;
  rxOnly?: boolean;
  matched?: string;
  interactions?: string[];
  takenToday?: string[];
  expired?: boolean;
}

const SYSTEM = (lang: "en" | "tr") => `You help someone decide which of the medicines they ALREADY HAVE at home may fit a minor symptom, using official FDA label text. You are careful, calm and brief.
Input: the symptom in the user's words, and their medicines with each one's FDA "uses" text, whether it's prescription-only in the US, known interactions with their other medicines, and doses already taken today.
Rules:
- Only discuss medicines in the list. Never recommend buying or adding another medicine.
- A medicine is "suitable" only if its uses text supports the symptom AND it has no important interaction with their other medicines. Quote the supporting phrase from the uses text in "labelQuote" (verbatim, short).
- Use "caution" if it fits but has an interaction, is prescription-only (then say: only if a doctor prescribed it for this), or a dose was already taken today. Use "avoid" for any medicine marked expired. Use "avoid" if an interaction makes it a poor choice, explaining in simple words. Use "not_for_this" for medicines that clearly don't treat this symptom; include only ones a person might wrongly reach for (e.g. an antibiotic for a sore throat, which needs a doctor's diagnosis). Omit irrelevant ones.
- Never give doses, numbers of tablets or schedules: say "follow the package directions or your prescription".
- Never tell them to stop or change a prescribed medicine.
- If anything sounds like an emergency or needs a doctor (breathing trouble, chest pain, can't swallow, very high fever, severe or lasting symptoms, symptoms in a baby, pregnancy), set "urgent": true when it is an emergency and list it in "redFlags".
- "seeDoctorIf": 2-4 short, specific warning signs for this symptom.
- "summary": one or two plain sentences answering their question. If none of their medicines fit, say so and suggest asking a pharmacist.
Write all text in ${lang === "tr" ? "Turkish" : "English"} (keep labelQuote in its original English).
Reply with JSON only:
{"urgent":false,"redFlags":[],"summary":"","options":[{"medId":"","verdict":"suitable|caution|avoid|not_for_this","reason":"","labelQuote":""}],"seeDoctorIf":[]}`;

const VERDICTS: Verdict[] = ["suitable", "caution", "avoid", "not_for_this"];

export async function POST(req: Request) {
  let body: { symptom?: string; lang?: string; meds?: MedIn[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const lang = body.lang === "tr" ? "tr" : "en";
  const symptom = (body.symptom || "").trim().slice(0, 500);
  if (!symptom) return NextResponse.json({ error: "Empty" }, { status: 400 });
  const redFlags = detectRedFlags(symptom, lang);
  if (!hasAiKey()) return NextResponse.json({ ai: false, redFlags });

  const meds = (body.meds ?? []).slice(0, 30).map((m) => ({
    id: String(m.id),
    name: String(m.name).slice(0, 80),
    ingredients: (m.ingredients ?? []).slice(0, 6),
    uses: (m.uses ?? "").slice(0, 1200) || "unknown (no FDA label found)",
    prescriptionOnlyInUS: Boolean(m.rxOnly),
    interactionsWithOtherMeds: (m.interactions ?? []).slice(0, 5),
    dosesTakenToday: m.takenToday ?? [],
    expired: Boolean(m.expired),
  }));

  try {
    const reply = await askClaude({
      system: SYSTEM(lang),
      content: [{ type: "text", text: JSON.stringify({ symptom, now: new Date().toTimeString().slice(0, 5), medicines: meds }) }],
      maxTokens: 1800,
    });
    const p = extractJson<{ urgent?: boolean; redFlags?: string[]; summary?: string; options?: AdviceOption[]; seeDoctorIf?: string[] }>(reply);
    const ids = new Set(meds.map((m) => m.id));
    const options = (p.options ?? [])
      .filter((o) => o && ids.has(o.medId) && VERDICTS.includes(o.verdict))
      .map((o) => ({ medId: o.medId, verdict: o.verdict, reason: String(o.reason ?? ""), labelQuote: o.labelQuote ? String(o.labelQuote) : undefined }));
    return NextResponse.json({
      ai: true,
      urgent: Boolean(p.urgent) || redFlags.length > 0,
      redFlags: [...new Set([...redFlags, ...(p.redFlags ?? [])])],
      summary: String(p.summary ?? ""),
      options,
      seeDoctorIf: (p.seeDoctorIf ?? []).map(String).slice(0, 5),
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message, ai: false, redFlags }, { status: 502 });
  }
}
