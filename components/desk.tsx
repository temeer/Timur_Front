"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { sampleSnapshot } from "@/lib/sample";
import type { Snapshot } from "@/lib/types";
import { Business } from "./business";
import { Nav } from "./nav";
import { Systems } from "./systems";
import { Today } from "./today";

const REFRESH_MS = 60_000;

function headline(s: Snapshot) {
  const down = s.systems.filter((x) => x.state === "down");
  const warn = s.systems.filter((x) => x.state === "warn");
  const live = s.systems.filter((x) => x.state !== "off");
  if (down.length === 1) return `${down[0].name} is down.`;
  if (down.length) return `${down.length} systems are down.`;
  if (warn.length === 1) return `${warn[0].name} needs a look.`;
  if (warn.length) return `${warn.length} systems need a look.`;
  if (!live.length) return "Nothing is connected yet.";
  return live.length === s.systems.length ? "Everything is running." : "Everything connected is running.";
}

export function Desk() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [sample, setSample] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const turn = ++latest.current;
    if (sample) {
      setSnapshot(sampleSnapshot());
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/snapshot", { cache: "no-store" });
      if (res.status === 401) return window.location.assign("/login");
      if (!res.ok) throw new Error();
      const next = (await res.json()) as Snapshot;
      if (turn !== latest.current) return;
      setSnapshot(next);
      setError(null);
    } catch {
      if (turn === latest.current) setError("Could not refresh. What you see may be out of date.");
    } finally {
      if (turn === latest.current) setLoading(false);
    }
  }, [sample]);

  useEffect(() => {
    void refresh();
    const tick = () => { if (document.visibilityState === "visible") void refresh(); };
    const timer = setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [refresh]);

  return (
    <div className="desk">
      <header className="top">
        <Nav current="/" />
        <p className="top-date">
          {snapshot && new Date(snapshot.takenAt).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
        </p>
        <div className="top-actions">
          <button className="button quiet" aria-pressed={sample} onClick={() => { setSnapshot(null); setSample(!sample); }}>
            {sample ? "Show my data" : "Show sample data"}
          </button>
          <button className="button quiet" onClick={() => void refresh()} disabled={loading}>
            {loading ? "Refreshing" : "Refresh"}
          </button>
          <form action="/api/logout" method="post"><button className="button quiet">Sign out</button></form>
        </div>
      </header>

      <main>
        <h1 aria-live="polite">{snapshot ? headline(snapshot) : error ? "No connection." : "Checking your systems"}</h1>
        {sample && <p className="banner">Sample data. The figures and states below are invented, and the buttons do nothing.</p>}
        {error && <p className="banner" role="alert">{error}</p>}
        {snapshot ? (
          <>
            <div className="split">
              <Systems systems={snapshot.systems} sample={snapshot.sample} onDone={refresh} />
              <Today />
            </div>
            <Business snapshot={snapshot} />
            <p className="stamp">Checked at {new Date(snapshot.takenAt).toLocaleTimeString("en-GB")}. Refreshes every minute.</p>
          </>
        ) : !error && <div className="placeholder" aria-hidden />}
      </main>
    </div>
  );
}
