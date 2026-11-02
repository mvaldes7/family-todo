"use client";
import { useEffect, useRef, useState } from "react";
import { createToastController, SAVE_EVENT, type Toast } from "@/lib/save-toast";

/**
 * Always-mounted live regions for detail-page save feedback. Pinned to the top of the visual viewport
 * (below the status bar / notch via safe-area-inset-top), so neither the iOS keyboard nor the + button can cover it.
 */
export function SaveToast() {
  const [toast, setToast] = useState<Toast | null>(null);
  const [top, setTop] = useState(0);
  const ctl = useRef<ReturnType<typeof createToastController> | null>(null);
  useEffect(() => {
    const c = createToastController(setToast);
    ctl.current = c;
    const on = (e: Event) => c.show((e as CustomEvent<Toast>).detail);
    window.addEventListener(SAVE_EVENT, on);
    // iOS scrolls the layout viewport under the visual one when the keyboard is up; follow its top edge.
    const vv = window.visualViewport;
    const sync = () => setTop(vv ? Math.max(0, vv.offsetTop) : 0);
    vv?.addEventListener("resize", sync); vv?.addEventListener("scroll", sync);
    return () => { c.dispose(); window.removeEventListener(SAVE_EVENT, on); vv?.removeEventListener("resize", sync); vv?.removeEventListener("scroll", sync); };
  }, []);
  const ok = toast?.kind === "ok", err = toast?.kind === "error";
  return (
    <div className="toast-wrap" style={{ transform: `translateY(${top}px)` }}>
      <div role="status" aria-live="polite" aria-atomic="true" className={ok ? "toast show" : "toast"}>{ok ? toast.text : ""}</div>
      <div role="alert" aria-atomic="true" className={err ? "toast error show" : "toast error"}>{err ? toast.text : ""}</div>
    </div>
  );
}
