# Control desk

A private, password-protected dashboard: the state of my systems, the controls that matter, sales figures and a short list for today. Next.js, made for Vercel.

## Run it

```bash
npm install
cp .env.example .env.local   # then fill it in
npm run dev
```

A system with no settings shows "Not connected". "Show sample data" previews the full desk with invented figures.

## How it fits together

- `lib/systems.ts` reads every system and runs every action. All keys stay on the server. To add a system, write one `read…` function, add it to `readSnapshot`, and add its actions to `runAction`.
- `lib/session.ts` and `proxy.ts` handle sign-in. Without `DASHBOARD_PASSWORD` and `SESSION_SECRET` nobody can get in. Changing the password signs out every device.
- `components/` is the interface.

## Asana

`/asana` shows the open tasks assigned to me, grouped and sorted by due date, one tab per account, and adds new ones. `lib/asana.ts` finds the "Канбан декомпозиции" field by name, because its ID and stages differ between accounts.

## Nastigatel

The bot runs under systemd and has no HTTP endpoint. To connect it, the server needs a small service with a status URL and a restart URL (POST), both protected by a bearer token.
