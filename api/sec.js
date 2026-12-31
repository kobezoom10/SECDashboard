// Live proxy to sec-api.io. Used only as a fallback until the first data sync has run.
// The API key stays on the server.
import { FEEDS } from "../shared/normalize.js";
import { requirePost, requireEnv } from "./_lib/http.js";

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  const key = requireEnv(res, "SEC_API_KEY");
  if (!key) return;

  const { feed, from = 0, size = 50 } = req.body || {};
  const cfg = FEEDS[feed];
  if (!cfg) return res.status(400).json({ error: "Unknown feed" });

  const start = Math.min(Math.max(parseInt(from, 10) || 0, 0), 9950);
  const count = Math.min(Math.max(parseInt(size, 10) || 50, 1), 50);

  try {
    const upstream = await fetch(cfg.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: key },
      body: JSON.stringify({
        query: `${cfg.dateField}:[1997-01-01 TO 2100-01-01]`,
        from: start,
        size: count,
        sort: [{ [cfg.dateField]: { order: "desc" } }],
      }),
    });
    const body = await upstream.text();
    if (!upstream.ok) {
      console.error("sec-api.io", feed, upstream.status, body.slice(0, 300));
      return res.status(upstream.status).json({ error: `sec-api.io returned ${upstream.status}` });
    }
    res.setHeader("Cache-Control", "s-maxage=600, stale-while-revalidate=3600");
    return res.status(200).send(body);
  } catch (e) {
    console.error("sec proxy failed", e);
    return res.status(502).json({ error: "Could not reach sec-api.io" });
  }
}
