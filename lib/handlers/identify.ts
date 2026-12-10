import { extractJson, type Ask, type Block, type HandlerResult, res } from "../anthropic";
import { normalizeIngredient } from "../interactions";
import type { IdentifiedMed } from "../types";
import { normalizeExpiry } from "../expiry";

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

export async function handleIdentify(body: { image?: string; text?: string }, ai: Ask | null): Promise<HandlerResult> {
  const text = (body.text || "").trim().slice(0, 200);
  const image = body.image;

  if (!ai) {
    if (text) {
      // Without AI we assume the user typed a generic name.
      const meds: IdentifiedMed[] = [{ name: text, ingredients: [normalizeIngredient(text)], confidence: "medium" }];
      return res({ medications: meds, ai: false });
    }
    return res({ error: "Photo recognition needs an Anthropic API key. You can still type the medicine name." }, 501);
  }

  const content: Block[] = [];
  if (image) {
    const m = image.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/);
    if (!m) return res({ error: "Unsupported image" }, 400);
    if (m[2].length > 7_000_000) return res({ error: "Image too large" }, 413);
    content.push({ type: "image", source: { type: "base64", media_type: m[1], data: m[2] } });
    content.push({ type: "text", text: "Identify the medicine(s) in this photo." });
  } else if (text) {
    content.push({ type: "text", text: `Product name typed by the user: ${JSON.stringify(text)}` });
  } else {
    return res({ error: "Send an image or text" }, 400);
  }

  try {
    const reply = await ai!({ system: SYSTEM, content, maxTokens: 1500 });
    const parsed = extractJson<{ medications?: IdentifiedMed[]; note?: string }>(reply);
    const medications = (parsed.medications ?? [])
      .filter((m) => m && m.name && Array.isArray(m.ingredients))
      .map((m) => ({ ...m, expires: normalizeExpiry(m.expires), ingredients: m.ingredients.map(normalizeIngredient).filter(Boolean) }))
      .slice(0, 12);
    return res({ medications, note: parsed.note, ai: true });
  } catch (e) {
    return res({ error: (e as Error).message }, 502);
  }
}
