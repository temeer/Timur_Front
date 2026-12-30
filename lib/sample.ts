import type { Snapshot } from "./types";

const TOTALS = [3.1, 3.4, 2.9, 3.6, 3.8, 3.5, 4.1, 3.9, 4.4, 4.2, 3.7, 4.6, 4.8, 4.5, 4.9, 5.2, 4.7, 5.0, 5.4, 5.1, 5.6, 5.3, 5.9, 6.2, 6.0, 2.8];

/** Invented figures, only ever shown under a "Sample data" banner. */
export function sampleSnapshot(): Snapshot {
  const monday = new Date();
  monday.setHours(12, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const weekly = TOTALS.map((t, i) => {
    const d = new Date(monday);
    d.setDate(d.getDate() - (TOTALS.length - 1 - i) * 7);
    return { weekStart: d.toISOString(), total: t * 1e6, documents: Math.round(t * 41) };
  });
  return {
    takenAt: new Date().toISOString(), sample: true, salesNote: null, weekly,
    metrics: [
      { id: "revenue", label: "Revenue", unit: "rub", value: 218_400_000, previous: 187_100_000, delta: 16.7 },
      { id: "documents", label: "Sale documents", unit: "count", value: 9214, previous: 8630, delta: 6.8 },
      { id: "customers", label: "Active customers", unit: "count", value: 412, previous: 431, delta: -4.4 },
      { id: "shipped", label: "Shipped", unit: "tons", value: 1284, previous: 1190, delta: 7.9 },
    ],
    systems: [
      { id: "sales", name: "SalesAnalytics", role: "Sales data and reports", state: "ok", detail: "API is answering", missing: [],
        facts: [{ label: "Response", value: "182 ms" }, { label: "Last sync", value: "3 h ago" }],
        actions: [{ id: "sales.sync", label: "Sync now", confirm: "Pull sales from 1C again, starting from yesterday?" }] },
      { id: "deploy", name: "Deploy service", role: "Ships SalesAnalytics on a new tag", state: "ok", detail: "Listening for new tags", missing: [],
        facts: [{ label: "Response", value: "96 ms" }], actions: [] },
      { id: "bot", name: "Nastigatel", role: "Chases overdue Asana tasks in Telegram", state: "down", detail: "No answer", missing: [], facts: [],
        actions: [{ id: "bot.restart", label: "Restart", confirm: "Restart the bot? It will be offline for a few seconds." }] },
      { id: "vercel", name: "Vercel", role: "Hosts this dashboard", state: "warn", detail: "The latest deployment was canceled", missing: [],
        facts: [{ label: "Last deploy", value: "2 days ago" }],
        actions: [{ id: "vercel.deploy", label: "Redeploy", confirm: "Build and publish the main branch again?" }] },
    ],
  };
}
