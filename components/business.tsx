"use client";

import { useState } from "react";
import type { Metric, Snapshot, WeekPoint } from "@/lib/types";

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });

function format(value: number, unit: Metric["unit"]) {
  if (unit === "rub") return `₽${compact.format(value)}`;
  const n = value < 10_000 ? full.format(value) : compact.format(value);
  return unit === "tons" ? `${n} t` : n;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

function Change({ metric }: { metric: Metric }) {
  const was = format(metric.previous, metric.unit);
  if (metric.delta === null) return <p className="muted">{was} by this date last year</p>;
  const up = metric.delta >= 0;
  return (
    <p className="muted">
      <span className={up ? "delta up" : "delta down"}>{up ? "▲" : "▼"} {Math.abs(metric.delta).toFixed(1)}%</span>{" "}
      from {was} last year
    </p>
  );
}

export function Business({ snapshot }: { snapshot: Snapshot }) {
  const [revenue, ...rest] = snapshot.metrics;
  return (
    <section aria-labelledby="business-title" className="panel business">
      <h2 id="business-title">Sales this year</h2>
      {snapshot.salesNote && <p className="muted empty">{snapshot.salesNote}</p>}
      {revenue && (
        <div className="business-grid">
          <div className="figures">
            <div>
              <p>{revenue.label}</p>
              <p className="hero">{format(revenue.value, revenue.unit)}</p>
              <Change metric={revenue} />
            </div>
            {rest.map((m) => (
              <div key={m.id}>
                <p>{m.label}</p>
                <p className="figure">{format(m.value, m.unit)}</p>
                <Change metric={m} />
              </div>
            ))}
          </div>
          {snapshot.weekly.length > 0 && <Weekly points={snapshot.weekly} />}
        </div>
      )}
    </section>
  );
}

function niceStep(max: number) {
  const raw = max / 3 || 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw)!;
}

function Weekly({ points }: { points: WeekPoint[] }) {
  const [weeks, setWeeks] = useState(26);
  const [active, setActive] = useState<number | null>(null);
  const shown = points.slice(-weeks);
  const step = niceStep(Math.max(...shown.map((p) => p.total)));
  const top = Math.max(step, Math.ceil(Math.max(...shown.map((p) => p.total)) / step) * step);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const labelEvery = Math.ceil(shown.length / 5);
  const point = active === null ? null : shown[active];

  return (
    <div className="weekly">
      <div className="weekly-head">
        <h3>Revenue by week</h3>
        <div className="range" role="group" aria-label="Period">
          {[8, 13, 26].map((n) => (
            <button key={n} aria-pressed={weeks === n} onClick={() => { setWeeks(n); setActive(null); }}>{n} weeks</button>
          ))}
        </div>
      </div>
      <div className="plot" onPointerLeave={() => setActive(null)}>
        {ticks.map((t) => (
          <div key={t} className={t === 0 ? "tick base" : "tick"} style={{ bottom: `${(t / top) * 100}%` }}>
            <span>{t === 0 ? "0" : compact.format(t)}</span>
          </div>
        ))}
        <div className="columns">
          {shown.map((p, i) => (
            <button key={p.weekStart} className="column" onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
              onClick={() => setActive(i)} aria-label={`Week of ${day(p.weekStart)}: ₽${full.format(p.total)}, ${p.documents} documents`}>
              <span className={active === i ? "bar active" : "bar"} style={{ height: `${Math.max(0, p.total / top) * 100}%` }} />
              {(shown.length - 1 - i) % labelEvery === 0 && <span className="week">{day(p.weekStart)}</span>}
            </button>
          ))}
        </div>
        {point && active !== null && (
          <div className="tip" style={{ left: `${Math.min(86, Math.max(14, ((active + 0.5) / shown.length) * 100))}%` }}>
            <strong>₽{full.format(point.total)}</strong>
            <span>Week of {day(point.weekStart)}</span>
            <span>{full.format(point.documents)} documents</span>
          </div>
        )}
      </div>
      <p className="muted note">The last column is the current week, still in progress.</p>
      <details>
        <summary>Show as a table</summary>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Week of</th><th>Revenue, ₽</th><th>Documents</th></tr></thead>
            <tbody>
              {[...shown].reverse().map((p) => (
                <tr key={p.weekStart}><td>{day(p.weekStart)}</td><td>{full.format(p.total)}</td><td>{full.format(p.documents)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
