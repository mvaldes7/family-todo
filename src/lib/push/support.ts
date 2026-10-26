// Client capability check for Web Push. iOS only exposes PushManager to a PWA added to the Home Screen.
export type PushSupport = "supported" | "ios-needs-install" | "unsupported";

export function pushSupport(w: { navigator?: { userAgent?: string; serviceWorker?: unknown }; PushManager?: unknown; Notification?: unknown }): PushSupport {
  const ok = !!w.navigator?.serviceWorker && !!w.PushManager && !!w.Notification;
  if (ok) return "supported";
  const ua = w.navigator?.userAgent ?? "";
  return /iPhone|iPad|iPod/.test(ua) ? "ios-needs-install" : "unsupported";
}

/** base64url VAPID public key -> bytes for applicationServerKey. */
export function urlBase64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
