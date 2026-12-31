import { useCallback, useEffect, useState } from "react";
import DetailDrawer from "./components/DetailDrawer.jsx";
import Sidebar from "./components/Sidebar.jsx";
import { useFeeds } from "./lib/data.js";
import { companyHash, readCompanyHash } from "./lib/company.js";
import { DEFAULT_FILTERS } from "./lib/query.js";
import Companies from "./views/Companies.jsx";
import Courts from "./views/Courts.jsx";
import Explorer from "./views/Explorer.jsx";
import Overview from "./views/Overview.jsx";
import Sources from "./views/Sources.jsx";
import Trends from "./views/Trends.jsx";

export default function App() {
  const [view, setView] = useState(() => (readCompanyHash() ? "companies" : "overview"));
  const [company, setCompany] = useState(readCompanyHash);
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [open, setOpen] = useState(null);

  // Sidebar footer shows data freshness; this shares the cached enforcement load.
  const sync = useFeeds(["enforcement"]);

  // Company pages live in the URL (#company?...), so they can be bookmarked and the Back button works.
  useEffect(() => {
    const onHash = () => {
      const c = readCompanyHash();
      setCompany(c);
      setOpen(null);
      setView(c ? "companies" : window.history.state?.view || "companies"); // Back returns to where you came from
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const openCompany = useCallback((c) => {
    window.history.replaceState({ view }, "");
    window.location.hash = companyHash(c);
    setCompany(c);
    setOpen(null);
    setView("companies");
    window.scrollTo(0, 0);
  }, [view]);

  const leaveCompany = useCallback((to = "companies") => {
    if (window.location.hash) window.history.pushState({ view: to }, "", window.location.pathname + window.location.search);
    setCompany(null);
  }, []);

  const go = (v) => {
    leaveCompany(v);
    setView(v);
    setOpen(null);
    window.scrollTo(0, 0);
  };

  const explore = useCallback((patch) => {
    leaveCompany("search");
    setFilters({ ...DEFAULT_FILTERS, ...patch });
    setOpen(null);
    setView("search");
    window.scrollTo(0, 0);
  }, [leaveCompany]);

  const addTagFromDrawer = (tag) => explore({ feed: "all", tags: [tag] });
  const closeDrawer = useCallback(() => setOpen(null), []);

  return (
    <div className="app">
      <Sidebar inert={open ? true : undefined} view={view} onView={go} sync={sync.status === "ready" ? sync : null} />
      <main className="main" inert={open ? true : undefined}>
        {view === "overview" && <Overview onOpen={setOpen} onExplore={explore} />}
        {view === "search" && <Explorer filters={filters} setFilters={setFilters} onOpen={setOpen} />}
        {view === "companies" && (
          <Companies company={company} onCompany={openCompany} onLeave={() => leaveCompany()} onOpen={setOpen} onExplore={explore} />
        )}
        {view === "trends" && <Trends onExplore={explore} />}
        {view === "courts" && <Courts />}
        {view === "sources" && <Sources />}
      </main>
      {open && <DetailDrawer record={open} onClose={closeDrawer} onTag={addTagFromDrawer} onCompany={openCompany} />}
    </div>
  );
}
