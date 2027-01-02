/**
 * CSRF / Origin check for the beacon delete route, matching how Next.js protects server actions:
 * the Origin header must name this same host. Requests without an Origin are refused unless the browser
 * marks them as same-origin with Sec-Fetch-Site.
 */
export function isSameOriginRequest(headers: { get(name: string): string | null }, requestUrl: string): boolean {
  const origin = headers.get("origin");
  const fetchSite = headers.get("sec-fetch-site");
  if (!origin || origin === "null") return fetchSite === "same-origin";
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const forwardedHost = headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || headers.get("host") || new URL(requestUrl).host;
  return originHost === host;
}
