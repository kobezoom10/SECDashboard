import { useState } from "react";
import { fmtDate, fmtInt } from "../lib/format.js";
import { LoadingRows } from "../components/ui.jsx";

const PRESETS = [
  ["Securities fraud", "securities fraud"],
  ["Accounting fraud", '"accounting fraud"'],
  ["Insider trading", '"insider trading"'],
  ["FCPA", "FCPA OR \"Foreign Corrupt Practices\""],
  ["Ponzi scheme", '"Ponzi scheme"'],
  ["Wire fraud", '"wire fraud"'],
];

const pad = (n) => String(n).padStart(2, "0");
function formatDate(iso, style) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return style === "us" ? `${m}/${d}/${y}` : `${y}-${pad(m)}-${pad(d)}`;
}

async function call(params, debug = true) {
  const res = await fetch("/api/courtlistener", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ params, debug }),
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON */
  }
  return { ok: res.ok, httpStatus: res.status, body };
}

function parseExtra(text) {
  const out = {};
  for (const line of text.split("\n")) {
    const i = line.indexOf("=");
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

const DIAG_Q = "securities fraud";
const DIAGNOSTICS = [
  ["Baseline: dockets (type=d)", { type: "d", q: DIAG_Q }],
  ["+ order_by=dateFiled desc", { type: "d", q: DIAG_Q, order_by: "dateFiled desc" }],
  ["+ order_by=score desc", { type: "d", q: DIAG_Q, order_by: "score desc" }],
  ["+ filed_after (MM/DD/YYYY)", { type: "d", q: DIAG_Q, filed_after: "01/01/2022" }],
  ["+ filed_after (YYYY-MM-DD)", { type: "d", q: DIAG_Q, filed_after: "2022-01-01" }],
  ["dateFiled range inside q", { type: "d", q: `${DIAG_Q} AND dateFiled:[2022-01-01 TO 2024-12-31]` }],
  ["Baseline: RECAP (type=r)", { type: "r", q: DIAG_Q }],
  ["RECAP + order_by dateFiled desc", { type: "r", q: DIAG_Q, order_by: "dateFiled desc" }],
  ["RECAP + filed_after (MM/DD/YYYY)", { type: "r", q: DIAG_Q, filed_after: "01/01/2022" }],
  ["Dockets + court=nysd", { type: "d", q: DIAG_Q, court: "nysd" }],
];

export default function Courts() {
  const [q, setQ] = useState(PRESETS[0][1]);
  const [order, setOrder] = useState("dateFiled desc");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [dateStyle, setDateStyle] = useState("us");
  const [court, setCourt] = useState("");
  const [extra, setExtra] = useState("");
  const [showDebug, setShowDebug] = useState(true);

  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState(null); // { count, results, next, debug, error }
  const [trail, setTrail] = useState([""]); // cursor used for each page visited; last = current page
  const [diag, setDiag] = useState(null);

  const buildParams = (cursor) => ({
    type: "d",
    q,
    order_by: order,
    filed_after: formatDate(from, dateStyle),
    filed_before: formatDate(to, dateStyle),
    court,
    cursor,
    ...parseExtra(extra),
  });

  const run = async (cursor, nextTrail = [""]) => {
    setBusy(true);
    let r;
    try {
      r = await call(buildParams(cursor), true);
    } catch {
      setBusy(false);
      return setOut({ error: "Could not reach the server. Check your connection and try again." });
    }
    setBusy(false);
    setTrail(nextTrail);
    if (!r.body) return setOut({ error: `Server returned HTTP ${r.httpStatus} with no readable body.` });
    if (!r.ok) return setOut({ error: r.body.error || `HTTP ${r.httpStatus}`, debug: r.body._debug });
    setOut({ count: r.body.count, results: r.body.results, next: r.body.next, debug: r.body._debug });
  };

  const cursorOf = (next) => {
    try {
      return new URL(next).searchParams.get("cursor");
    } catch {
      return null;
    }
  };

  const runDiagnostics = async () => {
    setDiag([]);
    for (const [label, params] of DIAGNOSTICS) {
      let r;
      try {
        r = await call(params, true);
      } catch {
        r = { ok: false, httpStatus: 0, body: { error: "network error" } };
      }
      const row = {
        label,
        http: r.body?._debug?.status ?? r.httpStatus,
        count: r.body?.count,
        url: r.body?._debug?.upstream || "",
        error: r.ok ? "" : r.body?.error || "failed",
      };
      setDiag((d) => [...(d || []), row]);
      await new Promise((res) => setTimeout(res, 400));
    }
  };

  return (
    <>
      <div className="page-head">
        <h1>Court Cases</h1>
        <p>Federal court dockets from CourtListener. Use the diagnostics button if results look wrong; it shows exactly what was sent and what came back.</p>
      </div>

      <section className="card">
        <div className="tagcloud" style={{ marginTop: 0 }}>
          {PRESETS.map(([label, query]) => (
            <button key={label} className="tag" aria-pressed={q === query} onClick={() => setQ(query)}>{label}</button>
          ))}
        </div>
        <form className="searchbar" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); run(undefined, [""]); }}>
          <input className="field" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search dockets" />
          <button className="btn primary" type="submit" disabled={busy || !q.trim()}>{busy ? "Searching…" : "Search"}</button>
        </form>

        <div className="controls">
          <label className="lbl">Order
            <select className="field" value={order} onChange={(e) => setOrder(e.target.value)}>
              <option value="dateFiled desc">Newest filed</option>
              <option value="dateFiled asc">Oldest filed</option>
              <option value="score desc">Most relevant</option>
            </select>
          </label>
          <label className="lbl">Filed after
            <input className="field" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="lbl">Filed before
            <input className="field" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label className="lbl">Date format sent
            <select className="field" value={dateStyle} onChange={(e) => setDateStyle(e.target.value)}>
              <option value="us">MM/DD/YYYY</option>
              <option value="iso">YYYY-MM-DD</option>
            </select>
          </label>
          <label className="lbl">Court ID
            <input className="field" value={court} onChange={(e) => setCourt(e.target.value)} placeholder="e.g. nysd" style={{ width: 110 }} />
          </label>
        </div>

        <details style={{ marginTop: 12 }}>
          <summary style={{ cursor: "pointer", color: "var(--muted)" }}>Extra parameters</summary>
          <textarea className="field" rows={3} value={extra} onChange={(e) => setExtra(e.target.value)} placeholder={"one per line, e.g.\nnature_of_suit=850"} style={{ width: "100%", marginTop: 8 }} />
        </details>

        <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 14, flexWrap: "wrap" }}>
          <button className="btn" onClick={runDiagnostics}>Run diagnostics</button>
          <label style={{ display: "inline-flex", gap: 6, alignItems: "center", color: "var(--muted)", fontSize: 14 }}>
            <input type="checkbox" checked={showDebug} onChange={(e) => setShowDebug(e.target.checked)} /> Show request details
          </label>
        </div>
      </section>

      {diag && (
        <section className="card" style={{ marginTop: 16 }}>
          <h2>Diagnostics</h2>
          <div className="sub">Same search with one change at a time. The first row that drops to 0 results is the culprit.</div>
          <div style={{ overflowX: "auto", marginTop: 10 }}>
            <table className="table">
              <thead><tr><th>Test</th><th>HTTP</th><th>Results</th><th>Request</th></tr></thead>
              <tbody>
                {diag.map((r) => (
                  <tr key={r.label}>
                    <td>{r.label}</td>
                    <td>{r.http}</td>
                    <td>{r.error || (r.count == null ? "—" : fmtInt(r.count))}</td>
                    <td className="mono">{r.url.replace("https://www.courtlistener.com/api/rest/v4/search/", "…/search/")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div style={{ marginTop: 20 }}>
        {busy && <LoadingRows n={4} />}
        {!busy && out?.error && <div className="banner error" role="alert"><b>Search failed.</b> {out.error}</div>}
        {!busy && out && showDebug && out.debug && (
          <details className="card" style={{ marginBottom: 16 }} open={!out.results?.length}>
            <summary style={{ cursor: "pointer" }}>Request details (HTTP {out.debug.status})</summary>
            <p className="mono" style={{ marginTop: 10, wordBreak: "break-all" }}>{out.debug.upstream}</p>
            <pre className="mono" style={{ whiteSpace: "pre-wrap", wordBreak: "break-all", color: "var(--muted)", marginTop: 10 }}>{out.debug.sample}</pre>
          </details>
        )}
        {!busy && out?.results && (
          <>
            <div className="resultbar">
              <div className="count">
                {fmtInt(out.count)} <span>cases (approximate)</span>
              </div>
            </div>
            {out.results.length === 0 && (
              <div className="empty"><h3>No cases returned</h3><p>Run diagnostics to see which setting is being rejected.</p></div>
            )}
            {out.results.map((r) => (
              <article key={r.id} className="row" style={{ gridTemplateColumns: "96px minmax(0,1fr)" }}>
                <div className="date">{fmtDate(r.date)}</div>
                <div>
                  {r.url ? (
                    <a className="titlebtn" href={r.url} target="_blank" rel="noreferrer" style={{ font: "500 16px/1.35 var(--serif)" }}>{r.title}</a>
                  ) : (
                    <span style={{ font: "500 16px/1.35 var(--serif)" }}>{r.title}</span>
                  )}
                  <div className="sum" style={{ display: "block" }}>
                    {[r.court, r.docketNumber && `No. ${r.docketNumber}`, r.cause, r.suitNature].filter(Boolean).join("  ·  ")}
                  </div>
                </div>
              </article>
            ))}
            {(out.next || trail.length > 1) && (
              <div className="pager">
                <button className="btn" disabled={trail.length <= 1 || busy} onClick={() => { const t = trail.slice(0, -1); run(t[t.length - 1] || undefined, t); }}>Previous</button>
                <button className="btn" disabled={!out.next || busy} onClick={() => { const c = cursorOf(out.next); if (c) run(c, [...trail, c]); }}>Next</button>
              </div>
            )}
          </>
        )}
        {!busy && !out && <div className="empty"><h3>Search federal dockets</h3><p>Pick a topic above or type your own search, then press Search.</p></div>}
      </div>
    </>
  );
}
