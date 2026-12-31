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
  const units = [[1e9, "B"], [1e6, "M"], [1e3, "K"]];
  for (let i = 0; i < units.length; i++) {
    const [size, suffix] = units[i];
    if (n < size) continue;
    const v = n / size;
    const rounded = v >= 10 || suffix === "K" ? Math.round(v) : Math.round(v * 10) / 10;
    if (rounded >= 1000 && i > 0) return `$${(rounded / 1000).toFixed(1)}${units[i - 1][1]}`; // 999.6K -> $1.0M
    return `$${rounded}${suffix}`;
  }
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

// Signed, with currency: "-$1.2B", "EUR 340M". Used for reported financials, where negatives and zero are real values.
export function fmtAmount(n, currency = "USD") {
  if (n == null || !Number.isFinite(n)) return "\u2014";
  const body = n === 0 ? "$0" : fmtMoney(Math.abs(n));
  return (n < 0 ? "-" : "") + (currency === "USD" ? body : body.replace("$", `${currency} `));
}

export const fmtPct = (v, digits = 0) => (v == null || !Number.isFinite(v) ? "\u2014" : `${(v * 100).toFixed(digits)}%`);
