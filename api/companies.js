// The SEC's own list of companies with tickers, slimmed to [cik, name, tickers] rows. Used by company search.
import { edgar, edgarError } from "./_lib/edgar.js";
import { requireEnv } from "./_lib/http.js";

const TTL_MS = 12 * 60 * 60 * 1000;
let cache = null;

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  const ua = requireEnv(res, "SEC_USER_AGENT");
  if (!ua) return;
  try {
    if (!cache || Date.now() - cache.at > TTL_MS) {
      const raw = await edgar("https://www.sec.gov/files/company_tickers.json", ua);
      const byCik = new Map();
      for (const c of Object.values(raw || {})) {
        const cik = String(c.cik_str);
        if (!byCik.has(cik)) byCik.set(cik, [cik, c.title, []]);
        byCik.get(cik)[2].push(c.ticker);
      }
      if (!byCik.size) throw new Error("empty company list");
      cache = { at: Date.now(), body: { companies: [...byCik.values()].map(([c, n, t]) => [c, n, t.slice(0, 4).join(", ")]) } };
    }
    res.setHeader("Cache-Control", "public, s-maxage=43200, stale-while-revalidate=86400");
    return res.status(200).json(cache.body);
  } catch (e) {
    return edgarError(res, e);
  }
}
