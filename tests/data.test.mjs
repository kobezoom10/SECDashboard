// Integrity checks on the committed SEC data, so a bad sync or a bad edit is caught before it is published.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { FEEDS } from "../shared/normalize.js";

const root = new URL("../public/data/", import.meta.url);
const manifestUrl = new URL("manifest.json", root);
const skip = !fs.existsSync(manifestUrl) && "no synced data yet";

for (const feed of Object.keys(FEEDS)) {
  test(`${feed} data matches its manifest and is well formed`, { skip }, () => {
    const { years, total } = JSON.parse(fs.readFileSync(manifestUrl)).feeds[feed];
    const ids = new Set();
    let count = 0;
    for (const [year, expected] of Object.entries(years)) {
      const rows = JSON.parse(fs.readFileSync(new URL(`${feed}/${year}.json`, root)));
      assert.equal(rows.length, expected, `${feed} ${year} row count`);
      for (const r of rows) {
        assert.ok(!ids.has(r.id), `duplicate id ${r.id}`);
        ids.add(r.id);
        assert.ok(r.date.startsWith(year) && !Number.isNaN(Date.parse(r.date)), `bad date ${r.date} on ${r.id}`);
        assert.ok(r.url === "" || r.url.startsWith("https://"), `bad link on ${r.id}`);
        assert.ok(Array.isArray(r.entities) && Array.isArray(r.tags) && r.penalty >= 0, `bad shape on ${r.id}`);
      }
      count += rows.length;
    }
    assert.equal(count, total);
  });
}
