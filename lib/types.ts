export type SystemState = "ok" | "warn" | "down" | "off";

export interface SystemAction {
  id: string;
  label: string;
  /** Shown before the action runs: what will happen. */
  confirm: string;
}

export interface SystemStatus {
  id: string;
  name: string;
  role: string;
  state: SystemState;
  detail: string;
  facts: { label: string; value: string }[];
  actions: SystemAction[];
  /** Environment variables still needed for full access. */
  missing: string[];
}

export interface Metric {
  id: string;
  label: string;
  value: number;
  previous: number;
  delta: number | null;
  unit: "rub" | "count" | "tons";
}

export interface WeekPoint {
  weekStart: string;
  total: number;
  documents: number;
}

export interface Snapshot {
  takenAt: string;
  sample: boolean;
  systems: SystemStatus[];
  metrics: Metric[];
  weekly: WeekPoint[];
  /** Why the numbers are missing, when they are. */
  salesNote: string | null;
}
