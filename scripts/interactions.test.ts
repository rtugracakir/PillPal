import { test } from "node:test";
import assert from "node:assert/strict";
import { findInteractions, normalizeIngredient, termsFor } from "../lib/interactions.ts";
import type { DrugLabel, Medication } from "../lib/types.ts";

const label = (ingredient: string, p: Partial<DrugLabel>): DrugLabel => ({
  ingredient,
  found: true,
  genericNames: [ingredient.toUpperCase()],
  brandNames: [],
  classes: [],
  sections: {},
  fetchedAt: 0,
  ...p,
});

const med = (id: string, ingredients: string[]): Medication => ({ id, name: id, ingredients, times: [], addedAt: 0 });

// Text fragments modelled on the real FDA labels.
const labels: Record<string, DrugLabel> = {
  warfarin: label("warfarin", {
    genericNames: ["WARFARIN SODIUM"],
    brandNames: ["Coumadin"],
    classes: ["Vitamin K Antagonist [EPC]"],
    sections: {
      drug_interactions:
        "7 DRUG INTERACTIONS Concomitant use of drugs that increase bleeding risk, antibiotics, antifungals, botanical (herbal) products, and inhibitors or inducers of CYP450 enzymes may affect INR. 7.3 Drugs that Increase Bleeding Risk Examples include NSAIDs, antiplatelet agents and selective serotonin reuptake inhibitors. Closely monitor patients.",
    },
  }),
  ibuprofen: label("ibuprofen", {
    brandNames: ["Advil", "Ibuprofen Dye Free"],
    classes: ["Nonsteroidal Anti-inflammatory Drug [EPC]", "Cyclooxygenase Inhibitors [MoA]"],
    sections: {
      ask_doctor_or_pharmacist:
        "Ask a doctor or pharmacist before use if you are taking a prescription drug for anticoagulation (thinning the blood) or taking any other drug.",
    },
  }),
  naproxen: label("naproxen", {
    classes: ["Nonsteroidal Anti-inflammatory Drug [EPC]"],
    sections: { do_not_use: "Do not use right before or after heart surgery." },
  }),
  sertraline: label("sertraline", {
    genericNames: ["SERTRALINE HYDROCHLORIDE"],
    classes: ["Serotonin Reuptake Inhibitor [EPC]"],
    sections: {
      contraindications: "Use of MAOIs intended to treat psychiatric disorders with ZOLOFT or within 14 days of stopping treatment with ZOLOFT is contraindicated.",
      drug_interactions: "Drugs that interfere with hemostasis (antiplatelet agents and anticoagulants) such as aspirin, NSAIDs and warfarin increase the risk of bleeding.",
    },
  }),
  amoxicillin: label("amoxicillin", { classes: ["Penicillin-class Antibacterial [EPC]"], sections: {} }),
  acetaminophen: label("acetaminophen", { sections: { warnings: "Liver warning: may cause severe liver damage." } }),
};

test("normalizes INN names", () => {
  assert.equal(normalizeIngredient("Paracetamol"), "acetaminophen");
  assert.equal(normalizeIngredient("Ibuprofen 400 mg"), "ibuprofen");
});

test("class synonyms produce label wording", () => {
  const t = termsFor("ibuprofen", labels.ibuprofen);
  assert.ok(t.includes("nsaids"));
  assert.ok(t.includes("advil"));
  assert.ok(!t.includes("ibuprofen dye free"));
  assert.ok(termsFor("warfarin", labels.warfarin).includes("thinning the blood"));
});

test("warfarin + ibuprofen is flagged high with excerpts from both labels", () => {
  const f = findInteractions([med("w", ["warfarin"]), med("i", ["ibuprofen"])], labels);
  assert.equal(f.length, 1);
  assert.equal(f[0].kind, "interaction");
  assert.equal(f[0].severity, "high");
  assert.equal(f[0].evidence.length, 2);
  assert.match(f[0].evidence[0].excerpt, /NSAIDs/);
});

test("sertraline + warfarin found via name in sertraline label", () => {
  const f = findInteractions([med("s", ["sertraline"]), med("w", ["warfarin"])], labels);
  assert.equal(f[0].severity, "high");
  assert.ok(f[0].evidence.some((e) => e.source === "sertraline" && /warfarin/.test(e.excerpt)));
});

test("same ingredient twice is a duplicate", () => {
  const f = findInteractions([med("a", ["paracetamol"]), med("b", ["acetaminophen", "caffeine"])], labels);
  assert.equal(f[0].kind, "duplicate-ingredient");
});

test("two NSAIDs flagged as same class", () => {
  const f = findInteractions([med("a", ["ibuprofen"]), med("b", ["naproxen"])], labels);
  assert.equal(f.length, 1);
  assert.equal(f[0].kind, "duplicate-class");
});

test("antibiotic matched by class wording in warfarin label", () => {
  const f = findInteractions([med("w", ["warfarin"]), med("a", ["amoxicillin"])], labels);
  assert.equal(f.length, 1);
  assert.equal(f[0].evidence[0].term, "antibiotics");
});

test("unrelated drugs produce nothing", () => {
  const f = findInteractions([med("a", ["acetaminophen"]), med("b", ["amoxicillin"])], labels);
  assert.equal(f.length, 0);
});

test("FDA's 'Serotonin Reuptake Inhibitor' class maps to SSRI wording", () => {
  const f = findInteractions([med("s", ["sertraline"]), med("w", ["warfarin"])], labels);
  assert.equal(f[0].evidence.length, 2);
});
