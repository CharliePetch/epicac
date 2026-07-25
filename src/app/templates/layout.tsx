import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Free Solver Templates — LP, Knapsack, Portfolio & Scheduling Examples",
  description:
    "Ready-to-solve optimization templates for EPICAC, the free online solver: product mix (linear programming), knapsack, sprint prioritization, portfolio allocation, staff scheduling, the classic diet problem, and a multimodal demo. Open in the browser or download as .xlsx.",
  alternates: { canonical: "/templates" },
};

export default function TemplatesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
