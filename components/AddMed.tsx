"use client";

import { useRef, useState } from "react";
import { fileToResizedDataUrl, uid } from "@/lib/client";
import { normalizeIngredient } from "@/lib/interactions";
import type { T } from "@/lib/i18n";
import type { IdentifiedMed, Medication } from "@/lib/types";
import { Icon } from "./Icons";

type Step = "choose" | "loading" | "confirm";

interface Draft {
  name: string;
  ingredients: string;
  strength: string;
  form: string;
  times: string[];
  notes: string;
  confidence?: string;
}

const PRESETS: { key: "morning" | "noon" | "evening" | "bedtime"; time: string }[] = [
  { key: "morning", time: "08:00" },
  { key: "noon", time: "13:00" },
  { key: "evening", time: "20:00" },
  { key: "bedtime", time: "22:00" },
];

const toDraft = (m: Partial<IdentifiedMed & Medication>): Draft => ({
  name: m.name ?? "",
  ingredients: (m.ingredients ?? []).join(", "),
  strength: m.strength ?? "",
  form: m.form ?? "",
  times: (m as Medication).times ?? ["08:00"],
  notes: (m as Medication).notes ?? "",
  confidence: (m as IdentifiedMed).confidence,
});

export default function AddMed({
  t,
  lang,
  editing,
  onSave,
  onClose,
}: {
  t: T;
  lang: string;
  editing?: Medication | null;
  onSave: (m: Medication) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>(editing ? "confirm" : "choose");
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [queue, setQueue] = useState<Draft[]>(editing ? [toDraft(editing)] : []);
  const [draft, setDraft] = useState<Draft | null>(editing ? toDraft(editing) : null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);

  async function identify(payload: { image?: string; text?: string }) {
    setError(null);
    setStep("loading");
    try {
      const res = await fetch("/api/identify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...payload, lang }),
      });
      const data = await res.json();
      if (res.status === 501) throw new Error(t.photoNeedsAi);
      if (!res.ok) throw new Error(data.error || t.error);
      const meds: IdentifiedMed[] = data.medications ?? [];
      if (!meds.length) throw new Error(t.nothingFound);
      const drafts = meds.map(toDraft);
      setQueue(drafts);
      setDraft(drafts[0]);
      setStep("confirm");
    } catch (e) {
      setError((e as Error).message);
      setStep("choose");
    }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await fileToResizedDataUrl(file);
      setPhoto(dataUrl);
      identify({ image: dataUrl });
    } catch {
      setError(t.error);
    }
  }

  function save() {
    if (!draft) return;
    const ingredients = draft.ingredients
      .split(",")
      .map((s) => normalizeIngredient(s))
      .filter(Boolean);
    const med: Medication = {
      id: editing?.id ?? uid(),
      name: draft.name.trim() || ingredients.join(" + "),
      ingredients: ingredients.length ? ingredients : [normalizeIngredient(draft.name)],
      strength: draft.strength.trim() || undefined,
      form: draft.form.trim() || undefined,
      times: [...new Set(draft.times.filter(Boolean))].sort(),
      notes: draft.notes.trim() || undefined,
      addedAt: editing?.addedAt ?? Date.now(),
    };
    onSave(med);
    const rest = queue.slice(1);
    if (!editing && rest.length) {
      setQueue(rest);
      setDraft(rest[0]);
    } else {
      onClose();
    }
  }

  const set = (p: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...p } : d));

  return (
    <div className="overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ marginBottom: 8 }}>
          <h2 className="grow" style={{ margin: 0 }}>
            {step === "confirm" ? (editing ? t.edit : t.weFound) : t.addMed}
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label={t.cancel}>
            <Icon name="x" />
          </button>
        </div>

        {step === "choose" && (
          <div>
            {error && <div className="alert err">{error}</div>}
            <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
            <input ref={uploadRef} type="file" accept="image/*" hidden onChange={onFile} />
            <div className="stack">
              <button className="btn primary big block" onClick={() => cameraRef.current?.click()}>
                <Icon name="camera" /> {t.takePhoto}
              </button>
              <button className="btn block" onClick={() => uploadRef.current?.click()}>
                <Icon name="upload" /> {t.uploadPhoto}
              </button>
            </div>
            <div className="divider">{t.orType}</div>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                if (text.trim()) identify({ text: text.trim() });
              }}
            >
              <input className="input grow" value={text} onChange={(e) => setText(e.target.value)} placeholder={t.typePlaceholder} autoFocus />
              <button className="btn" type="submit" disabled={!text.trim()}>
                {t.lookUp}
              </button>
            </form>
          </div>
        )}

        {step === "loading" && (
          <div className="center">
            {photo && <img src={photo} alt="" className="preview" />}
            <div className="spinner" />
            <div className="muted">{t.reading}</div>
          </div>
        )}

        {step === "confirm" && draft && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            {!editing && <p className="muted small" style={{ marginTop: 0 }}>{t.confirmHint}</p>}
            {draft.confidence === "low" && <div className="alert">{t.lowConfidence}</div>}
            {queue.length > 1 && !editing && (
              <p className="small muted">
                {queue.length} {lang === "tr" ? "ilaç bulundu" : "medicines found"}
              </p>
            )}
            <label className="field">
              <span>{t.name}</span>
              <input className="input" value={draft.name} onChange={(e) => set({ name: e.target.value })} required />
            </label>
            <label className="field">
              <span>
                {t.ingredients} · <span style={{ fontWeight: 400 }}>{t.ingredientsHint}</span>
              </span>
              <input className="input" value={draft.ingredients} onChange={(e) => set({ ingredients: e.target.value })} required />
            </label>
            <div className="two">
              <label className="field">
                <span>{t.strength}</span>
                <input className="input" value={draft.strength} onChange={(e) => set({ strength: e.target.value })} />
              </label>
              <label className="field">
                <span>{t.form}</span>
                <input className="input" value={draft.form} onChange={(e) => set({ form: e.target.value })} />
              </label>
            </div>
            <div className="field">
              <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: "var(--muted)", marginBottom: 6 }}>{t.times}</span>
              <div className="chips" style={{ marginBottom: 8 }}>
                {PRESETS.map((p) => {
                  const on = draft.times.includes(p.time);
                  return (
                    <button
                      type="button"
                      key={p.key}
                      className={`chip ${on ? "on" : ""}`}
                      onClick={() => set({ times: on ? draft.times.filter((x) => x !== p.time) : [...draft.times, p.time] })}
                    >
                      {t[p.key]} · {p.time}
                    </button>
                  );
                })}
              </div>
              <div className="chips">
                {draft.times.map((tm, i) => (
                  <span className="time-pill" key={i}>
                    <input
                      type="time"
                      value={tm}
                      aria-label={t.times}
                      onChange={(e) => set({ times: draft.times.map((x, j) => (j === i ? e.target.value : x)) })}
                    />
                    <button type="button" aria-label={t.delete} onClick={() => set({ times: draft.times.filter((_, j) => j !== i) })}>
                      ×
                    </button>
                  </span>
                ))}
                <button type="button" className="chip" onClick={() => set({ times: [...draft.times, "12:00"] })}>
                  + {t.addTime}
                </button>
              </div>
            </div>
            <label className="field" style={{ marginTop: 12 }}>
              <span>{t.notes}</span>
              <input className="input" value={draft.notes} onChange={(e) => set({ notes: e.target.value })} placeholder={t.notesPlaceholder} />
            </label>
            <div className="two" style={{ marginTop: 8 }}>
              <button type="button" className="btn" onClick={onClose}>
                {t.cancel}
              </button>
              <button type="submit" className="btn primary">
                {t.save}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
