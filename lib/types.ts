export type SectionKey =
  | "boxed_warning"
  | "contraindications"
  | "drug_interactions"
  | "warnings_and_cautions"
  | "warnings"
  | "do_not_use"
  | "ask_doctor_or_pharmacist"
  | "ask_doctor"
  | "when_using"
  | "stop_use";

export const SECTION_KEYS: SectionKey[] = [
  "boxed_warning",
  "contraindications",
  "drug_interactions",
  "warnings_and_cautions",
  "warnings",
  "do_not_use",
  "ask_doctor_or_pharmacist",
  "ask_doctor",
  "when_using",
  "stop_use",
];

/** A trimmed-down FDA drug label for one active ingredient. */
export interface DrugLabel {
  ingredient: string;
  found: boolean;
  genericNames: string[];
  brandNames: string[];
  classes: string[];
  sections: Partial<Record<SectionKey, string>>;
  setId?: string;
  effectiveTime?: string;
  fetchedAt: number;
  /** "Indications and usage" / "Uses" / "Purpose" text: what the medicine is for. */
  uses?: string;
  /** True if the ingredient is sold over the counter in the US. */
  otc?: boolean;
  v?: number;
}

export const LABEL_VERSION = 2;

export interface Medication {
  id: string;
  name: string;
  /** Active ingredients as US generic names, lowercase (e.g. "acetaminophen"). */
  ingredients: string[];
  strength?: string;
  form?: string;
  /** Daily dose times, "HH:MM". */
  times: string[];
  notes?: string;
  /** Expiry date as "YYYY-MM" (medicine is good until the end of that month). */
  expires?: string;
  addedAt: number;
}

export type Severity = "high" | "moderate" | "low";

export interface Evidence {
  /** Ingredient whose FDA label contains the text. */
  source: string;
  section: SectionKey | "computed";
  term: string;
  excerpt: string;
}

export interface Finding {
  id: string;
  kind: "interaction" | "duplicate-ingredient" | "duplicate-class";
  medA: string;
  medB: string;
  ingredientA: string;
  ingredientB: string;
  severity: Severity;
  evidence: Evidence[];
}

export interface Explanation {
  id: string;
  title: string;
  explanation: string;
  whatToDo: string;
}

export interface IdentifiedMed {
  name: string;
  ingredients: string[];
  strength?: string;
  form?: string;
  expires?: string;
  confidence?: "high" | "medium" | "low";
}

export type Verdict = "suitable" | "caution" | "avoid" | "not_for_this";

export interface AdviceOption {
  medId: string;
  verdict: Verdict;
  reason: string;
  /** Sentence from the label's uses section that supports the match. */
  labelQuote?: string;
  /** Interaction notes with the user's other medicines. */
  cautions?: string[];
}

export interface Advice {
  urgent: boolean;
  redFlags: string[];
  summary: string;
  options: AdviceOption[];
  seeDoctorIf: string[];
  ai: boolean;
}
