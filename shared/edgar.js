// Turns raw SEC EDGAR responses into the small shape the company page needs. Pure functions, no network.

const ANNUAL = /^(10-K|10-K405|10-KSB|20-F|40-F|10-KT)(\/A)?$/;
const KEY_FORMS = /^(10-K|10-Q|8-K|20-F|40-F|6-K|DEF 14A|NT 10-K|NT 10-Q|S-1|10-KT)(\/A)?$/;
const ITEM_RENUMBERING = "2004-08-23"; // before this date an auditor change was 8-K Item 4

export const EVENT_KINDS = {
  restatement: "Non-reliance / restatement (8-K 4.02)",
  auditor: "Auditor change (8-K 4.01)",
  late: "Late filing notice (NT)",
  listing: "Delisting, transfer or listing notice (8-K 3.01)",
  amended: "Amended 10-K or 10-Q",
  comment: "SEC staff comment letter",
};

function filingUrl(cik, accession, doc) {
  const base = `https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replace(/-/g, "")}/`;
  return base + (doc ? encodeURI(doc) : `${accession}-index.htm`);
}

function rows(columns, cik) {
  const acc = columns?.accessionNumber || [];
  return acc.map((accession, i) => ({
    accession,
    date: columns.filingDate?.[i] || "",
    period: columns.reportDate?.[i] || "",
    form: columns.form?.[i] || "",
    items: String(columns.items?.[i] || "").split(",").map((s) => s.trim()).filter(Boolean),
    url: filingUrl(cik, accession, columns.primaryDocument?.[i]),
  }));
}

function eventKinds(f) {
  const out = [];
  if (/^8-K/.test(f.form) && f.items.includes("4.02")) out.push("restatement");
  // 8-K/A for 4.01 is nearly always the former auditor's follow-up letter, so only the original counts.
  if (f.form === "8-K" && (f.items.includes("4.01") || (f.date < ITEM_RENUMBERING && f.items.includes("4")))) out.push("auditor");
  if (f.form === "8-K" && f.items.includes("3.01")) out.push("listing");
  if (/^NT (10-K|10-Q|20-F)/.test(f.form)) out.push("late");
  if (/^(10-K|10-Q|10-KSB|10-QSB)\/A$/.test(f.form)) out.push("amended");
  if (f.form === "UPLOAD") out.push("comment");
  return out;
}

const clean = (v) => (typeof v === "string" ? v.trim() : "");
const httpUrl = (v) => (/^https?:\/\/[^\s]+$/i.test(clean(v)) ? clean(v) : "");

// sub: the CIK##########.json body. older: bodies of its continuation files.
export function parseSubmissions(sub, older = [], skippedOlder = 0) {
  const cik = String(sub.cik).replace(/^0+/, "");
  const all = [rows(sub.filings?.recent, cik), ...older.map((o) => rows(o, cik))].flat();
  all.sort((a, b) => b.date.localeCompare(a.date));
  const biz = sub.addresses?.business || {};
  const annual = all.find((f) => ANNUAL.test(f.form) && !f.form.endsWith("/A"));
  return {
    cik,
    name: clean(sub.name),
    formerNames: (sub.formerNames || []).map((n) => ({ name: clean(n.name), to: String(n.to || "").slice(0, 10) })).filter((n) => n.name),
    tickers: (sub.tickers || []).filter(Boolean),
    exchanges: [...new Set((sub.exchanges || []).filter(Boolean))],
    sic: clean(sub.sic),
    industry: clean(sub.sicDescription),
    incorporated: clean(sub.stateOfIncorporationDescription) || clean(sub.stateOfIncorporation),
    location: [clean(biz.city), clean(biz.stateOrCountryDescription) || clean(biz.stateOrCountry)].filter(Boolean).join(", "),
    fiscalYearEnd: /^\d{4}$/.test(sub.fiscalYearEnd || "") ? sub.fiscalYearEnd : "",
    filerStatus: clean(sub.category).replace(/<br\s*\/?>/gi, ", "),
    website: httpUrl(sub.website),
    latestAnnual: annual ? { form: annual.form, date: annual.date, period: annual.period, url: annual.url, accession: annual.accession } : null,
    events: all.flatMap((f) => eventKinds(f).map((kind) => ({ kind, date: f.date, form: f.form, url: f.url }))),
    filings: all.filter((f) => KEY_FORMS.test(f.form)).slice(0, 12).map(({ date, form, items, url }) => ({ date, form, items, url })),
    historyFrom: all.at(-1)?.date || "",
    historyComplete: skippedOlder === 0,
    // Includes continuation files we did not open, so it holds even when the history above is cut short.
    firstFiled: [all.at(-1)?.date, ...(sub.filings?.files || []).map((f) => f.filingFrom)].filter(Boolean).sort()[0] || "",
  };
}

// For each year the most recent filing wins; this order only breaks ties within one filing.
// The tag actually used is reported so the figure can be traced.
const CONCEPTS = {
  revenue: ["Revenues", "RevenuesNetOfInterestExpense", "RevenueFromContractWithCustomerExcludingAssessedTax", "RevenueFromContractWithCustomerIncludingAssessedTax", "SalesRevenueNet", "SalesRevenueGoodsNet", "Revenue"],
  netIncome: ["NetIncomeLoss", "ProfitLoss"],
  cashFlow: ["NetCashProvidedByUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations", "CashFlowsFromUsedInOperatingActivities"],
  assets: ["Assets"],
  equity: ["StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest", "Equity"],
  receivables: ["AccountsReceivableNetCurrent", "ReceivablesNetCurrent", "TradeAndOtherCurrentReceivables"],
  inventory: ["InventoryNet", "Inventories"],
};
// For banks, brokers, insurers and real estate (SIC 6xxx), contract revenue is only the fee part of revenue.
// Better to show nothing than to show a fraction as the total.
const FINANCIAL_REVENUE = ["RevenuesNetOfInterestExpense", "Revenues", "Revenue"];
const INSTANT = new Set(["assets", "equity", "receivables", "inventory"]);
const DAY = 86400000;
const NOISE = 0.001; // smaller differences are rounding, not revisions

// All usable annual facts for one line, tagged with where they came from.
// Note: `fy` in this API is the fiscal year of the FILING, not of the number, so years come from `end`.
function annualFacts(taxonomies, tags, instant) {
  const out = [];
  tags.forEach((tag, order) => {
    for (const tax of taxonomies)
      for (const [unit, facts] of Object.entries(tax?.[tag]?.units || {})) {
        if (!/^[A-Z]{3}$/.test(unit)) continue;
        for (const f of facts) {
          if (!ANNUAL.test(f.form) || !Number.isFinite(f.val) || !f.end) continue;
          if (!instant) {
            const days = (Date.parse(f.end) - Date.parse(f.start)) / DAY;
            if (!(days >= 340 && days <= 390)) continue; // drops quarters and transition periods
          }
          out.push({ end: f.end, value: f.val, filed: String(f.filed || ""), tag, order, unit });
        }
      }
  });
  return out;
}

// A company can change its reporting currency. Use the one from its latest year.
function pickCurrency(facts) {
  const last = facts.reduce((m, f) => (f.end > m ? f.end : m), "");
  const n = {};
  for (const f of facts) if (f.end === last) n[f.unit] = (n[f.unit] || 0) + 1;
  return Object.entries(n).sort((a, b) => b[1] - a[1] || (b[0] === "USD") - (a[0] === "USD"))[0]?.[0] || "USD";
}

function byPeriod(facts, currency) {
  const groups = new Map();
  for (const f of facts) {
    if (f.unit !== currency) continue;
    if (!groups.has(f.end)) groups.set(f.end, []);
    groups.get(f.end).push(f);
  }
  const out = new Map();
  for (const [end, g] of groups) {
    const latest = [...g].sort((a, b) => b.filed.localeCompare(a.filed) || a.order - b.order)[0];
    const first = [...g].sort((a, b) => a.filed.localeCompare(b.filed) || a.order - b.order)[0];
    const moved = Math.abs(latest.value - first.value) > NOISE * Math.max(Math.abs(latest.value), Math.abs(first.value));
    out.set(end, { value: latest.value, tag: latest.tag, first: moved ? { value: first.value, tag: first.tag } : null });
  }
  return out;
}

export function parseFacts(body, { sic = "", maxYears = 10 } = {}) {
  const facts = body?.facts || {};
  const taxonomies = [facts["us-gaap"], facts["ifrs-full"]];
  const isFinancial = /^6\d{3}$/.test(sic);
  const raw = {};
  for (const [key, tags] of Object.entries(CONCEPTS))
    raw[key] = annualFacts(taxonomies, key === "revenue" && isFinancial ? FINANCIAL_REVENUE : tags, INSTANT.has(key));
  const currency = pickCurrency([...raw.revenue, ...raw.netIncome, ...raw.cashFlow]);
  const series = Object.fromEntries(Object.entries(raw).map(([k, f]) => [k, byPeriod(f, currency)]));

  const ends = [...new Set(["revenue", "netIncome", "cashFlow"].flatMap((k) => [...series[k].keys()]))].sort().slice(-maxYears);
  const years = ends.map((end) => {
    const y = { end, tags: {}, revised: {} };
    for (const key of Object.keys(CONCEPTS)) {
      const v = series[key].get(end);
      y[key] = v ? v.value : null;
      if (!v) continue;
      y.tags[key] = v.tag;
      if (v.first) y.revised[key] = v.first;
    }
    return y;
  });

  const floats = Object.values(facts.dei?.EntityPublicFloat?.units || {}).flat().filter((f) => f.val > 0);
  floats.sort((a, b) => String(a.end).localeCompare(String(b.end)));
  const pf = floats.at(-1);
  return { currency, isFinancial, years, publicFloat: pf ? { value: pf.val, asOf: pf.end } : null };
}

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&#8217;": "\u2019", "&nbsp;": " ", "&#160;": " " };
const plain = (html) => html.replace(/<[^>]*>/g, " ").replace(/&[a-z0-9#]+;/gi, (m) => ENTITIES[m] ?? " ").replace(/\s+/g, " ").trim();

// Reads "Auditor Name / Location" from one of the R#.htm pages EDGAR renders for each 10-K (tagged since 2021).
export function parseAuditor(html) {
  const cell = (label) => {
    for (const [tr] of String(html).matchAll(/<tr[\s\S]*?<\/tr>/gi)) {
      const cells = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => plain(m[1]));
      if (cells[0]?.toLowerCase() === label) return cells.slice(1).find(Boolean) || "";
    }
    return "";
  };
  const name = cell("auditor name");
  return name ? { name: name.slice(0, 120), location: cell("auditor location").slice(0, 120) } : null;
}

export const pct = (now, before) => (now == null || !before || before < 0 ? null : (now - before) / before);

// Descriptive ratios only, no thresholds and no scoring.
export function ratios(y) {
  const has = (...k) => k.every((x) => y[x] != null);
  return {
    margin: has("netIncome", "revenue") && y.revenue > 0 ? y.netIncome / y.revenue : null,
    gap: has("netIncome", "cashFlow") ? y.netIncome - y.cashFlow : null,
    accruals: has("netIncome", "cashFlow", "assets") && y.assets > 0 ? (y.netIncome - y.cashFlow) / y.assets : null,
    dso: has("receivables", "revenue") && y.revenue > 0 ? (y.receivables / y.revenue) * 365 : null,
  };
}
