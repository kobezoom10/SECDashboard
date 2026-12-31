// Turns a raw sec-api.io record (any of the four SEC feeds) into one slim, uniform shape.
// Used by BOTH the nightly sync script (Node) and the browser, so they can never disagree.

export const FEEDS = {
  enforcement: {
    label: "Enforcement Actions",
    short: "Enforcement",
    endpoint: "https://api.sec-api.io/sec-enforcement-actions",
    dateField: "releasedAt",
  },
  litigation: {
    label: "Litigation Releases",
    short: "Litigation",
    endpoint: "https://api.sec-api.io/sec-litigation-releases",
    dateField: "releasedAt",
  },
  admin: {
    label: "Administrative Proceedings",
    short: "Admin",
    endpoint: "https://api.sec-api.io/sec-administrative-proceedings",
    dateField: "releasedAt",
  },
  aaer: {
    label: "AAERs",
    short: "AAER",
    endpoint: "https://api.sec-api.io/aaers",
    dateField: "dateTime",
  },
};

const MAX_SUMMARY = 700;

const text = (v) => (typeof v === "string" ? v.trim() : "");

// Names show up as plain strings or as objects depending on feed.
const nameOf = (v) => {
  if (typeof v === "string") return v.trim();
  if (v && typeof v === "object") return text(v.name) || text(v.title) || text(v.section) || text(v.label);
  return "";
};

const list = (v) => (Array.isArray(v) ? v : []);

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

function pickUrl(raw) {
  if (text(raw.url)) return raw.url;
  const urls = list(raw.urls).filter(Boolean);
  const summary = urls.find((u) => u.type === "Administrative Summary" && text(u.url));
  if (summary) return summary.url;
  const firstUrl = urls.find((u) => text(u.url));
  if (firstUrl) return firstUrl.url;
  const firstRes = list(raw.resources).find((r) => r && text(r.url));
  return firstRes ? firstRes.url : "";
}

export function normalizeRecord(raw, feed) {
  if (!raw || typeof raw !== "object") return null;

  const date = text(raw.releasedAt || raw.dateTime || raw.filedAt).slice(0, 10);

  const entities = list(raw.entities)
    .filter((e) => e && nameOf(e))
    .slice(0, 10)
    .map((e) => ({
      name: nameOf(e),
      ...(text(e.ticker) ? { ticker: e.ticker.trim() } : {}),
      ...(e.cik ? { cik: String(e.cik).replace(/^0+/, "") } : {}),
    }));

  const respondentNames = list(raw.respondents).map(nameOf).filter(Boolean);
  const entityNames = entities.map((e) => e.name);

  const title =
    text(raw.title) ||
    (respondentNames.length ? respondentNames.slice(0, 4).join("; ") : "") ||
    (entityNames.length ? entityNames.slice(0, 4).join("; ") : "") ||
    "SEC action";

  const penalties = list(raw.penaltyAmounts)
    .filter((p) => p && num(p.penaltyAmount) > 0)
    .map((p) => ({ amount: num(p.penaltyAmount), on: nameOf(p.imposedOn) }));
  const penalty = penalties.reduce((s, p) => s + p.amount, 0);

  const releaseNoRaw = raw.releaseNo ?? raw.releaseNumbers;
  const releaseNo = Array.isArray(releaseNoRaw) ? releaseNoRaw.join(", ") : text(String(releaseNoRaw ?? ""));

  const tags = [...new Set(list(raw.tags).map((t) => text(t).toLowerCase()).filter(Boolean))];

  const id = text(String(raw.id ?? "")) || `${feed}:${releaseNo || date}:${title.slice(0, 40)}`;

  return {
    id,
    feed,
    date,
    title,
    summary: text(raw.summary).slice(0, MAX_SUMMARY),
    tags,
    entities,
    penalty,
    penalties: penalties.slice(0, 6),
    settled: typeof raw.hasAgreedToSettlement === "boolean" ? raw.hasAgreedToSettlement : null,
    sections: list(raw.violatedSections).map(nameOf).filter(Boolean).slice(0, 6),
    relief: list(raw.requestedRelief).map(nameOf).filter(Boolean).slice(0, 5),
    releaseNo,
    url: pickUrl(raw),
  };
}
