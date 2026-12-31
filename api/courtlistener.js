// CourtListener search proxy.
// The browser sends { params: {...search params...}, debug?: true }.
// We call the fixed v4 search endpoint with those params and the secret token.
// With debug on, the response also includes the exact upstream URL, status and a raw sample,
// so zero-result problems can be diagnosed from the site itself instead of guessed at.
import { requirePost, requireEnv } from "./_lib/http.js";

const BASE = "https://www.courtlistener.com/api/rest/v4/search/";
const PARAM_NAME = /^[A-Za-z0-9_]{1,40}$/;
const MAX_PARAMS = 15;
const ALLOWED_TYPES = new Set(["d", "r", "rd"]);

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  const token = requireEnv(res, "COURTLISTENER_API_KEY");
  if (!token) return;

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const params = body.params && typeof body.params === "object" && !Array.isArray(body.params) ? body.params : {};
  const debug = body.debug === true;

  const url = new URL(BASE);
  for (const [k, v] of Object.entries(params).slice(0, MAX_PARAMS)) {
    if (!PARAM_NAME.test(k)) continue;
    if (v === undefined || v === null || v === "" || typeof v === "object") continue;
    url.searchParams.set(k, String(v).slice(0, 500));
  }
  if (!ALLOWED_TYPES.has(url.searchParams.get("type"))) url.searchParams.set("type", "d");

  try {
    const upstream = await fetch(url, {
      headers: { Authorization: `Token ${token}`, Accept: "application/json" },
    });
    const raw = await upstream.text();
    const dbg = debug ? { upstream: url.toString(), status: upstream.status, sample: raw.slice(0, 1500) } : undefined;

    if (!upstream.ok) {
      console.error("CourtListener", upstream.status, raw.slice(0, 300));
      return res.status(502).json({ error: `CourtListener returned ${upstream.status}`, _debug: dbg });
    }

    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return res.status(502).json({ error: "CourtListener sent a response that was not JSON", _debug: dbg });
    }

    const results = (Array.isArray(data.results) ? data.results : []).map((r) => ({
      id: String(r.docket_id ?? r.id ?? r.cluster_id ?? r.absolute_url ?? Math.random()),
      title: r.caseName || r.caseNameFull || "Untitled case",
      date: String(r.dateFiled || r.dateArgued || "").slice(0, 10),
      court: r.court || "",
      docketNumber: r.docketNumber || "",
      cause: r.cause || "",
      suitNature: r.suitNature || "",
      parties: Array.isArray(r.party) ? r.party.slice(0, 6) : [],
      url: typeof r.absolute_url === "string" && /^\/[^/]/.test(r.absolute_url) ? `https://www.courtlistener.com${r.absolute_url}` : "",
    }));

    return res.status(200).json({
      count: data.count ?? results.length,
      next: data.next || null,
      results,
      _debug: dbg,
    });
  } catch (e) {
    console.error("CourtListener proxy failed", e);
    return res.status(502).json({ error: "Could not reach CourtListener" });
  }
}
