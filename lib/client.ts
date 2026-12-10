"use client";

import { useEffect, useState } from "react";
import type { Medication } from "./types";

/** useState that persists to localStorage. Safe if storage is unavailable. */
export function useStored<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void, boolean] {
  const [value, setValue] = useState<T>(initial);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw != null) setValue(JSON.parse(raw) as T);
    } catch {
      /* ignore */
    }
    setReady(true);
  }, [key]);
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage full or blocked */
    }
  }, [key, value, ready]);
  return [value, setValue, ready];
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const todayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const nowHHMM = (d = new Date()) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** Resize a photo in the browser so uploads stay small and fast. */
export async function fileToResizedDataUrl(file: File, maxSide = 1400, quality = 0.85): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function icsEscape(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

/** Daily recurring calendar events with an alarm, one per dose time. */
export function buildIcs(meds: Medication[], titleFor: (name: string) => string): string {
  const d = new Date();
  const date = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Kutu//EN", "CALSCALE:GREGORIAN"];
  for (const m of meds) {
    for (const t of m.times) {
      const [hh, mm] = t.split(":");
      const desc = [m.strength, m.notes].filter(Boolean).join(" · ");
      lines.push(
        "BEGIN:VEVENT",
        `UID:${m.id}-${hh}${mm}@kutu`,
        `DTSTAMP:${stamp}`,
        `DTSTART:${date}T${hh}${mm}00`,
        "DURATION:PT10M",
        "RRULE:FREQ=DAILY",
        `SUMMARY:${icsEscape(titleFor(m.name))}`,
        `DESCRIPTION:${icsEscape(desc || "Kutu")}`,
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${icsEscape(titleFor(m.name))}`,
        "TRIGGER:PT0M",
        "END:VALARM",
        "END:VEVENT",
      );
    }
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

export function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const DEMO_MEDS = (): Medication[] => {
  const now = Date.now();
  return [
    { id: uid(), name: "Coumadin 5 mg", ingredients: ["warfarin"], strength: "5 mg", form: "tablet", times: ["20:00"], notes: "Blood thinner", expires: "2027-09", addedAt: now },
    { id: uid(), name: "Zoloft 50 mg", ingredients: ["sertraline"], strength: "50 mg", form: "tablet", times: ["08:00"], expires: "2027-05", addedAt: now },
    { id: uid(), name: "Lipitor 20 mg", ingredients: ["atorvastatin"], strength: "20 mg", form: "tablet", times: ["22:00"], expires: "2028-01", addedAt: now },
    { id: uid(), name: "Parol 500 mg", ingredients: ["acetaminophen"], strength: "500 mg", form: "tablet", times: [], expires: "2027-11", addedAt: now },
    { id: uid(), name: "Advil 200 mg", ingredients: ["ibuprofen"], strength: "200 mg", form: "tablet", times: [], expires: "2027-02", addedAt: now },
    { id: uid(), name: "Cold & Flu Night", ingredients: ["acetaminophen", "phenylephrine", "doxylamine"], form: "sachet", times: [], expires: "2026-08", addedAt: now },
  ];
};
