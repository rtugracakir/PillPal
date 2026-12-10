import { NextResponse } from "next/server";
import { normalizeIngredient } from "@/lib/interactions";
import { SECTION_KEYS, type DrugLabel, type SectionKey } from "@/lib/types";

// Looks up the official FDA label for one active ingredient via openFDA.
// https://open.fda.gov/apis/drug/label/

type OpenFdaLabel = Record<string, unknown> & {
  set_id?: string;
  effective_time?: string;
  openfda?: {
    generic_name?: string[];
    brand_name?: string[];
    substance_name?: string[];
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
    }
    return NextResponse.json(label, { headers: { "Cache-Control": "public, s-maxage=604800" } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
