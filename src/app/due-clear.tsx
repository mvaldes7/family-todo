/** Small "x" control that clears a date or time input. 44px tap target; SVG only (no emoji). */
export function DueClearButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="clear-due" aria-label={label} onClick={onClick}>
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M2 2l8 8M10 2L2 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </button>
  );
}
