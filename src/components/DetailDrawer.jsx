import { useEffect, useRef, useState } from "react";
import { looksCorporate } from "../../shared/companies.js";
import { FEEDS } from "../../shared/normalize.js";
import { citation, fmtDate, fmtMoney } from "../lib/format.js";
import { FeedName, Tag } from "./ui.jsx";

export default function DetailDrawer({ record: r, onClose, onTag, onCompany }) {
  const closeRef = useRef(null);
  const [copied, setCopied] = useState(false);

  const openerRef = useRef(typeof document === "undefined" ? null : document.activeElement); // who had focus before we opened
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // Runs once per open: remember what had focus, move focus in, lock page scroll, restore on close.
  useEffect(() => {
    const opener = openerRef.current;
    closeRef.current?.focus();
    document.body.style.overflow = "hidden";
    const onKey = (e) => e.key === "Escape" && onCloseRef.current();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      if (opener instanceof HTMLElement && document.contains(opener)) opener.focus();
    };
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(citation(r, FEEDS[r.feed]?.label || r.feed));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copy this citation:", citation(r, FEEDS[r.feed]?.label || r.feed));
    }
  };

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={r.title}>
        <div className="top">
          <span style={{ display: "inline-flex", gap: 10, alignItems: "center" }}>
            <FeedName feed={r.feed} />
            <span>{fmtDate(r.date)}</span>
          </span>
          <button ref={closeRef} className="btn small" onClick={onClose}>Close</button>
        </div>

        <h2>{r.title}</h2>

        {r.tags.length > 0 && (
          <div className="chips" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 14 }}>
            {r.tags.map((t) => (
              <Tag key={t} onClick={() => onTag(t)}>{t}</Tag>
            ))}
          </div>
        )}

        {r.summary && (
          <div className="sec">
            <h3>Summary</h3>
            <p className="body">{r.summary}</p>
          </div>
        )}

        <div className="sec">
          <h3>Details</h3>
          <dl className="kv">
            {r.releaseNo && (<><dt>Release</dt><dd>{r.releaseNo}</dd></>)}
            {r.settled != null && (<><dt>Outcome</dt><dd>{r.settled ? "Settled" : "Not settled"}</dd></>)}
            {r.penalty > 0 && (<><dt>Total amounts</dt><dd>{fmtMoney(r.penalty)}</dd></>)}
          </dl>
        </div>

        {r.penalties.length > 0 && (
          <div className="sec">
            <h3>Amounts ordered</h3>
            <ul className="plist">
              {r.penalties.map((p, i) => (
                <li key={i}><span>{p.on || "Unspecified"}</span><b>{fmtMoney(p.amount)}</b></li>
              ))}
            </ul>
          </div>
        )}

        {r.entities.length > 0 && (
          <div className="sec">
            <h3>Parties</h3>
            <ul className="plist">
              {r.entities.map((e, i) => (
                <li key={i}>
                  <span>
                    {looksCorporate(e) ? (
                      <button type="button" className="textlink" onClick={() => onCompany({ cik: e.cik || "", name: e.name })}>{e.name}</button>
                    ) : (
                      e.name
                    )}
                    {e.role && <span className="role">{e.role}</span>}
                  </span>
                  {e.ticker && <b>{e.ticker}</b>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {r.sections.length > 0 && (
          <div className="sec">
            <h3>Violated provisions</h3>
            <ul className="plist">{r.sections.map((s, i) => <li key={i}><span>{s}</span></li>)}</ul>
          </div>
        )}

        {r.relief.length > 0 && (
          <div className="sec">
            <h3>Relief sought</h3>
            <ul className="plist">{r.relief.map((s, i) => <li key={i}><span>{s}</span></li>)}</ul>
          </div>
        )}

        <div className="actions">
          {r.url && (
            <a className="btn primary" href={r.url} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>
              Open on SEC.gov
            </a>
          )}
          <button className="btn" onClick={copy}>{copied ? "Copied" : "Copy citation"}</button>
        </div>
      </aside>
    </>
  );
}
