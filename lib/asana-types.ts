export const SPACES = [
  { id: "dagestan", label: "Dagestan.AI" },
  { id: "tooba", label: "Tooba" },
] as const;

export type SpaceId = (typeof SPACES)[number]["id"];

export const isSpace = (value: unknown): value is SpaceId => SPACES.some((s) => s.id === value);

export interface Stage { id: string; name: string }

export interface AsanaTask {
  id: string;
  name: string;
  /** YYYY-MM-DD, or null when the task has no due date. */
  due: string | null;
  stage: string | null;
  url: string;
}

export interface TaskList {
  connected: boolean;
  /** The environment variable that is still empty, when not connected. */
  missing?: string;
  tasks: AsanaTask[];
  stages: Stage[];
  /** There were more tasks than the page loads. */
  truncated: boolean;
}

export interface NewTask { name: string; due: string | null; stage: string | null }
