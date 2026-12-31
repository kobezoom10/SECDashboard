import { useMemo, useRef, useState } from "react";
import { coreName, isCharged, matchRecords, namesAgree } from "../../shared/companies.js";
import { EVENT_KINDS, pct, ratios } from "../../shared/edgar.js";
import Dockets from "../components/Dockets.jsx";
import CaseRow from "../components/CaseRow.jsx";
import Timeline from "../components/Timeline.jsx";
import YearChart from "../components/YearChart.jsx";
import { LoadingRows, Skeleton, Stat } from "../components/ui.jsx";
import { useJson } from "../lib/company.js";
import { courtListenerUrl, searchDockets } from "../lib/courts.js";
import { SLOTS, edgarLink, fmtAmount, fmtDate, fmtInt, fmtPct } from "../lib/format.js";

const SHOW = 10;
const NO_EVENTS = [];

const periodLabel = (end) => new Date(`${end}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const signed = (v) => (v == null ? "" : `${v >= 0 ? "+" : ""}${fmtPct(v)} vs. prior year`);

function fyeLabel(mmdd) {
  if (!mmdd) return "";
  return new Date(Date.UTC(2024, Number(mmdd.slice(0, 2)) - 1, Number(mmdd.slice(2)))).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
}

const HOW = { cik: "Matched by CIK and name", name: "Matched by name only", affiliate: "Possible affiliate", review: "Not confirmed" };

function MatchNote({ m }) {
  const role = m.party.role ? m.party.role[0].toUpperCase() + m.party.role.slice(1) : "Role not in data yet";
  return (
    <div className="matchnote">
      <b>{role}</b>
      <span>{HOW[m.how]}, as "{m.party.name}"</span>
    </div>
  );
}

function CaseList({ items, onOpen, onExplore }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, SHOW);
  return (
    <>
      {shown.map((m) => (
        <div key={`${m.record.feed}:${m.record.id}`} className="matched">
          <CaseRow record={m.record} onOpen={onOpen} onTag={(t) => onExplore({ feed: "all", tags: [t] })} showFeed />
          <MatchNote m={m} />
        </div>
      ))}
      {items.length > SHOW && (
        <button className="btn" style={{ marginTop: 12 }} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${fmtInt(items.length)}`}
        </button>
      )}
    </>
  );
}

function Header({ name, profile, financials, cik }) {
  const newAuditor = profile?.auditor && profile.events.some((e) => e.kind === "auditor" && e.date > profile.auditor.asOf);
  const facts = profile
    ? [
        ["Industry", profile.industry && `${profile.industry}${profile.sic ? ` (SIC ${profile.sic})` : ""}`],
        ["Incorporated in", profile.incorporated],
        ["Headquarters", profile.location],
        ["Fiscal year ends", fyeLabel(profile.fiscalYearEnd)],
        ["Filer status", profile.filerStatus],
        ["Auditor", profile.auditor && `${profile.auditor.name}, per the ${profile.auditor.form} filed ${fmtDate(profile.auditor.asOf)}${newAuditor ? ". An auditor change was filed later" : ""}`],
        ["Public float", financials?.publicFloat && `${fmtAmount(financials.publicFloat.value)} as of ${fmtDate(financials.publicFloat.asOf)}`],
        ["Former names", profile.formerNames.map((n) => n.name).join("; ")],
      ].filter(([, v]) => v)
    : [];
  return (
    <header className="co-head">
      <h1>{name}</h1>
      <p className="ids">
        {profile?.tickers.length > 0 && <b>{[profile.exchanges.join(", "), profile.tickers.slice(0, 4).join(", ")].filter(Boolean).join(": ")}</b>}
        {cik && <span>CIK {cik}</span>}
      </p>
      {facts.length > 0 && (
        <dl className="co-facts">
          {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      )}
      <div className="actions" style={{ marginTop: 16 }}>
        {profile?.latestAnnual && <a className="btn primary" href={profile.latestAnnual.url} target="_blank" rel="noreferrer">Latest {profile.latestAnnual.form}</a>}
        {cik && <a className="btn" href={edgarLink(cik)} target="_blank" rel="noreferrer">EDGAR filings</a>}
        {profile?.website && <a className="btn" href={profile.website} target="_blank" rel="noreferrer">Website</a>}
      </div>
    </header>
  );
}

function Aside({ items, title, why, onOpen, onExplore }) {
  if (!items.length) return null;
  return (
    <details className="tableview">
      <summary>{fmtInt(items.length)} {title}</summary>
      <p className="hint">{why}</p>
      <CaseList items={items} onOpen={onOpen} onExplore={onExplore} />
    </details>
  );
}

function Enforcement({ found, since, name, onOpen, onExplore }) {
  const { matched, older, affiliate, review } = found;
  const charged = matched.filter((m) => isCharged(m.party.role)).length;
  const hasRoles = matched.some((m) => m.party.role);
  const core = coreName(name);
  return (
    <section className="co-sec">
      <h2 className="h2">SEC enforcement history</h2>
      {matched.length ? (
        <>
          <div className="grid cols-4" style={{ marginTop: 12 }}>
            <Stat label="Records naming the company" value={fmtInt(matched.length)} note="one matter can appear in several feeds" />
            <Stat label="As defendant or respondent" value={hasRoles ? fmtInt(charged) : "\u2014"} note={hasRoles ? "per sec-api.io's role label" : "needs the next full data sync"} />
            <Stat label="Accounting releases (AAERs)" value={fmtInt(matched.filter((m) => m.record.feed === "aaer").length)} note="accounting and auditing matters" />
            <Stat text label="Most recent" value={fmtDate(matched[0].record.date)} note={`first: ${fmtDate(matched.at(-1).record.date)}`} />
          </div>
          <p className="hint" style={{ margin: "12px 0 4px" }}>
            Being named is not the same as being charged. The company may be a victim, an employer, or the issuer in someone else's insider trading case.
          </p>
          <CaseList items={matched} onOpen={onOpen} onExplore={onExplore} />
        </>
      ) : (
        <p className="none">No SEC record since 1997 could be confirmed as naming this company.</p>
      )}
      <p style={{ marginTop: 14 }}>
        <button className="btn link" onClick={() => onExplore({ feed: "all", q: `"${core}"` })}>Search all case text for "{core}"</button>
      </p>
      <div className="asides">
        {affiliate.length + older.length + review.length > 0 && <p className="hint">Not counted above:</p>}
        <Aside items={affiliate} title={`naming a possible affiliate`} why="The party's name starts with this company's name, like a broker-dealer or bank subsidiary. Some may be unrelated companies." onOpen={onOpen} onExplore={onExplore} />
        <Aside items={older} title={`from before this company's first EDGAR filing (${fmtDate(since)})`} why="These may concern an earlier company with the same name, or a predecessor of this one." onOpen={onOpen} onExplore={onExplore} />
        <Aside items={review} title="possible matches that couldn't be confirmed" why="Usually a different company that sec-api.io filed under the same CIK, or a bare name that could be a person." onOpen={onOpen} onExplore={onExplore} />
        <p className="hint">Subsidiaries with an unrelated name aren't checked at all.</p>
      </div>
    </section>
  );
}

// Runs only on a click: each search uses CourtListener's small daily allowance and sends the name there.
function CourtCases({ term }) {
  const [scope, setScope] = useState(null);
  const [state, setState] = useState({ status: "idle" });
  const latest = useRef(0);
  const query = (s) => (s === "sec" ? `"${term}" AND "Securities and Exchange Commission"` : `"${term}"`);
  const run = async (s) => {
    const id = ++latest.current;
    setScope(s);
    setState({ status: "loading" });
    try {
      const data = await searchDockets({ q: query(s), type: "d", order_by: "dateFiled desc" });
      if (id === latest.current) setState({ status: "ready", data });
    } catch (e) {
      if (id === latest.current) setState({ status: "error", error: e.message });
    }
  };
  const { data } = state;
  return (
    <section className="co-sec">
      <h2 className="h2">Federal court cases</h2>
      <p className="hint">Searches CourtListener for "{term}". Results match on name alone, so another company or person may share it.</p>
      <div className="seg" role="group" aria-label="Which court cases" style={{ marginTop: 12 }}>
        <button type="button" aria-pressed={scope === "sec"} onClick={() => run("sec")}>Cases with the SEC</button>
        <button type="button" aria-pressed={scope === "all"} onClick={() => run("all")}>All federal cases</button>
      </div>
      <div aria-live="polite">
        {state.status === "loading" && <LoadingRows n={3} />}
        {state.status === "error" && <div className="banner error" role="alert" style={{ marginTop: 14 }}><b>Search didn't run.</b> {state.error}</div>}
        {data && (
          <>
            <div className="resultbar">
              <div className="count">{fmtInt(data.count)} <span>cases, approximate{data.count > data.results.length ? `; newest ${data.results.length} shown` : ""}</span></div>
              <a className="btn small" href={courtListenerUrl(query(scope))} target="_blank" rel="noreferrer">See all on CourtListener</a>
            </div>
            {data.results.length ? <Dockets results={data.results} /> : <p className="none">CourtListener has no docket matching this. Its collection of federal dockets isn't complete.</p>}
          </>
        )}
      </div>
    </section>
  );
}

function Events({ profile }) {
  const [all, setAll] = useState(false);
  const { events } = profile;
  const shown = all ? events : events.slice(0, SHOW);
  return (
    <section className="co-sec">
      <h2 className="h2">Disclosure events</h2>
      <p className="hint">
        Filings worth a second look, not findings of wrongdoing. Many 10-K/As are routine.
        {profile.historyFrom && ` Filings checked back to ${fmtDate(profile.historyFrom)}${profile.historyComplete ? "" : "; some older ones were not checked"}.`}
      </p>
      {events.length ? (
        <>
          <table className="table events">
            <thead><tr><th>Filed</th><th>Event</th><th>Filing</th></tr></thead>
            <tbody>
              {shown.map((e, i) => (
                <tr key={i}>
                  <td>{fmtDate(e.date)}</td>
                  <td>{EVENT_KINDS[e.kind]}</td>
                  <td><a href={e.url} target="_blank" rel="noreferrer">{e.form === "UPLOAD" ? "Staff letter" : e.form}</a></td>
                </tr>
              ))}
            </tbody>
          </table>
          {events.length > SHOW && <button className="btn" style={{ marginTop: 12 }} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${fmtInt(events.length)}`}</button>}
        </>
      ) : <p className="none">No restatement, auditor change, late filing, listing notice, amendment, or comment letter in the filings checked.</p>}
    </section>
  );
}

const LINES = [
  ["revenue", "Revenue"],
  ["netIncome", "Net income"],
  ["cashFlow", "Operating cash flow"],
  ["assets", "Total assets"],
  ["equity", "Equity"],
  ["receivables", "Receivables"],
  ["inventory", "Inventory"],
];

function Financials({ fin }) {
  const { years, currency } = fin;
  const money = (v) => fmtAmount(v, currency);
  const last = years.at(-1);
  // Compare only with the year right before; a gap in the data must not look like one year of growth.
  const before = years.at(-2);
  const prior = before && (Date.parse(last.end) - Date.parse(before.end)) / 86400000 < 400 ? before : null;
  const chart = years.map((y) => ({ ...y, year: periodLabel(y.end) }));
  const revised = years.flatMap((y) => LINES.filter(([k]) => k in y.revised).map(([k, label]) => ({ y, k, label })));
  const change = (k) => (prior ? signed(pct(last[k], prior[k])) : "");
  const r = ratios(last);

  return (
    <section className="co-sec">
      <h2 className="h2">Reported financials</h2>
      <p className="hint">Annual reports, fiscal year ended {fmtDate(last.end)}. Values are the company's own XBRL tags from its latest filing covering each year.
        {fin.isFinancial && last.revenue == null && " This financial company doesn't tag a single total revenue figure, so none is shown."}</p>
      <div className="grid cols-4" style={{ marginTop: 12 }}>
        <Stat label="Revenue" value={money(last.revenue)} note={change("revenue")} />
        <Stat label="Net income" value={money(last.netIncome)} note={r.margin == null ? change("netIncome") : `${fmtPct(r.margin, 1)} of revenue`} />
        <Stat label="Operating cash flow" value={money(last.cashFlow)} note={r.gap == null ? "" : `${money(Math.abs(r.gap))} ${r.gap > 0 ? "below" : "above"} net income`} />
        <Stat label="Total assets" value={money(last.assets)} note={change("assets")} />
      </div>
      <div className="grid cols-2" style={{ marginTop: 16 }}>
        <div className="card">
          <h2>Revenue</h2>
          <YearChart unit="Year ended" height={210} data={chart} fmt={money} series={[{ key: "revenue", name: "Revenue", color: SLOTS[0] }]} />
        </div>
        <div className="card">
          <h2>Net income and operating cash flow</h2>
          <div className="sub">Income that keeps running ahead of cash is worth a closer look.</div>
          <YearChart unit="Year ended" height={210} data={chart} fmt={money} series={[{ key: "netIncome", name: "Net income", color: SLOTS[0] }, { key: "cashFlow", name: "Operating cash flow", color: SLOTS[1] }]} />
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>By year</h2>
        <div className="scrollx" tabIndex={0} role="region" aria-label="Financials by year">
          <table className="table fin">
            <thead><tr><th>Year ended</th>{years.map((y) => <th key={y.end}>{periodLabel(y.end)}</th>)}</tr></thead>
            <tbody>
              {LINES.map(([k, label]) => (
                <tr key={k}><th scope="row">{label}</th>{years.map((y) => <td key={y.end} title={y.tags[k] ? `XBRL tag: ${y.tags[k]}` : undefined}>{money(y[k])}{k in y.revised ? "*" : ""}</td>)}</tr>
              ))}
              <tr><th scope="row">Accruals, % of assets</th>{years.map((y) => <td key={y.end}>{fmtPct(ratios(y).accruals, 1)}</td>)}</tr>
              <tr><th scope="row">Days sales outstanding</th>{years.map((y) => { const d = ratios(y).dso; return <td key={y.end}>{d == null ? "\u2014" : Math.round(d)}</td>; })}</tr>
            </tbody>
          </table>
        </div>
        <p className="hint">Accruals are net income minus operating cash flow, over year-end assets. Days sales outstanding uses year-end receivables. Hover a figure for its XBRL tag.</p>
        {revised.length > 0 && (
          <details className="tableview">
            <summary>* {fmtInt(revised.length)} {revised.length === 1 ? "figure" : "figures"} changed after first being reported</summary>
            <p className="hint">Common causes are discontinued operations, new accounting standards and reclassifications. It can also be a restatement, so check the filing.</p>
            <table className="table">
              <thead><tr><th>Year ended</th><th>Line</th><th>First reported</th><th>Latest</th></tr></thead>
              <tbody>{revised.map(({ y, k, label }) => <tr key={y.end + k}><td>{periodLabel(y.end)}</td><td>{label}</td><td>{money(y.revised[k].value)}{y.revised[k].tag !== y.tags[k] ? " (different XBRL tag)" : ""}</td><td>{money(y[k])}</td></tr>)}</tbody>
            </table>
          </details>
        )}
      </div>
    </section>
  );
}

export default function CompanyPage({ company, state, onOpen, onExplore }) {
  const api = useJson(company.cik ? `/api/company?cik=${company.cik}` : null);
  const got = api.data?.profile;
  // The CIK may have come from the vendor. If EDGAR says it belongs to someone else, don't show that company's filings here.
  const wrong = !!got && !!company.name && ![got.name, ...got.formerNames.map((n) => n.name)].some((n) => namesAgree(n, company.name));
  const profile = wrong ? null : got;
  const fin = wrong ? null : api.data?.financials;
  const cik = wrong ? "" : company.cik;
  const name = profile?.name || company.name || `CIK ${company.cik}`;

  const since = profile?.firstFiled || "";
  const found = useMemo(() => {
    const names = [...new Set([company.name, profile?.name, ...(profile?.formerNames || []).map((n) => n.name)].filter(Boolean))];
    return matchRecords(state.records, { cik, names, since });
  }, [state.records, company.name, profile, cik, since]);
  const { matched } = found;

  // EDGAR inverts some names ("SCHWAB CHARLES CORP"), so prefer how the SEC's own cases write it.
  const term = coreName(matched.find((m) => m.how === "cik")?.party.name || name);
  const events = profile?.events || NO_EVENTS;

  // Former names decide which cases belong here, so show no case list or "none found" until EDGAR has answered.
  if (api.status === "loading") {
    return (
      <div role="status" aria-label="Loading company">
        <header className="co-head"><h1>{name}</h1></header>
        <Skeleton h={90} />
        <Skeleton h={220} style={{ marginTop: 18 }} />
      </div>
    );
  }
  return (
    <>
      <Header name={name} profile={profile} financials={fin} cik={cik} />
      {api.status === "error" && <div className="banner error" role="alert"><b>EDGAR data didn't load.</b> {api.error} Former names and the company's first filing date weren't checked, so cases below may be missing or belong to an earlier company with this name.</div>}
      {wrong && <div className="banner"><b>EDGAR data left out.</b> The case data links this name to CIK {company.cik}, but EDGAR says that CIK is {got.name}.</div>}
      {!company.cik && <div className="banner"><b>No EDGAR data.</b> This company isn't on the SEC's ticker list and the case data has no CIK for it.</div>}

      {(matched.length > 0 || events.length > 0) && (
        <section className="card">
          <h2>Timeline</h2>
          <div className="sub">SEC cases against disclosure events. Hover for details, click to open.</div>
          <Timeline matched={matched} events={events} onOpen={onOpen} />
        </section>
      )}
      <Enforcement found={found} since={since} name={name} onOpen={onOpen} onExplore={onExplore} />
      <CourtCases term={term} />
      {profile && <Events profile={profile} />}
      {fin?.years.length > 0 && <Financials fin={fin} />}
      {profile && !fin?.years.length && (
        <section className="co-sec">
          <h2 className="h2">Reported financials</h2>
          <p className="none">{api.data.financialsFailed ? "EDGAR's financial data didn't load. Reload to try again." : "EDGAR has no structured annual financials for this company. They only exist for filings from about 2009 on."}</p>
        </section>
      )}
      {profile?.filings.length > 0 && (
        <section className="co-sec">
          <h2 className="h2">Recent filings</h2>
          <ul className="plist">
            {profile.filings.map((f, i) => (
              <li key={i}><span><a href={f.url} target="_blank" rel="noreferrer">{f.form}</a>{f.items.length > 0 && <span className="role">Items {f.items.join(", ")}</span>}</span><span>{fmtDate(f.date)}</span></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
