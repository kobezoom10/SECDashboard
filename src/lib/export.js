import { FEEDS } from "../../shared/normalize.js";
import { fmtDate } from "./format.js";

// Excel export of exactly what is on screen (all matches, not just the visible page).
export async function exportRecords(records, label) {
  const XLSX = await import("xlsx"); // loaded on demand to keep the first page light
  const rows = records.map((r) => ({
    Date: r.date,
    Feed: FEEDS[r.feed]?.label || r.feed,
    Title: r.title,
    "Release No.": r.releaseNo,
    Tags: r.tags.join(", "),
    Outcome: r.settled === true ? "Settled" : r.settled === false ? "Not settled" : "",
    "Total amounts stated (USD)": r.penalty || "",
    Entities: r.entities.map((e) => (e.ticker ? `${e.name} (${e.ticker})` : e.name)).join("; "),
    "Violated sections": r.sections.join("; "),
    Summary: r.summary,
    URL: r.url,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws["!cols"] = [10, 22, 60, 16, 36, 10, 16, 40, 40, 80, 50].map((wch) => ({ wch }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "SEC actions");
  const stamp = fmtDate(new Date().toISOString().slice(0, 10)).replace(/[ ,]+/g, "-");
  XLSX.writeFile(wb, `SECintel-${label}-${stamp}.xlsx`);
}
