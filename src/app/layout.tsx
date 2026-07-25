import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "EPICAC — Every Problem Is Constraints And Cells",
  description:
    "EPICAC: an Excel-Solver-style optimizer that runs entirely in your browser. Simplex LP/MIP, GRG Nonlinear, and Evolutionary engines with live telemetry and run insights.",
};

const nav = [
  { href: "/", label: "Workbench" },
  { href: "/runs", label: "Runs" },
  { href: "/templates", label: "Templates" },
  { href: "/faq", label: "FAQ" },
];

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="h-screen flex flex-col overflow-hidden">
        <header className="flex items-center gap-6 px-5 h-12 shrink-0 border-b border-hair bg-surface">
          <Link
            href="/"
            className="flex items-center gap-2.5 shrink-0"
            title="Extremely Patient Iterative Constraint-Appeasing Computer"
          >
            <span
              aria-hidden
              className="inline-block size-2.5 rounded-full"
              style={{ background: "var(--series-1)" }}
            />
            <span className="font-mono font-bold tracking-[0.18em] text-[15px]">EPICAC</span>
            <span className="text-muted text-[11px] font-normal hidden lg:inline border-l border-hair pl-2.5">
              Every Problem Is Constraints And Cells
            </span>
          </Link>
          <nav className="flex items-center gap-1 text-sm">
            {nav.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className="px-3 py-1.5 rounded-md text-ink-2 hover:text-ink hover:bg-surface-2 transition-colors"
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto text-xs text-muted hidden sm:block">
            LP · GRG · Evolutionary — all in-browser, nothing uploaded
          </div>
        </header>
        <main className="flex-1 min-h-0 flex flex-col">{children}</main>
      </body>
    </html>
  );
}
