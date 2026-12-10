"use client";

import { useState } from "react";
import { Icon } from "./Icons";
import { detectRedFlags, matchSymptom } from "@/lib/symptoms";
import { normalizeIngredient } from "@/lib/interactions";
import type { Lang, T } from "@/lib/i18n";
import type { AdviceOption, DrugLabel, Explanation, Finding, Medication, Verdict } from "@/lib/types";

interface Result {
  symptom: string;
  urgent: boolean;
  redFlags: string[];
  summary: string;
  options: (AdviceOption & { cautions: string[] })[];
  seeDoctorIf: string[];
  ai: boolean;
}

const VERDICT_CLASS: Record<Verdict, string> = { suitable: "ok", caution: "moderate", avoid: "high", not_for_this: "low" };

export default function AskView(props: {
  t: T;
  lang: Lang;
  meds: Medication[];
  labels: Record<string, DrugLabel>;
  findings: Finding[];
  explanations: Record<string, Explanation>;
  takenToday: string[];
}) {
  const { t, lang, meds, labels, findings } = props;
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  const medName = (id: string) => meds.find((m) => m.id === id)?.name ?? "?";
  const takenTimes = (id: string) => props.takenToday.filter((s) => s.startsWith(id + "@")).map((s) => s.split("@")[1]);

  function cautionsFor(id: string): string[] {
    return findings
      .filter((f) => (f.medA === id || f.medB === id) && f.severity !== "low")
      .map((f) => {
        const other = medName(f.medA === id ? f.medB : f.medA);
        const exp = props.explanations[`${lang}|${f.id}`];
        return `${t.askInteractsWith(other)}${exp?.title ? `: ${exp.title}` : ""}`;
      });
  }

  async function ask(symptom: string) {
    symptom = symptom.trim();
    if (!symptom) return;
    setText(symptom);

    // 1) Instant, deterministic answer from label text.
    const redFlags = detectRedFlags(symptom, lang);
    const matches = matchSymptom(symptom, meds, labels, findings);
    const local: Result = {
      symptom,
      urgent: redFlags.length > 0,
      redFlags,
      summary: matches.length ? t.askFound(matches.length) : t.askNone,
      options: matches.map((m) => {
        const cautions = cautionsFor(m.medId);
        const high = m.findings.some((f) => f.severity === "high");
        const taken = takenTimes(m.medId);
        const notes = [m.strength === "specific" ? t.askSpecific : t.askGeneral];
        if (m.rxOnly) notes.push(t.askRx);
        if (taken.length) notes.push(t.askTaken(taken.join(", ")));
        const verdict: Verdict = high ? "avoid" : cautions.length || m.rxOnly || taken.length ? "caution" : "suitable";
        return { medId: m.medId, verdict, reason: notes.join(" "), labelQuote: m.quote, cautions };
      }),
      seeDoctorIf: t.askSeeDoctorDefault,
      ai: false,
    };
    setResult(local);

    // 2) Refine with AI if the server has a key.
    setLoading(true);
    try {
      const res = await fetch("/api/advise", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          symptom,
          lang,
          meds: meds.map((m) => {
            const ls = m.ingredients.map((i) => labels[normalizeIngredient(i)]).filter(Boolean) as DrugLabel[];
            return {
              id: m.id,
              name: m.name,
              ingredients: m.ingredients,
              uses: ls.map((l) => l.uses).filter(Boolean).join(" | "),
              rxOnly: ls.some((l) => l.otc === false),
              interactions: cautionsFor(m.id),
              takenToday: takenTimes(m.id),
            };
          }),
        }),
      });
      const d = await res.json();
      if (d.ai && Array.isArray(d.options)) {
        setResult({
          symptom,
          urgent: Boolean(d.urgent),
          redFlags: d.redFlags ?? redFlags,
          summary: d.summary || local.summary,
          options: (d.options as AdviceOption[]).map((o) => ({ ...o, cautions: cautionsFor(o.medId) })),
          seeDoctorIf: d.seeDoctorIf?.length ? d.seeDoctorIf : local.seeDoctorIf,
          ai: true,
        });
      }
    } catch {
      /* keep the local answer */
    } finally {
      setLoading(false);
    }
  }

  const vLabel: Record<Verdict, string> = { suitable: t.vSuitable, caution: t.vCaution, avoid: t.vAvoid, not_for_this: t.vNotForThis };

  return (
    <>
      <h1 className="page">{t.askTitle}</h1>
      <p className="sub">{t.askSub}</p>

      {!meds.length ? (
        <div className="banner info">
          <Icon name="info" size={24} />
          <p>{t.askNoMeds}</p>
        </div>
      ) : (
        <>
          <form
            className="card"
            onSubmit={(e) => {
              e.preventDefault();
              ask(text);
            }}
          >
            <textarea className="input" rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={t.askPlaceholder} style={{ resize: "vertical" }} />
            <div className="chips" style={{ margin: "10px 0" }}>
              {t.askChips.map((c) => (
                <button type="button" key={c} className="chip" onClick={() => ask(c)}>
                  {c}
                </button>
              ))}
            </div>
            <button className="btn primary block" type="submit" disabled={!text.trim()}>
              <Icon name="chat" /> {t.askButton}
            </button>
          </form>

          {result && (
            <div aria-live="polite">
              {result.urgent && (
                <div className="banner high">
                  <Icon name="alert" size={28} />
                  <div>
                    <h2>{t.askUrgent}</h2>
                    {result.redFlags.length > 0 && <p><strong>{result.redFlags.join(" · ")}</strong></p>}
                    <p className="small">{t.askEmergency}</p>
                  </div>
                </div>
              )}

              <div className={`banner ${!result.urgent && result.options.some((o) => o.verdict === "suitable") ? "ok" : "info"}`}>
                {loading ? <div className="spinner" /> : <Icon name="pill" size={26} />}
                <div>
                  <p className="small muted" style={{ marginBottom: 2 }}>“{result.symptom}”</p>
                  <p>{result.summary}</p>
                </div>
              </div>

              {result.options.map((o) => (
                <div key={o.medId} className={`card finding ${VERDICT_CLASS[o.verdict]}`}>
                  <div className="row">
                    <span className={`sev ${VERDICT_CLASS[o.verdict]}`}>{vLabel[o.verdict]}</span>
                  </div>
                  <h3>{medName(o.medId)}</h3>
                  <p style={{ margin: "4px 0 0" }}>{o.reason}</p>
                  {o.cautions.length > 0 && (
                    <ul className="small" style={{ margin: "8px 0 0", paddingLeft: 18, color: "var(--high)" }}>
                      {o.cautions.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ul>
                  )}
                  {o.labelQuote && (
                    <>
                      <div className="small muted" style={{ marginTop: 10 }}>{t.askLabelSays}</div>
                      <div className="quote">{o.labelQuote}</div>
                    </>
                  )}
                </div>
              ))}

              <div className="card">
                <strong>{t.askSeeDoctor}:</strong>
                <ul style={{ margin: "6px 0 0", paddingLeft: 20 }}>
                  {result.seeDoctorIf.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </div>
              <p className="small muted">
                {!result.ai && !loading ? t.askAiOff + " " : ""}
                {t.askDisclaimer}
              </p>
            </div>
          )}
        </>
      )}
    </>
  );
}
