const SOURCES = [
  ["SEC Litigation Releases", "Official civil lawsuits and enforcement releases", "https://www.sec.gov/enforcement-litigation/litigation-releases"],
  ["SEC Accounting and Auditing Enforcement Releases", "AAERs, 1982 to present", "https://www.sec.gov/enforcement-litigation/accounting-auditing-enforcement-releases"],
  ["SEED Database (NYU / Cornerstone)", "SEC enforcement against public companies and subsidiaries", "https://seed.law.nyu.edu"],
  ["Stanford FCPA Clearinghouse", "FCPA enforcement actions with analytics", "https://fcpa.stanford.edu"],
  ["CourtListener", "Federal court dockets and opinions", "https://www.courtlistener.com"],
  ["Cornerstone Research", "Annual SEC enforcement reports with penalty trends", "https://www.cornerstone.com/publications/?topic=securities-enforcement"],
  ["SEC EDGAR", "Company filings", "https://www.sec.gov/edgar/search/"],
];

export default function Sources() {
  return (
    <>
      <div className="page-head">
        <h1>Sources</h1>
        <p>Where the data comes from, and other places worth checking.</p>
      </div>
      <section className="card" style={{ marginBottom: 16 }}>
        <h2>Data on this site</h2>
        <p className="sub" style={{ maxWidth: "70ch", marginTop: 6 }}>
          Enforcement actions, litigation releases, administrative proceedings, and AAERs come from sec-api.io, which
          structures the SEC's own releases. A scheduled job copies them nightly. Tags are assigned by sec-api.io, not
          by the SEC, so treat them as a navigation aid and read the underlying release before relying on one.
          Company profiles, filings and financials come straight from SEC EDGAR when you open a company.
          Court dockets come from CourtListener.
        </p>
        <h2 style={{ marginTop: 18 }}>What leaves your browser</h2>
        <p className="sub" style={{ maxWidth: "70ch", marginTop: 6 }}>
          Searching SEC cases and company names happens entirely in your browser. Opening a company page sends its CIK
          through this site's server to sec.gov. Searching Courts sends your search text to CourtListener.
          Keep confidential client names out of anything that is sent.
        </p>
      </section>
      <section className="card">
        <h2>Other resources</h2>
        <ul className="plist" style={{ marginTop: 8 }}>
          {SOURCES.map(([name, desc, url]) => (
            <li key={url}>
              <span>
                <a href={url} target="_blank" rel="noreferrer">{name}</a>
                <div className="sub">{desc}</div>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
