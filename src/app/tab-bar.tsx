"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { tabs } from "@/lib/theme";
import { showTabBar } from "@/lib/nav";

/** Bottom nav. Hidden when signed out (signedIn comes from the server layout) and always on /sign-in. */
export function TabBar({ signedIn }: { signedIn: boolean }) {
  const path = usePathname();
  if (!showTabBar(signedIn, path)) return null;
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
