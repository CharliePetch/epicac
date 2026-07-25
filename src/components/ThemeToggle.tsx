"use client";

// Theme toggle: 32×32 bordered button, top-right. Shows a sun in dark mode
// and a moon in light mode — the icon previews what clicking switches to.

import React, { useEffect } from "react";
import { useTheme, watchSystemTheme } from "@/lib/theme";

export default function ThemeToggle() {
  const resolved = useTheme((s) => s.resolved);
  const sync = useTheme((s) => s.sync);
  const toggle = useTheme((s) => s.toggle);

  useEffect(() => {
    sync();
    return watchSystemTheme();
  }, [sync]);

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={resolved === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      className="h-8 w-8 flex items-center justify-center rounded-lg border border-hair text-ink-2 hover:text-ink hover:border-baseline transition-colors"
    >
      {resolved === "dark" ? (
        /* sun */
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        </svg>
      ) : (
        /* moon */
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        </svg>
      )}
    </button>
  );
}
