// Calls Claude either from our server (key in env) or, in the installed app /
// static version, directly from the browser with the user's own key.

export type Block =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } };

export type Ask = (opts: { system: string; content: Block[]; maxTokens?: number }) => Promise<string>;

export interface HandlerResult {
  status: number;
  json: unknown;
}

export const res = (json: unknown, status = 200): HandlerResult => ({ status, json });

export const DEFAULT_MODEL = "claude-sonnet-5-5";

function makeAsk(key: string, model: string, browser: boolean): Ask {
  return async ({ system, content, maxTokens }) => {
    const headers: Record<string, string> = {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    };
    if (browser) headers["anthropic-dangerous-direct-browser-access"] = "true";
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers,
      body: JSON.stringify({ model, max_tokens: maxTokens ?? 1500, system, messages: [{ role: "user", content }] }),
    });
    if (!r.ok) {
      const body = await r.text();
      throw new Error(`Claude API error ${r.status}: ${body.slice(0, 300)}`);
    }
    const data = (await r.json()) as { content: { type: string; text?: string }[] };
    return data.content.filter((c) => c.type === "text").map((c) => c.text).join("");
  };
}

/** Server side: uses ANTHROPIC_API_KEY, or null if not configured. */
export function serverAsk(): Ask | null {
  const key = process.env.ANTHROPIC_API_KEY;
  return key ? makeAsk(key, process.env.ANTHROPIC_MODEL || DEFAULT_MODEL, false) : null;
}

/** Browser side: the user's own key, stored only on their device. */
export function browserAsk(key: string, model = DEFAULT_MODEL): Ask {
  return makeAsk(key, model, true);
}

/** Pull the first JSON object out of a model reply. */
export function extractJson<T>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end < 0) throw new Error("No JSON in model reply");
  return JSON.parse(raw.slice(start, end + 1)) as T;
}
