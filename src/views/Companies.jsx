import { useMemo, useState } from "react";
import { resolveCompany, searchCompanies } from "../../shared/companies.js";
import { LoadState, ModeBanner } from "../components/ui.jsx";
import { useCompanyIndex } from "../lib/company.js";
import { useFeeds } from "../lib/data.js";
import { FEED_ORDER, fmtInt } from "../lib/format.js";
import CompanyPage from "./CompanyPage.jsx";

function Results({ items, onPick }) {
  return (
    <ul className="companies">
      {items.map((c) => (
        <li key={`${c.cik}|${c.name}`}>
          <button type="button" onClick={() => onPick(c)}>
            <span className="nm">{c.name}</span>
            <span className="meta">
              {[c.tickers, c.listed ? null : "not on the SEC's current ticker list"].filter(Boolean).join(", ")}
            </span>
            <span className="ct">{c.count ? `${fmtInt(c.count)} SEC ${c.count === 1 ? "record" : "records"}` : "No SEC records by this name"}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function Companies({ company, onCompany, onLeave, onOpen, onExplore }) {
  const state = useFeeds(FEED_ORDER);
  const { index, listStatus, listError } = useCompanyIndex(state.records);
  const [q, setQ] = useState("");

  const hits = useMemo(() => searchCompanies(index, q), [index, q]);
  const most = useMemo(() => [...index].filter((c) => c.count).sort((a, b) => b.count - a.count).slice(0, 12), [index]);
  // Links from a case carry the vendor's CIK, which can be wrong, so look the name up in the SEC's list first.
  const target = useMemo(() => {
    if (!company) return null;
    if (listStatus === "loading" || state.status !== "ready") return null;
    return company.name ? resolveCompany(index, company) : company;
  }, [company, index, listStatus, state.status]);

  if (company) {
    return (
      <>
        <button className="btn link" onClick={onLeave} style={{ marginBottom: 14 }}>Find another company</button>
        <LoadState state={target ? state : { status: state.status === "error" ? "error" : "loading", error: state.error }}>
          {target && <CompanyPage key={`${target.cik}|${target.name}`} company={target} state={state} onOpen={onOpen} onExplore={onExplore} />}
        </LoadState>
      </>
    );
  }

  const pick = (c) => onCompany({ cik: c.cik, name: c.name });
  return (
    <>
      <div className="page-head">
        <h1>Companies</h1>
        <p>Look up a company to see its SEC enforcement history, disclosure events, and reported financials in one place.</p>
      </div>
      <ModeBanner state={state} />
      {listStatus === "error" && (
        <div className="banner">
          <b>Only companies already named in SEC cases can be searched right now.</b> The full SEC company list didn't load: {listError}
        </div>
      )}
      <form className="searchbar" role="search" onSubmit={(e) => { e.preventDefault(); if (hits[0]) pick(hits[0]); }}>
        <input className="field" type="search" aria-label="Company name, ticker or CIK" placeholder="Company name, ticker, or CIK" value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      <LoadState state={state}>
        {q.trim() ? (
          hits.length ? <Results items={hits} onPick={pick} /> : (
            <div className="empty"><h3>No company matches "{q.trim()}"</h3><p>Try a shorter part of the name, the ticker, or the CIK.</p></div>
          )
        ) : (
          <section style={{ marginTop: 26 }}>
            <h2 className="h2">Most often named in SEC records</h2>
            <p className="hint">Since 1997. Being named does not mean the company was charged, and one matter can produce many records.</p>
            <Results items={most} onPick={pick} />
          </section>
        )}
      </LoadState>
    </>
  );
}
