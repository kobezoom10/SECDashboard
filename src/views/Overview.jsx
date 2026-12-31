import { useMemo } from "react";
import { FEEDS } from "../../shared/normalize.js";
import CaseRow from "../components/CaseRow.jsx";
import YearChart from "../components/YearChart.jsx";
import { LoadState, ModeBanner, Stat } from "../components/ui.jsx";
import { useFeeds } from "../lib/data.js";
import { FEED_COLOR, FEED_ORDER, fmtInt, fmtMoney } from "../lib/format.js";
import { tagCounts } from "../lib/query.js";

function shiftDays(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function Overview({ onOpen, onExplore }) {
  const state = useFeeds(FEED_ORDER);

  const m = useMemo(() => {
    if (state.status !== "ready") return null;
    const all = state.records;
    const enf = state.byFeed.enforcement || [];
    const latest = enf.reduce((mx, r) => (r.date > mx ? r.date : mx), "");
    if (!latest) return null;
    const year = latest.slice(0, 4);
    const enfYear = enf.filter((r) => r.date.startsWith(year));
    const known = enfYear.filter((r) => r.settled != null);
    const settledShare = known.length ? Math.round((100 * known.filter((r) => r.settled).length) / known.length) : null;
    const topTag = tagCounts(enfYear)[0];

    const byYear = new Map();
    for (const r of all) {
      const y = r.date.slice(0, 4);
      if (!byYear.has(y)) byYear.set(y, { year: y, enforcement: 0, litigation: 0, admin: 0, aaer: 0 });
      byYear.get(y)[r.feed] += 1;
    }
    const years = [...byYear.values()].filter((d) => d.year >= "1997").sort((a, b) => a.year.localeCompare(b.year));

    const cut1 = shiftDays(latest, -365);
    const cut2 = shiftDays(latest, -730);
    // Tags are counted within enforcement actions only: the same action often appears in several
    // feeds, and each feed uses its own tags, so mixing them would double count.
    const recent = tagCounts(enf.filter((r) => r.date > cut1));
    const prior = new Map(tagCounts(enf.filter((r) => r.date > cut2 && r.date <= cut1)));
    const rising = recent.slice(0, 8).map(([tag, n]) => ({ tag, n, prev: prior.get(tag) || 0 }));

    const newest = [...all].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
    return { latest, year, enfYear, knownOutcomes: known.length, settledShare, topTag, years, rising, newest, penalties: enfYear.reduce((s, r) => s + r.penalty, 0) };
  }, [state]);

  return (
    <>
      <div className="page-head">
        <h1>Overview</h1>
        <p>What the SEC has been doing lately, across enforcement actions, litigation releases, administrative proceedings, and AAERs.</p>
      </div>
      <ModeBanner state={state} />
      <LoadState state={state}>
        {state.status === "ready" && !m && (
          <div className="empty"><h3>No data yet</h3><p>Run the "Sync SEC data" workflow, then reload.</p></div>
        )}
        {m && (
          <>
            <div className="grid cols-4">
              <Stat label={`Enforcement actions, ${m.year}`} value={fmtInt(m.enfYear.length)} note={`through ${m.latest}`} />
              <Stat label={`Amounts ordered, ${m.year}`} value={fmtMoney(m.penalties)} note="penalties, disgorgement, interest as listed" />
              <Stat label="Settled share" value={m.settledShare == null ? "—" : `${m.settledShare}%`} note={`${m.year}, of ${fmtInt(m.knownOutcomes)} with a stated outcome`} />
              <Stat text label="Most common tag" value={m.topTag ? m.topTag[0] : "—"} note={m.topTag ? `${m.topTag[1]} actions in ${m.year}` : ""} />
            </div>

            <div className="grid cols-main" style={{ marginTop: 16 }}>
              <section className="card">
                <h2>Actions per year</h2>
                <div className="sub">Records by source. The same action can appear in more than one source. {m.year} is a partial year.</div>
                <YearChart
                  data={m.years}
                  series={FEED_ORDER.map((f) => ({ key: f, name: FEEDS[f].short, color: FEED_COLOR[f] }))}
                  fmt={fmtInt}
                />
              </section>

              <section className="card">
                <h2>Most active tags</h2>
                <div className="sub">Enforcement actions, last 12 months vs. the 12 before</div>
                <ul className="bars">
                  {m.rising.map(({ tag, n, prev }) => {
                    const max = m.rising[0].n;
                    const change = prev ? Math.round((100 * (n - prev)) / prev) : null;
                    return (
                      <li key={tag}>
                        <button onClick={() => onExplore({ feed: "all", tags: [tag] })}>
                          <span className="name">{tag}</span>
                          <div className="track"><div className="fill" style={{ width: `${(100 * n) / max}%` }} /></div>
                        </button>
                        <span className="n">{fmtInt(n)}</span>
                        <span className={`n delta ${change != null && change > 0 ? "up" : "down"}`}>
                          {change == null ? "new" : `${change > 0 ? "+" : ""}${change}%`}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>

            <section style={{ marginTop: 24 }}>
              <h2 style={{ font: "600 16px var(--sans)", marginBottom: 4 }}>Latest actions</h2>
              {m.newest.map((r) => (
                <CaseRow key={`${r.feed}:${r.id}`} record={r} onOpen={onOpen} onTag={(t) => onExplore({ feed: "all", tags: [t] })} showFeed />
              ))}
              <div style={{ marginTop: 12 }}>
                <button className="btn" onClick={() => onExplore({ feed: "all" })}>Search everything</button>
              </div>
            </section>
          </>
        )}
      </LoadState>
    </>
  );
}
