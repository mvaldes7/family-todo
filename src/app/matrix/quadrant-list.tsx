"use client";
import Link from "next/link";
import type React from "react";

export type Tile = { id: string; title: string; href: string; meta: string; urgent: boolean; bar: string | null };

/** One quadrant's cards, soonest due first: all of them, in a list that scrolls inside the quadrant (~5 in view). */
export function QuadrantList({ tiles }: { tiles: Tile[] }) {
  if (!tiles.length) return <p className="mx-empty">Nothing here</p>;
  return (
    <ul className="mx-list mx-scroll" tabIndex={0} aria-label={`${tiles.length} tasks, scrollable`}>
      {tiles.map((t) => (
        <li key={t.id}>
          <Link className={t.bar ? "mx-tile own" : "mx-tile own own-b"} href={t.href} style={t.bar ? ({ "--c": t.bar } as React.CSSProperties) : undefined}>
            <span className="mx-t">{t.title}</span>
            {t.meta ? <span className={t.urgent ? "mx-m due" : "mx-m"}>{t.meta}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
