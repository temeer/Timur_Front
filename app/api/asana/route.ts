import { cookies } from "next/headers";
import { AsanaError, createTask, readTasks } from "@/lib/asana";
import { isSpace } from "@/lib/asana-types";
import { isSameOrigin, isValidSession, SESSION_COOKIE } from "@/lib/session";

export const maxDuration = 60;

const signedIn = async () => isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
const fail = (error: string, status: number) => Response.json({ error }, { status });

function explain(error: unknown) {
  if (error instanceof AsanaError) return fail(error.message, 502);
  console.error("Asana request failed", error);
  return fail("Asana did not answer", 502);
}

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export async function GET(request: Request) {
  if (!(await signedIn())) return fail("Signed out", 401);
  const space = new URL(request.url).searchParams.get("space");
  if (!isSpace(space)) return fail("Unknown section", 400);
  try {
    return Response.json(await readTasks(space), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return explain(error);
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail("Refused", 403);
  if (!(await signedIn())) return fail("Signed out", 401);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const due = body?.due || null;
  const stage = body?.stage || null;
  if (!isSpace(body?.space)) return fail("Unknown section", 400);
  if (!name || name.length > 500) return fail("Write a task name, up to 500 characters", 400);
  if (due !== null && (typeof due !== "string" || !isDate(due))) return fail("The due date is not valid", 400);
  if (stage !== null && (typeof stage !== "string" || !/^\d+$/.test(stage))) return fail("Unknown stage", 400);
  try {
    return Response.json(await createTask(body.space, { name, due, stage }));
  } catch (error) {
    return explain(error);
  }
}
