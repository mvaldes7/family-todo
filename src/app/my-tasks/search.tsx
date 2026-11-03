"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import { filterBySearch, matchesSearch } from "@/lib/task-search";

type Item = { title: string; notes: string | null };
const Q = createContext("");

/** Holds the search text; works on top of the server-side person/range filters (URL), purely client-side. */
export function SearchScope({ children }: { children: ReactNode }) {
  const [q, setQ] = useState("");
  return (
    <Q.Provider value={q}>
      <div className="task-search" role="search">
        <input type="search" className="search-in" placeholder="Search tasks and notes" aria-label="Search tasks"
          value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="search" autoComplete="off" />
      </div>
      {children}
    </Q.Provider>
  );
}

/** A section whose header count follows the search; hidden while searching if nothing in it matches. */
/** Props must stay serializable: this is rendered from a Server Component. */
export function SearchSection({ items, label, range, variant, empty, children, className }: {
  items: Item[]; label: string; range?: string | null; variant?: "done"; empty?: ReactNode; children: ReactNode; className?: string;
}) {
  const q = useContext(Q);
  const n = filterBySearch(items, q).length;
  if (q.trim() && !n && !empty) return null;
  return (
    <div className={className} role={variant === "done" ? undefined : "region"} aria-label={variant === "done" ? undefined : label}>
      {variant === "done"
        ? <p className="sec">{label} · {n}</p>
        : <h2 className="sec">{label} · {n}{range ? <span className="sec-range"> · {range}</span> : null}</h2>}
      <section className="grp">{n ? children : q.trim() && items.length ? <p className="empty">No matches.</p> : empty ?? null}</section>
    </div>
  );
}

export function SearchItem({ title, notes, children }: Item & { children: ReactNode }) {
  return matchesSearch({ title, notes }, useContext(Q)) ? <>{children}</> : null;
}
