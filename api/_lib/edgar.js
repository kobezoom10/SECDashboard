// The SEC asks automated clients to identify themselves with a name and email, and to stay under 10 requests/second.
// Set SEC_USER_AGENT in Vercel, for example: SECintel you@example.com
const GAP_MS = 125; // at most 8 requests/second from this instance
let nextSlot = 0;

export async function edgar(url, userAgent, as = "json", signal) {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  if (at - now > 5000) throw Object.assign(new Error("EDGAR queue is full"), { status: 429 });
  nextSlot = at + GAP_MS;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
  const res = await fetch(url, {
    headers: { "User-Agent": userAgent, Accept: as === "json" ? "application/json" : "text/html" },
    signal: signal || AbortSignal.timeout(9000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw Object.assign(new Error(`EDGAR returned ${res.status}`), { status: res.status });
  return as === "json" ? res.json() : res.text();
}

export function edgarError(res, e) {
  console.error("EDGAR request failed", e);
  res.setHeader("Cache-Control", "no-store");
  const hint = e.status === 403 ? " The SEC refused the request, usually because SEC_USER_AGENT has no name and email." : "";
  return res.status(502).json({ error: `Could not load this from EDGAR.${hint}` });
}
