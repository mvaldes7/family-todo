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
export function SearchSection({ items, head, empty, children, className, label }: {
  items: Item[]; head: (n: number) => ReactNode; empty?: ReactNode; children: ReactNode; className?: string; label?: string;
}) {
  const q = useContext(Q);
  const n = filterBySearch(items, q).length;
  if (q.trim() && !n && !empty) return null;
  return (
    <div className={className} role={label ? "region" : undefined} aria-label={label}>
      {head(n)}
      <section className="grp">{n ? children : q.trim() && items.length ? <p className="empty">No matches.</p> : empty ?? null}</section>
    </div>
  );
}

export function SearchItem({ title, notes, children }: Item & { children: ReactNode }) {
  return matchesSearch({ title, notes }, useContext(Q)) ? <>{children}</> : null;
}
