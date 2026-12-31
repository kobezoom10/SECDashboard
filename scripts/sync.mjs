// Pulls SEC enforcement history from sec-api.io into static JSON shards:
//   public/data/<feed>/<year>.json   and   public/data/manifest.json
// Usage:  SEC_API_KEY=... node scripts/sync.mjs [--full]
// Default (incremental): re-fetch only the previous and current year.
// No manifest yet, or --full: fetch every year from 1997.

import fs from "node:fs";
import path from "node:path";
import { FEEDS, normalizeRecord } from "../shared/normalize.js";

const KEY = process.env.SEC_API_KEY;
if (!KEY) {
  console.error("SEC_API_KEY is not set.");
  process.exit(1);
}

const OUT = path.resolve("public/data");
const MANIFEST = path.join(OUT, "manifest.json");
const FIRST_YEAR = 1997;
const THIS_YEAR = new Date().getUTCFullYear();
const PAGE = 50;
const PAUSE_MS = 350;
const MAX_FROM = 10000; // sec-api.io caps results per query

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function post(endpoint, body) {
  let lastErr;
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: KEY },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
      if (res.ok) return await res.json();
      const msg = `HTTP ${res.status}`;
      if (res.status === 429 || res.status >= 500) {
        lastErr = new Error(msg);
        await sleep(1500 * 2 ** (attempt - 1));
        continue;
      }
      throw new Error(`${msg} ${(await res.text()).slice(0, 200)}`);
    } catch (e) {
      lastErr = e;
      if (String(e.message).startsWith("HTTP 4")) throw e; // auth/validation errors: don't retry
      await sleep(1500 * 2 ** (attempt - 1));
    }
  }
  throw lastErr;
}

const problems = [];

async function fetchRange(feed, from, to) {
  const { endpoint, dateField } = FEEDS[feed];
  const query = `${dateField}:[${from} TO ${to}]`;
  const out = [];
  let offset = 0;
  let total = Infinity;
  while (offset < total && offset < MAX_FROM) {
    const res = await post(endpoint, {
      query,
      from: offset,
      size: PAGE,
      sort: [{ [dateField]: { order: "asc" } }],
    });
    const rows = Array.isArray(res?.data) ? res.data : [];
    total = Number(res?.total?.value ?? rows.length);
    out.push(...rows);
    if (rows.length === 0) break;
    offset += rows.length;
    await sleep(PAUSE_MS);
  }
  if (total >= MAX_FROM) console.warn(`  ! ${feed} ${from}..${to}: ${total} results reaches the ${MAX_FROM} cap`);
  // Paging on a date-only sort can occasionally skip or repeat rows when many share a timestamp.
  const unique = new Set(out.map((r) => r?.id ?? JSON.stringify(r))).size;
  if (total < MAX_FROM && unique < total * 0.99) {
    throw new Error(`${feed} ${from}..${to}: received ${unique} unique records but the API reported ${total}`);
  }
  return out;
}

const dateOf = (r) => String(r?.releasedAt || r?.dateTime || r?.filedAt || "").slice(0, 10);

async function fetchYear(feed, year) {
  // Query a window a few days wider than the year, then keep only records DATED in the year.
  // That protects against time-zone and end-of-day edge cases at the year boundaries.
  const lo = `${year - 1}-12-30`;
  const hi = `${year + 1}-01-02`;
  let rows = await fetchRange(feed, lo, hi);
  if (rows.length >= MAX_FROM - PAGE) {
    // Split by half-year if a year ever approaches the cap.
    rows = [
      ...(await fetchRange(feed, lo, `${year}-06-30`)),
      ...(await fetchRange(feed, `${year}-07-01`, hi)),
    ];
  }
  return rows.filter((r) => dateOf(r).startsWith(String(year)));
}

function writeShard(feed, year, records) {
  const dir = path.join(OUT, feed);
  fs.mkdirSync(dir, { recursive: true });
  const body = "[\n" + records.map((r) => JSON.stringify(r)).join(",\n") + "\n]\n";
  fs.writeFileSync(path.join(dir, `${year}.json`), body);
}

function readManifest() {
  try {
    return JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  } catch {
    return null;
  }
}

const full = process.argv.includes("--full");
const manifest = readManifest();
const range = (from) => Array.from({ length: THIS_YEAR - from + 1 }, (_, i) => from + i);

const next = manifest || { feeds: {} };
next.feeds = next.feeds || {};

for (const feed of Object.keys(FEEDS)) {
  const state = (next.feeds[feed] = next.feeds[feed] || { years: {} });
  // A feed with no history yet (new feed, or first run) always gets a full backfill.
  const hasHistory = Object.keys(state.years).length > 0;
  const years = !full && manifest && hasHistory ? range(THIS_YEAR - 1) : range(FIRST_YEAR);
  console.log(`${feed}: ${years.length > 2 ? "full" : "incremental"} sync, ${years[0]}–${years[years.length - 1]}`);
  for (const year of years) {
    const raw = await fetchYear(feed, year);
    const seen = new Set();
    const records = [];
    let undated = 0;
    for (const r of raw) {
      const n = normalizeRecord(r, feed);
      if (n && !n.date) undated++;
      if (!n || !n.date || seen.has(n.id)) continue;
      seen.add(n.id);
      records.push(n);
    }
    records.sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : b.date.localeCompare(a.date)));

    const previous = state.years[year] || 0;
    if (undated) console.warn(`  ! ${feed} ${year}: skipped ${undated} records with no date`);
    if (previous > 20 && records.length < previous * 0.8) {
      // A big drop almost always means a partial or failed API response, not real deletions.
      problems.push(`${feed} ${year}: API returned ${records.length} records but ${previous} are on file`);
      console.error(`  ! ${problems[problems.length - 1]}; keeping old shard`);
      continue;
    }
    if (records.length > 0) {
      writeShard(feed, year, records);
      state.years[year] = records.length;
    }
    console.log(`  ${feed} ${year}: ${records.length}`);
  }
  state.total = Object.values(state.years).reduce((s, n) => s + n, 0);
}

if (problems.length) {
  console.error("\nSync stopped without writing a manifest because:\n - " + problems.join("\n - "));
  process.exit(1);
}

next.generatedAt = new Date().toISOString();
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(MANIFEST, JSON.stringify(next, null, 1) + "\n");
console.log("Done.", Object.fromEntries(Object.entries(next.feeds).map(([k, v]) => [k, v.total])));
