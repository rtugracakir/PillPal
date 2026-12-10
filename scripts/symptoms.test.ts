import { test } from "node:test";
import assert from "node:assert/strict";
import { detectRedFlags, matchSymptom, symptomTerms } from "../lib/symptoms.ts";
import { findInteractions } from "../lib/interactions.ts";
import type { DrugLabel, Medication } from "../lib/types.ts";

const L = (ingredient: string, uses: string, otc = true, extra: Partial<DrugLabel> = {}): DrugLabel => ({
  ingredient, found: true, genericNames: [ingredient.toUpperCase()], brandNames: [], classes: [], sections: {}, fetchedAt: 0, uses, otc, ...extra,
});
const med = (id: string, ing: string): Medication => ({ id, name: id, ingredients: [ing], times: [], addedAt: 0 });

const labels: Record<string, DrugLabel> = {
  acetaminophen: L("acetaminophen", "Pain reliever/fever reducer. Uses temporarily relieves minor aches and pains due to: the common cold, headache, backache, toothache, sore throat. temporarily reduces fever"),
  ibuprofen: L("ibuprofen", "Pain reliever/fever reducer. Uses temporarily relieves minor aches and pains due to: headache, toothache, backache, menstrual cramps, the common cold. temporarily reduces fever", true, {
    classes: ["Nonsteroidal Anti-inflammatory Drug [EPC]"],
    sections: { ask_doctor_or_pharmacist: "Ask a doctor or pharmacist before use if you are taking a prescription drug for anticoagulation (thinning the blood)." },
  }),
  warfarin: L("warfarin", "Warfarin is indicated for prophylaxis and treatment of venous thrombosis.", false, { classes: ["Vitamin K Antagonist [EPC]"] }),
  famotidine: L("famotidine", "Acid reducer. Uses relieves heartburn associated with acid indigestion and sour stomach"),
};

test("Turkish sore throat maps to label wording", () => {
  const t = symptomTerms("boğazım ağrıyor");
  assert.ok(t.specific.includes("sore throat"));
  assert.ok(t.general.includes("pain"));
  assert.ok(symptomTerms("çok ağrım var").specific.includes("pain"));
});

test("sore throat → acetaminophen specific, ibuprofen general but flagged with warfarin", () => {
  const meds = [med("p", "paracetamol"), med("i", "ibuprofen"), med("w", "warfarin"), med("f", "famotidine")];
  const findings = findInteractions(meds, labels);
  const r = matchSymptom("boğazım ağrıyor", meds, labels, findings);
  assert.equal(r[0].medId, "p");
  assert.equal(r[0].term, "sore throat");
  const ibu = r.find((x) => x.medId === "i")!;
  assert.ok(ibu.findings.length > 0);
  assert.equal(ibu.strength, "general");
  assert.ok(!r.some((x) => x.medId === "w"));
  assert.ok(!r.some((x) => x.medId === "f"));
});

test("heartburn in Turkish finds famotidine only", () => {
  const meds = [med("p", "acetaminophen"), med("f", "famotidine")];
  const r = matchSymptom("midem yanıyor", meds, labels, []);
  assert.deepEqual(r.map((x) => x.medId), ["f"]);
});

test("red flags", () => {
  assert.deepEqual(detectRedFlags("boğazım ağrıyor ve yutkunamıyorum", "tr"), ["Yutkunamama"]);
  assert.ok(detectRedFlags("ateşim 40 derece", "tr").length === 1);
  assert.equal(detectRedFlags("boğazım ağrıyor", "tr").length, 0);
  assert.equal(detectRedFlags("I have chest pain", "en")[0], "Chest pain or tightness");
});
