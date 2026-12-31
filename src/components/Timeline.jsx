import { FEEDS } from "../../shared/normalize.js";
import { EVENT_KINDS } from "../../shared/edgar.js";
import { FEED_COLOR, FEED_ORDER, fmtDate } from "../lib/format.js";

const DAY = 86400000;

// One lane per kind of event on a shared time axis, so "auditor left, then restated, then charged" is visible.
// The same items are listed as text below it, so the dots are a mouse shortcut and hidden from screen readers.
export default function Timeline({ matched, events, onOpen }) {
  const lanes = [
    ...FEED_ORDER.map((f) => ({
      key: f,
      label: FEEDS[f].label,
      color: FEED_COLOR[f],
      items: matched.filter((m) => m.record.feed === f).map((m) => ({ date: m.record.date, title: m.record.title, open: () => onOpen(m.record) })),
    })),
    ...Object.entries(EVENT_KINDS).map(([kind, label]) => ({
      key: kind,
      label,
      color: "var(--muted)",
      items: events.filter((e) => e.kind === kind).map((e) => ({ date: e.date, title: `${label}, ${e.form}`, href: e.url })),
    })),
  ].map((l) => ({ ...l, items: l.items.filter((i) => i.date) })).filter((l) => l.items.length);
  if (!lanes.length) return null;

  const times = lanes.flatMap((l) => l.items.map((i) => Date.parse(i.date)));
  const startYear = new Date(Math.min(...times)).getUTCFullYear();
  const endYear = Math.max(new Date().getUTCFullYear(), startYear + 1) + 1; // run to today, so quiet years show
  const t0 = Date.UTC(startYear, 0, 1);
  const span = Date.UTC(endYear, 0, 1) - t0;
  const x = (t) => `${(100 * (t - t0)) / span}%`;
  const step = Math.max(1, Math.ceil((endYear - startYear) / 8));
  const ticks = [];
  for (let y = startYear; y < endYear; y += step) ticks.push(y);

  return (
    <div className="timeline" aria-hidden="true">
      {lanes.map((l) => (
        <div className="lane" key={l.key}>
          <div className="lane-label">{l.label}<span>{l.items.length}</span></div>
          <div className="lane-track">
            {ticks.map((y) => <i key={y} style={{ left: x(Date.UTC(y, 0, 1)) }} />)}
            {l.items.map((i, n) => {
              const props = { className: "mark", style: { left: x(Date.parse(i.date) + DAY / 2), background: l.color }, title: `${fmtDate(i.date)}: ${i.title}`, tabIndex: -1 };
              return i.href ? <a key={n} {...props} href={i.href} target="_blank" rel="noreferrer" /> : <button key={n} type="button" {...props} onClick={i.open} />;
            })}
          </div>
        </div>
      ))}
      <div className="lane axis">
        <div />
        <div className="lane-track">{ticks.map((y) => <span key={y} style={{ left: x(Date.UTC(y, 0, 1)) }}>{y}</span>)}</div>
      </div>
    </div>
  );
}
