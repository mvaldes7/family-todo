export const DEFAULT_COLORS = { mike: "#3b7bf6", emma: "#ec4f9a" } as const;
export const COLOR_CHOICES = ["#3b7bf6", "#ec4f9a", "#22a565", "#f5a524", "#7b61ff", "#e5484d"] as const;

export class ValidationError extends Error {}

export function cleanName(raw: unknown, field: string, max = 40): string {
  const s = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  if (s.length < 1 || s.length > max) throw new ValidationError(`${field} must be 1-${max} characters.`);
  return s;
}

export function cleanColor(raw: unknown): string {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!/^#[0-9a-f]{6}$/.test(s)) throw new ValidationError("Pick a color.");
  return s;
}

/** Invite tokens are 32 random bytes, base64url (43 chars). */
export function isPlausibleToken(raw: unknown): raw is string {
  return typeof raw === "string" && /^[A-Za-z0-9_-]{43}$/.test(raw);
}

/** Only allow same-site relative redirects. */
/**
 * Post-sign-in / post-action redirect target: a same-origin relative path only (open-redirect guard).
 * Must start with exactly one "/", no "//" anywhere, no backslashes, no control/whitespace chars,
 * no scheme, max 512 chars, and must still resolve to our own origin.
 */
export function safeNext(raw: unknown, fallback = "/"): string {
  if (typeof raw !== "string" || raw.length > 512) return fallback;
  if (!raw.startsWith("/") || raw.includes("//") || raw.includes("\\") || /[\u0000-\u0020\u007f]/.test(raw)) return fallback;
  if (/^\/[a-z][a-z0-9+.-]*:/i.test(raw)) return fallback;
  try {
    const u = new URL(raw, "https://app.invalid");
    if (u.origin !== "https://app.invalid") return fallback;
  } catch {
    return fallback;
  }
  return raw;
}

/** "/sign-in" plus ?next= for deep links (omitted for "/" or anything unsafe). */
export function signInHref(next?: unknown): string {
  const n = safeNext(next, "/");
  return n === "/" ? "/sign-in" : `/sign-in?next=${encodeURIComponent(n)}`;
}

/** 1-16 UTF-16 units, no letters/digits/whitespace (an emoji, possibly with modifiers). Empty -> fallback. */
export function cleanEmoji(raw: unknown, fallback = "📋"): string {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s) return fallback;
  if (s.length > 16 || /[\p{L}\p{N}\s<>]/u.test(s)) throw new ValidationError("Pick an emoji.");
  return s;
}

export function cleanText(raw: unknown, field: string, max: number): string | null {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s) return null;
  if (s.length > max) throw new ValidationError(`${field} must be at most ${max} characters.`);
  return s;
}

export function cleanOptionalColor(raw: unknown): string | null {
  return typeof raw === "string" && raw.trim() ? cleanColor(raw) : null;
}

/**
 * Due date from <input type=date> + optional <input type=time>, as a local wall-clock string
 * ("YYYY-MM-DDTHH:MM") that Postgres converts using the family's timezone. Date only -> end of day.
 */
export function cleanDue(date: unknown, time: unknown): string | null {
  const d = typeof date === "string" ? date.trim() : "";
  const t = typeof time === "string" ? time.trim() : "";
  if (!d) {
    if (t) throw new ValidationError("Pick a due date for that time.");
    return null;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d + "T00:00:00Z"))) throw new ValidationError("Due date is invalid.");
  if (t && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw new ValidationError("Due time is invalid.");
  return `${d}T${t || "23:59"}`;
}

export function isUuid(raw: unknown): raw is string {
  return typeof raw === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw);
}
