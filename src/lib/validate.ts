export const DEFAULT_COLORS = { mike: "#3b7bf6", wife: "#ec4f9a" } as const;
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
export function safeNext(raw: unknown, fallback = "/"): string {
  return typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("\\") ? raw : fallback;
}
