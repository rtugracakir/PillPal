import { NextResponse } from "next/server";
import { normalizeIngredient } from "@/lib/interactions";
import { LABEL_VERSION, SECTION_KEYS, type DrugLabel, type SectionKey } from "@/lib/types";

// Looks up the official FDA label for one active ingredient via openFDA.
// https://open.fda.gov/apis/drug/label/

type OpenFdaLabel = Record<string, unknown> & {
  set_id?: string;
  effective_time?: string;
  openfda?: {
    generic_name?: string[];
    brand_name?: string[];
    substance_name?: string[];
    product_type?: string[];
    pharm_class_epc?: string[];
    pharm_class_moa?: string[];
  };
};

async function query(search: string): Promise<OpenFdaLabel | null> {
  const key = process.env.OPENFDA_API_KEY ? `&api_key=${process.env.OPENFDA_API_KEY}` : "";
  const url = `https://api.fda.gov/drug/label.json?search=${encodeURIComponent(search)}&limit=1${key}`;
  const res = await fetch(url, { next: { revalidate: 60 * 60 * 24 * 7 } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`openFDA ${res.status}`);
  const data = (await res.json()) as { results?: OpenFdaLabel[] };
  return data.results?.[0] ?? null;
}

function joinSection(v: unknown): string | undefined {
  if (!Array.isArray(v)) return undefined;
  const s = v.join(" ").replace(/\s+/g, " ").trim();
  return s ? s.slice(0, 20000) : undefined;
}

export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("ingredient") || "";
  const ingredient = normalizeIngredient(raw);
  if (!ingredient || ingredient.length > 80 || !/^[a-z0-9 \-',.]+$/.test(ingredient)) {
    return NextResponse.json({ error: "Invalid ingredient" }, { status: 400 });
  }
  const q = ingredient.replace(/"/g, "");
  const up = q.toUpperCase();
  const searches = [
    `openfda.generic_name.exact:"${up}" AND _exists_:drug_interactions`,
    `openfda.generic_name.exact:"${up}"`,
    `openfda.generic_name:"${q}" AND _exists_:drug_interactions`,
    `openfda.substance_name:"${q}" AND _exists_:drug_interactions`,
    `openfda.generic_name:"${q}"`,
    `openfda.substance_name:"${q}"`,
    `openfda.brand_name:"${q}"`,
  ];

  try {
    let hit: OpenFdaLabel | null = null;
    for (const s of searches) {
      hit = await query(s);
      if (hit) break;
    }
    const label: DrugLabel = {
      ingredient,
      found: Boolean(hit),
      genericNames: hit?.openfda?.generic_name ?? [],
      brandNames: (hit?.openfda?.brand_name ?? []).slice(0, 10),
      classes: [...(hit?.openfda?.pharm_class_epc ?? []), ...(hit?.openfda?.pharm_class_moa ?? [])],
      sections: {},
      setId: hit?.set_id,
      effectiveTime: hit?.effective_time,
      fetchedAt: Date.now(),
    };
    if (hit) {
      for (const k of SECTION_KEYS) {
        const v = joinSection(hit[k]);
        if (v) label.sections[k as SectionKey] = v;
      }
      // What the medicine is for. Prescription labels often describe uses differently
      // from over-the-counter ones ("Uses: temporarily relieves sore throat…"), so we
      // also look up an OTC label for the same ingredient and keep both.
      const rx = (hit.openfda?.product_type ?? []).some((t) => /PRESCRIPTION/i.test(t));
      const uses: string[] = [];
      const own = joinSection(hit.indications_and_usage) ?? joinSection(hit.purpose);
      if (own) uses.push(own.slice(0, 3000));
      let otc = !rx;
      if (rx) {
        const otcHit =
          (await query(`openfda.generic_name.exact:"${up}" AND openfda.product_type:"HUMAN OTC DRUG"`).catch(() => null)) ??
          null;
        if (otcHit) {
          otc = true;
          const p = [joinSection(otcHit.purpose), joinSection(otcHit.indications_and_usage)].filter(Boolean).join(" ");
          if (p) uses.push(p.slice(0, 2000));
        }
      } else {
        const p = joinSection(hit.purpose);
        if (p && own !== p) uses.unshift(p.slice(0, 300));
      }
      label.uses = uses.join(" \n ");
      label.otc = otc;
    }
    label.v = LABEL_VERSION;
    return NextResponse.json(label, { headers: { "Cache-Control": "public, s-maxage=604800" } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
