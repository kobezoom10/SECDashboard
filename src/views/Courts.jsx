import { useRef, useState } from "react";
import Dockets from "../components/Dockets.jsx";
import { LoadingRows } from "../components/ui.jsx";
import { searchDockets } from "../lib/courts.js";
import { fmtInt } from "../lib/format.js";

// Topics rarely appear in a docket's own details, so those presets search the filings too.
const PRESETS = [
  ["SEC cases", '"Securities and Exchange Commission"', "d"],
  ["Accounting fraud", '"accounting fraud"', "r"],
  ["Insider trading", '"insider trading"', "r"],
  ["Revenue recognition", '"revenue recognition" AND "securities fraud"', "r"],
  ["FCPA", '"Foreign Corrupt Practices Act"', "r"],
  ["Ponzi scheme", '"Ponzi scheme"', "r"],
];
const START = { q: "", type: "d", order_by: "dateFiled desc", filed_after: "", filed_before: "", court: "" };

export default function Courts() {
  const [form, setForm] = useState(START);
  const [ran, setRan] = useState(null); // the search the results belong to, so paging ignores half-edited fields
  const [trail, setTrail] = useState([""]); // cursor of each page visited; last = current page
  const [state, setState] = useState({ status: "idle" });
  const latest = useRef(0);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const run = async (search, pages) => {
    const id = ++latest.current;
    setState({ status: "loading" });
    try {
      const data = await searchDockets({ ...search, cursor: pages.at(-1) });
      if (id !== latest.current) return;
      setRan(search);
      setTrail(pages);
      setState({ status: "ready", data });
    } catch (e) {
      if (id === latest.current) setState({ status: "error", error: e.message });
    }
  };
  const start = (search) => search.q.trim() && run(search, [""]);
  const busy = state.status === "loading";
  const data = state.data;

  return (
    <>
      <div className="page-head">
        <h1>Courts</h1>
        <p>Federal court dockets from CourtListener. Your search text is sent to CourtListener, so leave confidential client names out.</p>
      </div>

      <form onSubmit={(e) => { e.preventDefault(); start(form); }}>
        <div className="searchbar">
          <input className="field" type="search" value={form.q} onChange={(e) => set({ q: e.target.value })} aria-label="Search dockets" placeholder='Party, case name or topic, e.g. "United Rentals"' />
          <button className="btn primary" type="submit" disabled={busy || !form.q.trim()}>{busy ? "Searching…" : "Search"}</button>
        </div>
        <div className="hint">Quotes find an exact phrase. AND, OR and NOT work in capitals. CourtListener allows 5 searches a minute and 125 a day.</div>
        <div className="controls">
          <label className="lbl">Search in
            <select className="field" value={form.type} onChange={(e) => set({ type: e.target.value })}>
              <option value="d">Case details only</option>
              <option value="r">Case details and filings</option>
            </select>
          </label>
          <label className="lbl">Order
            <select className="field" value={form.order_by} onChange={(e) => set({ order_by: e.target.value })}>
              <option value="dateFiled desc">Newest filed</option>
              <option value="dateFiled asc">Oldest filed</option>
              <option value="score desc">Most relevant</option>
            </select>
          </label>
          <label className="lbl">Filed after
            <input className="field" type="date" value={form.filed_after} onChange={(e) => set({ filed_after: e.target.value })} />
          </label>
          <label className="lbl">Filed before
            <input className="field" type="date" value={form.filed_before} onChange={(e) => set({ filed_before: e.target.value })} />
          </label>
          <label className="lbl">Court
            <select className="field" value={form.court} onChange={(e) => set({ court: e.target.value })}>
              <option value="">All federal courts</option>
              <option value="nysd">S.D. New York</option>
              <option value="nyed">E.D. New York</option>
              <option value="mad">D. Massachusetts</option>
              <option value="dcd">District of Columbia</option>
              <option value="cand">N.D. California</option>
              <option value="cacd">C.D. California</option>
              <option value="ilnd">N.D. Illinois</option>
              <option value="txnd">N.D. Texas</option>
              <option value="txsd">S.D. Texas</option>
              <option value="flsd">S.D. Florida</option>
              <option value="njd">D. New Jersey</option>
              <option value="ded">D. Delaware</option>
            </select>
          </label>
        </div>
        <div className="tagcloud">
          {PRESETS.map(([label, q, type]) => (
            <button key={label} type="button" className="tag" aria-pressed={form.q === q} disabled={busy} onClick={() => { const next = { ...form, q, type }; setForm(next); start(next); }}>{label}</button>
          ))}
        </div>
      </form>

      <div style={{ marginTop: 20 }} aria-live="polite">
        {busy && <LoadingRows n={4} />}
        {state.status === "error" && <div className="banner error" role="alert"><b>Search didn't run.</b> {state.error}</div>}
        {state.status === "idle" && <div className="empty"><h3>Search federal dockets</h3><p>Pick a topic above, or type a party or case name.</p></div>}
        {data && (
          <>
            <div className="resultbar"><div className="count">{fmtInt(data.count)} <span>cases, approximate</span></div></div>
            {data.results.length === 0 && <div className="empty"><h3>No cases found</h3><p>Try fewer words, a wider date range, or include filings in the search.</p></div>}
            <Dockets results={data.results} />
            {(data.next || trail.length > 1) && (
              <div className="pager">
                <button className="btn" disabled={trail.length < 2} onClick={() => run(ran, trail.slice(0, -1))}>Previous</button>
                <span>Page {trail.length}</span>
                <button className="btn" disabled={!data.next} onClick={() => run(ran, [...trail, data.next])}>Next</button>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
