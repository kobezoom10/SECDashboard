// One company's EDGAR profile, disclosure events and annual financials, by CIK.
import { parseAuditor, parseFacts, parseSubmissions } from "../shared/edgar.js";
import { edgar, edgarError } from "./_lib/edgar.js";
import { requireEnv } from "./_lib/http.js";

export const config = { maxDuration: 30 };

const TTL_MS = 60 * 60 * 1000;
const MAX_CACHED = 100;
const MAX_OLDER = 4; // continuation files; keeps each lookup under the SEC's 10 requests/second
const cache = new Map();

const inFlight = new Map(); // cik -> promise, so simultaneous requests share one lookup

// null = looked and found nothing. Throws if EDGAR could not be read, so the caller does not cache a gap.
async function findAuditor(profile, ua) {
  const a = profile.latestAnnual;
  if (!a || a.date < "2021-12-01") return null; // auditor details were not tagged before this
  const base = `https://www.sec.gov/Archives/edgar/data/${profile.cik}/${a.accession.replace(/-/g, "")}/`;
  const signal = AbortSignal.timeout(6000); // for all pages together
  for (const n of [1, 2, 3]) {
    const found = parseAuditor((await edgar(`${base}R${n}.htm`, ua, "html", signal)) || "");
    if (found) return { ...found, form: a.form, asOf: a.date };
  }
  return null;
}

async function lookup(cik, ua) {
  const padded = cik.padStart(10, "0");
  let complete = true;
  const optional = (what) => (e) => {
    console.error(what, cik, e);
    complete = false;
    return null;
  };
  let factsFailed = false;
  const [sub, facts] = await Promise.all([
    edgar(`https://data.sec.gov/submissions/CIK${padded}.json`, ua),
    edgar(`https://data.sec.gov/api/xbrl/companyfacts/CIK${padded}.json`, ua).catch((e) => {
      factsFailed = true;
      return optional("companyfacts")(e);
    }),
  ]);
  if (!sub) return { complete, body: null };

  const files = (sub.filings?.files || []).filter((f) => /^CIK\d{10}-submissions-\d+\.json$/.test(f.name || ""));
  const older = (
    await Promise.all(files.slice(0, MAX_OLDER).map((f) => edgar(`https://data.sec.gov/submissions/${f.name}`, ua).catch(optional("older filings"))))
  ).filter(Boolean);

  const profile = parseSubmissions(sub, older, files.length - older.length);
  profile.auditor = await findAuditor(profile, ua).catch(optional("auditor"));
  return { complete, body: { profile, financials: facts ? parseFacts(facts, { sic: profile.sic }) : null, financialsFailed: factsFailed } };
}

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  const given = String(req.query?.cik || "");
  if (!/^\d{1,10}$/.test(given) || Number(given) === 0) return res.status(400).json({ error: "A numeric CIK is required" });
  const ua = requireEnv(res, "SEC_USER_AGENT");
  if (!ua) return;

  const cik = String(Number(given));
  try {
    let hit = cache.get(cik);
    if (!hit || Date.now() - hit.at > TTL_MS) {
      if (!inFlight.has(cik)) inFlight.set(cik, lookup(cik, ua).finally(() => inFlight.delete(cik)));
      hit = { at: Date.now(), ...(await inFlight.get(cik)) };
      // An answer with a piece missing is still useful, but must not be cached as if it were the full one.
      if (hit.complete) {
        if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value);
        cache.set(cik, hit);
      }
    }
    res.setHeader("Cache-Control", hit.complete ? "public, s-maxage=21600, stale-while-revalidate=86400" : "no-store");
    return hit.body ? res.status(200).json(hit.body) : res.status(404).json({ error: "EDGAR has no company with this CIK" });
  } catch (e) {
    return edgarError(res, e);
  }
}
