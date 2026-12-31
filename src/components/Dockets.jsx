import { fmtDate } from "../lib/format.js";

export default function Dockets({ results }) {
  return results.map((r) => (
    <article key={r.id} className="row docket">
      <div className="date">{fmtDate(r.date)}</div>
      <div style={{ minWidth: 0 }}>
        {r.url ? <a className="titlebtn" href={r.url} target="_blank" rel="noreferrer">{r.title}</a> : <span className="titlebtn">{r.title}</span>}
        <div className="sum">{[r.court, r.docketNumber && `No. ${r.docketNumber}`].filter(Boolean).join(", ")}</div>
        {(r.cause || r.suitNature) && <div className="sum">{[r.suitNature, r.cause].filter(Boolean).join("; ")}</div>}
      </div>
      <div className="right">{r.closed && <div className="out">Closed {fmtDate(r.closed)}</div>}</div>
    </article>
  ));
}
