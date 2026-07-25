"use client";

// Sticky FAQ table of contents with scroll-position tracking.

import React, { useEffect, useState } from "react";

export interface TocGroup {
  label: string;
  items: { id: string; title: string }[];
}

export default function FaqToc({ groups }: { groups: TocGroup[] }) {
  const [active, setActive] = useState<string>("");

  useEffect(() => {
    const sections = Array.from(document.querySelectorAll("section[id]"));
    const observer = new IntersectionObserver(
      (entries) => {
        // Track the topmost section currently intersecting the reading band.
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-15% 0px -65% 0px" }
    );
    sections.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, []);

  return (
    <nav aria-label="FAQ contents" className="text-[13px]">
      {groups.map((g) => (
        <div key={g.label} className="mb-4">
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted mb-1.5">
            {g.label}
          </div>
          <ul className="flex flex-col">
            {g.items.map((item) => (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  className={`block py-1 pl-3 border-l transition-colors ${
                    active === item.id
                      ? "border-[var(--series-1)] text-ink"
                      : "border-hair text-muted hover:text-ink-2 hover:border-baseline"
                  }`}
                >
                  {item.title}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
