import { getAppState } from "@/lib/server/app-state";
import { withFamily } from "@/lib/server/data";
import { getLists } from "@/lib/data/lists";
import { listMembers } from "@/lib/family";
import { AddTask } from "../add-task";
import { gate } from "../gate";
import { ListRow, NewListForm } from "../list-forms";

export const dynamic = "force-dynamic";

export default async function ListsPage() {
  const s = await getAppState();
  const blocked = gate(s, "Lists", "Shared lists", "/lists");
  if (blocked || s.kind !== "ready") return blocked;
  const { lists, members } = await withFamily(async (scope) => ({ lists: await getLists(scope), members: await listMembers(scope.tx) }));
  return (
    <>
      <header className="hdr">
        <h1>Lists</h1>
        <p className="sub">{lists.length} shared {lists.length === 1 ? "list" : "lists"}</p>
      </header>
      <section className="grp">
        {lists.map((l) => (
          <ListRow key={l.id} id={l.id} name={l.name} emoji={l.emoji} open={l.open} canDelete={lists.length > 1} />
        ))}
      </section>
      <p className="sec">New list</p>
      <section className="grp"><NewListForm /></section>
      <AddTask
        lists={lists.map((l) => ({ id: l.id, label: `${l.emoji} ${l.name}` }))}
        members={members.map((m) => ({ id: m.userId, label: m.displayName, color: m.color }))}
        me={s.user.id}
      />
    </>
  );
}
