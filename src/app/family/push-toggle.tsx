"use client";
import { useEffect, useState } from "react";
import { pushSupport, urlBase64ToBytes, type PushSupport } from "@/lib/push/support";
import { getPushHideAction, setPushHideAction, subscribePushAction, unsubscribePushAction } from "./push-actions";

type State = "loading" | "on" | "off" | "denied" | Exclude<PushSupport, "supported">;

/** Notifications on this device. Hidden entirely when the server has no VAPID key. */
export function PushToggle({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [hide, setHide] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      const sup = pushSupport(window as unknown as Parameters<typeof pushSupport>[0]);
      let next: State;
      if (sup !== "supported") next = sup;
      else if (Notification.permission === "denied") next = "denied";
      else {
        const reg = await navigator.serviceWorker.getRegistration("/");
        const sub = await reg?.pushManager.getSubscription();
        next = sub ? "on" : "off";
        if (sub) {
          const h = await getPushHideAction(sub.endpoint);
          if (live) { setEndpoint(sub.endpoint); setHide(h === true); }
        }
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
      setEndpoint(sub.endpoint);
      setHide((await getPushHideAction(sub.endpoint)) === true);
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
      setEndpoint(null); setHide(false);
      setState("off");
    } catch {
      setErr("Couldn't turn off notifications.");
    } finally { setBusy(false); }
  }

  async function toggleHide() {
    if (!endpoint) return;
    setBusy(true); setErr("");
    const next = !hide;
    const r = await setPushHideAction(endpoint, next).catch(() => ({ error: "Couldn't save that setting. Try again." }));
    if (r.error) setErr(r.error); else setHide(next);
    setBusy(false);
  }

  const hint =
    state === "ios-needs-install" ? "On iPhone, tap Share → Add to Home Screen, then open Family To-Do from your Home Screen to turn on notifications."
    : state === "unsupported" ? "This browser doesn't support notifications."
    : state === "denied" ? "Notifications are blocked. Allow them for this site in your browser or phone settings."
    : "Assignments, comments on your tasks, and finished Together tasks.";
  const on = state === "on";
  const canToggle = state === "on" || state === "off";

  return (
    <>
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
    {on ? (
      <div className="t push-row">
        <span className="tx">
          <label htmlFor="push-hide">Hide task details on lock screen</label>
          <span className="meta" id="push-hide-hint">Shows “You have a new update” instead of task names and comments. Tapping still opens the task.</span>
        </span>
        <input
          id="push-hide" type="checkbox" role="switch" className="r"
          aria-describedby="push-hide-hint" checked={hide}
          disabled={busy || !endpoint}
          onChange={toggleHide}
        />
      </div>
    ) : null}
    </>
  );
}
