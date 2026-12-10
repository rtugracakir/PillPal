/**
 * "What can I take for…?" — matches a symptom (English or Turkish) against the
 * "Uses / Indications" text of the user's own medicines' FDA labels, and spots
 * warning signs that need a doctor instead of a pill. Deterministic, so it works
 * without AI and is unit tested; the AI layer only refines the wording.
 */
import type { DrugLabel, Finding, Medication } from "./types.ts";
import { normalizeIngredient } from "./interactions.ts";

interface SymptomRule {
  match: RegExp;
  /** Wording that labels use for this symptom. */
  terms: string[];
  /** Broader wording (e.g. "minor aches and pains") that also covers it. */
  general?: string[];
  /** Only counts as specific when no other rule matched. */
  fallback?: boolean;
}

const PAIN = ["minor aches and pains", "aches and pains", "pain"];

export const SYMPTOMS: SymptomRule[] = [
  { match: /boğaz|bogaz|throat/i, terms: ["sore throat", "throat"], general: PAIN },
  { match: /baş ?ağr|bas ?agr|başım|head ?ache|headache|my head|head hurts|migren|migraine/i, terms: ["headache", "migraine"], general: PAIN },
  { match: /ateş|ates|fever|temperature/i, terms: ["fever", "fever reducer", "reduces fever"] },
  { match: /öksür|oksur|cough/i, terms: ["cough"] },
  { match: /burun ?akı|hapşır|hapsir|runny nose|sneez/i, terms: ["runny nose", "sneezing", "rhinorrhea"] },
  { match: /tıkan|tikan|congest/i, terms: ["nasal congestion", "congestion", "stuffy nose"] },
  { match: /grip|nezle|soğuk algın|cold|flu/i, terms: ["common cold", "cold", "flu"], general: ["fever", ...PAIN] },
  { match: /mide\S* ?yan|reflü|reflu|heartburn|acid|hazımsız|hazimsiz|indigestion|gastrit/i, terms: ["heartburn", "acid indigestion", "sour stomach", "gastroesophageal reflux", "ulcer"] },
  { match: /ishal|diarr/i, terms: ["diarrhea"] },
  { match: /kabız|kabiz|constipat/i, terms: ["constipation"] },
  { match: /bulantı|bulanti|kus|nause|vomit/i, terms: ["nausea", "vomiting"] },
  { match: /alerji|allerg|kaşın|kasin|itch|kurdeşen|hives/i, terms: ["allergy", "allergic", "allergies", "itching", "itchy", "hives", "hay fever"] },
  { match: /kas ?ağr|kas ?agr|muscle|sırt|sirt|bel ?ağr|back ?pain|backache/i, terms: ["muscular aches", "muscle", "backache", "back pain"], general: PAIN },
  { match: /diş|dis agr|tooth/i, terms: ["toothache"], general: PAIN },
  { match: /adet|regl|period|menstrua|kramp/i, terms: ["menstrual cramps", "dysmenorrhea"], general: PAIN },
  { match: /eklem|joint|artrit|arthrit|romatizma/i, terms: ["arthritis", "osteoarthritis", "joint"], general: PAIN },
  { match: /uyku|uyuyam|insomnia|sleep/i, terms: ["sleeplessness", "insomnia"] },
  { match: /tansiyon|blood pressure|hipertansiyon|hypertension/i, terms: ["hypertension", "blood pressure"] },
  { match: /ağrı|agri|ağrıy|agriy|sızı|pain|ache|hurt/i, terms: PAIN, fallback: true },
];

const STOP = new Set(
  "really since today feels feeling having about there their which would could should what when where while after before still since started start night morning little very much worse better taking taken pills medicine medicines tablet tablets something thing things hurts hurting since".split(" "),
);

interface RedFlag {
  re: RegExp;
  en: string;
  tr: string;
}

export const RED_FLAGS: RedFlag[] = [
  { re: /nefes ?al(a|ı)m|nefes ?darl|nefesim|can'?t breathe|short(ness)? of breath|trouble breathing|difficulty breathing/i, en: "Trouble breathing", tr: "Nefes almada zorluk" },
  { re: /göğüs ?ağr|gogus ?agr|göğsüm|chest pain|chest tight/i, en: "Chest pain or tightness", tr: "Göğüs ağrısı veya sıkışması" },
  { re: /yutam|yutkunam|can'?t swallow|unable to swallow|salya|drool/i, en: "Unable to swallow", tr: "Yutkunamama" },
  { re: /bayıl|bayil|faint|passed out|bilinc|bilinç/i, en: "Fainting", tr: "Bayılma" },
  { re: /kan ?kus|kan ?tükür|kanlı|kanli|vomit(ing)? blood|coughing (up )?blood|blood in/i, en: "Blood in vomit, cough or stool", tr: "Kusmukta, balgamda veya dışkıda kan" },
  { re: /boyun ?sert|ense ?sert|stiff neck/i, en: "Stiff neck with fever", tr: "Ense sertliği" },
  { re: /(dudak|yüz|yuz|dil|boğaz)\S*\s.{0,12}şiş|şiş(ti|me|ik).{0,12}(dudak|yüz|dil)|swelling of (the )?(face|lips|tongue|throat)|(face|lips|tongue) (is |are )?swollen/i, en: "Swelling of face, lips, tongue or throat", tr: "Yüzde, dudakta, dilde veya boğazda şişlik" },
  { re: /\b(39[.,][5-9]|4[0-2]([.,]\d)?)\s*(°|derece|c\b)|\b(10[3-6])\s*(°|f\b)|çok yüksek ateş|very high fever/i, en: "Very high fever", tr: "Çok yüksek ateş" },
  { re: /felç|felc|konuşam|konusam|yüzüm ?kay|kolum(u)? kaldıram|slurred|face droop|one side.*(weak|numb)/i, en: "Possible stroke signs", tr: "Olası inme belirtileri" },
  { re: /intihar|kendim[ei] zarar|ölmek ist|suicid|kill myself|hurt myself|end my life/i, en: "Thoughts of harming yourself", tr: "Kendine zarar verme düşünceleri" },
  { re: /zehirlen|çok fazla (ilaç|hap)|fazla doz|overdose|too many pills|took too much/i, en: "Possible overdose or poisoning", tr: "Olası aşırı doz veya zehirlenme" },
];

export function detectRedFlags(text: string, lang: "en" | "tr"): string[] {
  return RED_FLAGS.filter((f) => f.re.test(text)).map((f) => (lang === "tr" ? f.tr : f.en));
}

export function symptomTerms(text: string): { specific: string[]; general: string[] } {
  const specific = new Set<string>();
  const general = new Set<string>();
  const hits = SYMPTOMS.filter((r) => r.match.test(text));
  const onlyFallback = hits.every((r) => r.fallback);
  for (const r of hits) {
    const target = r.fallback && !onlyFallback ? general : specific;
    r.terms.forEach((t) => target.add(t));
    r.general?.forEach((t) => general.add(t));
  }
  // English free text: also use the words themselves (e.g. "sinus").
  for (const w of text.toLowerCase().match(/[a-z]{5,}/g) ?? []) if (!STOP.has(w)) specific.add(w);
  for (const s of specific) general.delete(s);
  return { specific: [...specific], general: [...general] };
}

function sentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?;])\s+|\s[•■]\s|\s-\s/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export interface SymptomMatch {
  medId: string;
  strength: "specific" | "general";
  term: string;
  quote: string;
  rxOnly: boolean;
  findings: Finding[];
}

/** Which of the user's medicines' labels mention this symptom in their uses. */
export function matchSymptom(text: string, meds: Medication[], labels: Record<string, DrugLabel | undefined>, findings: Finding[]): SymptomMatch[] {
  const { specific, general } = symptomTerms(text);
  const out: SymptomMatch[] = [];
  for (const m of meds) {
    let best: { strength: "specific" | "general"; term: string; quote: string } | null = null;
    let rxOnly = false;
    for (const raw of m.ingredients) {
      const l = labels[normalizeIngredient(raw)];
      if (!l?.found || !l.uses) continue;
      if (l.otc === false) rxOnly = true;
      const sents = sentences(l.uses);
      const search = (terms: string[], strength: "specific" | "general") => {
        for (const term of terms) {
          const re = new RegExp(`(^|[^a-z])${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");
          const s = sents.find((x) => re.test(x));
          if (s) return { strength, term, quote: s.length > 260 ? s.slice(0, 257) + "…" : s };
        }
        return null;
      };
      const hit = search(specific, "specific") ?? search(general, "general");
      if (hit && (!best || (best.strength === "general" && hit.strength === "specific"))) best = hit;
    }
    if (best) out.push({ medId: m.id, ...best, rxOnly, findings: findings.filter((f) => f.medA === m.id || f.medB === m.id) });
  }
  const rank = (x: SymptomMatch) => (x.strength === "specific" ? 0 : 1) + (x.findings.some((f) => f.severity === "high") ? 2 : 0) + (x.rxOnly ? 1 : 0);
  return out.sort((a, b) => rank(a) - rank(b));
}
