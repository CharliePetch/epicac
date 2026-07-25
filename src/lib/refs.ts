// A1-style reference utilities shared across the app.

export interface RefCoord {
  col: number; // 1-based
  row: number; // 1-based
}

export function colName(col: number): string {
  let s = "";
  while (col > 0) {
    const rem = (col - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    col = Math.floor((col - 1) / 26);
  }
  return s;
}

export function colIndex(letters: string): number {
  let c = 0;
  for (const ch of letters.toUpperCase()) c = c * 26 + (ch.charCodeAt(0) - 64);
  return c;
}

const REF_RE = /^\$?([A-Za-z]{1,3})\$?([0-9]+)$/;

export function isCellRef(s: string): boolean {
  return REF_RE.test(s.trim());
}

export function parseRef(s: string): RefCoord | null {
  const m = REF_RE.exec(s.trim());
  if (!m) return null;
  return { col: colIndex(m[1]), row: parseInt(m[2], 10) };
}

export function refToA1(c: RefCoord): string {
  return `${colName(c.col)}${c.row}`;
}

export function normalizeRef(s: string): string {
  const c = parseRef(s);
  return c ? refToA1(c) : s.trim().toUpperCase();
}

/** Expand "A1:B3" (or a single ref) into individual refs, row-major. */
export function expandRange(range: string): string[] {
  const parts = range.split(":");
  if (parts.length === 1) {
    const c = parseRef(parts[0]);
    return c ? [refToA1(c)] : [];
  }
  const a = parseRef(parts[0]);
  const b = parseRef(parts[1]);
  if (!a || !b) return [];
  const out: string[] = [];
  for (let r = Math.min(a.row, b.row); r <= Math.max(a.row, b.row); r++) {
    for (let c = Math.min(a.col, b.col); c <= Math.max(a.col, b.col); c++) {
      out.push(`${colName(c)}${r}`);
    }
  }
  return out;
}

/** Expand a comma-separated list of refs/ranges: "A1:A5, C2" */
export function expandRefList(list: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of list.split(",")) {
    const t = part.trim();
    if (!t) continue;
    for (const ref of expandRange(t)) {
      if (!seen.has(ref)) {
        seen.add(ref);
        out.push(ref);
      }
    }
  }
  return out;
}

export function isRangeOrRefList(s: string): boolean {
  return s
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .every((p) => {
      const parts = p.split(":");
      return parts.length <= 2 && parts.every((x) => isCellRef(x));
    });
}
