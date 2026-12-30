"use client";

import { useState } from "react";
import type { SystemAction, SystemState, SystemStatus } from "@/lib/types";

const LABEL: Record<SystemState, string> = { ok: "Running", warn: "Needs a look", down: "Down", off: "Not connected" };

function StateIcon({ state }: { state: SystemState }) {
  return (
    <svg className={`state-icon ${state}`} viewBox="0 0 20 20" width="20" height="20" aria-hidden>
      {state === "warn" ? <path className="shape" d="M10 1.8 19 17.6H1Z" /> : <circle className="shape" cx="10" cy="10" r="8.5" />}
      {state === "ok" && <path className="glyph" d="m6.2 10.3 2.6 2.6 5-5.4" />}
      {state === "warn" && <path className="glyph" d="M10 7.6v4M10 14.4v.1" />}
      {state === "down" && <path className="glyph" d="m7 7 6 6m0-6-6 6" />}
      {state === "off" && <path className="glyph" d="M6.5 10h7" />}
    </svg>
  );
}

export function Systems({ systems, sample, onDone }: { systems: SystemStatus[]; sample: boolean; onDone: () => Promise<void> }) {
  return (
    <section aria-labelledby="systems-title" className="panel">
      <h2 id="systems-title">Systems</h2>
      <ul className="systems">
        {systems.map((s) => <Row key={s.id} system={s} sample={sample} onDone={onDone} />)}
      </ul>
    </section>
  );
}

function Row({ system, sample, onDone }: { system: SystemStatus; sample: boolean; onDone: () => Promise<void> }) {
  const [asking, setAsking] = useState<SystemAction | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  async function run(action: SystemAction) {
    setAsking(null);
    setResult(null);
    if (sample) return setResult({ ok: true, message: "Sample mode: nothing was sent." });
    setRunning(action.id);
    try {
      const res = await fetch("/api/actions", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: action.id }),
      });
      if (res.status === 401) return window.location.assign("/login");
      setResult(await res.json());
      await onDone();
    } catch {
      setResult({ ok: false, message: "No answer. Check the system before trying again." });
    } finally {
      setRunning(null);
    }
  }

  return (
    <li className="system">
      <StateIcon state={system.state} />
      <div className="system-main">
        <h3>{system.name}</h3>
        <p className="muted">{system.role}</p>
      </div>
      <div className="system-state">
        <p><strong>{LABEL[system.state]}</strong></p>
        {system.detail !== LABEL[system.state] && <p className="muted">{system.detail}</p>}
        {system.facts.length > 0 && (
          <p className="muted">{system.facts.map((f) => `${f.label} ${f.value}`).join(". ")}</p>
        )}
      </div>
      <div className="system-actions">
        {system.actions.map((a) => (
          <button key={a.id} className="button" disabled={running !== null} onClick={() => { setResult(null); setAsking(a); }}>
            {running === a.id ? "Working" : a.label}
          </button>
        ))}
      </div>
      {asking && (
        <div className="system-extra ask" role="group" aria-label={asking.label}>
          <p>{asking.confirm}</p>
          <button className="button primary" autoFocus onClick={() => void run(asking)}>{asking.label}</button>
          <button className="button quiet" onClick={() => setAsking(null)}>Cancel</button>
        </div>
      )}
      {result && <p className="system-extra" role="status">{result.ok ? "Done: " : "Did not work: "}{result.message}</p>}
      {system.missing.length > 0 && (
        <details className="system-extra">
          <summary>How to connect</summary>
          <p>Set {system.missing.map((m, i) => <span key={m}>{i > 0 && ", "}<code>{m}</code></span>)} in the environment, then restart.</p>
        </details>
      )}
    </li>
  );
}
