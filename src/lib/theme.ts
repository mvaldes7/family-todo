// Colors from the mockups (/mockups/family-todo).
export const theme = {
  accent: "#5b4cf0",
  bg: "#f7f7fb",
  ink: "#1d1b2e",
  muted: "#8d8aa0",
  done: "#34c27a",
  mike: "#3b7bf6",
  wife: "#ec4f9a",
  quadrant: { doNow: "#e5484d", schedule: "#f5a524", delegate: "#3b82f6", later: "#22a565" },
} as const;

export type Tab = { href: string; label: string; icon: string };
export const tabs: readonly Tab[] = [
  { href: "/", label: "Today", icon: "☀" },
  { href: "/my-tasks", label: "My Tasks", icon: "☑" },
  { href: "/matrix", label: "Matrix", icon: "▦" },
  { href: "/activity", label: "Activity", icon: "♡" },
  { href: "/lists", label: "Lists", icon: "≡" },
];
