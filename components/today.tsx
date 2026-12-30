"use client";

import { useEffect, useState } from "react";

interface Item { id: string; text: string; done: boolean }
const KEY = "desk.today";

export function Today() {
  const [items, setItems] = useState<Item[]>([]);
  const [text, setText] = useState("");

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      if (Array.isArray(saved)) setItems(saved);
    } catch { /* unreadable list: start fresh */ }
  }, []);

  function save(next: Item[]) {
    setItems(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage is blocked: keep it for this visit */ }
  }

  function add(e: React.FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    save([...items, { id: crypto.randomUUID(), text: value, done: false }]);
    setText("");
  }

  return (
    <section aria-labelledby="today-title" className="panel today">
      <h2 id="today-title">Today</h2>
      {items.length === 0 && <p className="muted">Write down what has to happen today. The list stays in this browser.</p>}
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <label>
              <input type="checkbox" checked={item.done}
                onChange={() => save(items.map((x) => (x.id === item.id ? { ...x, done: !x.done } : x)))} />
              <span>{item.text}</span>
            </label>
            <button className="remove" aria-label={`Remove ${item.text}`} onClick={() => save(items.filter((x) => x.id !== item.id))}>
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="m4 4 8 8m0-8-8 8" /></svg>
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={add}>
        <input value={text} onChange={(e) => setText(e.target.value)} aria-label="New item" placeholder="Call the supplier" maxLength={200} />
        <button className="button">Add</button>
      </form>
    </section>
  );
}
