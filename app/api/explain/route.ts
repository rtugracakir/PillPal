import { NextResponse } from "next/server";
import { askClaude, extractJson, hasAiKey } from "@/lib/anthropic";
import type { Explanation, Finding } from "@/lib/types";

// Rewrites label-backed findings in plain language. The model is only allowed
// to explain the evidence we send; it does not add new interactions.

const SYSTEM = (lang: string) => `You are a careful pharmacist writing for a patient or caregiver with no medical background.
You receive medication-safety findings. Each finding includes exact excerpts from official FDA drug labels.
For each finding write:
- "title": max 8 words, e.g. "Higher bleeding risk".
- "explanation": 1-2 short sentences: what could happen and why, based ONLY on the excerpts.
- "whatToDo": 1 short sentence of practical, non-alarming advice. Never tell them to stop a prescribed medicine on their own; tell them to talk to their doctor or pharmacist. Mention urgent warning signs only if the excerpt supports it.
Do not invent interactions, doses or facts that are not in the excerpts. Use simple words.
Write in ${lang === "tr" ? "Turkish" : "English"}.
Reply with JSON only: {"items":[{"id":"","title":"","explanation":"","whatToDo":""}]}`;

export async function POST(req: Request) {
  if (!hasAiKey()) return NextResponse.json({ items: [], ai: false });
  let body: { lang?: string; meds?: { name: string; ingredients: string[] }[]; findings?: Finding[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const findings = (body.findings ?? []).slice(0, 15);
  if (!findings.length) return NextResponse.json({ items: [], ai: true });

  const payload = {
    medications: (body.meds ?? []).slice(0, 30),
    findings: findings.map((f) => ({
      id: f.id,
      kind: f.kind,
      between: [f.ingredientA, f.ingredientB],
      severity: f.severity,
      excerpts: f.evidence.map((e) => ({ fromLabelOf: e.source, section: e.section, text: e.excerpt.slice(0, 600) })),
    })),
  };

  try {
    const reply = await askClaude({
      system: SYSTEM(body.lang === "tr" ? "tr" : "en"),
      content: [{ type: "text", text: JSON.stringify(payload) }],
      maxTokens: 2500,
    });
    const parsed = extractJson<{ items?: Explanation[] }>(reply);
    const ids = new Set(findings.map((f) => f.id));
    const items = (parsed.items ?? []).filter((i) => i && ids.has(i.id));
    return NextResponse.json({ items, ai: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
