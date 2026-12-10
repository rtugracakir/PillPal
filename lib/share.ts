"use client";

import type { Medication } from "./types";
import { uid } from "./client";

// Family hand-off without a server: the list is compressed into the link itself
// (after the #, so it is never sent to any server, not even ours).

type Packed = [string, string[], string?, string?, string[]?, string?, string?];

function toB64Url(bytes: Uint8Array): string {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64Url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encodeMeds(meds: Medication[]): Promise<string> {
  const packed: Packed[] = meds.map((m) => [m.name, m.ingredients, m.strength, m.form, m.times, m.notes, m.expires]);
  const json = new TextEncoder().encode(JSON.stringify({ v: 1, m: packed }));
  if (typeof CompressionStream === "undefined") return "j" + toB64Url(json);
  return "z" + toB64Url(await pipe(json, new CompressionStream("deflate-raw")));
}

export async function decodeMeds(code: string): Promise<Medication[]> {
  const kind = code[0];
  let bytes = fromB64Url(code.slice(1));
  if (kind === "z") bytes = await pipe(bytes, new DecompressionStream("deflate-raw"));
  const data = JSON.parse(new TextDecoder().decode(bytes)) as { v: number; m: Packed[] };
  return (data.m ?? []).slice(0, 60).map((p) => ({
    id: uid(),
    name: String(p[0] ?? "").slice(0, 120),
    ingredients: (Array.isArray(p[1]) ? p[1] : []).map(String).slice(0, 8),
    strength: p[2] || undefined,
    form: p[3] || undefined,
    times: (Array.isArray(p[4]) ? p[4] : []).filter((t) => /^\d{2}:\d{2}$/.test(t)),
    notes: p[5] || undefined,
    expires: p[6] || undefined,
    addedAt: Date.now(),
  }));
}

export async function shareLink(meds: Medication[]): Promise<string> {
  // The Android app runs on a local origin, so shared links point to the public web version.
  const origin = process.env.NEXT_PUBLIC_SHARE_URL || `${location.origin}${process.env.NEXT_PUBLIC_BASE_PATH || ""}`;
  return `${origin}/#import=${await encodeMeds(meds)}`;
}
