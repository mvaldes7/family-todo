"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { showTabBar } from "@/lib/nav";

/** Header avatar → /family. Same visibility as the bottom nav. */
export function MeLink({ name, color }: { name: string; color: string }) {
  const path = usePathname();
  if (!showTabBar(true, path)) return null;
  return (
    <Link href="/family" className="me-link" aria-label={`Family and profile (${name})`} aria-current={path === "/family" ? "page" : undefined}>
      <span className="av" style={{ background: color }} aria-hidden>{name.slice(0, 1).toUpperCase()}</span>
    </Link>
  );
}
