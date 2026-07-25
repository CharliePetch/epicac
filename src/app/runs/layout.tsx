import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Run History",
  description: "Your locally stored solver runs: convergence overlays, config comparison, and exports.",
  // Run history is per-visitor local data — nothing useful for search engines.
  robots: { index: false, follow: true },
  alternates: { canonical: "/runs" },
};

export default function RunsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
