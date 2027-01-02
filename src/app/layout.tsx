import type { Metadata, Viewport } from "next";
import "./globals.css";
import { TabBar } from "./tab-bar";
import { DeleteFocus } from "./delete-focus";
import { isAuthConfigured } from "@/lib/config";
import { getAppState } from "@/lib/server/app-state";
import { MeLink } from "./me-link";
import { accentVars } from "@/lib/accent";

export const metadata: Metadata = {
  title: "Family To-Do",
  description: "Shared family to-do lists",
  icons: {
    icon: [{ url: "/icons/icon-32.png", sizes: "32x32", type: "image/png" }, { url: "/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: { title: "Family To-Do", capable: true, statusBarStyle: "default" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: "#3b7bf6" };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Signed out (including /sign-in and 404s) -> no bottom nav. Session lookup is cached per request.
  const state = isAuthConfigured() ? await getAppState() : null;
  const signedIn = Boolean(state && state.kind !== "signed-out" && state.kind !== "not-configured");
  const me = state?.kind === "ready" ? state.membership : null;
  return (
    <html lang="en" style={accentVars(me?.color) as React.CSSProperties}>
      <body>
        <main className="shell"><div className="safe-top" aria-hidden="true" />{me ? <MeLink name={me.displayName} color={me.color} /> : null}{children}</main>
        <TabBar signedIn={signedIn} />
        {signedIn ? <DeleteFocus /> : null}
      </body>
    </html>
  );
}
