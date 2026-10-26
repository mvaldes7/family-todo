import type { Metadata, Viewport } from "next";
import "./globals.css";
import { TabBar } from "./tab-bar";

export const metadata: Metadata = {
  title: "Family To-Do",
  description: "Shared family to-do lists",
  icons: {
    icon: [{ url: "/icons/icon-32.png", sizes: "32x32", type: "image/png" }, { url: "/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: { title: "Family To-Do", capable: true, statusBarStyle: "default" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#5b4cf0" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <main className="shell">{children}</main>
        <TabBar />
      </body>
    </html>
  );
}
