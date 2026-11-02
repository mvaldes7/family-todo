"use client";
import { useEffect, useRef, useState } from "react";
import { createToastController, keyboardLift, SAVE_EVENT, type Toast } from "@/lib/save-toast";

/**
 * Always-mounted live regions for detail-page save feedback. A bottom-center pill above the home indicator
 * (safe-area-inset-bottom), lifted above the iOS keyboard by following the visual viewport's bottom edge.
 * The task detail page has no + button, so nothing floats there to collide with.
 */
export function SaveToast() {
  const [toast, setToast] = useState<Toast | null>(null);
  const [lift, setLift] = useState(0);
  const ctl = useRef<ReturnType<typeof createToastController> | null>(null);
  useEffect(() => {
    const c = createToastController(setToast);
    ctl.current = c;
    const on = (e: Event) => c.show((e as CustomEvent<Toast>).detail);
    window.addEventListener(SAVE_EVENT, on);
    // With the iOS keyboard up the visual viewport is shorter than the layout one; lift by the hidden strip.
    const vv = window.visualViewport;
    const sync = () => setLift(vv ? keyboardLift(window.innerHeight, vv.height, vv.offsetTop) : 0);
    sync();
    vv?.addEventListener("resize", sync); vv?.addEventListener("scroll", sync);
    return () => { c.dispose(); window.removeEventListener(SAVE_EVENT, on); vv?.removeEventListener("resize", sync); vv?.removeEventListener("scroll", sync); };
  }, []);
  const ok = toast?.kind === "ok", err = toast?.kind === "error";
  return (
    <div className="toast-wrap" style={{ transform: `translateY(${-lift}px)` }}>
      <div role="status" aria-live="polite" aria-atomic="true" className={ok ? "toast show" : "toast"}>{ok ? toast.text : ""}</div>
      <div role="alert" aria-atomic="true" className={err ? "toast error show" : "toast error"}>{err ? toast.text : ""}</div>
    </div>
  );
}
