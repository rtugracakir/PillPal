import { NextResponse } from "next/server";
import { askClaude, extractJson, hasAiKey } from "@/lib/anthropic";
import { normalizeIngredient } from "@/lib/interactions";
import type { IdentifiedMed } from "@/lib/types";
import { normalizeExpiry } from "@/lib/expiry";

// Turns a photo of a medicine box (or a typed brand name from any country)
// into active ingredients with US generic names, so we can look up FDA labels.

const SYSTEM = `You identify medicines for a medication-safety app.
Given a photo of medicine packaging, a blister, a prescription, a drawer or shelf with SEVERAL boxes, or a typed product name (from any country, in any language), return every distinct medicine you can read (up to 12).
Rules:
- "ingredients" must be the ACTIVE ingredients as US generic (USAN) names in lowercase English, without salt forms when a plain name exists (e.g. Turkish "Parol" -> ["acetaminophen"], "Arveles" -> ["dexketoprofen"], "Coraspin" -> ["aspirin"], "Coumadin 5 mg" -> ["warfarin"]).
- "name" is the product name as printed (brand + strength if visible).
- "strength" like "500 mg", "form" like "tablet", "capsule", "syrup".
- "expires": the expiry date printed on the package (EXP, SKT, Son Kullanma Tarihi, Verw. bis…) as "YYYY-MM", or "" if not visible. Never guess it.
- If you cannot read or are unsure, set confidence "low" and do not guess ingredients you cannot support.
- If the image is not a medicine, return an empty list.
Reply with JSON only: {"medications":[{"name":"","ingredients":[""],"strength":"","form":"","expires":"","confidence":"high|medium|low"}],"note":""}`;

export async function POST(req: Request) {
  let body: { image?: string; text?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const text = (body.text || "").trim().slice(0, 200);
  const image = body.image;

  if (!hasAiKey()) {
    if (text) {
      // Without AI we assume the user typed a generic name.
      const meds: IdentifiedMed[] = [{ name: text, ingredients: [normalizeIngredient(text)], confidence: "medium" }];
      return NextResponse.json({ medications: meds, ai: false });
    }
    return NextResponse.json(
      { error: "Photo recognition needs ANTHROPIC_API_KEY on the server. You can still type the medicine name." },
      { status: 501 },
    );
  }

  const content: Parameters<typeof askClaude>[0]["content"] = [];
  if (image) {
    const m = image.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/);
    if (!m) return NextResponse.json({ error: "Unsupported image" }, { status: 400 });
    if (m[2].length > 7_000_000) return NextResponse.json({ error: "Image too large" }, { status: 413 });
    content.push({ type: "image", source: { type: "base64", media_type: m[1], data: m[2] } });
    content.push({ type: "text", text: "Identify the medicine(s) in this photo." });
  } else if (text) {
    content.push({ type: "text", text: `Product name typed by the user: ${JSON.stringify(text)}` });
  } else {
    return NextResponse.json({ error: "Send an image or text" }, { status: 400 });
  }

  try {
    const reply = await askClaude({ system: SYSTEM, content, maxTokens: 1500 });
    const parsed = extractJson<{ medications?: IdentifiedMed[]; note?: string }>(reply);
    const medications = (parsed.medications ?? [])
      .filter((m) => m && m.name && Array.isArray(m.ingredients))
      .map((m) => ({ ...m, expires: normalizeExpiry(m.expires), ingredients: m.ingredients.map(normalizeIngredient).filter(Boolean) }))
      .slice(0, 12);
    return NextResponse.json({ medications, note: parsed.note, ai: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
