import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCompanyIndex, coreName, looksCorporate, matchRecords, namesAgree, resolveCompany, searchCompanies } from "../shared/companies.js";
import { normalizeRecord } from "../shared/normalize.js";

const rec = (id, ...entities) => ({ id, feed: "aaer", date: `2020-01-0${id}`, entities });

test("coreName drops legal suffixes, punctuation and EDGAR state codes", () => {
  assert.equal(coreName("JPMORGAN CHASE & CO"), "jpmorgan chase");
  assert.equal(coreName("Bank of America Corp /DE/"), "bank of america");
  assert.equal(coreName("The Boeing Company"), "boeing");
  assert.equal(coreName("American International Group, Inc. (AIG)"), "american international group");
});

test("a shared CIK is not enough: unrelated names go to review, not onto the page", () => {
  const records = [
    rec(1, { name: "Terex Corporation", cik: "28372" }),
    rec(2, { name: "Itex Corporation", cik: "28372" }),
    rec(3, { name: "IDEX Corporation", cik: "28372" }),
  ];
  const { matched, review } = matchRecords(records, { cik: "28372", names: ["IDEX CORP"] });
  assert.deepEqual(matched.map((m) => m.record.id), [3]);
  assert.deepEqual(review.map((m) => m.record.id), [2, 1]);
});

test("a case is still found when the vendor gave it the wrong CIK", () => {
  const { matched } = matchRecords([rec(1, { name: "Terex Corporation", cik: "28372" })], { cik: "97216", names: ["TEREX CORP"] });
  assert.equal(matched[0].how, "name");
});

test("former names, longer names and initials agree only alongside the same CIK", () => {
  assert.ok(namesAgree("Morgan Stanley DW Inc.", "MORGAN STANLEY"));
  assert.ok(namesAgree("J.P. Morgan", "JPMORGAN CHASE & CO"));
  assert.ok(namesAgree("AIG", "American International Group, Inc."));
  assert.ok(namesAgree("Charles Schwab & Co., Inc.", "SCHWAB CHARLES CORP"));
  assert.ok(!namesAgree("KMS Financial Services", "UBS Financial Services"));
  assert.ok(!namesAgree("First Entertainment, Inc.", "First"));
});

test("people are never matched as companies", () => {
  const names = ["SCHWAB CHARLES CORP", "Charles Schwab Corp"];
  assert.equal(matchRecords([rec(1, { name: "Charles Schwab", type: "individual" })], { cik: "316709", names }).matched.length, 0);
  const bare = matchRecords([rec(1, { name: "Charles Schwab" })], { cik: "316709", names });
  assert.equal(bare.matched.length, 0);
  assert.equal(bare.review.length, 1);
});

test("within one record, the charged party wins over a mention", () => {
  const r = rec(1, { name: "Acme Inc", cik: "5", role: "other" }, { name: "Acme, Inc.", cik: "5", role: "respondent" });
  assert.equal(matchRecords([r], { cik: "5", names: ["Acme Inc"] }).matched[0].party.role, "respondent");
});

test("search and resolve prefer the SEC list over vendor CIKs", () => {
  const idx = buildCompanyIndex([["97216", "TEREX CORP", "TEX"], ["832101", "IDEX CORP", "IEX"]], [rec(1, { name: "Terex Corporation", cik: "28372" }), rec(2, { name: "Enron Corp.", cik: "1024401" })]);
  assert.equal(searchCompanies(idx, "tex")[0].cik, "97216");
  assert.equal(searchCompanies(idx, "enron")[0].cik, "1024401");
  assert.equal(searchCompanies(idx, "0000097216")[0].name, "TEREX CORP");
  assert.deepEqual(resolveCompany(idx, { name: "Terex Corporation", cik: "28372" }), { cik: "97216", name: "TEREX CORP" });
});

test("normalizer keeps role and type, and adds respondents missing from entities", () => {
  const r = normalizeRecord({ id: "x", releasedAt: "2024-01-02", entities: [{ name: "Acme Inc", type: "company", role: "Affected Entity" }], respondents: [{ name: "ACME INC" }, { name: "Jo Doe", type: "individual" }, "Plain Name", null] }, "admin");
  assert.deepEqual(r.entities, [
    { name: "Acme Inc", role: "affected entity", type: "company" },
    { name: "Jo Doe", role: "respondent", type: "individual" },
    { name: "Plain Name", role: "respondent" },
  ]);
});

test("a reused name: cases from before the company first filed are set apart", () => {
  const r = matchRecords([{ ...rec(1, { name: "Livent Inc.", cik: "1742924" }), date: "1999-01-13" }], { cik: "1742924", names: ["Livent Corp."], since: "2018-06-01" });
  assert.equal(r.matched.length, 0);
  assert.equal(r.older.length, 1);
});

test("affiliates are listed separately, not dropped and not counted", () => {
  const r = matchRecords([rec(1, { name: "Goldman, Sachs & Co.", cik: "1572694" }), rec(2, { name: "Goldman Sachs Asset Management, L.P." }), rec(3, { name: "Goldman Sachs Smith" })], { cik: "886982", names: ["GOLDMAN SACHS GROUP INC"] });
  assert.equal(r.matched.length, 0);
  assert.deepEqual(r.affiliate.map((m) => m.record.id), [2, 1]);
});

test("foreign legal forms count as companies", () => {
  for (const name of ["Fiat Chrysler Automobiles N.V.", "Alstom S.A.", "Koninklijke Philips N.V.", "Fresenius Medical Care AG", "Deere Capital L.P."]) assert.ok(looksCorporate({ name }), name);
  assert.ok(!looksCorporate({ name: "John Q. Public" }));
});

test("a charged party matched by name beats a mention matched by CIK", () => {
  const r = rec(1, { name: "Acme Inc", cik: "5", role: "other" }, { name: "Acme LLC", role: "respondent" });
  assert.equal(matchRecords([r], { cik: "5", names: ["Acme Inc"] }).matched[0].party.role, "respondent");
});
