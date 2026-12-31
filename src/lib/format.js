export const FEED_ORDER = ["enforcement", "litigation", "admin", "aaer"];

// Chart colors: validated categorical slots on the dark surface (see docs/design.md).
export const SLOTS = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23"];
export const FEED_COLOR = {
  enforcement: SLOTS[0],
  litigation: SLOTS[1],
  admin: SLOTS[2],
  aaer: SLOTS[3],
};

export function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function fmtMoney(n) {
  if (!n) return "—";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

export const fmtInt = (n) => (Number.isFinite(n) ? n.toLocaleString("en-US") : "—");

export const titleCase = (s) => s.replace(/\b\w/g, (c) => c.toUpperCase());

export function edgarLink(cik) {
  return `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${encodeURIComponent(cik)}&type=&dateb=&owner=include&count=40`;
}

export function citation(r, feedLabel) {
  const parts = [r.title, feedLabel, r.releaseNo && `Release ${r.releaseNo}`, fmtDate(r.date), r.url].filter(Boolean);
  return parts.join(", ");
}
