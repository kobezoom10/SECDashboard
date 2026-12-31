import { useCallback, useState } from "react";
import DetailDrawer from "./components/DetailDrawer.jsx";
import Sidebar from "./components/Sidebar.jsx";
import { useFeeds } from "./lib/data.js";
import { DEFAULT_FILTERS } from "./lib/query.js";
import Courts from "./views/Courts.jsx";
import Explorer from "./views/Explorer.jsx";
import Overview from "./views/Overview.jsx";
import Sources from "./views/Sources.jsx";
import Trends from "./views/Trends.jsx";

export default function App() {
  const [view, setView] = useState("overview");
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [open, setOpen] = useState(null);

  // Sidebar footer shows data freshness; this shares the cached enforcement load.
  const sync = useFeeds(["enforcement"]);

  const explore = useCallback((patch) => {
    setFilters({ ...DEFAULT_FILTERS, ...patch });
    setOpen(null);
    setView("search");
    window.scrollTo(0, 0);
  }, []);

  const addTagFromDrawer = (tag) => explore({ feed: "all", tags: [tag] });
  const closeDrawer = useCallback(() => setOpen(null), []);

  return (
    <div className="app">
      <Sidebar inert={open ? true : undefined} view={view} onView={(v) => { setView(v); setOpen(null); window.scrollTo(0, 0); }} sync={sync.status === "ready" ? sync : null} />
      <main className="main" inert={open ? true : undefined}>
        {view === "overview" && <Overview onOpen={setOpen} onExplore={explore} />}
        {view === "search" && <Explorer filters={filters} setFilters={setFilters} onOpen={setOpen} />}
        {view === "trends" && <Trends onExplore={explore} />}
        {view === "courts" && <Courts />}
        {view === "sources" && <Sources />}
      </main>
      {open && <DetailDrawer record={open} onClose={closeDrawer} onTag={addTagFromDrawer} />}
    </div>
  );
}
