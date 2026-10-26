// Pure edit-mode state for a list row (unit tested). The row closes only after a successful save/delete.
import type { ListState } from "./lists/actions";

export type EditEvent = { type: "open" } | { type: "cancel" } | { type: "result"; state: ListState; prevOk: number };

export function editReducer(editing: boolean, ev: EditEvent): boolean {
  switch (ev.type) {
    case "open": return true;
    case "cancel": return false;
    // A new success (ok counter advanced, no error) closes; an error keeps the form open.
    case "result": return ev.state.error ? true : (ev.state.ok ?? 0) > ev.prevOk ? false : editing;
  }
}
