// Deciding whether an SEC record is about a given company.
//
// The CIKs in the sec-api.io feeds are assigned by the vendor, and some are wrong: one CIK can be attached
// to several unrelated companies with similar names (Itex / Terex / Emex). Showing one company's fraud case on
// another's page would be a serious error, so a CIK is only trusted when the name also agrees.
//
//   "cik"    same CIK, and the party name agrees with a current or former EDGAR name
//   "name"   the name is the same as a current or former name, apart from Inc./Corp./etc.
//
// Everything else that comes close is kept apart, never counted, and shown with the reason:
//
//   "older"     the name fits, but the record predates the company's first EDGAR filing. Names get reused:
//               the 1999 Livent Inc. theater fraud is not Livent Corp. the lithium producer.
//   "affiliate" the name starts with the company's name, such as Goldman, Sachs & Co. for Goldman Sachs Group
//   "review"    same CIK but a different name, or a bare name that could be a person

const SUFFIX = new Set(
  "inc incorporated corp corporation co company companies ltd limited llc llp lp plc sa ag nv se ab spa gmbh pa pc na bv kk asa oyj srl pty".split(" "),
);
const CORPORATE = /\b(bank|group|holdings?|partners|fund|trust|international|technologies|systems|securities|capital)\b/i;
// Trailing words that name the parent, so "Goldman Sachs Group" also finds "Goldman Sachs".
const PARENT = new Set("group holdings holding bancorp bancorporation financial global international worldwide".split(" "));
// First words too common to identify a company on their own.
const GENERIC = new Set(
  "first american national united general global international new north south east west pacific atlantic advanced standard capital financial premier universal allied royal great central western eastern southern northern us usa china digital bank".split(" "),
);

function tokens(name) {
  return String(name || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[/\\][a-z]{2,3}[/\\]?\s*$/, " ") // EDGAR state suffixes such as "/DE/"
    .replace(/&/g, " and ")
    .replace(/[.'\u2019]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

export function coreName(name) {
  const all = tokens(name);
  const t = all[0] === "the" && all.length > 1 ? all.slice(1) : [...all];
  while (t.length > 1 && (SUFFIX.has(t.at(-1)) || t.at(-1) === "and")) t.pop();
  return t.join(" ");
}

const hasSuffix = (name) => {
  const t = tokens(name);
  return t.length > 1 && t.some((w, i) => i > 0 && SUFFIX.has(w));
};
export const looksCorporate = (e) =>
  e.type === "company" || (e.type !== "individual" && (hasSuffix(e.name) || CORPORATE.test(e.name)));

function stem(core) {
  const t = core.split(" ");
  while (t.length > 1 && PARENT.has(t.at(-1))) t.pop();
  return t.join(" ");
}

// Looser than equality. Only used when the CIK already points to the same company.
export function namesAgree(a, b) {
  const x = coreName(a);
  const y = coreName(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const sorted = (n) => n.split(" ").sort().join(" ");
  if (x.includes(" ") && sorted(x) === sorted(y)) return true; // EDGAR's inverted "SCHWAB CHARLES CORP"
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (long.startsWith(`${short} `)) return !GENERIC.has(short);
  const cs = short.replace(/ /g, "");
  if (cs.length >= 6 && long.replace(/ /g, "").startsWith(cs)) return true; // "J.P. Morgan" / "JPMorgan Chase"
  const initials = long.split(" ").map((w) => w[0]).join("");
  return short.length >= 3 && !short.includes(" ") && initials === short; // "AIG"
}

function matchEntity(e, cik, names, cores, stems) {
  if (e.type === "individual") return null;
  const core = coreName(e.name);
  const sameCik = !!cik && e.cik === cik;
  if (sameCik && names.some((n) => namesAgree(e.name, n))) return "cik";
  if (cores.has(core)) {
    // "Charles Schwab" may be the person, so a bare multi-word name needs some sign that it is a company.
    return looksCorporate(e) || !core.includes(" ") ? "name" : "review";
  }
  if (stems.some((s) => core === s || core.startsWith(`${s} `)) && looksCorporate(e)) return "affiliate";
  return sameCik ? "review" : null;
}

const RANK = { cik: 4, name: 3, affiliate: 2, review: 1 };
const CHARGED = new Set(["defendant", "respondent", "co-defendant", "corporate defendant", "entity defendant"]) /* not relief defendants: they hold proceeds but are not accused */;
export const isCharged = (role) => CHARGED.has(role);
// A confirmed party that was charged beats a confirmed party that was only mentioned, however each was matched.
const score = (how, party) => RANK[how] + (RANK[how] >= 3 && isCharged(party.role) ? 10 : 0);

// since: the company's first EDGAR filing date, when known.
// -> { matched, older, affiliate, review }, each [{ record, how, party }], newest first
export function matchRecords(records, { cik, names, since = "" }) {
  const cores = new Set(names.map(coreName).filter(Boolean));
  const stems = [...new Set([...cores].map(stem))].filter((s) => s.length >= 4 && !GENERIC.has(s));
  const out = { matched: [], older: [], affiliate: [], review: [] };
  for (const record of records) {
    let best = null;
    for (const party of record.entities) {
      const how = matchEntity(party, cik, names, cores, stems);
      if (how && (!best || score(how, party) > score(best.how, best.party))) best = { record, how, party };
    }
    if (!best) continue;
    if (RANK[best.how] >= 3) (since && record.date && record.date < since ? out.older : out.matched).push(best);
    else out[best.how].push(best);
  }
  for (const l of Object.values(out)) l.sort((x, y) => y.record.date.localeCompare(x.record.date));
  return out;
}

const top = (counter) => [...counter.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
const bump = (m, k) => m.set(k, (m.get(k) || 0) + 1);

// Search index: every SEC-listed company, plus companies that only appear in enforcement records (Enron, WorldCom).
// secList rows are [cik, name, "TICK, TICK2"].
export function buildCompanyIndex(secList, records) {
  const seen = new Map(); // core name -> { names, ciks, count }
  for (const r of records) {
    const inRecord = new Set();
    for (const e of r.entities) {
      if (!looksCorporate(e)) continue;
      const core = coreName(e.name);
      if (!core) continue;
      if (!seen.has(core)) seen.set(core, { names: new Map(), ciks: new Map(), count: 0 });
      const s = seen.get(core);
      bump(s.names, e.name);
      if (e.cik) bump(s.ciks, e.cik);
      if (!inRecord.has(core)) s.count += 1;
      inRecord.add(core);
    }
  }
  const index = [];
  const listed = new Set();
  for (const [cik, name, tickers] of secList) {
    const core = coreName(name);
    listed.add(core);
    index.push({ cik, name, tickers, core, count: seen.get(core)?.count || 0, listed: true });
  }
  for (const [core, s] of seen) {
    if (listed.has(core)) continue;
    index.push({ cik: top(s.ciks) || "", name: top(s.names), tickers: "", core, count: s.count, listed: false });
  }
  return index;
}

export function searchCompanies(index, q, limit = 12) {
  const raw = q.trim().toLowerCase();
  if (!raw) return [];
  const core = coreName(raw);
  const digits = /^\d+$/.test(raw) ? raw.replace(/^0+/, "") : null;
  const scored = [];
  for (const c of index) {
    let s = 0;
    if (digits && c.cik === digits) s = 100;
    else if (c.tickers && c.tickers.toLowerCase().split(", ").includes(raw)) s = 90;
    else if (core && c.core === core) s = 80;
    else if (core && c.core.startsWith(core)) s = 60;
    else if (core && ` ${c.core}`.includes(` ${core}`)) s = 40;
    else if (core.includes(" ") && core.split(" ").every((w) => ` ${c.core}`.includes(` ${w}`))) s = 30; // any word order
    if (s) scored.push([s + (c.listed ? 1 : 0), c]);
  }
  return scored
    .sort((a, b) => b[0] - a[0] || b[1].count - a[1].count || a[1].name.length - b[1].name.length)
    .slice(0, limit)
    .map((x) => x[1]);
}

// A party in a case -> the company page it should open. Prefers the SEC's own list over the vendor's CIK.
export function resolveCompany(index, party) {
  const core = coreName(party.name);
  const same = index.filter((c) => c.core === core);
  const hit = same.find((c) => c.cik && c.cik === party.cik) || same[0];
  return hit ? { cik: hit.cik, name: hit.name } : { cik: party.cik || "", name: party.name };
}
