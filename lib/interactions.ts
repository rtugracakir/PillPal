/**
 * Deterministic interaction finder.
 *
 * For every pair of medications, we look for the other drug's name, brand names
 * or pharmacologic class inside each drug's official FDA label (interactions,
 * contraindications, warnings…). Every finding is backed by an exact excerpt
 * from the label, so nothing is invented. The AI layer only rephrases these.
 */
import type { DrugLabel, Evidence, Finding, Medication, SectionKey, Severity } from "./types.ts";

/** International (INN) names → US names used by the FDA. */
const INN_TO_USAN: Record<string, string> = {
  paracetamol: "acetaminophen",
  "acetylsalicylic acid": "aspirin",
  salbutamol: "albuterol",
  glibenclamide: "glyburide",
  adrenaline: "epinephrine",
  noradrenaline: "norepinephrine",
  lignocaine: "lidocaine",
  frusemide: "furosemide",
  pethidine: "meperidine",
  levothyroxine: "levothyroxine",
  "valproic acid": "valproic acid",
  "sodium valproate": "valproate sodium",
  amoxycillin: "amoxicillin",
  cyclosporin: "cyclosporine",
  rifampicin: "rifampin",
  colecalciferol: "cholecalciferol",
  dipyrone: "metamizole",
};

export function normalizeIngredient(raw: string): string {
  const s = raw
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/\b\d+(\.\d+)?\s*(mg|mcg|µg|g|ml|iu|%)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return INN_TO_USAN[s] ?? s;
}

/** Class-name keywords → wording that labels commonly use. */
const CLASS_SYNONYMS: [RegExp, string[]][] = [
  [/nonsteroidal anti-?inflammatory/i, ["nsaid", "nsaids", "nonsteroidal anti-inflammatory drugs", "pain relievers/fever reducers"]],
  [/anticoagulant|vitamin k antagonist|factor xa inhibitor|thrombin inhibitor/i, ["anticoagulant", "anticoagulants", "blood thinner", "blood thinners", "thinning the blood", "anticoagulation"]],
  [/platelet aggregation inhibitor|p2y12/i, ["antiplatelet", "antiplatelet agents", "platelet inhibitors", "platelet aggregation inhibitors"]],
  [/(selective )?serotonin reuptake inhibitor/i, ["ssri", "ssris", "selective serotonin reuptake inhibitors", "serotonergic drugs", "antidepressant", "antidepressants"]],
  [/serotonin and norepinephrine reuptake inhibitor/i, ["snri", "snris", "serotonergic drugs", "antidepressant", "antidepressants"]],
  [/tricyclic antidepressant/i, ["tricyclic antidepressants", "tcas", "antidepressant", "antidepressants"]],
  [/monoamine oxidase inhibitor/i, ["maoi", "maois", "monoamine oxidase inhibitors"]],
  [/hmg-coa reductase inhibitor/i, ["statin", "statins", "hmg-coa reductase inhibitors"]],
  [/angiotensin converting enzyme inhibitor/i, ["ace inhibitor", "ace inhibitors", "angiotensin-converting enzyme inhibitors"]],
  [/angiotensin 2 receptor blocker|angiotensin ii receptor/i, ["angiotensin receptor blockers", "arb", "arbs"]],
  [/diuretic/i, ["diuretic", "diuretics"]],
  [/potassium-sparing/i, ["potassium-sparing diuretics", "potassium supplements"]],
  [/corticosteroid/i, ["corticosteroid", "corticosteroids"]],
  [/benzodiazepine/i, ["benzodiazepine", "benzodiazepines", "cns depressants"]],
  [/opioid agonist/i, ["opioid", "opioids", "opioid analgesics", "cns depressants"]],
  [/proton pump inhibitor/i, ["proton pump inhibitor", "proton pump inhibitors", "ppis"]],
  [/macrolide|penicillin-class|cephalosporin|fluoroquinolone|tetracycline-class|antibacterial/i, ["antibiotic", "antibiotics", "antibacterials"]],
  [/azole antifungal/i, ["azole antifungals", "antifungal", "antifungals"]],
  [/sulfonylurea/i, ["sulfonylurea", "sulfonylureas", "antidiabetic agents", "insulin secretagogues"]],
  [/biguanide|dipeptidyl peptidase|sglt2|insulin/i, ["antidiabetic agents", "antidiabetic drugs"]],
  [/beta adrenergic blocker/i, ["beta blocker", "beta blockers", "beta-blockers", "beta-adrenergic blocking agents"]],
  [/calcium channel blocker/i, ["calcium channel blocker", "calcium channel blockers"]],
  [/cytochrome p450 3a4 inhibitor/i, ["cyp3a4 inhibitors", "cyp3a inhibitors", "strong cyp3a4 inhibitors", "strong cyp3a inhibitors"]],
  [/cytochrome p450 3a4 inducer/i, ["cyp3a4 inducers", "cyp3a inducers"]],
  [/cytochrome p450 2c9 inhibitor/i, ["cyp2c9 inhibitors"]],
  [/cytochrome p450 2d6 inhibitor/i, ["cyp2d6 inhibitors"]],
  [/thyroid|l-thyroxine/i, ["thyroid hormones", "levothyroxine"]],
  [/antiepileptic|anticonvulsant/i, ["anticonvulsants", "antiepileptic drugs"]],
  [/atypical antipsychotic|typical antipsychotic/i, ["antipsychotic", "antipsychotics"]],
  [/histamine-1 receptor antagonist/i, ["antihistamine", "antihistamines"]],
  [/nitrate vasodilator/i, ["nitrates", "nitroglycerin"]],
  [/phosphodiesterase 5 inhibitor/i, ["pde5 inhibitors", "phosphodiesterase-5 inhibitors"]],
];

/** Classes too broad to flag as "same class" duplicates on their own. */
const BROAD_CLASS = /cytochrome|transporter|p-glycoprotein|inducer|inhibitor \[moa\]|vitamin|supplement|osmotic|standardized|allergen/i;

const SECTION_BASE: Record<SectionKey, Severity | null> = {
  boxed_warning: "high",
  contraindications: "high",
  do_not_use: "high",
  drug_interactions: null,
  warnings_and_cautions: null,
  warnings: null,
  ask_doctor_or_pharmacist: "moderate",
  ask_doctor: null,
  when_using: null,
  stop_use: null,
};

const HIGH_WORDS = /contraindicated|do not (use|take)|avoid|fatal|life-threatening|serious|bleeding|hemorrhage|haemorrhage|serotonin syndrome|respiratory depression|death|hypertensive crisis|qt prolongation|torsade/i;
const MODERATE_WORDS = /monitor|increase|decrease|adjust|caution|risk|reduce|elevat|toxicity|ask a doctor/i;

const RANK: Record<Severity, number> = { high: 3, moderate: 2, low: 1 };
export const maxSeverity = (a: Severity, b: Severity): Severity => (RANK[a] >= RANK[b] ? a : b);

function cleanClass(c: string): string {
  return c.replace(/\[(EPC|MoA|PE|CS|Chemical\/Ingredient)\]/gi, "").trim().toLowerCase();
}

/** All the words another label might use to refer to this drug. */
export function termsFor(ingredient: string, label?: DrugLabel): string[] {
  const terms = new Set<string>();
  const add = (t: string) => {
    const s = t.toLowerCase().replace(/\s+/g, " ").trim();
    if (s.length >= 3) terms.add(s);
  };
  add(ingredient);
  // "warfarin sodium" → also "warfarin"
  const firstWord = ingredient.split(" ")[0];
  if (firstWord.length >= 5) add(firstWord);

  if (label?.found) {
    for (const g of label.genericNames) {
      for (const part of g.split(/,| and /i)) {
        const p = part.trim().toLowerCase();
        if (p && p.split(" ").length <= 3) {
          add(p);
          const fw = p.split(" ")[0];
          if (fw.length >= 5) add(fw);
        }
      }
    }
    for (const b of label.brandNames) {
      const lb = b.toLowerCase().trim();
      if (lb.length < 4 || lb.split(" ").length > 2) continue;
      if (/\b(tablets?|capsules?|relief|pain|cold|flu|extra|strength|care|health|day|night)\b/.test(lb)) continue;
      add(lb);
    }
    for (const c of label.classes) {
      const cc = cleanClass(c);
      if (!/\[moa\]/i.test(c) || /cytochrome p450/i.test(c)) {
        add(cc);
        if (!cc.endsWith("s")) add(cc + "s");
      }
      for (const [re, syns] of CLASS_SYNONYMS) if (re.test(c)) syns.forEach(add);
    }
  }
  return [...terms];
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function termRegex(term: string): RegExp {
  return new RegExp(`(^|[^a-z0-9])${escapeRe(term)}([^a-z0-9]|$)`, "i");
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z0-9•(\[])|\s•\s/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function excerptAround(sentence: string, re: RegExp, max = 320): string {
  if (sentence.length <= max) return sentence;
  const m = re.exec(sentence);
  const idx = m ? m.index : 0;
  const start = Math.max(0, idx - max / 2);
  const end = Math.min(sentence.length, start + max);
  return (start > 0 ? "…" : "") + sentence.slice(start, end).trim() + (end < sentence.length ? "…" : "");
}

/** Search `label` for any of `terms`; return the strongest piece of evidence. */
export function searchLabel(label: DrugLabel, terms: string[], selfTerms: string[] = []): Evidence | null {
  if (!label.found) return null;
  const self = new Set(selfTerms);
  // Prefer specific terms (drug names) over class words: longer & non-class first is fine,
  // but we rank by severity of the sentence found.
  let best: { ev: Evidence; sev: Severity; specific: boolean } | null = null;
  const order: SectionKey[] = [
    "contraindications",
    "boxed_warning",
    "do_not_use",
    "drug_interactions",
    "warnings_and_cautions",
    "ask_doctor_or_pharmacist",
    "ask_doctor",
    "warnings",
    "when_using",
    "stop_use",
  ];
  for (const section of order) {
    const text = label.sections[section];
    if (!text) continue;
    const sentences = splitSentences(text);
    for (const term of terms) {
      if (self.has(term)) continue; // the label talking about its own class
      const re = termRegex(term);
      const sentence = sentences.find((s) => re.test(s));
      if (!sentence) continue;
      const base = SECTION_BASE[section];
      let sev: Severity = HIGH_WORDS.test(sentence) ? "high" : MODERATE_WORDS.test(sentence) ? "moderate" : "low";
      if (base) sev = maxSeverity(sev, base);
      const specific = terms.indexOf(term) < 2; // ingredient name itself
      const better =
        !best ||
        RANK[sev] > RANK[best.sev] ||
        (RANK[sev] === RANK[best.sev] && specific && !best.specific);
      if (better) {
        best = { ev: { source: label.ingredient, section, term, excerpt: excerptAround(sentence, re) }, sev, specific };
      }
    }
  }
  return best ? { ...best.ev } : null;
}

function severityOf(ev: Evidence): Severity {
  const base = ev.section === "computed" ? null : SECTION_BASE[ev.section];
  let sev: Severity = HIGH_WORDS.test(ev.excerpt) ? "high" : MODERATE_WORDS.test(ev.excerpt) ? "moderate" : "low";
  if (base) sev = maxSeverity(sev, base);
  return sev;
}

export function findInteractions(meds: Medication[], labels: Record<string, DrugLabel | undefined>): Finding[] {
  const findings: Finding[] = [];
  for (let i = 0; i < meds.length; i++) {
    for (let j = i + 1; j < meds.length; j++) {
      const A = meds[i];
      const B = meds[j];
      for (const rawA of A.ingredients) {
        for (const rawB of B.ingredients) {
          const a = normalizeIngredient(rawA);
          const b = normalizeIngredient(rawB);
          const id = `${A.id}:${B.id}:${a}:${b}`;
          if (a === b) {
            findings.push({
              id,
              kind: "duplicate-ingredient",
              medA: A.id,
              medB: B.id,
              ingredientA: a,
              ingredientB: b,
              severity: "high",
              evidence: [{ source: a, section: "computed", term: a, excerpt: `Both medicines contain ${a}. Taking them together can add up to more than the safe daily amount.` }],
            });
            continue;
          }
          const la = labels[a];
          const lb = labels[b];
          const termsA = termsFor(a, la);
          const termsB = termsFor(b, lb);
          const evidence: Evidence[] = [];
          // Terms that describe A itself shouldn't count when searching A's label,
          // unless B shares them (e.g. two NSAIDs) — then it's a real "other NSAIDs" warning.
          const selfA = termsA.filter((t) => !termsB.includes(t));
          const selfB = termsB.filter((t) => !termsA.includes(t));
          if (la) {
            const ev = searchLabel(la, termsB, selfA);
            if (ev) evidence.push(ev);
          }
          if (lb) {
            const ev = searchLabel(lb, termsA, selfB);
            if (ev) evidence.push(ev);
          }
          if (evidence.length) {
            const severity = evidence.map(severityOf).reduce(maxSeverity);
            findings.push({ id, kind: "interaction", medA: A.id, medB: B.id, ingredientA: a, ingredientB: b, severity, evidence });
            continue;
          }
          // Same pharmacologic class, no textual hit → flag as possible duplication.
          if (la?.found && lb?.found) {
            const ca = la.classes.filter((c) => /\[EPC\]/i.test(c) && !BROAD_CLASS.test(c)).map(cleanClass);
            const cb = new Set(lb.classes.filter((c) => /\[EPC\]/i.test(c) && !BROAD_CLASS.test(c)).map(cleanClass));
            const shared = ca.find((c) => cb.has(c));
            if (shared) {
              findings.push({
                id,
                kind: "duplicate-class",
                medA: A.id,
                medB: B.id,
                ingredientA: a,
                ingredientB: b,
                severity: "moderate",
                evidence: [{ source: a, section: "computed", term: shared, excerpt: `${a} and ${b} are both classed by the FDA as "${shared}". Taking two medicines from the same class can double up their effects and side effects.` }],
              });
            }
          }
        }
      }
    }
  }
  return findings.sort((x, y) => RANK[y.severity] - RANK[x.severity]);
}
