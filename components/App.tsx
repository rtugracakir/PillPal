"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AddMed from "./AddMed";
import AskView from "./AskView";
import Share from "./Share";
import { decodeMeds } from "@/lib/share";
import { apiFetch, apiStatus, asset, getApiKey, setApiKey } from "@/lib/api";
import { expiryStatus, formatExpiry } from "@/lib/expiry";
import { Icon } from "./Icons";
import { DEMO_MEDS, buildIcs, download, nowHHMM, todayKey, useStored } from "@/lib/client";
import { findInteractions, normalizeIngredient } from "@/lib/interactions";
import { dict, type Lang, type T } from "@/lib/i18n";
import { LABEL_VERSION, type DrugLabel, type Explanation, type Finding, type Medication } from "@/lib/types";

type Tab = "today" | "ask" | "meds" | "safety" | "report";
const WEEK = 7 * 24 * 60 * 60 * 1000;

export default function App() {
  const [lang, setLang, langReady] = useStored<Lang>("kutu.lang", "en");
  const [accepted, setAccepted, acceptedReady] = useStored<boolean>("kutu.accepted", false);
  const [meds, setMeds, medsReady] = useStored<Medication[]>("kutu.meds", []);
  const [labels, setLabels] = useStored<Record<string, DrugLabel>>("kutu.labels", {});
  const [taken, setTaken] = useStored<Record<string, string[]>>("kutu.taken", {});
  const [explanations, setExplanations] = useStored<Record<string, Explanation>>("kutu.explanations", {});
  const [patient, setPatient] = useStored<string>("kutu.patient", "");
  const [remindersOn, setRemindersOn] = useStored<boolean>("kutu.reminders", false);
  const [largeText, setLargeText] = useStored<boolean>("kutu.large", false);
  const [incoming, setIncoming] = useState<Medication[] | null>(null);
  const [sharing, setSharing] = useState(false);

  const [tab, setTab] = useState<Tab>("today");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Medication | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [labelState, setLabelState] = useState<Record<string, "loading" | "error">>({});
  const [ai, setAi] = useState<boolean | null>(null);
  const [serverMode, setServerMode] = useState(true);
  const [explaining, setExplaining] = useState(false);
  const inflight = useRef(new Set<string>());

  const t = dict[lang] ?? dict.en;

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    document.body.classList.toggle("large", largeText);
  }, [largeText]);

  // A family member's list arriving via link / QR code (#import=…)
  useEffect(() => {
    const m = location.hash.match(/#import=([A-Za-z0-9_-]+)/);
    if (!m) return;
    decodeMeds(m[1])
      .then((list) => list.length && setIncoming(list))
      .catch(() => {})
      .finally(() => history.replaceState(null, "", location.pathname));
  }, []);

  useEffect(() => {
    apiStatus().then((d) => {
      setAi(d.ai);
      setServerMode(d.server);
    });
    if ("serviceWorker" in navigator) navigator.serviceWorker.register(asset("/sw.js")).catch(() => {});
  }, []);

  // ---- FDA labels --------------------------------------------------------
  const ingredients = useMemo(() => [...new Set(meds.flatMap((m) => m.ingredients.map(normalizeIngredient)))], [meds]);

  const fetchLabel = useCallback(
    async (ing: string) => {
      if (inflight.current.has(ing)) return;
      inflight.current.add(ing);
      setLabelState((s) => ({ ...s, [ing]: "loading" }));
      try {
        const r = await apiFetch(`/api/label?ingredient=${encodeURIComponent(ing)}`);
        if (!r.ok) throw new Error();
        const label = (await r.json()) as DrugLabel;
        setLabels((p) => ({ ...p, [ing]: label }));
        setLabelState(({ [ing]: _, ...rest }) => rest);
      } catch {
        setLabelState((s) => ({ ...s, [ing]: "error" }));
      } finally {
        inflight.current.delete(ing);
      }
    },
    [setLabels],
  );

  useEffect(() => {
    if (!medsReady) return;
    for (const ing of ingredients) {
      const l = labels[ing];
      if (!l || Date.now() - l.fetchedAt > WEEK || (l.found && l.v !== LABEL_VERSION)) fetchLabel(ing);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ingredients, medsReady]);

  const checking = ingredients.some((i) => labelState[i] === "loading");
  const findings = useMemo(() => findInteractions(meds, labels), [meds, labels]);
  const missing = ingredients.filter((i) => labels[i] && !labels[i].found);
  const failed = ingredients.filter((i) => labelState[i] === "error");

  // ---- Plain-language explanations ---------------------------------------
  useEffect(() => {
    if (!ai || checking || explaining) return;
    const todo = findings.filter((f) => !explanations[`${lang}|${f.id}`]);
    if (!todo.length) return;
    setExplaining(true);
    apiFetch("/api/explain", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lang, meds: meds.map((m) => ({ name: m.name, ingredients: m.ingredients })), findings: todo }),
    })
      .then((r) => r.json())
      .then((d: { items?: Explanation[] }) => {
        const next: Record<string, Explanation> = {};
        for (const it of d.items ?? []) next[`${lang}|${it.id}`] = it;
        // Mark unexplained ones so we don't loop on failures.
        for (const f of todo) if (!next[`${lang}|${f.id}`]) next[`${lang}|${f.id}`] = { id: f.id, title: "", explanation: "", whatToDo: "" };
        setExplanations((p) => ({ ...p, ...next }));
      })
      .catch(() => {})
      .finally(() => setExplaining(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ai, checking, findings, lang]);

  // ---- Reminders ---------------------------------------------------------
  const today = todayKey();
  const takenToday = taken[today] ?? [];
  const notified = useRef(new Set<string>());

  useEffect(() => {
    if (!remindersOn || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const tick = async () => {
      const now = nowHHMM();
      const day = todayKey();
      for (const m of meds) {
        for (const tm of m.times) {
          const key = `${day}@${m.id}@${tm}`;
          if (tm !== now || notified.current.has(key) || (taken[day] ?? []).includes(`${m.id}@${tm}`)) continue;
          notified.current.add(key);
          const title = t.reminderTitle(m.name);
          const body = [m.strength, m.notes].filter(Boolean).join(" · ");
          try {
            const reg = await navigator.serviceWorker?.getRegistration();
            if (reg) await reg.showNotification(title, { body, icon: asset("/icon-192.png"), tag: key });
            else new Notification(title, { body, icon: asset("/icon-192.png") });
          } catch {
            /* ignore */
          }
        }
      }
    };
    tick();
    const id = setInterval(tick, 20_000);
    return () => clearInterval(id);
  }, [remindersOn, meds, taken, t]);

  async function enableReminders() {
    if (typeof Notification === "undefined") return;
    const p = await Notification.requestPermission();
    setRemindersOn(p === "granted");
  }

  function toggleTaken(slot: string) {
    setTaken((p) => {
      const list = p[today] ?? [];
      const next = list.includes(slot) ? list.filter((s) => s !== slot) : [...list, slot];
      // keep ~60 days of history
      const keys = Object.keys(p).sort().slice(-60);
      const trimmed: Record<string, string[]> = {};
      for (const k of keys) trimmed[k] = p[k];
      return { ...trimmed, [today]: next };
    });
  }

  // ---- Mutations ---------------------------------------------------------
  function saveMed(m: Medication) {
    setMeds((list) => (list.some((x) => x.id === m.id) ? list.map((x) => (x.id === m.id ? m : x)) : [...list, m]));
  }
  function deleteMed(id: string) {
    setMeds((list) => list.filter((m) => m.id !== id));
  }

  const highCount = findings.filter((f) => f.severity === "high").length;
  const expiredCount = meds.filter((m) => expiryStatus(m.expires) === "expired").length;
  const ready = langReady && acceptedReady && medsReady;

  if (!ready) return <div className="shell" />;

  return (
    <div className="shell">
      <header className="top noprint">
        <div className="brand">
          <img src={asset("/icon.svg")} alt="" className="brand-mark" />
          <div>
            <div className="brand-name">Kutu</div>
            <div className="brand-tag">{t.appTagline}</div>
          </div>
        </div>
        <button className="icon-btn" aria-label={t.settings} onClick={() => setSettingsOpen(true)}>
          <Icon name="gear" />
        </button>
      </header>

      {tab === "today" && (
        <TodayView
          t={t}
          meds={meds}
          takenToday={takenToday}
          toggle={toggleTaken}
          remindersOn={remindersOn}
          enableReminders={enableReminders}
          highCount={highCount}
          expiredCount={expiredCount}
          goSafety={() => setTab("safety")}
          goMeds={() => setTab("meds")}
          onAdd={() => setAdding(true)}
          onDemo={() => setMeds(DEMO_MEDS())}
        />
      )}
      {tab === "ask" && (
        <AskView t={t} lang={lang} meds={meds} labels={labels} findings={findings} explanations={explanations} takenToday={takenToday} />
      )}
      {tab === "meds" && (
        <MedsView
          t={t}
          meds={meds}
          labels={labels}
          labelState={labelState}
          lang={lang}
          onEdit={(m) => setEditing(m)}
          onShare={() => setSharing(true)}
          onDelete={deleteMed}
          onAdd={() => setAdding(true)}
          onDemo={() => setMeds(DEMO_MEDS())}
        />
      )}
      {tab === "safety" && (
        <SafetyView
          t={t}
          meds={meds}
          findings={findings}
          labels={labels}
          explanations={explanations}
          lang={lang}
          checking={checking}
          explaining={explaining}
          ai={ai}
          missing={missing}
          failed={failed}
          retry={() => failed.forEach(fetchLabel)}
        />
      )}
      {tab === "report" && <ReportView t={t} meds={meds} findings={findings} explanations={explanations} lang={lang} patient={patient} setPatient={setPatient} />}

      {(tab === "today" || tab === "meds") && meds.length > 0 && (
        <button className="btn primary fab" onClick={() => setAdding(true)}>
          <Icon name="plus" /> {t.addMed}
        </button>
      )}

      <nav className="nav noprint" aria-label="Main">
        <div className="nav-inner">
          {(
            [
              ["today", "today", t.tabToday],
              ["ask", "chat", t.tabAsk],
              ["meds", "pill", t.myCabinet],
              ["safety", "shield", t.tabSafety],
              ["report", "doc", t.tabReport],
            ] as [Tab, string, string][]
          ).map(([k, icon, label]) => (
            <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)} aria-current={tab === k ? "page" : undefined}>
              <Icon name={icon} size={22} />
              {label}
              {k === "safety" && findings.length > 0 && <span className="dot">{findings.length}</span>}
            </button>
          ))}
        </div>
      </nav>

      {(adding || editing) && (
        <AddMed
          t={t}
          lang={lang}
          editing={editing}
          onSave={saveMed}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
        />
      )}

      {sharing && <Share t={t} meds={meds} onClose={() => setSharing(false)} />}

      {incoming && (
        <div className="overlay" role="dialog" aria-modal="true">
          <div className="sheet">
            <h2>{t.importTitle}</h2>
            <p>{t.importText(incoming.length)}</p>
            {incoming.map((m) => (
              <div key={m.id} className="small" style={{ padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
                <strong>{m.name}</strong> <span className="muted">· {m.ingredients.join(" + ")}{m.times.length ? ` · ${m.times.join(", ")}` : ""}</span>
              </div>
            ))}
            <div className="stack" style={{ marginTop: 14 }}>
              <button
                className="btn primary block"
                onClick={() => {
                  setMeds(incoming);
                  setIncoming(null);
                  setTab("today");
                }}
              >
                {t.importReplace}
              </button>
              {meds.length > 0 && (
                <button
                  className="btn block"
                  onClick={() => {
                    setMeds((l) => [...l, ...incoming]);
                    setIncoming(null);
                  }}
                >
                  {t.importMerge}
                </button>
              )}
              <button className="btn ghost block" onClick={() => setIncoming(null)}>
                {t.cancel}
              </button>
            </div>
          </div>
        </div>
      )}

      {settingsOpen && (
        <Settings
          t={t}
          lang={lang}
          setLang={setLang}
          onClose={() => setSettingsOpen(false)}
          onBackup={() => download(`kutu-backup-${today}.json`, JSON.stringify({ meds, taken, patient }, null, 2), "application/json")}
          onRestore={(data) => {
            if (Array.isArray(data.meds)) setMeds(data.meds);
            if (data.taken) setTaken(data.taken);
            if (typeof data.patient === "string") setPatient(data.patient);
          }}
          onClear={() => {
            setMeds([]);
            setTaken({});
            setPatient("");
            setExplanations({});
          }}
          onDisclaimer={() => setAccepted(false)}
          largeText={largeText}
          setLargeText={setLargeText}
          onShare={() => {
            setSettingsOpen(false);
            setSharing(true);
          }}
          canShare={meds.length > 0}
          serverMode={serverMode}
          onKeySaved={() => apiStatus().then((d) => setAi(d.ai))}
        />
      )}

      {!accepted && (
        <div className="overlay" role="dialog" aria-modal="true">
          <div className="sheet">
            <div className="row" style={{ marginBottom: 8 }}>
              <h2 className="grow" style={{ margin: 0 }}>{t.disclaimerTitle}</h2>
              <div className="chips">
                {(["en", "tr"] as Lang[]).map((l) => (
                  <button key={l} className={`chip ${lang === l ? "on" : ""}`} onClick={() => setLang(l)}>
                    {l === "en" ? "English" : "Türkçe"}
                  </button>
                ))}
              </div>
            </div>
            <p>{t.disclaimer}</p>
            <p className="muted small">{t.privacy}</p>
            <button className="btn primary block big" onClick={() => setAccepted(true)}>
              {t.understand}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ==========================================================================

function Empty({ t, onAdd, onDemo }: { t: T; onAdd: () => void; onDemo: () => void }) {
  return (
    <div className="card empty">
      <div className="pill-icon" style={{ color: "var(--brand)" }}>
        <Icon name="pill" size={34} />
      </div>
      <h2 style={{ margin: "0 0 6px" }}>{t.noMeds}</h2>
      <p className="muted" style={{ marginTop: 0 }}>{t.noMedsHint}</p>
      <div className="stack" style={{ maxWidth: 320, margin: "0 auto" }}>
        <button className="btn primary big block" onClick={onAdd}>
          <Icon name="camera" /> {t.addMed}
        </button>
        <button className="btn ghost block" onClick={onDemo}>
          {t.loadDemo}
        </button>
      </div>
    </div>
  );
}

function TodayView(props: {
  t: T;
  meds: Medication[];
  takenToday: string[];
  toggle: (slot: string) => void;
  remindersOn: boolean;
  enableReminders: () => void;
  highCount: number;
  expiredCount: number;
  goSafety: () => void;
  goMeds: () => void;
  onAdd: () => void;
  onDemo: () => void;
}) {
  const { t, meds, takenToday, toggle } = props;
  const now = nowHHMM();
  const slots = meds
    .flatMap((m) => m.times.map((tm) => ({ med: m, time: tm, key: `${m.id}@${tm}` })))
    .sort((a, b) => a.time.localeCompare(b.time));
  const done = slots.filter((s) => takenToday.includes(s.key)).length;
  const blocked = typeof Notification !== "undefined" && Notification.permission === "denied";
  const dateStr = new Date().toLocaleDateString(document.documentElement.lang === "tr" ? "tr-TR" : "en-US", { weekday: "long", day: "numeric", month: "long" });

  if (!meds.length)
    return (
      <>
        <h1 className="page">{t.tabToday}</h1>
        <p className="sub">{dateStr}</p>
        <Empty t={t} onAdd={props.onAdd} onDemo={props.onDemo} />
      </>
    );

  return (
    <>
      <h1 className="page">{t.tabToday}</h1>
      <p className="sub">{dateStr}</p>

      {props.highCount > 0 && (
        <button className="banner high" style={{ width: "100%", border: "none", textAlign: "left" }} onClick={props.goSafety}>
          <Icon name="alert" size={26} />
          <div>
            <h2>{t.safetyIssues(props.highCount)}</h2>
            <p className="small">{t.tabSafety} →</p>
          </div>
        </button>
      )}

      {props.expiredCount > 0 && (
        <button className="banner mod" style={{ width: "100%", border: "none", textAlign: "left" }} onClick={props.goMeds}>
          <Icon name="alert" size={26} />
          <div>
            <h2>{t.expiredBanner(props.expiredCount)}</h2>
            <p className="small">{t.expiredHint}</p>
          </div>
        </button>
      )}

      {slots.length === 0 ? (
        <div className="card muted">{t.todayEmpty}</div>
      ) : (
        <>
          <div className="small muted">{t.dosesDone(done, slots.length)}</div>
          <div className="progress">
            <div style={{ width: `${(done / slots.length) * 100}%` }} />
          </div>
          {slots.map((s) => {
            const isDone = takenToday.includes(s.key);
            const late = !isDone && s.time < now;
            return (
              <div key={s.key} className={`card dose ${isDone ? "done" : ""} ${late ? "late" : ""}`}>
                <div className="dose-time">{s.time}</div>
                <div className="grow">
                  <div className="med-name">{s.med.name}</div>
                  <div className="small muted">{[s.med.form, s.med.notes].filter(Boolean).join(" · ")}</div>
                </div>
                <button className={`check ${isDone ? "done" : ""}`} onClick={() => toggle(s.key)} aria-label={isDone ? t.taken : t.markTaken} aria-pressed={isDone}>
                  {isDone && <Icon name="check" size={22} />}
                </button>
              </div>
            );
          })}
        </>
      )}

      <div className="card stack" style={{ marginTop: 18 }}>
        {props.remindersOn ? (
          <div className="row small">
            <Icon name="bell" /> <span className="grow">{t.remindersOn}</span>
          </div>
        ) : blocked ? (
          <div className="small muted">{t.remindersBlocked}</div>
        ) : (
          <button className="btn block" onClick={props.enableReminders}>
            <Icon name="bell" /> {t.enableReminders}
          </button>
        )}
        <button className="btn block" onClick={() => download("kutu-reminders.ics", buildIcs(meds, t.reminderTitle), "text/calendar")}>
          <Icon name="cal" /> {t.addToCalendar}
        </button>
        <div className="small muted">{t.calendarHint}</div>
      </div>
    </>
  );
}

function MedsView(props: {
  t: T;
  lang: Lang;
  meds: Medication[];
  labels: Record<string, DrugLabel>;
  labelState: Record<string, "loading" | "error">;
  onEdit: (m: Medication) => void;
  onDelete: (id: string) => void;
  onAdd: () => void;
  onDemo: () => void;
  onShare: () => void;
}) {
  const { t, meds, labels, labelState } = props;
  const daily = meds.filter((m) => m.times.length > 0);
  const home = meds.filter((m) => m.times.length === 0);

  const card = (m: Medication) => {
    const exp = expiryStatus(m.expires);
    return (
      <div className={`card ${exp === "expired" ? "expired" : ""}`} key={m.id}>
        <div className="row" style={{ alignItems: "flex-start" }}>
          <div className="pill-icon" style={{ color: exp === "expired" ? "var(--high)" : "var(--brand)", background: exp === "expired" ? "var(--high-soft)" : undefined }}>
            <Icon name="pill" size={24} />
          </div>
          <div className="grow">
            <div className="med-name">{m.name}</div>
            <div className="small muted">
              {m.ingredients.join(" + ")}
              {m.form ? ` · ${m.form}` : ""}
            </div>
            <div className="chips" style={{ marginTop: 8 }}>
              {m.times.map((tm) => (
                <span key={tm} className="tag wait">
                  {tm}
                </span>
              ))}
              {m.expires && (
                <span className={`tag ${exp === "expired" ? "bad" : exp === "soon" ? "warn" : "wait"}`}>
                  {exp === "expired" ? `${t.expired} · ${formatExpiry(m.expires, props.lang)}` : exp === "soon" ? `${t.expiresSoon} · ${formatExpiry(m.expires, props.lang)}` : t.expiresOn(formatExpiry(m.expires, props.lang))}
                </span>
              )}
              {m.ingredients.map(normalizeIngredient).map((ing) => {
                const st = labelState[ing];
                const l = labels[ing];
                if (st === "loading") return <span key={ing} className="tag wait">{t.labelLoading}</span>;
                if (st === "error") return <span key={ing} className="tag warn">{t.labelError}</span>;
                if (!l) return null;
                return l.found ? (
                  <span key={ing} className="tag ok" title={ing}>✓ FDA: {ing}</span>
                ) : (
                  <span key={ing} className="tag warn" title={ing}>{t.labelMissing}: {ing}</span>
                );
              })}
            </div>
            {m.notes && <div className="small" style={{ marginTop: 6 }}>{m.notes}</div>}
          </div>
        </div>
        <div className="row" style={{ justifyContent: "flex-end", marginTop: 6 }}>
          <button className="btn ghost" onClick={() => props.onEdit(m)}>
            <Icon name="edit" size={18} /> {t.edit}
          </button>
          <button
            className="btn ghost danger"
            onClick={() => {
              if (confirm(`${t.delete}: ${m.name}?`)) props.onDelete(m.id);
            }}
          >
            <Icon name="trash" size={18} /> {t.delete}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      <h1 className="page">{t.myCabinet}</h1>
      <p className="sub">{t.privacy}</p>
      {!meds.length && <Empty t={t} onAdd={props.onAdd} onDemo={props.onDemo} />}
      {meds.length > 0 && (
        <button className="btn block" style={{ marginBottom: 6 }} onClick={props.onShare}>
          <Icon name="family" /> {t.shareTitle}
        </button>
      )}
      {daily.length > 0 && <div className="section-title">{t.dailyMeds} · {daily.length}</div>}
      {daily.map(card)}
      {home.length > 0 && <div className="section-title">{t.homeMeds} · {home.length}</div>}
      {home.map(card)}
    </>
  );
}

function highlight(text: string, term: string) {
  const re = new RegExp(`(${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig");
  return text.split(re).map((part, i) => (i % 2 === 1 ? <mark key={i}>{part}</mark> : part));
}

function FindingCard({
  t,
  f,
  medName,
  labels,
  exp,
  showSkeleton,
}: {
  t: T;
  f: Finding;
  medName: (id: string) => string;
  labels: Record<string, DrugLabel>;
  exp?: Explanation;
  showSkeleton: boolean;
}) {
  const [open, setOpen] = useState(false);
  const sevLabel = f.severity === "high" ? t.sevHigh : f.severity === "moderate" ? t.sevModerate : t.sevLow;
  const kindLabel = f.kind === "duplicate-ingredient" ? t.kindDuplicate : f.kind === "duplicate-class" ? t.kindClass : t.kindInteraction;
  const hasExp = exp && exp.title;
  return (
    <div className={`card finding ${f.severity}`}>
      <div className="row">
        <span className={`sev ${f.severity}`}>{sevLabel}</span>
        <span className="small muted">{kindLabel}</span>
      </div>
      <h3>{hasExp ? exp.title : `${f.ingredientA} + ${f.ingredientB}`}</h3>
      <div className="pair">
        {medName(f.medA)} + {medName(f.medB)}
      </div>
      {hasExp ? (
        <>
          <p style={{ margin: "8px 0 0" }}>{exp.explanation}</p>
          <div className="todo">
            <strong>→ </strong>
            {exp.whatToDo}
          </div>
        </>
      ) : showSkeleton ? (
        <p className="muted small">…</p>
      ) : null}
      {hasExp && !open ? (
        <button className="btn ghost" style={{ paddingLeft: 0, marginTop: 6 }} onClick={() => setOpen(true)}>
          {t.showEvidence}
        </button>
      ) : null}
      {(open || !hasExp) && (
        <div className="evidence">
          {f.evidence.map((e, i) => {
            const setId = labels[e.source]?.setId;
            return (
              <div key={i}>
                <div className="small muted">{e.section === "computed" ? t.section.computed : t.fromLabel(e.source, t.section[e.section] ?? e.section)}</div>
                <div className="quote">{highlight(e.excerpt, e.term)}</div>
                {setId && (
                  <a className="small" href={`https://dailymed.nlm.nih.gov/dailymed/lookup.cfm?setid=${setId}`} target="_blank" rel="noreferrer">
                    {t.openDailyMed} ↗
                  </a>
                )}
              </div>
            );
          })}
          {hasExp && (
            <button className="btn ghost" style={{ paddingLeft: 0 }} onClick={() => setOpen(false)}>
              {t.hideEvidence}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function SafetyView(props: {
  t: T;
  meds: Medication[];
  findings: Finding[];
  labels: Record<string, DrugLabel>;
  explanations: Record<string, Explanation>;
  lang: Lang;
  checking: boolean;
  explaining: boolean;
  ai: boolean | null;
  missing: string[];
  failed: string[];
  retry: () => void;
}) {
  const { t, meds, findings } = props;
  const medName = (id: string) => meds.find((m) => m.id === id)?.name ?? "?";
  const high = findings.some((f) => f.severity === "high");

  return (
    <>
      <h1 className="page">{t.tabSafety}</h1>
      <p className="sub">openFDA · {meds.length} {props.lang === "tr" ? "ilaç" : meds.length === 1 ? "medicine" : "medicines"}</p>

      {meds.length < 2 ? (
        <div className="banner info">
          <Icon name="info" size={24} />
          <p>{t.safetyNeedTwo}</p>
        </div>
      ) : props.checking ? (
        <div className="banner info">
          <div className="spinner" />
          <p>{t.safetyChecking}</p>
        </div>
      ) : findings.length === 0 ? (
        <div className="banner ok">
          <Icon name="shield" size={28} />
          <div>
            <h2>{t.safetyClear}</h2>
            <p className="small">{t.safetyClearHint}</p>
          </div>
        </div>
      ) : (
        <div className={`banner ${high ? "high" : "mod"}`}>
          <Icon name="alert" size={28} />
          <div>
            <h2>{t.safetyIssues(findings.length)}</h2>
            <p className="small">{t.issuesHint}</p>
          </div>
        </div>
      )}

      {props.failed.length > 0 && (
        <div className="alert err row">
          <span className="grow">
            {t.labelError}: {props.failed.join(", ")}
          </span>
          <button className="btn" onClick={props.retry}>
            ↻
          </button>
        </div>
      )}
      {props.missing.length > 0 && <div className="alert">{t.missingLabels(props.missing.join(", "))}</div>}
      {props.ai === false && findings.length > 0 && <div className="small muted" style={{ marginBottom: 10 }}>{t.aiOff}</div>}

      {!props.checking &&
        findings.map((f) => (
          <FindingCard
            key={f.id}
            t={t}
            f={f}
            medName={medName}
            labels={props.labels}
            exp={props.explanations[`${props.lang}|${f.id}`]}
            showSkeleton={Boolean(props.ai) && props.explaining}
          />
        ))}
    </>
  );
}

function ReportView(props: {
  t: T;
  meds: Medication[];
  findings: Finding[];
  explanations: Record<string, Explanation>;
  lang: Lang;
  patient: string;
  setPatient: (s: string) => void;
}) {
  const { t, meds, findings } = props;
  const medName = (id: string) => meds.find((m) => m.id === id)?.name ?? "?";
  const sev = (s: string) => (s === "high" ? t.sevHigh : s === "moderate" ? t.sevModerate : t.sevLow);
  return (
    <>
      <h1 className="page noprint">{t.tabReport}</h1>
      <div className="row noprint" style={{ marginBottom: 12 }}>
        <p className="sub grow" style={{ margin: 0 }}>{t.reportFooter}</p>
      </div>
      <button className="btn primary block noprint" style={{ marginBottom: 14 }} onClick={() => window.print()}>
        <Icon name="print" /> {t.print}
      </button>
      <div className="report">
        <div className="row">
          <img src={asset("/icon.svg")} alt="" width={34} height={34} />
          <h2 className="grow">{t.reportTitle}</h2>
        </div>
        <div className="meta">
          <label>
            {t.reportFor}: <input value={props.patient} onChange={(e) => props.setPatient(e.target.value)} placeholder="—" />
          </label>
          <span>
            {t.reportDate}: {new Date().toLocaleDateString()}
          </span>
        </div>

        <h3>{t.reportMeds}</h3>
        {meds.length ? (
          <table>
            <thead>
              <tr>
                <th>{t.name}</th>
                <th>{t.ingredients}</th>
                <th>{t.strength}</th>
                <th>{t.reportSchedule}</th>
                <th>{t.expires}</th>
                <th>{t.notes}</th>
              </tr>
            </thead>
            <tbody>
              {meds.map((m) => (
                <tr key={m.id}>
                  <td><strong>{m.name}</strong></td>
                  <td>{m.ingredients.join(", ")}</td>
                  <td>{[m.strength, m.form].filter(Boolean).join(" ")}</td>
                  <td>{m.times.length ? m.times.join(", ") : t.asNeeded}</td>
                  <td>{m.expires ? formatExpiry(m.expires, props.lang) + (expiryStatus(m.expires) === "expired" ? ` (${t.expired})` : "") : ""}</td>
                  <td>{m.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">{t.noMeds}</p>
        )}

        <h3>{t.reportFindings}</h3>
        {findings.length ? (
          <table>
            <tbody>
              {findings.map((f) => {
                const exp = props.explanations[`${props.lang}|${f.id}`];
                return (
                  <tr key={f.id}>
                    <td style={{ width: 110 }}>
                      <span className={`sev ${f.severity}`}>{sev(f.severity)}</span>
                    </td>
                    <td>
                      <strong>
                        {medName(f.medA)} + {medName(f.medB)}
                      </strong>
                      <div>{exp?.explanation || f.evidence[0]?.excerpt}</div>
                      <div className="small muted">
                        {f.evidence.map((e) => (e.section === "computed" ? t.section.computed : `${e.source}: ${t.section[e.section]}`)).join(" · ")}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p>{t.reportNone}</p>
        )}
        <div className="foot">{t.reportFooter}</div>
      </div>
    </>
  );
}

function Settings(props: {
  t: T;
  lang: Lang;
  setLang: (l: Lang) => void;
  onClose: () => void;
  onBackup: () => void;
  onRestore: (d: { meds?: Medication[]; taken?: Record<string, string[]>; patient?: string }) => void;
  onClear: () => void;
  onDisclaimer: () => void;
  largeText: boolean;
  setLargeText: (v: boolean) => void;
  onShare: () => void;
  canShare: boolean;
  serverMode: boolean;
  onKeySaved: () => void;
}) {
  const { t } = props;
  const [key, setKey] = useState(() => getApiKey());
  const [keySaved, setKeySaved] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="overlay" onClick={props.onClose} role="dialog" aria-modal="true">
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ marginBottom: 12 }}>
          <h2 className="grow" style={{ margin: 0 }}>{t.settings}</h2>
          <button className="icon-btn" onClick={props.onClose} aria-label={t.cancel}>
            <Icon name="x" />
          </button>
        </div>
        <div className="card">
          <div className="small muted" style={{ marginBottom: 8 }}>{t.language}</div>
          <div className="chips">
            {(["en", "tr"] as Lang[]).map((l) => (
              <button key={l} className={`chip ${props.lang === l ? "on" : ""}`} onClick={() => props.setLang(l)}>
                {l === "en" ? "English" : "Türkçe"}
              </button>
            ))}
          </div>
          <label className="toggle" style={{ marginTop: 14 }}>
            <span>{t.largeText}</span>
            <input type="checkbox" checked={props.largeText} onChange={(e) => props.setLargeText(e.target.checked)} />
          </label>
        </div>
        {props.canShare && (
          <button className="btn block" style={{ marginBottom: 12 }} onClick={props.onShare}>
            <Icon name="family" /> {t.shareTitle}
          </button>
        )}
        {!props.serverMode && (
          <form
            className="card stack"
            onSubmit={(e) => {
              e.preventDefault();
              setApiKey(key);
              setKeySaved(true);
              props.onKeySaved();
            }}
          >
            <div><strong>{t.aiKeyTitle}</strong></div>
            <p className="small muted" style={{ margin: 0 }}>{t.aiKeyHint}</p>
            <input className="input" type="password" autoComplete="off" placeholder="sk-ant-…" value={key} onChange={(e) => { setKey(e.target.value); setKeySaved(false); }} />
            <button className="btn block" type="submit">{keySaved ? `✓ ${t.saved}` : t.save}</button>
            <a className="small" href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer">console.anthropic.com ↗</a>
          </form>
        )}
        <div className="card stack">
          <p className="small muted" style={{ margin: 0 }}>{t.privacy}</p>
          <button className="btn block" onClick={props.onBackup}>
            <Icon name="upload" /> {t.backup}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                props.onRestore(JSON.parse(await f.text()));
                props.onClose();
              } catch {
                alert(t.error);
              }
            }}
          />
          <button className="btn block" onClick={() => fileRef.current?.click()}>
            {t.restore}
          </button>
          <button
            className="btn block danger"
            onClick={() => {
              if (confirm(t.confirmClear)) {
                props.onClear();
                props.onClose();
              }
            }}
          >
            <Icon name="trash" /> {t.clearAll}
          </button>
        </div>
        <button
          className="btn ghost block"
          onClick={() => {
            props.onDisclaimer();
            props.onClose();
          }}
        >
          {t.disclaimerTitle}
        </button>
        <p className="small muted" style={{ textAlign: "center" }}>
          Data: openFDA drug labels (U.S. FDA). Kutu is not affiliated with the FDA.
        </p>
      </div>
    </div>
  );
}
