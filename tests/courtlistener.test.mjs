import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import handler from "../api/courtlistener.js";

process.env.COURTLISTENER_API_KEY = "test-token";
let calls;
let reply;
beforeEach(() => {
  calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: new URL(url), auth: opts.headers.Authorization });
    return reply();
  };
});
const ok = (body) => () => new Response(JSON.stringify(body), { status: 200 });
async function post(params, headers = { origin: "https://site.test", host: "site.test" }) {
  const out = {};
  const res = { status(s) { out.status = s; return this; }, json(b) { out.body = b; return this; }, setHeader() {} };
  await handler({ method: "POST", headers, body: { params } }, res);
  return out;
}

test("maps dockets, passes only known parameters, keeps the token in the header", async () => {
  reply = ok({ count: 1, next: "https://www.courtlistener.com/api/rest/v4/search/?cursor=abc&q=x", results: [{ docket_id: 7, caseName: "SEC v. Acme", dateFiled: "2024-01-02", docket_absolute_url: "/docket/7/sec-v-acme/" }] });
  const r = await post({ q: "one", type: "o", evil: "1" });
  assert.equal(r.body.next, "abc");
  assert.equal(r.body.results[0].url, "https://www.courtlistener.com/docket/7/sec-v-acme/");
  assert.equal(calls[0].url.search, "?q=one&type=d");
  assert.equal(calls[0].auth, "Token test-token");
});

test("repeat and simultaneous searches cost one request", async () => {
  reply = ok({ count: 0, next: null, results: [] });
  await Promise.all([post({ q: "two" }), post({ q: "two" })]);
  await post({ q: "two" });
  assert.equal(calls.length, 1);
});

test("a 429 is passed on with the wait time and is not cached", async () => {
  reply = () => new Response("slow down", { status: 429, headers: { "retry-after": "42" } });
  const r = await post({ q: "three" });
  assert.equal(r.status, 429);
  assert.equal(r.body.retryAfter, 42);
  reply = ok({ count: 5, results: [] });
  assert.equal((await post({ q: "three" })).body.count, 5);
});

test("other sites and empty searches never reach CourtListener", async () => {
  reply = ok({});
  assert.equal((await post({ q: "x" }, { origin: "https://other.test", host: "site.test" })).status, 403);
  assert.equal((await post({ q: "x" }, { host: "site.test" })).status, 403);
  assert.equal((await post({ q: " " })).status, 400);
  assert.equal(calls.length, 0);
});
