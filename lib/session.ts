import { createHmac, timingSafeEqual, createHash } from "node:crypto";

export const SESSION_COOKIE = "desk_session";
export const SESSION_SECONDS = 60 * 60 * 24 * 14;

/** Signing key. It covers the password too, so changing the password signs everyone out. */
function key(): string | null {
  const { SESSION_SECRET, DASHBOARD_PASSWORD } = process.env;
  if (!SESSION_SECRET || !DASHBOARD_PASSWORD) return null;
  return `${SESSION_SECRET}:${DASHBOARD_PASSWORD}`;
}

const sign = (value: string, k: string) => createHmac("sha256", k).update(value).digest("hex");

const same = (a: string, b: string) =>
  timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

export const isConfigured = () => key() !== null;

export function passwordMatches(input: string) {
  const expected = process.env.DASHBOARD_PASSWORD;
  return !!expected && same(input, expected);
}

export function createSession(): string {
  const k = key();
  if (!k) throw new Error("Session is not configured");
  const expires = String(Date.now() + SESSION_SECONDS * 1000);
  return `${expires}.${sign(expires, k)}`;
}

export function isValidSession(token: string | undefined): boolean {
  const k = key();
  if (!k || !token) return false;
  const [expires, signature] = token.split(".");
  if (!expires || !signature || !same(signature, sign(expires, k))) return false;
  return Number(expires) > Date.now();
}

/** Rejects cross-site form posts and fetches. */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}
