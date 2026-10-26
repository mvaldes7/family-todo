"use client";
import { useEffect, useState } from "react";
import { pushSupport, urlBase64ToBytes, type PushSupport } from "@/lib/push/support";
import { subscribePushAction, unsubscribePushAction } from "./push-actions";

type State = "loading" | "on" | "off" | "denied" | Exclude<PushSupport, "supported">;

/** Notifications on this device. Hidden entirely when the server has no VAPID key. */
export function PushToggle({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    let live = true;
    (async () => {
      const sup = pushSupport(window as unknown as Parameters<typeof pushSupport>[0]);
      let next: State;
      if (sup !== "supported") next = sup;
      else if (Notification.permission === "denied") next = "denied";
      else {
        const reg = await navigator.serviceWorker.getRegistration("/");
        next = (await reg?.pushManager.getSubscription()) ? "on" : "off";
      }
      if (live) setState(next);
    })().catch(() => live && setState("unsupported"));
    return () => { live = false; };
  }, []);

  async function enable() {
    setBusy(true); setErr("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return; }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription())
        ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToBytes(publicKey) }));
      const j = sub.toJSON();
      const r = await subscribePushAction({ endpoint: j.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth, userAgent: navigator.userAgent });
      if (r.error) { await sub.unsubscribe().catch(() => {}); setErr(r.error); return; }
      setState("on");
    } catch {
      setErr("Couldn't turn on notifications on this device.");
    } finally { setBusy(false); }
  }

  async function disable() {
    setBusy(true); setErr("");
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        const r = await unsubscribePushAction(sub.endpoint);
        if (r.error) { setErr(r.error); return; }
        await sub.unsubscribe();
      }
      setState("off");
    } catch {
      setErr("Couldn't turn off notifications.");
    } finally { setBusy(false); }
  }

  const hint =
    state === "ios-needs-install" ? "On iPhone, tap Share → Add to Home Screen, then open Family To-Do from your Home Screen to turn on notifications."
    : state === "unsupported" ? "This browser doesn't support notifications."
    : state === "denied" ? "Notifications are blocked. Allow them for this site in your browser or phone settings."
    : "Assignments, comments on your tasks, and finished Together tasks.";
  const on = state === "on";
  const canToggle = state === "on" || state === "off";

  return (
    <div className="t push-row">
      <span className="tx">
        <label htmlFor="push-toggle">Notifications on this device</label>
        <span className="meta" id="push-hint">{hint}</span>
        {err ? <span className="err" role="alert">{err}</span> : null}
      </span>
      <input
        id="push-toggle" type="checkbox" role="switch" className="r"
        aria-describedby="push-hint" checked={on}
        disabled={!canToggle || busy}
        onChange={() => (on ? disable() : enable())}
      />
    </div>
  );
}
