import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import ThemeToggle from "@/components/ThemeToggle";
import "./globals.css";
import {
  AUTHOR,
  SITE_DESCRIPTION,
  SITE_KEYWORDS,
  SITE_NAME,
  SITE_TAGLINE,
  SITE_URL,
} from "@/lib/site";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "EPICAC — Free Online Solver · Excel-Style Optimization in Your Browser",
    template: "%s — EPICAC",
  },
  description: SITE_DESCRIPTION,
  keywords: SITE_KEYWORDS,
  authors: [{ name: AUTHOR.name, url: AUTHOR.linkedin }],
  creator: `${AUTHOR.name} (${AUTHOR.location})`,
  publisher: AUTHOR.name,
  robots: { index: true, follow: true },
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: SITE_NAME,
    title: "EPICAC — Free Online Solver",
    description:
      "A free Excel-Solver-style optimizer that runs entirely in your browser: LP/MIP, GRG nonlinear, and evolutionary engines with live telemetry. No signup, no upload.",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "EPICAC — Free Online Solver",
    description:
      "Excel Solver, rebuilt for the browser — with the telemetry Excel never gave you. Free, no signup, data never leaves your machine.",
  },
};

// Structured data: the app + its author, for entity association in search.
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebApplication",
      "@id": `${SITE_URL}/#app`,
      name: SITE_NAME,
      alternateName: [SITE_TAGLINE, "Free Online Solver"],
      url: SITE_URL,
      description: SITE_DESCRIPTION,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Any (runs in the browser)",
      browserRequirements: "Requires a modern browser with WebAssembly",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      featureList:
        "Simplex LP/MIP solver (HiGHS), GRG nonlinear solver, evolutionary solver, Excel .xlsx import, sensitivity analysis with shadow prices, live convergence telemetry, run history and insights",
      creator: { "@id": `${SITE_URL}/#author` },
      isAccessibleForFree: true,
    },
    {
      "@type": "Person",
      "@id": `${SITE_URL}/#author`,
      name: AUTHOR.name,
      address: {
        "@type": "PostalAddress",
        addressRegion: "CT",
        addressCountry: "US",
      },
      sameAs: [AUTHOR.linkedin, AUTHOR.github],
      url: SITE_URL,
    },
  ],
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
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {/* Pre-paint theme: apply persisted choice before first paint. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              '(function(){try{var t=localStorage.theme;if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}})()',
          }}
        />
      </head>
      <body className="h-screen flex flex-col overflow-hidden">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <header className="flex items-center gap-6 px-5 h-12 shrink-0 border-b border-hair bg-[var(--page)]/80 backdrop-blur">
          <Link
            href="/"
            className="flex items-center gap-2.5 shrink-0"
            title="Extremely Patient Iterative Constraint-Appeasing Computer"
          >
            <span
              aria-hidden
              className="inline-block size-2.5 rounded-full"
              style={{ background: "var(--accent)" }}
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
                className="px-3 py-1.5 rounded-md text-muted hover:text-ink transition-colors"
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-4">
            <span className="text-xs text-muted hidden md:inline">
              Free online solver — LP · MIP · GRG · Evolutionary, all in-browser
            </span>
            <ThemeToggle />
          </div>
        </header>
        <main className="flex-1 min-h-0 flex flex-col">{children}</main>
      </body>
    </html>
  );
}
