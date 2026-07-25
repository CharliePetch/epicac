// Author/attribution footer for the scrollable content pages.

import { AUTHOR } from "@/lib/site";

export default function SiteFooter() {
  return (
    <footer className="border-t border-hair mt-10 py-6 text-xs text-muted">
      <div className="max-w-3xl mx-auto px-6 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span>
          EPICAC — a free online solver, built in {AUTHOR.location} by{" "}
          <span className="text-ink-2">{AUTHOR.name}</span>.
        </span>
        <a
          className="underline hover:text-ink"
          href={AUTHOR.linkedin}
          rel="me author"
          target="_blank"
        >
          LinkedIn
        </a>
        <span aria-hidden>·</span>
        <a className="underline hover:text-ink" href={AUTHOR.repo} rel="me" target="_blank">
          Source on GitHub
        </a>
      </div>
    </footer>
  );
}
