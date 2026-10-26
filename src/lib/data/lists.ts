// Lists data access. Takes a Scope from withFamily(); never a raw connection.
import { logEvent } from "./activity.ts";
import type { Scope } from "./scope.ts";
import { cleanEmoji, cleanName, isUuid, ValidationError } from "../validate.ts";

export type List = { id: string; name: string; emoji: string; sort: number; open: number; done: number };

const toList = (r: Record<string, unknown>): List => ({
  id: String(r.id), name: String(r.name), emoji: String(r.emoji), sort: Number(r.sort), open: Number(r.open ?? 0), done: Number(r.done ?? 0),
});

export async function getLists(s: Scope): Promise<List[]> {
  const { rows } = await s.tx.query(
    `select l.id, l.name, l.emoji, l.sort,
            count(t.id) filter (where t.completed_at is null)::int as open,
            count(t.id) filter (where t.completed_at is not null)::int as done
       from lists l left join tasks t on t.list_id = l.id and t.family_id = l.family_id
      where l.family_id = $1
      group by l.id order by l.sort, l.created_at`,
    [s.familyId],
  );
  return rows.map(toList);
}

export async function getList(s: Scope, id: unknown): Promise<List | null> {
  if (!isUuid(id)) return null;
  return (await getLists(s)).find((l) => l.id === id) ?? null;
}

export async function createList(s: Scope, input: { name: unknown; emoji: unknown }): Promise<string> {
  const name = cleanName(input.name, "List name"), emoji = cleanEmoji(input.emoji);
  const { rows } = await s.tx.query(
    `insert into lists (family_id, name, emoji, sort)
     values ($1, $2, $3, coalesce((select max(sort) + 1 from lists where family_id = $1), 0))
     returning id`,
    [s.familyId, name, emoji],
  );
  await logEvent(s, "list_created", { meta: { name, emoji } });
  return String(rows[0].id);
}

export async function updateList(s: Scope, id: unknown, input: { name: unknown; emoji: unknown }): Promise<void> {
  if (!isUuid(id)) throw new ValidationError("List not found.");
  const r = (await s.tx.query("update lists set name = $3, emoji = $4 where id = $2 and family_id = $1", [
    s.familyId, id, cleanName(input.name, "List name"), cleanEmoji(input.emoji),
  ]));
  if (!r.rowCount) throw new ValidationError("List not found.");
}

/** Deletes the list and its tasks. The last list can't be deleted (tasks always need a list). */
export async function deleteList(s: Scope, id: unknown): Promise<void> {
  if (!isUuid(id)) throw new ValidationError("List not found.");
  const { rows } = await s.tx.query("select count(*)::int as n from lists where family_id = $1", [s.familyId]);
  if (Number(rows[0].n) <= 1) throw new ValidationError("Keep at least one list.");
  const r = (await s.tx.query("delete from lists where id = $2 and family_id = $1", [s.familyId, id]));
  if (!r.rowCount) throw new ValidationError("List not found.");
}
