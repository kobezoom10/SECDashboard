import { useEffect, useMemo, useState } from "react";
import { buildCompanyIndex } from "../../shared/companies.js";

export function companyHash({ cik, name }) {
  return `company?${new URLSearchParams({ ...(cik ? { cik } : {}), name: name || "" })}`;
}

export function readCompanyHash() {
  const m = window.location.hash.match(/^#company\?(.*)$/);
  if (!m) return null;
  const p = new URLSearchParams(m[1]);
  const cik = /^\d{1,10}$/.test(p.get("cik") || "") ? p.get("cik").replace(/^0+/, "") : "";
  const name = (p.get("name") || "").slice(0, 200);
  return cik || name ? { cik, name } : null;
}

async function getJson(url) {
  const res = await fetch(url);
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw new Error(body?.error || `Request failed (HTTP ${res.status})`);
  return body;
}

const cache = new Map();
function cached(url) {
  if (!cache.has(url)) {
    const p = getJson(url);
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return cache.get(url);
}

// url may be null -> idle
export function useJson(url) {
  const [state, setState] = useState({ url: null });
  useEffect(() => {
    if (!url) return undefined;
    let alive = true;
    cached(url)
      .then((data) => alive && setState({ url, status: "ready", data }))
      .catch((e) => alive && setState({ url, status: "error", error: e.message }));
    return () => {
      alive = false;
    };
  }, [url]);
  if (!url) return { status: "idle" };
  return state.url === url ? state : { status: "loading" };
}

const NONE = [];
export function useCompanyIndex(records) {
  const list = useJson("/api/companies");
  const rows = list.data?.companies || NONE;
  const index = useMemo(() => (records ? buildCompanyIndex(rows, records) : NONE), [rows, records]);
  return { index, listStatus: list.status, listError: list.error };
}
