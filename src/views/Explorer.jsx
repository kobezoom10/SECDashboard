import { useDeferredValue, useMemo, useState } from "react";
import { FEEDS } from "../../shared/normalize.js";
import CaseRow from "../components/CaseRow.jsx";
import { LoadState, ModeBanner, Tag } from "../components/ui.jsx";
import { useFeeds } from "../lib/data.js";
import { exportRecords } from "../lib/export.js";
import { FEED_ORDER, fmtInt } from "../lib/format.js";
import { DEFAULT_FILTERS, applyFilters, tagCounts } from "../lib/query.js";

const PAGE_SIZE = 25;
const MIN_PENALTY = [
  [0, "Any amount"],
  [1e5, "$100K+"],
  [1e6, "$1M+"],
  [1e7, "$10M+"],
  [1e8, "$100M+"],
  [1e9, "$1B+"],
];

export default function Explorer({ filters, setFilters, onOpen }) {
  const feeds = filters.feed === "all" ? FEED_ORDER : [filters.feed];
  const state = useFeeds(feeds);
  const [showAllTags, setShowAllTags] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  // The page number belongs to one specific set of filters; any filter change starts again at page 1.
  const filterKey = JSON.stringify(filters);
  const [pageState, setPageState] = useState({ key: filterKey, page: 0 });
  const page = pageState.key === filterKey ? pageState.page : 0;
  const setPage = (p) => {
    setPageState({ key: filterKey, page: p });
    document.querySelector(".resultbar")?.scrollIntoView({ block: "start" });
  };

  const update = (patch) => setFilters((f) => ({ ...f, ...patch }));
  const toggleTag = (t) =>
    update({ tags: filters.tags.includes(t) ? filters.tags.filter((x) => x !== t) : [...filters.tags, t] });

  const deferredQ = useDeferredValue(filters.q);
  const ready = state.status === "ready";

  const { base, results } = useMemo(
    () => (ready ? applyFilters(state.records, { ...filters, q: deferredQ }) : { base: [], results: [] }),
    [ready, state.records, filters, deferredQ],
  );

  const facets = useMemo(() => {
    // With "match all", a chip's count should be how many results remain if you add it.
    const source = filters.tags.length && filters.tagMode === "all" ? results : base;
    const counts = tagCounts(source).filter(([t]) => !filters.tags.includes(t));
    return counts.slice(0, showAllTags ? 80 : 24);
  }, [base, results, filters.tags, filters.tagMode, showAllTags]);

  const pages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const pg = Math.min(page, pages - 1);
  const visible = results.slice(pg * PAGE_SIZE, (pg + 1) * PAGE_SIZE);
  const dirty = JSON.stringify({ ...filters, feed: 0, sort: 0 }) !== JSON.stringify({ ...DEFAULT_FILTERS, feed: 0, sort: 0 });

  const doExport = async () => {
    setExporting(true);
    setExportError("");
    try {
      await exportRecords(results, filters.feed);
    } catch {
      setExportError("The Excel export failed to load. Check your connection and try again.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <h1>Search</h1>
        <p>Search every SEC action by keyword, then narrow by tag, date, outcome, and penalty size.</p>
      </div>

      <ModeBanner state={state} />

      <div className="seg" role="group" aria-label="Source" style={{ marginBottom: 14 }}>
        {[["all", "All sources"], ...FEED_ORDER.map((f) => [f, FEEDS[f].short])].map(([id, label]) => (
          <button key={id} aria-pressed={filters.feed === id} onClick={() => update({ feed: id })}>
            {label}
          </button>
        ))}
      </div>

      <div className="searchbar">
        <input
          className="field"
          type="search"
          value={filters.q}
          onChange={(e) => update({ q: e.target.value })}
          placeholder='Try: revenue recognition  ·  "channel stuffing"  ·  FCPA OR bribery  ·  -cybersecurity'
          aria-label="Search"
        />
      </div>
      <div className="hint">
        Words must all appear. Use quotes for a phrase, OR between alternatives, and a minus sign to exclude.
      </div>

      <LoadState state={state}>
        <div className="tagcloud" role="group" aria-label="Filter by tag">
          {filters.tags.map((t) => (
            <Tag key={t} active onClick={() => toggleTag(t)}>{t} ×</Tag>
          ))}
          {filters.tags.length > 1 && (
            <div className="seg" role="group" aria-label="Tag match mode" style={{ padding: 2 }}>
              <button aria-pressed={filters.tagMode === "all"} onClick={() => update({ tagMode: "all" })}>Match all</button>
              <button aria-pressed={filters.tagMode === "any"} onClick={() => update({ tagMode: "any" })}>Match any</button>
            </div>
          )}
          {facets.map(([t, n]) => (
            <Tag key={t} count={fmtInt(n)} onClick={() => toggleTag(t)}>{t}</Tag>
          ))}
          <button className="btn link" onClick={() => setShowAllTags((v) => !v)}>
            {showAllTags ? "Fewer tags" : "More tags"}
          </button>
        </div>

        <div className="controls">
          <label className="lbl">From
            <input className="field" type="date" value={filters.from} onChange={(e) => update({ from: e.target.value })} />
          </label>
          <label className="lbl">To
            <input className="field" type="date" value={filters.to} onChange={(e) => update({ to: e.target.value })} />
          </label>
          <label className="lbl">Outcome
            <select className="field" value={filters.outcome} onChange={(e) => update({ outcome: e.target.value })}>
              <option value="any">Any</option>
              <option value="settled">Settled</option>
              <option value="contested">Not settled</option>
            </select>
          </label>
          <label className="lbl">Amount ordered
            <select className="field" value={filters.minPenalty} onChange={(e) => update({ minPenalty: Number(e.target.value) })}>
              {MIN_PENALTY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="lbl">Sort
            <select className="field" value={filters.sort} onChange={(e) => update({ sort: e.target.value })}>
              <option value="date-desc">Newest first</option>
              <option value="date-asc">Oldest first</option>
              <option value="penalty-desc">Largest amount</option>
            </select>
          </label>
          {dirty && (
            <button className="btn" onClick={() => update({ ...DEFAULT_FILTERS, feed: filters.feed, sort: filters.sort })}>
              Clear filters
            </button>
          )}
        </div>

        <div className="resultbar">
          <div className="count">
            {fmtInt(results.length)} <span>{results.length === 1 ? "result" : "results"}</span>
          </div>
          <button className="btn" onClick={doExport} disabled={!results.length || exporting}>
            {exporting ? "Preparing…" : `Download ${fmtInt(results.length)} as Excel`}
          </button>
        </div>

        {exportError && <div className="banner error" role="alert">{exportError}</div>}

        {results.length === 0 ? (
          <div className="empty">
            <h3>No matches</h3>
            <p>Loosen a filter or remove a tag to see more.</p>
          </div>
        ) : (
          <div>
            {visible.map((r) => (
              <CaseRow key={`${r.feed}:${r.id}`} record={r} onOpen={onOpen} onTag={toggleTag} activeTags={filters.tags} showFeed={filters.feed === "all"} />
            ))}
            {pages > 1 && (
              <div className="pager">
                <button className="btn" disabled={pg === 0} onClick={() => setPage(pg - 1)}>Previous</button>
                <span>Page {pg + 1} of {fmtInt(pages)}</span>
                <button className="btn" disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>Next</button>
              </div>
            )}
          </div>
        )}
      </LoadState>
    </>
  );
}
