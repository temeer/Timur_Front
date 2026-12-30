import { isConfigured } from "@/lib/session";

const ERRORS: Record<string, string> = {
  password: "That password is not right. Try again.",
  setup: "Sign-in is not set up. Add DASHBOARD_PASSWORD and SESSION_SECRET, then restart.",
  refused: "The sign-in request came from another site and was refused.",
};

export const dynamic = "force-dynamic";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const message = !isConfigured() ? ERRORS.setup : error ? ERRORS[error] : undefined;
  return (
    <main className="login">
      <form action="/api/login" method="post">
        <h1>Control desk</h1>
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required autoFocus
          aria-describedby={message ? "login-error" : undefined} aria-invalid={error === "password" || undefined} />
        {message && <p id="login-error" role="alert" className="login-error">{message}</p>}
        <button className="button primary" type="submit">Sign in</button>
      </form>
    </main>
  );
}
