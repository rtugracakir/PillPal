"use client";

// One entry point for the app's back-end calls. On a server deployment (Vercel)
// it uses our /api routes; in the static build (GitHub Pages, Android app) the
// same handlers run right here in the browser, with the user's own API key.

import { browserAsk } from "./anthropic";
import { handleAdvise } from "./handlers/advise";
import { handleExplain } from "./handlers/explain";
import { handleIdentify } from "./handlers/identify";
import { handleLabel } from "./handlers/label";

export const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
const KEY = "kutu.apikey";

export const asset = (p: string) => `${BASE}${p}`;

export function getApiKey(): string {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '""') || "";
  } catch {
    return "";
  }
}

export function setApiKey(k: string) {
  try {
    if (k) localStorage.setItem(KEY, JSON.stringify(k.trim()));
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  serverProbe = null;
}

let serverProbe: Promise<{ server: boolean; ai: boolean }> | null = null;

export function apiStatus(): Promise<{ server: boolean; ai: boolean }> {
  if (!serverProbe) {
    serverProbe = fetch(`${BASE}/api/status`)
      .then(async (r) => {
        const d = r.ok && (r.headers.get("content-type") || "").includes("json") ? await r.json() : null;
        if (d?.server) return { server: true, ai: Boolean(d.ai) };
        throw new Error("no server");
      })
      .catch(() => ({ server: false, ai: Boolean(getApiKey()) }));
  }
  return serverProbe;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** fetch()-compatible: apiFetch("/api/label?ingredient=x") or apiFetch("/api/explain", {method:"POST", body}). */
export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const { server } = await apiStatus();
  if (server) return fetch(`${BASE}${path}`, init);

  const url = new URL(path, "http://local");
  const key = getApiKey();
  const ai = key ? browserAsk(key) : null;
  try {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    let r;
    switch (url.pathname) {
      case "/api/status":
        return json({ ai: Boolean(key), server: false });
      case "/api/label":
        r = await handleLabel(url.searchParams.get("ingredient") || "");
        break;
      case "/api/identify":
        r = await handleIdentify(body, ai);
        break;
      case "/api/explain":
        r = await handleExplain(body, ai);
        break;
      case "/api/advise":
        r = await handleAdvise(body, ai);
        break;
      default:
        return json({ error: "Not found" }, 404);
    }
    return json(r.json, r.status);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
}
