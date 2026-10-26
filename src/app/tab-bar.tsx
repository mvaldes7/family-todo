"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { tabs } from "@/lib/theme";

export function TabBar() {
  const path = usePathname();
  return (
    <nav className="tabbar" aria-label="Main">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} className={path === t.href ? "on" : undefined} aria-current={path === t.href ? "page" : undefined}>
          <i aria-hidden>{t.icon}</i>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
