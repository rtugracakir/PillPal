export type ExpiryStatus = "expired" | "soon" | "ok";

/** Accepts "YYYY-MM", "YYYY-MM-DD", "MM/YYYY", "MM.YYYY", "MM/YY". Returns "YYYY-MM" or undefined. */
export function normalizeExpiry(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const s = raw.trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.]\d{1,2})?$/);
  if (m) return fmt(+m[1], +m[2]);
  m = s.match(/^(\d{1,2})[-/.](\d{4})$/);
  if (m) return fmt(+m[2], +m[1]);
  m = s.match(/^(\d{1,2})[-/.](\d{2})$/);
  if (m) return fmt(2000 + +m[2], +m[1]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/); // DD.MM.YYYY
  if (m) return fmt(+m[3], +m[2]);
  return undefined;
}

function fmt(y: number, mo: number): string | undefined {
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12) return undefined;
  return `${y}-${String(mo).padStart(2, "0")}`;
}

/** Medicine is usable through the last day of the expiry month. */
export function expiryStatus(expires?: string, now = new Date(), soonDays = 60): ExpiryStatus | undefined {
  const e = normalizeExpiry(expires);
  if (!e) return undefined;
  const [y, m] = e.split("-").map(Number);
  const end = new Date(y, m, 1); // first day of the following month
  if (now >= end) return "expired";
  if (end.getTime() - now.getTime() < soonDays * 86400000) return "soon";
  return "ok";
}

export function formatExpiry(expires: string, lang: string): string {
  const e = normalizeExpiry(expires);
  if (!e) return expires;
  const [y, m] = e.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(lang === "tr" ? "tr-TR" : "en-US", { month: "short", year: "numeric" });
}
