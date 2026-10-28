"use client";
import Link from "next/link";
import { useId, useState } from "react";
import type React from "react";
import { visibleTiles } from "@/lib/matrix";

export type Tile = { id: string; title: string; href: string; meta: string; urgent: boolean; bar: string | null };

/** One quadrant's cards: at most `max` shown, the rest behind a "Show N more" toggle. */
export function QuadrantList({ tiles, max = 2 }: { tiles: Tile[]; max?: number }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!tiles.length) return <p className="mx-empty">Nothing here</p>;
  const { shown, hidden } = visibleTiles(tiles, max, open);
  return (
    <>
      <ul className="mx-list" id={id}>
        {shown.map((t) => (
          <li key={t.id}>
            <Link className={t.bar ? "mx-tile own" : "mx-tile own own-b"} href={t.href} style={t.bar ? ({ "--c": t.bar } as React.CSSProperties) : undefined}>
              <span className="mx-t">{t.title}</span>
              {t.meta ? <span className={t.urgent ? "mx-m due" : "mx-m"}>{t.meta}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
      {tiles.length > max ? (
        <button type="button" className="mx-more" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {open ? "Show less" : `Show ${hidden} more`}
        </button>
      ) : null}
    </>
  );
}
