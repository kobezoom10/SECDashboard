// Search + filter engine that runs over the in-memory dataset.
//
// Query syntax:  revenue recognition        both words must appear
//                "channel stuffing"         exact phrase
//                -cybersecurity             exclude
//                bribery OR FCPA            either

export function parseQuery(q) {
  const groups = [];
  const nots = [];
  let orNext = false;
  const clean = (q || "").replace(/[\u201C\u201D]/g, '"'); // curly quotes from Word/phones
  for (const m of clean.matchAll(/-?"[^"]+"|\S+/g)) {
    let tok = m[0];
    if (tok === "OR") {
      orNext = true;
      continue;
    }
    if (tok === "-") continue; // half-typed exclusion
    const neg = tok.startsWith("-");
    if (neg) tok = tok.slice(1);
    const term = tok.replace(/^"|"$/g, "").trim().toLowerCase();
    if (!term) continue;
    if (neg) {
      nots.push(term);
      continue; // an exclusion doesn't consume a pending OR
    }
    if (orNext && groups.length) groups[groups.length - 1].push(term);
    else groups.push([term]);
    orNext = false;
  }
  return { groups, nots };
}

export const DEFAULT_FILTERS = {
  feed: "enforcement", // a feed id, or "all"
  q: "",
  tags: [],
  tagMode: "all", // "all" | "any"
  from: "",
  to: "",
  outcome: "any", // "any" | "settled" | "contested"
  minPenalty: 0,
  sort: "date-desc",
};

function matchesBase(r, f, parsed) {
  if ((f.from || f.to) && !r.date) return false;
  if (f.from && r.date < f.from) return false;
  if (f.to && r.date > f.to) return false;
  if (f.outcome === "settled" && r.settled !== true) return false;
  if (f.outcome === "contested" && r.settled !== false) return false;
  if (f.minPenalty && r.penalty < f.minPenalty) return false;
  if (parsed.groups.length || parsed.nots.length) {
    const h = r._h;
    if (!parsed.groups.every((g) => g.some((t) => h.includes(t)))) return false;
    if (parsed.nots.some((t) => h.includes(t))) return false;
  }
  return true;
}

const SORTERS = {
  "date-desc": (a, b) => b.date.localeCompare(a.date) || b.penalty - a.penalty,
  "date-asc": (a, b) => a.date.localeCompare(b.date) || b.penalty - a.penalty,
  "penalty-desc": (a, b) => b.penalty - a.penalty || b.date.localeCompare(a.date),
};

// Returns the matches for every filter EXCEPT tags (used to build tag counts),
// and the final matches with tags applied.
export function applyFilters(records, f) {
  const parsed = parseQuery(f.q);
  const base = records.filter((r) => matchesBase(r, f, parsed));
  let results = base;
  if (f.tags.length) {
    results = f.tagMode === "any"
      ? base.filter((r) => f.tags.some((t) => r.tags.includes(t)))
      : base.filter((r) => f.tags.every((t) => r.tags.includes(t)));
  }
  results = [...results].sort(SORTERS[f.sort] || SORTERS["date-desc"]);
  return { base, results };
}

export function tagCounts(records) {
  const m = new Map();
  for (const r of records) for (const t of r.tags) m.set(t, (m.get(t) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
