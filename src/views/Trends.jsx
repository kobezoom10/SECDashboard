import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { FEEDS } from "../../shared/normalize.js";
import YearChart from "../components/YearChart.jsx";
import { ChartTip, LoadState, ModeBanner, Tag } from "../components/ui.jsx";
import { useFeeds } from "../lib/data.js";
import { FEED_ORDER, SLOTS, fmtInt, fmtMoney } from "../lib/format.js";
import { tagCounts } from "../lib/query.js";

const axis = { fill: "#9aa5b5", fontSize: 12 };
const MAX_TAGS = SLOTS.length;
const FIRST_YEAR = "2000";

function yearsBetween(first, last) {
  const out = [];
  for (let y = Number(first); y <= Number(last); y++) out.push(String(y));
  return out;
}

// Table twin of a bar chart: readable by screen readers, and each year opens the matching cases by keyboard.
function YearTable({ rows, cols, onYear }) {
  return (
    <details className="tableview">
      <summary>View as table</summary>
      <div className="scroll">
        <table className="table">
          <thead>
            <tr><th>Year</th>{cols.map(([k, label]) => <th key={k}>{label}</th>)}<th /></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.year}>
                <td>{r.year}</td>
                {cols.map(([k, , f]) => <td key={k}>{f(r[k])}</td>)}
                <td><button className="btn link" onClick={() => onYear(r.year)}>Show cases</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export default function Trends({ onExplore }) {
  const state = useFeeds(FEED_ORDER);
  const [feed, setFeed] = useState("enforcement");
  const [picked, setPicked] = useState({}); // feed -> { tag: slot }
  const [notice, setNotice] = useState("");

  const m = useMemo(() => {
    if (state.status !== "ready") return null;
    const latest = state.records.reduce((mx, r) => (r.date > mx ? r.date : mx), "").slice(0, 4);
    const years = yearsBetween(FIRST_YEAR, latest);
    const enf = (state.byFeed.enforcement || []).filter((r) => r.date >= `${FIRST_YEAR}-01-01`);

    const pen = years.map((y) => ({ year: y, penalties: 0 }));
    const out = years.map((y) => ({ year: y, settled: 0, contested: 0 }));
    for (const r of enf) {
      const i = Number(r.date.slice(0, 4)) - Number(FIRST_YEAR);
      if (i < 0 || i >= years.length) continue;
      pen[i].penalties += r.penalty;
      if (r.settled === true) out[i].settled += 1;
      else if (r.settled === false) out[i].contested += 1;
    }
    return { latest, years, pen, out };
  }, [state]);

  const tagInfo = useMemo(() => {
    if (!m) return null;
    const rows = (state.byFeed[feed] || []).filter((r) => r.date >= `${FIRST_YEAR}-01-01`);
    const candidates = tagCounts(rows).slice(0, 16).map(([t]) => t);
    const sel = picked[feed] || Object.fromEntries(candidates.slice(0, 4).map((t, i) => [t, i]));
    const counts = new Map(m.years.map((y) => [y, Object.fromEntries(Object.keys(sel).map((t) => [t, 0]))]));
    for (const r of rows) {
      const bucket = counts.get(r.date.slice(0, 4));
      if (!bucket) continue;
      for (const t of r.tags) if (Object.hasOwn(bucket, t)) bucket[t] += 1;
    }
    const data = m.years.map((y) => ({ year: y, ...counts.get(y) }));
    return { candidates, sel, data };
  }, [m, state, feed, picked]);

  const toggle = (tag) => {
    const sel = { ...tagInfo.sel };
    setNotice("");
    if (Object.hasOwn(sel, tag)) delete sel[tag];
    else {
      const used = new Set(Object.values(sel));
      const slot = SLOTS.findIndex((_, i) => !used.has(i));
      if (slot === -1) return setNotice(`That's the maximum of ${MAX_TAGS}. Remove a tag to add another.`);
      sel[tag] = slot; // color follows the tag, not its position
    }
    setPicked((p) => ({ ...p, [feed]: sel }));
  };

  const drill = (year) => onExplore({ feed: "enforcement", from: `${year}-01-01`, to: `${year}-12-31`, sort: "penalty-desc" });

  return (
    <>
      <div className="page-head">
        <h1>Trends</h1>
        <p>How enforcement has shifted since {FIRST_YEAR}. {m ? `${m.latest} is a partial year. ` : ""}Click a bar to see the cases behind it.</p>
      </div>
      <ModeBanner state={state} />
      <LoadState state={state}>
        {m && tagInfo && (
          <div className="grid" style={{ gap: 16 }}>
            <section className="card">
              <h2>Tags over time</h2>
              <div className="sub">Number of actions per year carrying each tag. Pick up to {MAX_TAGS}.</div>
              <div className="seg" role="group" aria-label="Source" style={{ marginTop: 12 }}>
                {FEED_ORDER.map((f) => (
                  <button key={f} aria-pressed={feed === f} onClick={() => setFeed(f)}>{FEEDS[f].short}</button>
                ))}
              </div>
              <div className="tagcloud">
                {tagInfo.candidates.map((t) => (
                  <Tag key={t} active={Object.hasOwn(tagInfo.sel, t)} onClick={() => toggle(t)}>{t}</Tag>
                ))}
              </div>
              {notice && <div className="hint" role="status">{notice}</div>}
              <YearChart
                data={tagInfo.data}
                series={Object.entries(tagInfo.sel).map(([t, slot]) => ({ key: t, name: t, color: SLOTS[slot] }))}
                fmt={fmtInt}
              />
            </section>

            <div className="grid cols-2">
              <section className="card">
                <h2>Amounts ordered per year</h2>
                <div className="sub">Dollar amounts listed in enforcement actions: penalties, disgorgement and interest combined</div>
                <div className="chartbox" role="img" aria-label="Bar chart of amounts ordered per year. A table follows.">
                  <ResponsiveContainer width="100%" height={260}>
                    <BarChart data={m.pen} margin={{ top: 8, right: 8, bottom: 0, left: -4 }}>
                      <CartesianGrid stroke="#202833" vertical={false} />
                      <XAxis dataKey="year" tick={axis} axisLine={{ stroke: "#2a3340" }} tickLine={false} minTickGap={16} />
                      <YAxis tick={axis} axisLine={false} tickLine={false} tickFormatter={fmtMoney} width={56} />
                      <Tooltip content={<ChartTip fmt={fmtMoney} />} cursor={{ fill: "#202833" }} />
                      <Bar dataKey="penalties" name="Amounts ordered" fill={SLOTS[0]} radius={[4, 4, 0, 0]} cursor="pointer" isAnimationActive={false} onClick={(d) => d?.year && drill(d.year)} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <YearTable rows={m.pen} cols={[["penalties", "Amounts", fmtMoney]]} onYear={drill} />
              </section>

              <section className="card">
                <h2>Settled vs. not settled</h2>
                <div className="sub">Enforcement actions that state an outcome</div>
                <div className="chartbox" role="img" aria-label="Stacked bar chart of settled and not settled actions per year. A table follows.">
                  <ResponsiveContainer width="100%" height={260}>
                    <BarChart data={m.out} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
                      <CartesianGrid stroke="#202833" vertical={false} />
                      <XAxis dataKey="year" tick={axis} axisLine={{ stroke: "#2a3340" }} tickLine={false} minTickGap={16} />
                      <YAxis tick={axis} axisLine={false} tickLine={false} width={44} />
                      <Tooltip content={<ChartTip fmt={fmtInt} />} cursor={{ fill: "#202833" }} />
                      <Legend iconType="square" wrapperStyle={{ fontSize: 13, color: "#9aa5b5", paddingTop: 8 }} />
                      <Bar dataKey="settled" name="Settled" stackId="o" fill={SLOTS[0]} stroke="#171c24" strokeWidth={2} cursor="pointer" isAnimationActive={false} onClick={(d) => d?.year && drill(d.year)} />
                      <Bar dataKey="contested" name="Not settled" stackId="o" fill={SLOTS[1]} stroke="#171c24" strokeWidth={2} radius={[4, 4, 0, 0]} cursor="pointer" isAnimationActive={false} onClick={(d) => d?.year && drill(d.year)} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <YearTable rows={m.out} cols={[["settled", "Settled", fmtInt], ["contested", "Not settled", fmtInt]]} onYear={drill} />
              </section>
            </div>
          </div>
        )}
      </LoadState>
    </>
  );
}
