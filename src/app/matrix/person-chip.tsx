import Link from "next/link";
import { initial } from "@/lib/format";

type Person = { userId: string; displayName: string; color: string };

/** Compact person picker: a small chip (avatar + name ▾) that opens a menu of links. No JS needed. */
export function PersonChip({ people, who }: { people: Person[]; who: string }) {
  const cur = people.find((p) => p.userId === who) ?? people[0];
  if (!cur) return null;
  return (
    <details className="who-pick">
      <summary className="who" aria-label={`Person: ${cur.displayName}. Change person`} style={{ borderColor: cur.color }}>
        <span className="av" style={{ background: cur.color }} aria-hidden>{initial(cur.displayName)}</span>
        <span className="nm">{cur.displayName}</span><span aria-hidden>▾</span>
      </summary>
      <nav className="who-menu" aria-label="Person">
        {people.map((m) => (
          <Link key={m.userId} href={`/matrix?who=${encodeURIComponent(m.userId)}`} aria-current={m.userId === who ? "page" : undefined}>
            <span className="av" style={{ background: m.color }} aria-hidden>{initial(m.displayName)}</span><span className="nm">{m.displayName}</span>
          </Link>
        ))}
      </nav>
    </details>
  );
}
