import assert from "node:assert/strict";
import { test } from "node:test";
import { parseAuditor, parseFacts, parseSubmissions, pct, ratios } from "../shared/edgar.js";

const f = (start, end, val, filed, form = "10-K") => ({ ...(start ? { start } : {}), end, val, filed, form, fy: 2099, fp: "FY" });
const usd = (...facts) => ({ units: { USD: facts } });

test("annual figures: quarters dropped, years keyed by period end, latest filing wins, revisions kept", () => {
  const out = parseFacts({ facts: { "us-gaap": {
    Revenues: usd(f("2022-01-01", "2022-12-31", 100, "2023-02-01"), f("2022-01-01", "2022-12-31", 90, "2024-02-01"), f("2023-10-01", "2023-12-31", 30, "2024-02-01"), f("2022-10-01", "2023-09-30", 999, "2023-11-01", "10-Q")),
    RevenueFromContractWithCustomerExcludingAssessedTax: usd(f("2022-01-01", "2022-12-31", 80, "2023-02-01"), f("2023-01-01", "2023-12-31", 120, "2024-02-01")),
    NetIncomeLoss: usd(f("2023-01-01", "2023-12-31", -12, "2024-02-01")),
    NetCashProvidedByUsedInOperatingActivities: usd(f("2023-01-01", "2023-12-31", 8, "2024-02-01")),
    Assets: usd(f(null, "2023-12-31", 200, "2024-02-01")),
    AccountsReceivableNetCurrent: usd(f(null, "2023-12-31", 60, "2024-02-01")),
  }, dei: { EntityPublicFloat: usd(f(null, "2022-06-30", 5, "2023-02-01"), f(null, "2023-06-30", 7, "2024-02-01")) } } });
  assert.deepEqual(out.years.map((y) => [y.end, y.revenue]), [["2022-12-31", 90], ["2023-12-31", 120]]);
  assert.deepEqual(out.years[0].revised.revenue, { value: 100, tag: "Revenues" });
  assert.equal(out.years[1].tags.revenue, "RevenueFromContractWithCustomerExcludingAssessedTax");
  assert.deepEqual(out.publicFloat, { value: 7, asOf: "2023-06-30" });
  const r = ratios(out.years[1]); // worked by hand
  assert.equal(r.gap, -20);
  assert.equal(r.accruals, -0.1);
  assert.equal(r.margin, -0.1);
  assert.equal(r.dso, 182.5);
});

test("foreign filers keep their own currency; empty input is safe", () => {
  const out = parseFacts({ facts: { "ifrs-full": { Revenue: { units: { EUR: [f("2023-01-01", "2023-12-31", 50, "2024-03-01", "20-F")] } } } } });
  assert.equal(out.currency, "EUR");
  assert.equal(out.years[0].revenue, 50);
  assert.deepEqual(parseFacts({}).years, []);
});

test("growth is blank from a zero, negative or missing base", () => {
  assert.equal(pct(5, 0), null);
  assert.equal(pct(5, -5), null);
  assert.equal(pct(null, 5), null);
  assert.equal(pct(6, 5), 0.2);
});

test("disclosure events, including pre-2004 item numbers", () => {
  const list = [
    ["0000000001-24-000001", "2024-05-01", "8-K", "4.02,9.01", "a.htm"],
    ["0000000001-24-000002", "2024-04-01", "8-K", "4.01", "b.htm"],
    ["0000000001-24-000003", "2024-04-09", "8-K/A", "4.01", "c.htm"],
    ["0000000001-24-000004", "2024-03-01", "NT 10-K", "", "d.htm"],
    ["0000000001-24-000005", "2024-02-20", "10-K", "", "e.htm"],
    ["0000000001-24-000006", "2024-02-21", "10-K/A", "", ""],
    ["0000000001-24-000007", "2024-01-05", "4", "", "x.xml"],
  ];
  const cols = (l) => ({ accessionNumber: l.map((r) => r[0]), filingDate: l.map((r) => r[1]), form: l.map((r) => r[2]), items: l.map((r) => r[3]), primaryDocument: l.map((r) => r[4]) });
  const p = parseSubmissions(
    { cik: "0000000001", name: "Acme", category: "Large accelerated filer<br>Well-known", website: "javascript:alert(1)", filings: { recent: cols(list) } },
    [cols([["0000000001-02-000001", "2002-06-01", "8-K", "4,7", "z.txt"]])],
  );
  assert.deepEqual(p.events.map((e) => e.kind), ["restatement", "auditor", "late", "amended", "auditor"]);
  assert.equal(p.latestAnnual.url, "https://www.sec.gov/Archives/edgar/data/1/000000000124000005/e.htm");
  assert.equal(p.website, "");
  assert.equal(p.filerStatus, "Large accelerated filer, Well-known");
  assert.equal(p.historyFrom, "2002-06-01");
});

test("auditor name is read from an EDGAR cover page", () => {
  const html = `<table><tr><th>Cover</th></tr><tr class="re"><td class="pl"><a href="#">Auditor Name</a></td><td class="text">Ernst &amp; Young LLP<span></span></td><td class="text">&#160;</td></tr><tr><td class="pl"><a>Auditor Location</a></td><td class="text">San Jose, California</td></tr></table>`;
  assert.deepEqual(parseAuditor(html), { name: "Ernst & Young LLP", location: "San Jose, California" });
  assert.equal(parseAuditor("<html></html>"), null);
});

const year = (y) => [`${y}-01-01`, `${y}-12-31`];
const CONTRACT = "RevenueFromContractWithCustomerExcludingAssessedTax";

test("a restatement under a new tag wins, and is flagged; rounding is not", () => {
  const out = parseFacts({ facts: { "us-gaap": {
    Revenues: usd(f(...year(2017), 100, "2018-02-01"), f(...year(2016), 1234567000, "2017-02-01"), f(...year(2016), 1235000000, "2018-02-01")),
    [CONTRACT]: usd(f(...year(2017), 80, "2019-02-01")),
  } } });
  assert.equal(out.years[1].revenue, 80);
  assert.deepEqual(out.years[1].revised.revenue, { value: 100, tag: "Revenues" });
  assert.deepEqual(out.years[0].revised, {});
});

test("financial companies never show fee income as total revenue", () => {
  const facts = { facts: { "us-gaap": { [CONTRACT]: usd(f(...year(2023), 5, "2024-02-01")), NetIncomeLoss: usd(f(...year(2023), 8, "2024-02-01")) } } };
  assert.equal(parseFacts(facts, { sic: "6021" }).years[0].revenue, null);
  assert.equal(parseFacts(facts, { sic: "7372" }).years[0].revenue, 5);
});

test("a switch from US GAAP to IFRS, or from CAD to USD, keeps the recent years", () => {
  const out = parseFacts({ facts: {
    "us-gaap": { ProfitLoss: { units: { CAD: [f(...year(2017), 1, "2018-03-01", "40-F"), f(...year(2018), 2, "2019-03-01", "40-F")] } } },
    "ifrs-full": { ProfitLoss: usd(f(...year(2023), 9, "2024-03-01", "40-F")) },
  } });
  assert.equal(out.currency, "USD");
  assert.deepEqual(out.years.map((y) => [y.end, y.netIncome]), [["2023-12-31", 9]]);
});
