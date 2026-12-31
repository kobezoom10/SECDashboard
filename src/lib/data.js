import { useEffect, useMemo, useState } from "react";
import { normalizeRecord } from "../../shared/normalize.js";

// Data comes from static JSON shards written by the nightly sync (public/data/...).
// Until the first sync has run, we fall back to a live "latest 50 per feed" preview.

let manifestPromise;
function getManifest() {
  if (!manifestPromise) {
    // A missing manifest (404) is a normal "not synced yet" state and can be cached.
    // Anything else (network error, 5xx, bad JSON) must not stick for the whole session.
    manifestPromise = fetch("/data/manifest.json")
      .then(async (r) => {
        if (r.status === 404) return null;
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .catch(() => {
        manifestPromise = undefined;
        return null;
      });
  }
  return manifestPromise;
}

function prepare(records) {
  for (const r of records) {
    r._h = [
      r.title,
      r.summary,
      r.tags.join(" "),
      r.entities.map((e) => `${e.name} ${e.ticker || ""}`).join(" "),
      r.sections.join(" "),
      r.relief.join(" "),
      r.releaseNo,
    ]
      .join(" ")
      .toLowerCase();
  }
  return records;
}

async function loadShards(feed, years) {
  const parts = await Promise.all(
    years.map(async (y) => {
      const res = await fetch(`/data/${feed}/${y}.json`);
      if (!res.ok) throw new Error(`Missing data file ${feed}/${y}.json (HTTP ${res.status})`);
      return res.json();
    }),
  );
  return parts.flat();
}

async function loadLive(feed) {
  const res = await fetch(`/api/sec?feed=${encodeURIComponent(feed)}`);
  if (!res.ok) {
    let detail = "";
    try {
      detail = (await res.json()).error || "";
    } catch {
      /* ignore */
    }
    throw new Error(detail || `Live request failed (HTTP ${res.status})`);
  }
  const body = await res.json();
  return (Array.isArray(body.data) ? body.data : []).map((r) => normalizeRecord(r, feed)).filter(Boolean);
}

const cache = new Map();

export function loadFeed(feed) {
  if (!cache.has(feed)) {
    const p = (async () => {
      const manifest = await getManifest();
      if (manifest?.feeds) {
        const years = Object.keys(manifest.feeds[feed]?.years || {}).sort();
        const records = years.length ? await loadShards(feed, years) : [];
        return { records: prepare(records), mode: "synced", generatedAt: manifest.generatedAt };
      }
      return { records: prepare(await loadLive(feed)), mode: "live", generatedAt: null };
    })();
    p.catch(() => cache.delete(feed)); // allow retry after a failure
    cache.set(feed, p);
  }
  return cache.get(feed);
}

// useFeeds(["enforcement","aaer"]) -> { status, error, records, byFeed, mode, generatedAt }
export function useFeeds(feeds) {
  const key = feeds.join(",");
  const list = useMemo(() => key.split(","), [key]);
  const [state, setState] = useState({ key: "", status: "loading" });

  useEffect(() => {
    let alive = true;
    Promise.all(list.map(loadFeed))
      .then((results) => {
        if (!alive) return;
        const byFeed = Object.fromEntries(list.map((f, i) => [f, results[i].records]));
        setState({
          key,
          status: "ready",
          byFeed,
          records: results.flatMap((r) => r.records),
          mode: results.some((r) => r.mode === "live") ? "live" : "synced",
          generatedAt: results.map((r) => r.generatedAt).find(Boolean) || null,
        });
      })
      .catch((e) => alive && setState({ key, status: "error", error: e.message }));
    return () => {
      alive = false;
    };
  }, [key, list]);

  return state.key === key ? state : { key, status: "loading" };
}
