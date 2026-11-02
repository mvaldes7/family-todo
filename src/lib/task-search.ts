// My Tasks search: client-side title + notes match (pure; unit tested). Case- and accent-insensitive;
// every whitespace-separated word must appear in the title or the notes.
const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function searchTerms(q: string): string[] {
  return norm(q).split(/\s+/).filter(Boolean);
}

export function matchesSearch(t: { title: string; notes?: string | null }, q: string): boolean {
  const terms = searchTerms(q);
  if (!terms.length) return true;
  const hay = norm(`${t.title}\n${t.notes ?? ""}`);
  return terms.every((w) => hay.includes(w));
}

export function filterBySearch<T extends { title: string; notes?: string | null }>(tasks: T[], q: string): T[] {
  return searchTerms(q).length ? tasks.filter((t) => matchesSearch(t, q)) : tasks;
}
