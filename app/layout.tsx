import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";

import { AppShell } from "@/components/shell/AppShell";
import { ToastProvider } from "@/components/ui/Toast";

import "./globals.css";

/**
 * `next/font/google` downloads at build time and serves the files from this
 * application. No request reaches Google at runtime — which matters for a tool
 * that is meant to run entirely locally.
 */
const sans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

/**
 * Every screen names itself. With one title for all of them, several open tabs
 * could not be told apart, and Next's announcer — which reads a changed title
 * out after a navigation — had nothing to say to a screen reader.
 */
export const metadata: Metadata = {
  title: { default: "Preiswächter", template: "%s · Preiswächter" },
  description:
    "Findet Angebote für ein Modell oder eine ganze Produktart und meldet gute Preise",
};

/**
 * The shell reads the worker's last run, so the layout is request-time.
 *
 * Without this, Next prerenders `/_not-found` — the one static route left —
 * and the database read would run at build time against a file that need not
 * exist there. `better-sqlite3` is also native, so this route tree stays on the
 * Node runtime for the same reason every DB-reading page does.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="de" className={`${sans.variable} ${mono.variable}`}>
      <body className="font-[family-name:var(--font-sans)] antialiased">
        <ToastProvider>
          <AppShell>{children}</AppShell>
        </ToastProvider>
      </body>
    </html>
  );
}
