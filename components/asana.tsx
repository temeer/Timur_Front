"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SPACES, isSpace, type AsanaTask, type SpaceId, type TaskList } from "@/lib/asana-types";
import { Nav } from "./nav";

const REFRESH_MS = 120_000;
const KEY = "desk.asana.space";

/** Local calendar day as YYYY-MM-DD, shifted by a number of days. */
function localDay(shift = 0) {
  const d = new Date();
  d.setDate(d.getDate() + shift);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function dayLabel(due: string) {
  const date = new Date(`${due}T12:00:00`);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  const text = date.toLocaleDateString("en-GB", {
    weekday: "short", day: "numeric", month: "long", ...(sameYear ? {} : { year: "numeric" }),
  });
  if (due === localDay()) return `Today, ${text}`;
  if (due === localDay(1)) return `Tomorrow, ${text}`;
  if (due === localDay(-1)) return `Yesterday, ${text}`;
  return text;
}

/** The list arrives sorted by due date, with undated tasks last. */
function groupByDue(tasks: AsanaTask[]) {
  const groups: { due: string | null; tasks: AsanaTask[] }[] = [];
  for (const task of tasks) {
    const last = groups.at(-1);
    if (last && last.due === task.due) last.tasks.push(task);
    else groups.push({ due: task.due, tasks: [task] });
  }
  return groups;
}

function summary(tasks: AsanaTask[]) {
  const today = localDay();
  const overdue = tasks.filter((t) => t.due && t.due < today).length;
  const now = tasks.filter((t) => t.due === today).length;
  if (!tasks.length) return "No open tasks.";
  if (overdue) return `${overdue} overdue, ${now} due today.`;
  return now ? `${now} due today.` : "Nothing due today.";
}

export function Asana() {
  const [space, setSpace] = useState<SpaceId | null>(null);
  const [lists, setLists] = useState<Partial<Record<SpaceId, TaskList>>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(KEY); } catch { /* storage is blocked: use the first section */ }
    setSpace(isSpace(saved) ? saved : SPACES[0].id);
  }, []);

  const refresh = useCallback(async () => {
    if (!space) return;
    const turn = ++latest.current;
    setLoading(true);
    try {
      const res = await fetch(`/api/asana?space=${space}`, { cache: "no-store" });
      if (res.status === 401) return window.location.assign("/login");
      const body = await res.json();
      if (turn !== latest.current) return;
      if (!res.ok) return setError(body.error);
      setLists((all) => ({ ...all, [space]: body }));
      setError(null);
    } catch {
      if (turn === latest.current) setError("Could not load the tasks. Check the connection and refresh.");
    } finally {
      if (turn === latest.current) setLoading(false);
    }
  }, [space]);

  useEffect(() => {
    setError(null);
    void refresh();
    const tick = () => { if (document.visibilityState === "visible") void refresh(); };
    const timer = setInterval(tick, REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  function choose(next: SpaceId) {
    setSpace(next);
    try { localStorage.setItem(KEY, next); } catch { /* not remembered */ }
  }

  const list = space ? lists[space] : undefined;

  return (
    <div className="desk">
      <header className="top">
        <Nav current="/asana" />
        <div className="top-actions">
          <button className="button quiet" onClick={() => void refresh()} disabled={loading}>{loading ? "Refreshing" : "Refresh"}</button>
          <form action="/api/logout" method="post"><button className="button quiet">Sign out</button></form>
        </div>
      </header>
      <main>
        <h1 aria-live="polite">
          {list?.connected ? summary(list.tasks) : list ? "Not connected yet." : error ? "No answer from Asana." : "Loading your tasks"}
        </h1>
        <div className="range spaces" role="group" aria-label="Asana account">
          {SPACES.map((s) => (
            <button key={s.id} aria-pressed={space === s.id} onClick={() => choose(s.id)}>{s.label}</button>
          ))}
        </div>
        {error && <p className="banner" role="alert">{error}</p>}
        {list && !list.connected && (
          <section className="panel">
            <h2>Connect this account</h2>
            <p>Create a personal access token in Asana, set it as <code>{list.missing}</code> in the environment, then redeploy.</p>
          </section>
        )}
        {space && list?.connected && (
          <>
            <NewTaskForm key={space} space={space} list={list} onCreated={refresh} />
            <Tasks list={list} />
          </>
        )}
        {!list && !error && <div className="placeholder" aria-hidden />}
      </main>
    </div>
  );
}

function NewTaskForm({ space, list, onCreated }: { space: SpaceId; list: TaskList; onCreated: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [due, setDue] = useState(() => localDay());
  const [stage, setStage] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const label = SPACES.find((s) => s.id === space)!.label;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch("/api/asana", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ space, name, due, stage }),
      });
      if (res.status === 401) return window.location.assign("/login");
      const body = await res.json();
      if (!res.ok) return setMessage(`Not added: ${body.error}`);
      setMessage(body.warning ?? `Added to ${label}.`);
      setName("");
      await onCreated();
    } catch {
      setMessage("No answer. Check Asana before adding the task again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="panel new-task" onSubmit={submit}>
      <label className="grow">New task for me
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={500} required placeholder="What has to be done" />
      </label>
      <label>Due date
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
      </label>
      {list.stages.length > 0 && (
        <label>Канбан декомпозиции
          <select value={stage} onChange={(e) => setStage(e.target.value)}>
            <option value="">Not set</option>
            {list.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      )}
      <button className="button primary" disabled={saving}>{saving ? "Adding" : "Add task"}</button>
      {message && <p className="new-task-message" role="status">{message}</p>}
    </form>
  );
}

function Tasks({ list }: { list: TaskList }) {
  const today = localDay();
  if (!list.tasks.length) return <section className="panel"><p>All done. Add the next task above.</p></section>;
  return (
    <section className="panel" aria-label="My tasks">
      <table className="tasks">
        <thead><tr><th scope="col">Task</th><th scope="col">Due date</th><th scope="col">Канбан декомпозиции</th></tr></thead>
        {groupByDue(list.tasks).map((g) => {
          const late = !!g.due && g.due < today;
          return (
            <tbody key={g.due ?? "none"}>
              <tr className="group">
                <th scope="rowgroup" colSpan={3}>
                  {g.due ? dayLabel(g.due) : "No due date"}
                  {late && <span className="late">Overdue</span>}
                  <span className="count">{g.tasks.length}</span>
                </th>
              </tr>
              {g.tasks.map((t) => (
                <tr key={t.id}>
                  <td><a href={t.url} target="_blank" rel="noreferrer">{t.name}</a></td>
                  <td className={late ? "due late" : "due"}>
                    {t.due ? new Date(`${t.due}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "None"}
                  </td>
                  <td>{t.stage ? <span className="stage">{t.stage}</span> : <span className="muted">Not set</span>}</td>
                </tr>
              ))}
            </tbody>
          );
        })}
      </table>
      {list.truncated && <p className="muted">Showing the first {list.tasks.length} tasks. The rest are in Asana.</p>}
    </section>
  );
}
