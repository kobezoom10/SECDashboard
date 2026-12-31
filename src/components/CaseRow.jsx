import { fmtDate, fmtMoney } from "../lib/format.js";
import { FeedName, Tag } from "./ui.jsx";

export default function CaseRow({ record: r, onOpen, onTag, activeTags = [], showFeed }) {
  return (
    <article className="row" onClick={() => onOpen(r)}>
      <div className="date">
        <div>{fmtDate(r.date)}</div>
        {showFeed && (
          <div className="feed">
            <FeedName feed={r.feed} />
          </div>
        )}
      </div>
      <div style={{ minWidth: 0 }}>
        <button type="button" className="titlebtn" onClick={(e) => { e.stopPropagation(); onOpen(r); }}>
          {r.title}
        </button>
        {r.summary && <div className="sum">{r.summary}</div>}
        {r.tags.length > 0 && (
          <div className="chips" onClick={(e) => e.stopPropagation()}>
            {r.tags.slice(0, 4).map((t) => (
              <Tag key={t} active={activeTags.includes(t)} onClick={() => onTag(t)}>
                {t}
              </Tag>
            ))}
          </div>
        )}
      </div>
      <div className="right">
        {r.penalty > 0 && <div className="amt">{fmtMoney(r.penalty)}</div>}
        {r.settled != null && <div className="out">{r.settled ? "Settled" : "Not settled"}</div>}
      </div>
    </article>
  );
}
