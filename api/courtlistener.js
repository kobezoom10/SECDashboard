// CourtListener docket search. The browser sends { params }, we add the secret token.
// CourtListener allows 5 requests a minute, 50 an hour and 125 a day on a free account, so answers are
// cached, identical simultaneous searches share one request, and a 429 is passed on with the wait time.
import { requireEnv, requirePost } from "./_lib/http.js";

const BASE = "https://www.courtlistener.com/api/rest/v4/search/";
const ALLOWED = ["q", "type", "order_by", "filed_after", "filed_before", "court", "cursor"];
const TYPES = new Set(["d", "r"]); // d = docket details only, r = also the text of filings
const TTL_MS = 6 * 60 * 60 * 1000;
const MAX_CACHED = 200;
const cache = new Map();
const inFlight = new Map();

// Only this site's own pages may spend the daily allowance. A script can fake this header; it stops casual reuse.
function fromThisSite(req) {
  try {
    const host = new URL(req.headers.origin).host;
    return host === req.headers["x-forwarded-host"] || host === req.headers.host;
  } catch {
    return false;
  }
}

async function search(url, token) {
  const upstream = await fetch(url, {
    headers: { Authorization: `Token ${token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(20000),
  });
  if (upstream.status === 429) {
    const wait = Number.parseInt(upstream.headers.get("retry-after"), 10);
    return { status: 429, body: { error: "CourtListener's request limit was reached.", retryAfter: wait > 0 ? wait : null } };
  }
  if (!upstream.ok) {
    console.error("CourtListener", upstream.status, (await upstream.text()).slice(0, 300));
    return { status: 502, body: { error: `CourtListener returned ${upstream.status}` } };
  }
  const data = await upstream.json();
  let next = null;
  try {
    next = new URL(data.next).searchParams.get("cursor");
  } catch {
    /* last page */
  }
  const results = (Array.isArray(data.results) ? data.results : []).map((r, i) => ({
    id: String(r.docket_id ?? r.docket_absolute_url ?? r.absolute_url ?? i),
    title: r.caseName || r.case_name_full || "Untitled case",
    date: String(r.dateFiled || "").slice(0, 10),
    closed: String(r.dateTerminated || "").slice(0, 10),
    court: r.court || "",
    docketNumber: r.docketNumber || "",
    cause: r.cause || "",
    suitNature: r.suitNature || "",
    url: [r.docket_absolute_url, r.absolute_url].filter((u) => typeof u === "string" && /^\/[^/]/.test(u)).map((u) => `https://www.courtlistener.com${u}`)[0] || "",
  }));
  return { status: 200, body: { count: data.count ?? results.length, next, results } };
}

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  if (!fromThisSite(req)) return res.status(403).json({ error: "Not allowed" });
  const token = requireEnv(res, "COURTLISTENER_API_KEY");
  if (!token) return;

  const params = req.body?.params && typeof req.body.params === "object" ? req.body.params : {};
  const url = new URL(BASE);
  for (const k of ALLOWED) {
    const v = params[k];
    if (typeof v === "string" && v.trim()) url.searchParams.set(k, v.trim().slice(0, 500));
  }
  if (!url.searchParams.get("q")) return res.status(400).json({ error: "Enter something to search for" });
  if (!TYPES.has(url.searchParams.get("type"))) url.searchParams.set("type", "d");

  const key = url.search;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return res.status(200).json(hit.body);
  try {
    if (!inFlight.has(key)) inFlight.set(key, search(url, token).finally(() => inFlight.delete(key)));
    const { status, body } = await inFlight.get(key);
    if (status === 200) {
      if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value);
      cache.set(key, { at: Date.now(), body });
    }
    return res.status(status).json(body);
  } catch (e) {
    console.error("CourtListener proxy failed", e);
    return res.status(502).json({ error: "Could not reach CourtListener. It may be slow right now, so try again in a minute." });
  }
}
