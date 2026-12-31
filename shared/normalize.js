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
const MAX_PARTIES = 25;

const text = (v) => (typeof v === "string" ? v.trim() : "");

// Names show up as plain strings or as objects depending on feed.
const nameOf = (v) => {
  if (typeof v === "string") return v.trim();
  if (v && typeof v === "object") return text(v.name) || text(v.title) || text(v.section) || text(v.label);
  return "";
};

const list = (v) => (Array.isArray(v) ? v : []);

// Dollar amounts arrive as numbers, numeric strings, "$3,000,000", or only as text like "$4 million".
const SCALE = { thousand: 1e3, million: 1e6, billion: 1e9 };
function parseMoney(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v !== "string") return 0;
  const m = v.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*(thousand|million|billion)?/i);
  if (!m) return 0;
  return Number(m[1]) * (m[2] ? SCALE[m[2].toLowerCase()] : 1);
}

// Only ever link to https pages; anything else in the data (javascript:, data:, ...) is dropped.
function safeUrl(u) {
  if (typeof u !== "string") return "";
  try {
    return new URL(u.trim()).protocol === "https:" ? u.trim() : "";
  } catch {
    return "";
  }
}

function pickUrl(raw) {
  const direct = safeUrl(raw.url);
  if (direct) return direct;
  const urls = list(raw.urls).filter((u) => u && safeUrl(u.url));
  const best =
    urls.find((u) => u.type === "Administrative Summary") || urls.find((u) => u.type === "primary") || urls[0];
  if (best) return safeUrl(best.url);
  const res = list(raw.resources).find((r) => r && safeUrl(r.url));
  return res ? safeUrl(res.url) : "";
}

export function normalizeRecord(raw, feed) {
  if (!raw || typeof raw !== "object") return null;

  const date = text(raw.releasedAt || raw.dateTime || raw.filedAt).slice(0, 10);

  // Respondents (admin feed, AAERs) are parties too. Add any that the entities list left out.
  const seen = new Set();
  const parties = [
    ...list(raw.entities),
    ...list(raw.respondents).map((r) => (typeof r === "string" ? { name: r, role: "respondent" } : r && { role: "respondent", ...r })),
  ].filter((e) => {
    const key = nameOf(e).toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  // role and type matter: "named in a case" is not "charged in a case".
  const entities = parties.slice(0, MAX_PARTIES).map((e) => ({
    name: nameOf(e),
    ...(text(e.ticker) ? { ticker: e.ticker.trim() } : {}),
    ...(e.cik ? { cik: String(e.cik).replace(/^0+/, "") } : {}),
    ...(text(e.role) ? { role: text(e.role).toLowerCase() } : {}),
    ...(text(e.type) ? { type: text(e.type).toLowerCase() } : {}),
  }));

  const respondentNames = list(raw.respondents).map(nameOf).filter(Boolean);
  const entityNames = entities.map((e) => e.name);

  const title =
    text(raw.title) ||
    (respondentNames.length ? respondentNames.slice(0, 4).join("; ") : "") ||
    (entityNames.length ? entityNames.slice(0, 4).join("; ") : "") ||
    "SEC action";

  // NOTE: sec-api.io lists every dollar figure in the release without saying whether it is a civil
  // penalty, disgorgement, or interest. `penalty` is therefore the sum of AMOUNTS STATED, not penalties alone.
  const penalties = list(raw.penaltyAmounts)
    .map((p) => (p ? { amount: parseMoney(p.penaltyAmount) || parseMoney(p.penaltyAmountText), on: nameOf(p.imposedOn) } : null))
    .filter((p) => p && p.amount > 0);
  const penalty = penalties.reduce((s, p) => s + p.amount, 0);

  // Release identifiers live in different fields per feed (AAER no., release nos., file nos.).
  const ids = [raw.aaerNo, raw.releaseNo, raw.releaseNumbers, raw.fileNumbers]
    .flatMap((v) => (Array.isArray(v) ? v : [v]))
    .map((v) => text(typeof v === "string" ? v : v == null ? "" : String(v)))
    .filter(Boolean);
  const releaseNo = [...new Set(ids)].join(", ");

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
