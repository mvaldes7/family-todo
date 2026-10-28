"use client";
import { useEffect, useId, useRef, useState } from "react";
import { EMOJI_CHOICES, parseCustomEmoji } from "@/lib/emoji";

/** Emoji button + bottom-sheet grid. Writes the choice to a hidden `emoji` field for the enclosing form. */
export function EmojiPicker({ defaultValue = "📋", label = "List emoji" }: { defaultValue?: string; label?: string }) {
  const [value, setValue] = useState(defaultValue);
  const [custom, setCustom] = useState("");
  const [error, setError] = useState<string | null>(null);
  const dlg = useRef<HTMLDialogElement>(null);
  const hidden = useRef<HTMLInputElement>(null);
  const titleId = useId(), errId = useId();

  // Follow the parent form's reset (e.g. after a successful create).
  useEffect(() => {
    const form = hidden.current?.form;
    if (!form) return;
    const onReset = () => setValue(defaultValue);
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [defaultValue]);

  const close = () => { dlg.current?.close(); setCustom(""); setError(null); };
  const choose = (e: string) => { setValue(e); close(); };
  const applyCustom = () => {
    const r = parseCustomEmoji(custom);
    if ("error" in r) setError(r.error); else choose(r.value);
  };

  return (
    <>
      <input ref={hidden} type="hidden" name="emoji" value={value} />
      <button type="button" className="emoji-in emoji-btn" aria-haspopup="dialog" aria-label={`${label}: ${value}. Change`}
        onClick={() => dlg.current?.showModal()}>{value}</button>
      <dialog ref={dlg} className="sheet" aria-labelledby={titleId} onClose={() => { setCustom(""); setError(null); }}
        onClick={(e) => e.target === dlg.current && close()}>
        <div className="emoji-sheet">
          <div className="sheet-hd">
            <span />
            <b id={titleId}>Choose emoji</b>
            <button type="button" className="icon" aria-label="Close without choosing" onClick={close}>✕</button>
          </div>
          <div className="sheet-body">
            <div className="emoji-grid" role="group" aria-label="Emojis">
              {EMOJI_CHOICES.map((e) => (
                <button key={e} type="button" className="emoji-opt" aria-pressed={e === value} aria-label={e}
                  onClick={() => choose(e)}>{e}</button>
              ))}
            </div>
            <div className="emoji-custom">
              <input aria-label="Custom emoji" placeholder="Or type any emoji" value={custom} maxLength={16} autoComplete="off"
                aria-invalid={!!error} aria-describedby={error ? errId : undefined}
                onChange={(e) => { setCustom(e.target.value); setError(null); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyCustom(); } }} />
              <button type="button" className="btn sm" onClick={applyCustom}>Use</button>
            </div>
            {error ? <p id={errId} className="err" role="alert">{error}</p> : null}
          </div>
        </div>
      </dialog>
    </>
  );
}
