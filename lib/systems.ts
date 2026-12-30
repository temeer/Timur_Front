import "server-only";
import type { Metric, Snapshot, SystemStatus, WeekPoint } from "./types";

const env = (name: string) => process.env[name]?.trim() || undefined;
const missing = (...names: string[]) => names.filter((n) => !env(n));

async function request(url: string, init: RequestInit = {}, timeoutMs = 12_000) {
  return fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
}

async function ping(url: string, headers?: HeadersInit) {
  const started = performance.now();
  try {
    const res = await request(url, { headers });
    return { ok: res.ok, status: res.status, ms: Math.round(performance.now() - started) };
  } catch {
    return { ok: false, status: 0, ms: Math.round(performance.now() - started) };
  }
}

const failure = (status: number) => (status ? `Answered with HTTP ${status}` : "No answer");

function ago(iso: string) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} h ago`;
  return `${Math.round(minutes / 1440)} days ago`;
}

/* ---------- SalesAnalytics ---------- */

const salesBase = () => env("SALES_API_URL")?.replace(/\/+$/, "");
const salesReady = () => !missing("SALES_API_URL", "SALES_API_USER", "SALES_API_PASSWORD").length;

// Reused between requests so that each refresh does not add a login to the audit log.
let salesCookie: string | null = null;
let salesLoginInFlight: Promise<void> | null = null;

/** Parallel reads share one login instead of each starting their own. */
function salesLogin() {
  salesLoginInFlight ??= requestSalesLogin().finally(() => { salesLoginInFlight = null; });
  return salesLoginInFlight;
}

async function requestSalesLogin() {
  const res = await request(`${salesBase()}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: env("SALES_API_USER"), password: env("SALES_API_PASSWORD") }),
  });
  if (!res.ok) throw new Error(res.status === 401 ? "SalesAnalytics rejected the login" : failure(res.status));
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith("auth_token="));
  if (!cookie) throw new Error("SalesAnalytics did not return a session");
  salesCookie = cookie.split(";")[0];
}

async function sales(path: string, init: RequestInit = {}, timeoutMs?: number): Promise<Response> {
  if (!salesCookie) await salesLogin();
  const used = salesCookie!;
  const send = (cookie: string) =>
    request(`${salesBase()}/api${path}`, { ...init, headers: { Cookie: cookie } }, timeoutMs);
  let res = await send(used);
  if (res.status === 401) {
    if (salesCookie === used) await salesLogin();
    res = await send(salesCookie!);
  }
  return res;
}

async function salesJson<T>(path: string): Promise<T> {
  const res = await sales(path);
  if (!res.ok) throw new Error(failure(res.status));
  return res.json() as Promise<T>;
}

interface Ytd { current: number; previous: number; deltaPercent: number | null }
interface SyncRun { startedAt?: string; completedAt?: string | null; status?: string }
interface Week { weekStart: string; total: number; documentCount: number }

const YTD: { id: string; label: string; path: string; unit: Metric["unit"] }[] = [
  { id: "revenue", label: "Revenue", path: "ytd-revenue", unit: "rub" },
  { id: "documents", label: "Sale documents", path: "ytd-document-count", unit: "count" },
  { id: "customers", label: "Active customers", path: "ytd-counterparty-count", unit: "count" },
  { id: "shipped", label: "Shipped", path: "ytd-weight-tons", unit: "tons" },
];

async function readSales() {
  const system: SystemStatus = {
    id: "sales", name: "SalesAnalytics", role: "Sales data and reports", state: "off",
    detail: "Not connected", facts: [], actions: [],
    missing: missing("SALES_API_URL", "SALES_API_USER", "SALES_API_PASSWORD"),
  };
  const result = { system, metrics: [] as Metric[], weekly: [] as WeekPoint[], note: null as string | null };
  if (!salesBase()) {
    result.note = "Connect SalesAnalytics to see revenue here.";
    return result;
  }

  const health = await ping(`${salesBase()}/api/analytics/status`);
  system.state = health.ok ? "ok" : "down";
  system.detail = health.ok ? "API is answering" : failure(health.status);
  if (health.ok) system.facts.push({ label: "Response", value: `${health.ms} ms` });

  if (!salesReady()) {
    result.note = "The API is reachable. Add a SalesAnalytics login to see revenue here.";
    return result;
  }
  if (!health.ok) {
    result.note = "SalesAnalytics is not answering, so there are no figures to show.";
    return result;
  }

  try {
    const [weekly, sync, ...ytd] = await Promise.all([
      salesJson<Week[]>("/analytics/sales/weekly?weeks=26"),
      salesJson<SyncRun>("/fetch/sales/last-sync"),
      ...YTD.map((m) => salesJson<Ytd>(`/analytics/sales/${m.path}`)),
    ]);
    result.weekly = weekly
      .map((w) => ({ weekStart: w.weekStart, total: w.total, documents: w.documentCount }))
      .sort((a, b) => a.weekStart.localeCompare(b.weekStart));
    result.metrics = YTD.map((m, i) => ({
      id: m.id, label: m.label, unit: m.unit,
      value: ytd[i].current, previous: ytd[i].previous, delta: ytd[i].deltaPercent,
    }));
    system.actions.push({
      id: "sales.sync", label: "Sync now",
      confirm: "Pull sales from 1C again, starting from yesterday?",
    });
    const when = sync.completedAt ?? sync.startedAt;
    if (when) {
      system.facts.push({ label: "Last sync", value: ago(when) });
      if (/fail|error/i.test(sync.status ?? "")) {
        system.state = "warn";
        system.detail = "The last sync failed";
      } else if (Date.now() - new Date(when).getTime() > 36 * 3_600_000) {
        system.state = "warn";
        system.detail = "Data has not synced for over a day";
      }
    }
  } catch (error) {
    system.state = "warn";
    system.detail = error instanceof Error ? error.message : "Could not read the data";
    result.note = "SalesAnalytics is up, but its figures could not be read.";
  }
  return result;
}

/* ---------- Deploy service ---------- */

async function readDeploy(): Promise<SystemStatus> {
  const url = env("DEPLOY_STATUS_URL");
  const base = { id: "deploy", name: "Deploy service", role: "Ships SalesAnalytics on a new tag", actions: [] };
  if (!url) return { ...base, state: "off", detail: "Not connected", facts: [], missing: ["DEPLOY_STATUS_URL"] };
  const p = await ping(url);
  return {
    ...base, missing: [], state: p.ok ? "ok" : "down",
    detail: p.ok ? "Listening for new tags" : failure(p.status),
    facts: p.ok ? [{ label: "Response", value: `${p.ms} ms` }] : [],
  };
}

/* ---------- Nastigatel ---------- */

const botHeaders = (): HeadersInit => {
  const token = env("NASTIGATEL_TOKEN");
  return token ? { Authorization: `Bearer ${token}` } : {};
};

async function readBot(): Promise<SystemStatus> {
  const url = env("NASTIGATEL_STATUS_URL");
  const base = { id: "bot", name: "Nastigatel", role: "Chases overdue Asana tasks in Telegram" };
  if (!url) {
    return {
      ...base, state: "off", detail: "The bot has no status endpoint yet", facts: [], actions: [],
      missing: missing("NASTIGATEL_STATUS_URL", "NASTIGATEL_RESTART_URL", "NASTIGATEL_TOKEN"),
    };
  }
  const p = await ping(url, botHeaders());
  return {
    ...base, missing: missing("NASTIGATEL_RESTART_URL", "NASTIGATEL_TOKEN"),
    state: p.ok ? "ok" : "down", detail: p.ok ? "Running" : failure(p.status),
    facts: p.ok ? [{ label: "Response", value: `${p.ms} ms` }] : [],
    actions: env("NASTIGATEL_RESTART_URL")
      ? [{ id: "bot.restart", label: "Restart", confirm: "Restart the bot? It will be offline for a few seconds." }]
      : [],
  };
}

/* ---------- Vercel ---------- */

interface Deployment { state?: string; readyState?: string; created: number }

async function readVercel(): Promise<SystemStatus> {
  const system: SystemStatus = {
    id: "vercel", name: "Vercel", role: "Hosts this dashboard", state: "off", detail: "Not connected",
    facts: [], missing: missing("VERCEL_TOKEN", "VERCEL_PROJECT"),
    actions: env("VERCEL_DEPLOY_HOOK_URL")
      ? [{ id: "vercel.deploy", label: "Redeploy", confirm: "Build and publish the main branch again?" }]
      : [],
  };
  if (system.missing.length) return system;
  try {
    const query = new URLSearchParams({ app: env("VERCEL_PROJECT")!, limit: "1" });
    const res = await request(`https://api.vercel.com/v6/deployments?${query}`, {
      headers: { Authorization: `Bearer ${env("VERCEL_TOKEN")}` },
    });
    if (!res.ok) throw new Error(failure(res.status));
    const last = ((await res.json()) as { deployments: Deployment[] }).deployments[0];
    if (!last) return { ...system, state: "warn", detail: "Nothing deployed yet" };
    const state = last.state ?? last.readyState ?? "UNKNOWN";
    return {
      ...system,
      state: state === "ERROR" ? "down" : state === "CANCELED" ? "warn" : "ok",
      detail: state === "READY" ? "Latest deployment is live"
        : state === "ERROR" ? "The latest deployment failed"
        : state === "CANCELED" ? "The latest deployment was canceled" : "Deploying now",
      facts: [{ label: "Last deploy", value: ago(new Date(last.created).toISOString()) }],
    };
  } catch (error) {
    return { ...system, state: "down", detail: error instanceof Error ? error.message : "No answer" };
  }
}

/* ---------- Public API of this module ---------- */

export async function readSnapshot(): Promise<Snapshot> {
  const [salesData, deploy, bot, vercel] = await Promise.all([readSales(), readDeploy(), readBot(), readVercel()]);
  return {
    takenAt: new Date().toISOString(), sample: false,
    systems: [salesData.system, deploy, bot, vercel],
    metrics: salesData.metrics, weekly: salesData.weekly, salesNote: salesData.note,
  };
}

export async function runAction(id: string): Promise<{ ok: boolean; message: string }> {
  switch (id) {
    case "sales.sync": {
      if (!salesReady()) return { ok: false, message: "SalesAnalytics is not connected" };
      // The API cancels a sync when the caller disconnects, so wait it out.
      const res = await sales("/fetch/sales/refresh", { method: "POST" }, 280_000);
      if (res.status === 409) return { ok: false, message: "A sync is already running" };
      if (res.status === 403) return { ok: false, message: "This SalesAnalytics account may not run a sync" };
      return res.ok ? { ok: true, message: "Sync finished" } : { ok: false, message: failure(res.status) };
    }
    case "bot.restart":
      return hook(env("NASTIGATEL_RESTART_URL"), "Restart requested", botHeaders());
    case "vercel.deploy":
      return hook(env("VERCEL_DEPLOY_HOOK_URL"), "Deployment started");
    default:
      return { ok: false, message: "Unknown action" };
  }
}

async function hook(url: string | undefined, done: string, headers?: HeadersInit) {
  if (!url) return { ok: false, message: "Not connected" };
  const res = await request(url, { method: "POST", headers });
  return res.ok ? { ok: true, message: done } : { ok: false, message: failure(res.status) };
}
