# Operation Aegis: event website

A Next.js 15 app (App Router, TypeScript, Tailwind v4) for the BlocSoc IIT Delhi challenge. It has:

- `/`: animated hero, countdown to the deadline, submission stats, and a live leaderboard (hover a score to see area, latency and II).
- `/problem`: the full problem statement, rendered from `content/problem.md` with KaTeX math.
- `/playground`: a drag-and-drop circuit editor (React Flow) with Part A and Part B canvases, an in-browser preview, and server-side submission.

## Run locally

```bash
npm install
cp .env.example .env.local   # already done; fill in the values when you have them
npm run dev                  # http://localhost:3000
npm run test:eval            # checks the evaluator against the reference designs
```

If the Supabase variables are empty, the app uses an **in-memory store**, so you can try everything locally. The leaderboard shows a "dev mode" banner while this is active.

## Environment variables (`.env.local` / Vercel project settings)

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | service-role key (server only; never exposed to the browser) |
| `AUTH_SECRET` | long random string used to sign session cookies |
| `NEXT_PUBLIC_DEADLINE_ISO` | submission deadline, default `2026-10-14T23:59:59+05:30` |
| `SUBMIT_COOLDOWN_SECONDS` | minimum gap between one user's submissions (default 20) |

## Supabase setup

1. Create a project, open **SQL editor**, and run `supabase/schema.sql`.
2. Copy the project URL and the **service_role** key into the environment variables above.

The table has row-level security enabled and no policies, so only the server, using the service key, can read or write it.

## Deploy on Vercel

1. Push `aegis-web/` to a Git repository (or run `vercel` from this folder).
2. Import it in Vercel. The framework is detected as Next.js, and no build settings are needed.
3. Add the environment variables, then deploy.

## Auth (placeholder)

`lib/auth.ts` currently signs users in with a team name and email and stores an HMAC-signed cookie. To switch to the real provider, replace `placeholderSignIn` / `getSession` and the `/login` page. Everything else depends only on `getSession()` returning `{ uid, name, email }`.

## How scoring works

- `lib/aegis/evaluate.ts` is a cycle-accurate simulator plus the R0–R3 security audit, using full 256-bit BigInt arithmetic. It is the same code for the browser preview (40 requests) and the official server run (200 requests, fresh hidden secret).
- `lib/aegis/scoring.ts` holds the bands, R values and reference J\*. The leaderboard recomputes points live from the stored cost J, so every score updates whenever J\* improves.
- `scripts/reference-designs.ts` contains the organizers' reference circuits (A1, B1, …). **Never import this file from app code**, because it contains the optimal answers.

Spec: `../operation_aegis_v2_spec.md`. Reference solutions: `../reference_solutions.md`.
