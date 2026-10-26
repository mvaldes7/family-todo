import Link from "next/link";
import { getAppState } from "@/lib/server/app-state";
import { withFamily } from "@/lib/server/data";
import { getLists } from "@/lib/data/lists";
import { listMembers } from "@/lib/family";
import { AddTask } from "../add-task";
import { gate } from "../gate";
import { EditList, NewListForm } from "../list-forms";

export const dynamic = "force-dynamic";

export default async function ListsPage() {
  const s = await getAppState();
  const blocked = gate(s, "Lists", "Shared lists");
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
          <div key={l.id} className="t list-row">
            <Link href={`/lists/${l.id}`} className="list-link">
              <span className="emoji" aria-hidden>{l.emoji}</span>
              <span>{l.name}</span>
              <span className="r">{l.open} left</span>
            </Link>
            <EditList id={l.id} name={l.name} emoji={l.emoji} canDelete={lists.length > 1} />
          </div>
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
