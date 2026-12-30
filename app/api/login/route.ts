import { NextResponse } from "next/server";
import { createSession, isConfigured, isSameOrigin, passwordMatches, SESSION_COOKIE, SESSION_SECONDS } from "@/lib/session";

export async function POST(request: Request) {
  const back = (path: string) => new NextResponse(null, { status: 303, headers: { Location: path } });
  if (!isSameOrigin(request)) return back("/login?error=refused");
  if (!isConfigured()) return back("/login?error=setup");
  const password = (await request.formData()).get("password");
  if (typeof password !== "string" || !passwordMatches(password)) {
    // Slows guessing. The real protection is a long random password.
    await new Promise((r) => setTimeout(r, 1000));
    return back("/login?error=password");
  }
  const res = back("/");
  res.cookies.set(SESSION_COOKIE, createSession(), {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: SESSION_SECONDS,
  });
  return res;
}
