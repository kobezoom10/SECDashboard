import { fmtDate } from "../lib/format.js";
import { Icon } from "./ui.jsx";

const ITEMS = [
  ["overview", "Overview"],
  ["search", "Search"],
  ["companies", "Companies"],
  ["trends", "Trends"],
  ["courts", "Courts"],
  ["sources", "Sources"],
];

export default function Sidebar({ view, onView, sync, inert }) {
  return (
    <nav className="side" aria-label="Main" inert={inert}>
      <div className="brand">SEC<span>intel</span></div>
      <div className="nav">
        {ITEMS.map(([id, label]) => (
          <button key={id} aria-current={view === id ? "page" : undefined} onClick={() => onView(id)}>
            <Icon name={id} />
            {label}
          </button>
        ))}
      </div>
      <div className="side-foot">
        {sync?.generatedAt ? (
          <>Data synced <b>{fmtDate(sync.generatedAt)}</b></>
        ) : sync?.mode === "live" ? (
          <>Live preview, <b>not yet synced</b></>
        ) : null}
      </div>
    </nav>
  );
}
