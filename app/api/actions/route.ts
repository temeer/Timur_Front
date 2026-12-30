import { cookies } from "next/headers";
import { isSameOrigin, isValidSession, SESSION_COOKIE } from "@/lib/session";
import { runAction } from "@/lib/systems";

export const maxDuration = 300;

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return Response.json({ ok: false, message: "Refused" }, { status: 403 });
  if (!isValidSession((await cookies()).get(SESSION_COOKIE)?.value))
    return Response.json({ ok: false, message: "Signed out" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  if (typeof body?.id !== "string") return Response.json({ ok: false, message: "Unknown action" }, { status: 400 });
  try {
    const result = await runAction(body.id);
    return Response.json(result, { status: result.ok ? 200 : 502 });
  } catch (error) {
    console.error("Action failed", body.id, error);
    return Response.json({ ok: false, message: "The system did not answer" }, { status: 502 });
  }
}
