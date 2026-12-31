// Remembers answers for the session, so paging back or repeating a search costs none of the daily allowance.
const cache = new Map();

function waitText(seconds) {
  if (!seconds) return "Try again in a minute or so.";
  if (seconds < 90) return `Try again in ${seconds} seconds.`;
  if (seconds < 5400) return `Try again in about ${Math.round(seconds / 60)} minutes.`;
  return `Try again in about ${Math.round(seconds / 3600)} hours.`;
}

export async function searchDockets(params) {
  const key = JSON.stringify(params);
  if (cache.has(key)) return cache.get(key);
  let res;
  try {
    res = await fetch("/api/courtlistener", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ params }) });
  } catch {
    throw new Error("Could not reach the server. Check your connection and try again.");
  }
  const body = await res.json().catch(() => null);
  if (res.status === 429) {
    throw new Error(`CourtListener's free limit is 5 searches a minute, 50 an hour and 125 a day. ${waitText(body?.retryAfter)}`);
  }
  if (!res.ok || !body) throw new Error(body?.error || `The server returned HTTP ${res.status}.`);
  cache.set(key, body);
  return body;
}

export const courtListenerUrl = (q) => `https://www.courtlistener.com/?${new URLSearchParams({ type: "r", q })}`;
