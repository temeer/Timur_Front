import "server-only";
import type { AsanaTask, NewTask, SpaceId, Stage, TaskList } from "./asana-types";

const API = process.env.ASANA_API_URL?.trim() || "https://app.asana.com/api/1.0";
const TOKEN_ENV: Record<SpaceId, string> = { dagestan: "ASANA_DAGESTAN_TOKEN", tooba: "ASANA_TOOBA_TOKEN" };

/** Each Asana account has its own field with this name and its own stages. */
const STAGE_FIELD = "канбан декомпозиции";
const MAX_PAGES = 10;

export class AsanaError extends Error {}

interface CustomField { gid: string; name: string; enum_value?: { gid: string; name: string } | null }
interface RawTask { gid: string; name: string; due_on: string | null; permalink_url: string; custom_fields?: CustomField[] }
interface Page<T> { data: T; next_page?: { offset: string } | null }

const token = (space: SpaceId) => process.env[TOKEN_ENV[space]]?.trim();
const isStageField = (f: CustomField) => f.name.trim().toLowerCase() === STAGE_FIELD;

async function call<T>(space: SpaceId, path: string, init: { method?: string; data?: unknown } = {}): Promise<Page<T>> {
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token(space)}`, "Content-Type": "application/json" },
    body: init.data ? JSON.stringify({ data: init.data }) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 401) throw new AsanaError("Asana rejected the token. Create a new one and update the settings.");
  if (res.status === 429) throw new AsanaError("Asana is limiting requests. Try again in a minute.");
  if (!res.ok) throw new AsanaError(`Asana answered with HTTP ${res.status}`);
  return res.json() as Promise<Page<T>>;
}

// These never change for a token, so one lookup per server instance is enough.
const workspaces = new Map<string, string>();
const stageFields = new Map<string, string>();

async function workspaceOf(space: SpaceId): Promise<string> {
  const key = token(space)!;
  const known = workspaces.get(key);
  if (known) return known;
  const { data } = await call<{ workspaces: { gid: string }[] }>(space, "/users/me?opt_fields=workspaces.gid");
  const gid = data.workspaces[0]?.gid;
  if (!gid) throw new AsanaError("This Asana account has no workspace");
  workspaces.set(key, gid);
  return gid;
}

async function stagesOf(space: SpaceId, field: string): Promise<Stage[]> {
  const { data } = await call<{ enum_options?: { gid: string; name: string; enabled: boolean }[] }>(
    space, `/custom_fields/${field}?opt_fields=enum_options.name,enum_options.enabled`);
  return (data.enum_options ?? []).filter((o) => o.enabled).map((o) => ({ id: o.gid, name: o.name.trim() }));
}

function byDue(a: AsanaTask, b: AsanaTask) {
  if (a.due === b.due) return 0;
  if (!a.due) return 1;
  if (!b.due) return -1;
  return a.due < b.due ? -1 : 1;
}

export async function readTasks(space: SpaceId): Promise<TaskList> {
  if (!token(space))
    return { connected: false, missing: TOKEN_ENV[space], tasks: [], stages: [], truncated: false };

  const workspace = await workspaceOf(space);
  const raw: RawTask[] = [];
  let offset: string | undefined;
  let pages = 0;
  do {
    const query = new URLSearchParams({
      assignee: "me", workspace, completed_since: "now", limit: "100",
      opt_fields: "name,due_on,permalink_url,custom_fields.name,custom_fields.enum_value.name",
    });
    if (offset) query.set("offset", offset);
    const page = await call<RawTask[]>(space, `/tasks?${query}`);
    raw.push(...page.data);
    offset = page.next_page?.offset;
  } while (offset && ++pages < MAX_PAGES);

  const field = raw.flatMap((t) => t.custom_fields ?? []).find(isStageField)?.gid;
  if (field) stageFields.set(token(space)!, field);

  return {
    connected: true,
    truncated: !!offset,
    // Without the stages the list is still useful, so their failure must not hide it.
    stages: field ? await stagesOf(space, field).catch(() => []) : [],
    tasks: raw
      .map((t) => ({
        id: t.gid, name: t.name.trim() || "Untitled task", due: t.due_on, url: t.permalink_url,
        stage: t.custom_fields?.find(isStageField)?.enum_value?.name.trim() ?? null,
      }))
      .sort(byDue),
  };
}

/** Creates a task assigned to the token's owner. Returns a warning when only the stage failed. */
export async function createTask(space: SpaceId, task: NewTask): Promise<{ warning: string | null }> {
  if (!token(space)) throw new AsanaError("This Asana account is not connected");
  const workspace = await workspaceOf(space);
  const { data } = await call<{ gid: string }>(space, "/tasks", {
    method: "POST",
    data: { name: task.name, workspace, assignee: "me", ...(task.due ? { due_on: task.due } : {}) },
  });
  if (!task.stage) return { warning: null };
  // The field reaches a task through My Tasks, after it is assigned, hence the second request.
  try {
    let field = stageFields.get(token(space)!);
    if (!field) {
      await readTasks(space);
      field = stageFields.get(token(space)!);
    }
    if (!field) throw new Error("No stage field");
    await call(space, `/tasks/${data.gid}`, { method: "PUT", data: { custom_fields: { [field]: task.stage } } });
    return { warning: null };
  } catch (error) {
    console.error("Stage was not set", error);
    return { warning: "The task was created, but its stage could not be set. Set it in Asana." };
  }
}
