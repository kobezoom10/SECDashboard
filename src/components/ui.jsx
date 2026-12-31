import { FEED_COLOR } from "../lib/format.js";
import { FEEDS } from "../../shared/normalize.js";

export function Skeleton({ h = 16, w = "100%", style }) {
  return <div className="skel" style={{ height: h, width: w, ...style }} aria-hidden="true" />;
}

export function LoadingRows({ n = 6 }) {
  return (
    <div role="status" aria-label="Loading">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} style={{ padding: "16px 6px", borderBottom: "1px solid var(--line-soft)" }}>
          <Skeleton h={16} w="70%" />
          <Skeleton h={12} w="95%" style={{ marginTop: 10 }} />
        </div>
      ))}
    </div>
  );
}

export function Tag({ children, count, active, onClick, tabIndex }) {
  if (!onClick) return <span className="tag static">{children}</span>;
  return (
    <button type="button" className="tag" aria-pressed={!!active} onClick={onClick} tabIndex={tabIndex}>
      {children}
      {count != null && <span className="n">{count}</span>}
    </button>
  );
}

export function FeedDot({ feed }) {
  return <span className="dot" style={{ background: FEED_COLOR[feed] }} aria-hidden="true" />;
}

export function FeedName({ feed }) {
  return (
    <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
      <FeedDot feed={feed} />
      {FEEDS[feed]?.short || feed}
    </span>
  );
}

export function Stat({ label, value, note, text }) {
  return (
    <div className="card stat">
      <div className="label">{label}</div>
      <div className={`value${text ? " text" : ""}`}>{value}</div>
      {note && <div className="note">{note}</div>}
    </div>
  );
}

export function LoadState({ state, children }) {
  if (state.status === "error") {
    return (
      <div className="banner error" role="alert">
        <b>Couldn't load data.</b> {state.error}
      </div>
    );
  }
  if (state.status !== "ready") return <LoadingRows />;
  return children;
}

export function ModeBanner({ state }) {
  if (state.status !== "ready" || state.mode !== "live") return null;
  return (
    <div className="banner">
      <b>Live preview.</b> Showing the latest 50 records per feed straight from sec-api.io. Full history and
      accurate trends appear after the first data sync (GitHub → Actions → "Sync SEC data" → Run workflow).
    </div>
  );
}

export function ChartTip({ active, payload, label, fmt = (v) => v }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tip">
      <div className="h">{label}</div>
      {payload
        .filter((p) => p.value != null)
        .map((p) => (
          <div key={p.dataKey}>
            <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
              <span className="dot" style={{ background: p.color || p.fill }} />
              {p.name}
            </span>
            <b>{fmt(p.value)}</b>
          </div>
        ))}
    </div>
  );
}

const icons = {
  overview: "M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z",
  search: "M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z",
  companies: "M4 21V3h10v5h6v13h-7v-4h-2v4H4zm3-14h2V5H7v2zm0 4h2V9H7v2zm0 4h2v-2H7v2zm4-8h2V5h-2v2zm0 4h2V9h-2v2zm0 4h2v-2h-2v2zm5-3h2v-2h-2v2zm0 4h2v-2h-2v2z",
  trends: "M3.5 18.5l6-6 4 4L22 6.92 20.59 5.5l-7.09 8-4-4L2 17l1.5 1.5z",
  courts: "M12 2 2 7v2h20V7L12 2zM4 11v7h3v-7H4zm6.5 0v7h3v-7h-3zM17 11v7h3v-7h-3zM2 20v2h20v-2H2z",
  sources: "M3.9 12a3.1 3.1 0 0 1 3.1-3.1h4V7H7a5 5 0 0 0 0 10h4v-1.9H7A3.1 3.1 0 0 1 3.9 12zM8 13h8v-2H8v2zm9-6h-4v1.9h4a3.1 3.1 0 0 1 0 6.2h-4V17h4a5 5 0 0 0 0-10z",
};

export function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d={icons[name]} />
    </svg>
  );
}
