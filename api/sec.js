// Live "latest 50" proxy to sec-api.io. Used only as a fallback until the first data sync has run.
// The API key stays on the server. Responses are cached in memory for 10 minutes per feed so that
// repeated or hostile calls cannot burn through the sec-api.io quota.
import { FEEDS } from "../shared/normalize.js";
import { requireEnv } from "./_lib/http.js";

const TTL_MS = 10 * 60 * 1000;
const cache = new Map(); // feed -> { at, body }

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const feed = String(req.query?.feed || "");
  if (!Object.hasOwn(FEEDS, feed)) return res.status(400).json({ error: "Unknown feed" });

  res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=3600");
  const hit = cache.get(feed);
  if (hit && Date.now() - hit.at < TTL_MS) return res.status(200).send(hit.body);

  const key = requireEnv(res, "SEC_API_KEY");
  if (!key) return;
  const cfg = FEEDS[feed];

  try {
    const upstream = await fetch(cfg.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: key },
      body: JSON.stringify({
        query: `${cfg.dateField}:[1997-01-01 TO 2100-01-01]`,
        from: 0,
        size: 50,
        sort: [{ [cfg.dateField]: { order: "desc" } }],
      }),
    });
    const body = await upstream.text();
    if (!upstream.ok) {
      console.error("sec-api.io", feed, upstream.status);
      res.setHeader("Cache-Control", "no-store");
      return res.status(502).json({ error: `sec-api.io returned ${upstream.status}` });
    }
    cache.set(feed, { at: Date.now(), body });
    return res.status(200).send(body);
  } catch (e) {
    console.error("sec proxy failed", e);
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ error: "Could not reach sec-api.io" });
  }
}
