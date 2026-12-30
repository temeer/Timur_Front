import { cookies } from "next/headers";
import { isValidSession, SESSION_COOKIE } from "@/lib/session";
import { readSnapshot } from "@/lib/systems";

export const maxDuration = 60;

export async function GET() {
  if (!isValidSession((await cookies()).get(SESSION_COOKIE)?.value))
    return Response.json({ error: "Signed out" }, { status: 401 });
  return Response.json(await readSnapshot(), { headers: { "Cache-Control": "no-store" } });
}
