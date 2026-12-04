# Attendly → Multi-tenant Product: Ticket Backlog

Goal: turn Attendly from a single hard-coded wedding into a product any host can sign up for, create events, and manage guests.

## Ground rules

- **One ticket = one PR.** Max ~20 changed files per PR (migrations and lockfiles count). If a ticket grows past that, split it before opening the PR.
- **`main` stays deployable.** Each PR must pass `npm run type-check`, `npm run lint:check`, `npm run build`, and tests (once T-003 lands).
- **Schema changes are additive first.** Add column/table → backfill → switch code → drop old column in a later ticket. Never rename-and-drop in one PR.
- **Size guide:** S = < 1 day, M = 1–2 days, L = 3+ days (L tickets should be rare; split if possible).
- `Depends on` lists tickets that must be merged first.
- **Done tickets** are marked ✅ in their heading, with the PR number where known. Mark a ticket done in the PR that completes it.

## Phase overview

| Phase | Theme                                                   | Tickets         | Status      |
| ----- | ------------------------------------------------------- | --------------- | ----------- |
| 0     | Foundations (server layer, validation, tests, CI)       | T-001 – T-010   | ✅ Done     |
| 1     | Lock down security on the current app                   | T-101 – T-108   | ✅ Done     |
| 2     | Accounts with Better Auth (users, sign-up, sessions)    | T-201 – T-209   | ✅ Done     |
| 3     | Events & multi-tenancy                                  | T-301 – T-312   | ✅ Done     |
| 4     | Remove hard-coded content / theming                     | T-401 – T-410   | ✅ Done     |
| 5     | Guest tickets & door check-in                           | T-501 – T-510   | ✅ Done     |
| 6     | App redesign                                            | T-601 – T-622   | ✅ Done     |
| 7     | Operator console (staff role, users, audit)             | T-701 – T-707   | ✅ Done     |
| 8     | Vendors (directory, verification, calendar, placements) | T-801 – T-818   | In progress |
| 9     | Product features                                        | T-901 – T-911   | Not started |
| 10    | Ops, compliance, launch                                 | T-1001 – T-1010 | Not started |
| 11    | Billing                                                 | T-1101 – T-1105 | Not started |

Phases 0 and 1 can happen while the current wedding site is still live. Phase 2 onwards changes the data model.

---

## Phase 0 — Foundations

### ✅ T-001 · Create `src/server/` layer and move Prisma client · S (#1)

Move the Prisma client singleton from `src/lib/db.ts` into `src/server/db/client.ts`. Keep `src/lib/db.ts` re-exporting `db` so no callers change yet.

- Add `import 'server-only'` to server modules so they can't be bundled to the client.
- **Done when:** build passes, no behaviour change.
- **Files:** ~3

### ✅ T-002 · Split `db.ts` into repository modules · M (#2)

Split `src/lib/db.ts` into `src/server/repositories/invitation.repo.ts` and `src/server/repositories/metrics.repo.ts`. Update the API routes to import from them, then delete `src/lib/db.ts`.

- **Depends on:** T-001
- **Files:** ~10

### ✅ T-003 · Add test tooling (Vitest + test DB) · M (#4)

- Add Vitest and a `npm run test` script.
- Add a `docker-compose.test.yml` Postgres or Testcontainers, plus a helper that runs migrations and truncates tables between tests.
- Write one smoke test against `invitation.repo.ts`.
- **Files:** ~6

### ✅ T-004 · Add `zod` and request validation helper · S (#3)

- Add `zod`.
- Add `src/server/http/validate.ts` with a `parseBody(req, schema)` helper that returns a 400 containing field errors.
- Add `src/server/http/errors.ts` with standard `ApiError` classes and a `handleRoute()` wrapper that maps errors to JSON responses.
- **Files:** ~3

### ✅ T-005 · Apply validation to all existing API routes · M (#5)

Use `parseBody` and `handleRoute` in every route under `src/app/api/`. Remove the hand-rolled `try/catch` blocks.

- **Depends on:** T-004
- **Files:** ~10

### ✅ T-006 · CI pipeline · S (#6)

Add a GitHub Actions workflow that runs install, type-check, lint, test, and build on every PR. The format check is left out until T-009.

- **Depends on:** T-003
- **Files:** ~2

### ✅ T-007 · Prettier config + format server-side code · S (#7)

- Add `.prettierrc` with `printWidth: 100` and the other defaults (double quotes). This gave the smallest diff of the configs tried.
- Run Prettier on `src/server`, `src/app/api`, `src/lib`, `src/store`, `src/middleware.ts`, `next.config.ts`, and `tests`.
- Formatting only, no code changes.
- **Files:** ~20

### ✅ T-008 · Format app pages + docs · S (#8)

Run Prettier on the `src/app` pages (everything except `src/app/api`) and on `README.md`, `DEPLOYMENT.md`, and `docs/TICKETS.md`.

- **Depends on:** T-007
- **Files:** ~13

### ✅ T-009 · Format components + enforce in CI · S

- Run Prettier on `src/components`.
- Add an `npm run format:check` step to `.github/workflows/ci.yml`. After this, `npm run format:check` must pass for the whole repo.
- **Depends on:** T-006, T-008
- **Files:** ~14

### ✅ T-010 · Upgrade Node to 22 LTS · S

Node 20 reached end of life in April 2026. Better Auth's dependencies (`@noble/ciphers`, `@noble/hashes`) already require Node >= 20.19, and the project pins 20.10 locally and in CI and 20.15 in Docker. The npm that ships with Node 20.10 (10.2.3) also has a resolver bug that rejects `npm install better-auth`.

- Bump `.tool-versions` to the latest Node 22 (CI reads it through `node-version-file`).
- Bump the `Dockerfile` base image from `node:20.15.0-alpine3.19` to `node:22-alpine`, pinned to an exact version and alpine release.
- Bump `@types/node` to `22.x`.
- Add `"engines": { "node": ">=22" }` to `package.json`.
- Reinstall with the npm that ships with Node 22 and commit the lockfile if it changes.
- **Done when:** CI passes on Node 22, `npm install` works without workarounds, and the Docker image builds and passes `/api/health` locally.
- **Files:** ~5
- **As built:** Node 22.23.4 (npm 10.9.9) in `.tool-versions` and `node:22.23.4-alpine3.24` in Docker. That Alpine image has no OpenSSL, which Prisma's engine needs, so the base stage installs `openssl`. `npm ci --only=production` became `--omit=dev` (the old flag is deprecated). `@types/node` is 22.20.5.

---

## Phase 1 — Security fixes (current app)

### ✅ T-101 · Signed admin session tokens · M

Replace the base64 `admin:<timestamp>` token with a signed JWT, using `jose` and an `AUTH_SECRET` env var.

- **Note:** this is a stopgap to close the forged-cookie hole while the current site is live. Better Auth replaces it in T-204, so keep it minimal.
- Add `src/server/auth/session.ts` with `signSession()` and `verifySession()`.
- Update `api/auth/login/route.ts` to issue the signed token.
- **Files:** ~5

### ✅ T-102 · Verify tokens in middleware (not just presence) · S

In `src/middleware.ts`, call `verifySession()` (it is edge-compatible via `jose`). Reject missing, invalid, or expired tokens.

- **Depends on:** T-101
- **Done when:** setting `auth_token=x` by hand no longer grants access.
- **Files:** ~2

### ✅ T-103 · Restrict guest access on `/api/invitations` · M

Guests (`invite_token`) may only `GET` a single invitation and `PATCH` its status. `GET` list, `POST`, `PUT`, `DELETE`, and `/bulk` require the admin session.

- Add `requireAdmin()` and `requireAdminOrGuest()` helpers in `src/server/auth/guards.ts`. The `/api/admin` routes use `requireAdmin()` too, as a second line of defence behind the middleware.
- **Files:** ~10

### ✅ T-104 · Constant-time secret comparison · S

Compare the password and PIN with `crypto.timingSafeEqual`.

- **Files:** ~3

### ✅ T-105 · Remove insecure defaults · S

- Remove the `INVITE_PIN` default of `"1234"`.
- Fail fast at startup if `AUTH_SECRET`, `ADMIN_PASSWORD`, or `DATABASE_URL` is missing. Add `src/server/env.ts`, which validates env vars with zod.
- **Files:** ~5

### ✅ T-106 · Rate limiting on login and PIN endpoints · M

Add a simple rate limiter (5 attempts per minute per IP plus identifier), in memory for now behind an interface so it can move to Redis later.

- **Files:** ~4

### ✅ T-107 · Security headers · S

Add CSP, `X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy` (camera stays allowed for the QR scanner) in `next.config.ts`.

- **Files:** ~1

### ✅ T-108 · Tests for auth guards · S

Cover: forged cookie → 401, guest calling an admin route → 401/403, guest `PATCH` on own invite → 200.

- **Depends on:** T-003, T-103
- **Files:** ~3
- Done as part of T-103 (`guards.test.ts`, the access-control cases in `invitations.db.test.ts`) and T-102 (`middleware.test.ts`).

---

## Phase 2 — Accounts

**Decision:** use **Better Auth** (`better-auth`) with its Prisma adapter. Users, sessions, and accounts live in our own Postgres database.

**What Better Auth gives us (so we don't build it):** email + password sign-up and login, password hashing, database sessions, email verification, password reset, rate limiting on auth endpoints, social login, and an `organization` plugin we can use for co-hosts (T-908).

**Design notes:**

- All auth endpoints live under `/api/auth/*` via one catch-all route. The existing `api/auth/login` and `api/auth/logout` routes must be removed in the same PR that adds the catch-all (T-204) or they'll conflict. Until then, mount Better Auth at `basePath: "/api/better-auth"` and switch it over in T-204.
- Middleware only does an **optimistic** check (`getSessionCookie()` from `better-auth/cookies`, with no DB call). Real checks happen on the server with `auth.api.getSession({ headers })` in pages, route handlers, and guards.
- Passwords live on the `Account` table (`providerId: "credential"`), not on `User`. Create users through `auth.api.signUpEmail`, never by writing to Prisma directly.

### ✅ T-201 · Install Better Auth + schema · M

- Add `better-auth`.
- Create `src/server/auth/auth.ts` with `betterAuth({ database: prismaAdapter(prisma, { provider: "postgresql" }), emailAndPassword: { enabled: true }, plugins: [nextCookies()] })`, using the temporary `basePath` from the design notes.
- Create `src/lib/auth-client.ts` with `createAuthClient()` from `better-auth/react`.
- Run `npx @better-auth/cli generate` to add the `User`, `Session`, `Account`, and `Verification` models to `schema.prisma`, then generate the Prisma migration.
- Add the route handler at `src/app/api/better-auth/[...all]/route.ts` using `toNextJsHandler(auth)`.
- Add `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` to `env.ts` (T-105).
- **Done when:** the app builds and `GET /api/better-auth/get-session` returns `null`. No UI changes yet.
- **Files:** ~7
- **As built:** `auth.ts` exports `getAuth()`, not `auth`. The instance is built on first use because `next build` loads route modules without the runtime env vars, so later tickets call `getAuth().api.getSession(...)`. The CLI now ships as the `auth` package (`npx auth@<better-auth version> generate`) and needs Node 22; it can't load a config that imports `server-only`, so point it at a temporary copy of the options. Tables are mapped to `users`, `sessions`, `accounts`, `verifications`.

### ✅ T-202 · Session helpers + seed admin user · S

- Add `src/server/auth/session.ts` with `getCurrentUser()` (returns `null` when signed out) and `requireUser()` (throws 401), both wrapping `auth.api.getSession({ headers: await headers() })`.
- Add a seed script that calls `auth.api.signUpEmail` to create your existing admin user (email + password from env), so you aren't locked out.
- **Depends on:** T-201
- **Files:** ~4
- **As built:** the helpers live in `src/server/auth/current-user.ts`, because `session.ts` still holds the T-101 token code until T-204. The seed is `prisma/seed.ts` (run with `npm run db:seed`; Prisma also runs it after `db:reset`). It reads `ADMIN_EMAIL`, `ADMIN_PASSWORD` and an optional `ADMIN_NAME`, leaves an existing user unchanged, and runs through `tsx --conditions=react-server` so `server-only` imports resolve.

### ✅ T-203 · Sign-up + login pages · M

- Add a `/signup` page using `authClient.signUp.email()`.
- Rewrite the `/login` page with email and password fields, using `authClient.signIn.email()`.
- Show field errors from the Better Auth error responses.
- **Depends on:** T-201
- **Files:** ~5
- **As built:** `/admin` still checks the old cookie until T-204, so the old password form moved to `/login/admin-password` (linked from `/login`) to keep the dashboard reachable. Error codes are mapped to fields in `src/lib/auth-errors.ts`; shared form pieces live in `src/components/auth/`.

### ✅ T-204 · Cut over: middleware, logout, remove old auth · M

- Delete `api/auth/login`, `api/auth/logout`, and the T-101 token helpers.
- Delete the temporary `/login/admin-password` page and its link on `/login` (T-203).
- Move Better Auth to the default `basePath` (`/api/auth`) by renaming the route folder to `api/auth/[...all]` and updating the auth client.
- Middleware uses `getSessionCookie()` to redirect signed-out users away from `/admin/*` and return 401 for `/api/admin/*`. The guest `invite_token` logic stays as it is until Phase 5.
- The logout button calls `authClient.signOut()`.
- **Depends on:** T-202, T-203
- **Files:** ~8
- **As built:** while there is one shared guest list, only the account matching the new required `ADMIN_EMAIL` env var may use the dashboard and admin APIs; other accounts get 403 (`isAdminEmail()` in `guards.ts`). `requireAdmin()` now verifies the Better Auth session. `session.ts` still signs guest tokens, so only its admin use was removed; narrowing it to guest-only moved to T-205. 22 files, over the guide because the docs had to change with the behaviour.

### ✅ T-205 · Replace admin guards with `requireUser()` · S

- Use `requireUser()` in admin pages and API routes in place of `requireAdmin()` from T-103. Keep the `ADMIN_EMAIL` restriction from T-204 until Phase 3 scopes invitations per owner.
- Add a server-side check in an `/admin` layout: redirect signed-out users to `/login` and show a "no access" message to accounts other than `ADMIN_EMAIL` (today they see the dashboard shell with failing API calls).
- Fix the stale T-204 note in `current-user.ts`.
- Remove the `ADMIN_PASSWORD` env var.
- **Depends on:** T-204
- **Files:** ~10
- **As built:** admin-only endpoints call `requireAdminUser()` (`requireUser()` plus the `ADMIN_EMAIL` check) from `current-user.ts`, passing `request.headers`; `guards.ts` keeps only `requireAdminOrGuest()`. A guest calling an admin-only endpoint now gets 401 (no account session) instead of 403. `ADMIN_PASSWORD` is now read only by the seed. Narrowing `session.ts` to guest tokens moved to T-508, which deletes that code anyway.

### ✅ T-206 · Transactional email provider · S

Add `src/server/email/` with a `sendEmail()` abstraction (Resend recommended) and a dev mode that logs to the console.

- **Files:** ~4
- **As built:** `sendEmail({ to, subject, text, html? })` in `src/server/email/send-email.ts` calls Resend's REST API with `fetch` (no SDK dependency). `RESEND_API_KEY` and `EMAIL_FROM` are optional env vars (`EMAIL_FROM` is required once the key is set); without them it logs in development and throws in production.

### ✅ T-207 · Email verification + password reset · M

These are built into Better Auth; this ticket wires them up.

- Set `emailVerification: { sendOnSignUp: true, sendVerificationEmail }` and `emailAndPassword.sendResetPassword` in `auth.ts`, both calling `sendEmail()`.
- Add a `/forgot-password` page (`authClient.requestPasswordReset`) and a `/reset-password` page (`authClient.resetPassword`).
- Add an "unverified email" banner in the dashboard. Leave `requireEmailVerification` off for now so unverified users can still log in.
- Turn on `revokeSessionsOnPasswordReset`.
- **Depends on:** T-204, T-206
- **Files:** ~7
- **As built:** email content lives in `src/server/auth/auth-emails.ts`; the banner (`src/components/admin/verify-email-banner.tsx`, with a resend button) is rendered by the `/admin` layout. Better Auth catches send failures and only logs them, so sign-up still succeeds and a reset request shows the same "if an account exists" message either way; a Resend outage shows up only in the server logs. `RESEND_API_KEY` / `EMAIL_FROM` stay optional: without them production skips these emails and hides the verify banner (`canSendEmail()`). `/login` links to `/forgot-password`.

### ✅ T-208 · Google sign-in (optional) · S

Add `socialProviders.google` in `auth.ts` and a "Continue with Google" button on the login and sign-up pages.

- **As built:** `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are optional (both or neither); without them the button is hidden. `/login` and `/signup` are now small server pages (`connection()`, so the env is read per request) around `login-form.tsx` / `signup-form.tsx`. Default account linking: Google joins an existing account only when both sides have verified the email; otherwise `/login?error=account_not_linked` explains it. Setup steps are in `DEPLOYMENT.md`.

- **Depends on:** T-204
- **Files:** ~4

### ✅ T-209 · Account settings page · S

Change name (`authClient.updateUser`), password (`authClient.changePassword`, current password required), and email (`authClient.changeEmail`, which re-verifies through T-207).

- **As built:** `/account` (any signed-in user; linked from the dashboard header and the "no access" page). A verified account confirms an email change from its current address before the new one is verified. Email changes are hidden when email isn't configured and for the `ADMIN_EMAIL` account (changing it would lock the dashboard until Phase 3). Password changes log out other sessions; Google-only accounts have no password section.

- **Depends on:** T-205, T-207
- **Files:** ~5

---

## Phase 3 — Events & multi-tenancy

### ✅ T-301 · `Event` model + migration · S

Add an `Event` model: `id`, `ownerId → User`, `slug` (unique), `type` (enum: WEDDING, BIRTHDAY, CORPORATE, OTHER), `title`, `date`, `timezone`, `venueName`, `venueAddress`, `rsvpDeadline`, timestamps. Add `event.repo.ts`.

- **As built:** `venueName`, `venueAddress` and `rsvpDeadline` are optional; deleting a user cascades to their events (T-1006). `eventRepo` has `create`, `findById`, `findBySlug`, `listByOwner` (soonest first), `update` (undefined leaves a field unchanged, null clears it) and `delete`; only Prisma's not-found error maps to `undefined`/`false`, other errors are rethrown. A taken slug throws Prisma's unique-constraint error (`P2002`) for T-310 to handle.

- **Depends on:** T-201
- **Files:** ~4

### ✅ T-302 · Add nullable `eventId` to `Invitation` · S

An additive migration. Add an index on `eventId`.

- **Files:** ~2
- **As built:** deleting an event deletes its invitations (`onDelete: Cascade`), matching user → event. Nothing reads or writes `eventId` yet.

### ✅ T-303 · Backfill: create your wedding as an `Event` · S

Add a migration script that creates the event for your user from the current hard-coded values and sets `eventId` on all existing invitations.

- **Depends on:** T-202, T-301, T-302
- **Files:** ~2
- **As built:** `npm run db:backfill-wedding` (`prisma/backfill-wedding-event.ts`, logic in `src/server/backfill/wedding-event.ts`) creates "Pamela & Oscar" (`pamela-and-oscar`, WEDDING, May 23 2026 3:00 PM `Africa/Lagos`, Canary World) for the `ADMIN_EMAIL` account and links every invitation with no event, in one transaction. It's a script rather than a SQL migration because it needs the admin's account; it's safe to re-run. The church service (10:00 AM, Archangels Catholic Church) belongs in the event's notes once T-401 adds them.

### ✅ T-304 · Make `eventId` required; move `eventDate`/`venue` off `Invitation` · M

- Make `eventId` NOT NULL. Run `npm run db:backfill-wedding` in production first; the migration should fail with a clear message if any invitation still has no event.
- Stop reading `invitation.eventDate` and `invitation.venue` and read them from `event` instead. Drop those columns in T-312.
- Update types in `src/lib/types.ts`.
- **Depends on:** T-303
- **Files:** ~12
- **As built:** the migration refuses (with instructions) if any invitation has no event, and `entrypoint.sh` now stops on a failed migration instead of starting anyway. The repository joins the event on every read; API responses keep `eventDate`/`venue` (filled from the event, venue = `venueName ?? venueAddress`) so display pages didn't change. Create/edit/bulk forms dropped their date and venue inputs; the API ignores them if sent. New invitations go to the admin's only event via `requireCurrentEvent()` (409 otherwise) until T-307. The legacy columns are still written (copied from the event) so a rollback works. The T-303 backfill now uses raw SQL so it still runs against a database the migration refused.

### ✅ T-305 · Ownership guard: `requireEventOwner(eventId)` · S

Loads the event and throws 404 if the current user is not its owner. Return 404, not 403, so event ids aren't leaked.

- **Files:** ~2
- **As built:** `requireEventOwner(eventId, headers?)` in `src/server/events/require-event-owner.ts` returns `{ user, event }`; signed out is 401 (via `requireUser`), and a missing or someone else's event is the same 404. It checks ownership only, not `ADMIN_EMAIL`, so it's what lets any host reach their own events once T-310 lets them create one.

### ✅ T-306 · Scope invitation repository by `eventId` · M

Every repository function takes `eventId`, and there are no unscoped queries left. Metrics and status updates are scoped too.

- **Depends on:** T-304
- **Files:** ~5
- **As built:** `eventId` is part of each query (`where: { id, eventId }`), so another event's invitation is indistinguishable from a missing one; update/delete now treat only Prisma's not-found error as "not found" and rethrow the rest. Shared-PIN guests aren't tied to an event, so they get two explicit exceptions, `getInvitationForGuest(id)` and `updateRsvpStatusForGuest(id, status)` (remove in T-508). Routes pass the admin's event from `requireCurrentEvent()` until T-307.

### ✅ T-307 · Event-scoped API routes · M

Move routes to `/api/events/[eventId]/invitations`, `/bulk`, `/metrics`, and `/status`. Each one calls `requireEventOwner`. Keep the old routes as thin redirects or remove them.

- Replace the temporary `requireCurrentEvent()` bridge (T-304) with the `eventId` from the route.

- **Depends on:** T-305, T-306
- **Files:** ~12
- **As built:** `/api/events/[eventId]/invitations` (GET paginated `?page&limit&search`, POST), `/invitations/[id]` (GET, PUT, PATCH, DELETE), `/invitations/bulk`, `/metrics` and `/status`, each starting with `requireEventOwner` (owner only: 404 for other accounts and other events' invitations, 401 signed out; no guest access). Metrics and the invitation list are separate endpoints (`/api/admin` returned both). The old routes are unchanged: they can't redirect without knowing the event, the UI still uses them until T-308, and PIN guests use `/api/invitations/[id]` until T-508. Bulk row handling moved to `invitationRepo.createInvitations()`, shared by both bulk routes. Middleware covers `/api/events/*`.

### ✅ T-308 · Update RTK Query slice for event-scoped endpoints · S

Every endpoint takes `eventId`. Scope cache tags by event.

- **Depends on:** T-307
- **Files:** ~3
- **As built:** added alongside the old endpoints, not in place of them, because the `/admin` pages have no `eventId` until T-309 moves them: `src/store/eventInvitationApi.ts` injects `getEventInvitations`, `getEventMetrics`, `getEventStatusUpdates`, `getEventInvitation` and the create / bulk / update / RSVP / delete mutations into `invitationApi`. Tags are per event (`EventInvitations`, `EventMetrics`, `EventStatus` with `id: eventId`, plus `Invitation` per id).

### ✅ T-309 · Dashboard routes under `/dashboard/events/[eventId]` · M

Move the `admin/*` pages (dashboard, create, edit, bulk upload, success) under the new path and pass `eventId` through.

- Switch the pages to the `eventInvitationApi.ts` hooks (T-308), then delete the old admin endpoints from `invitationApi.ts` (`getAllInvitations`, `getAdminData`, `getStatusUpdates`, `createInvitation`, `bulkCreateInvitations`, `updateInvitation`, `deleteInvitation`) and their `AdminData` / `StatusUpdates` tags. Keep `getInvitation` and `updateRsvpStatus` for the PIN guest page until T-508.

- **Depends on:** T-308
- **Files:** ~15
- **As built:** pages moved with `git mv` and use the T-308 hooks; the old admin endpoints are gone from `invitationApi.ts`. The event layout checks ownership server-side (signed out → `/login`, other accounts or missing events → 404) and shows the verify-email banner, replacing the `ADMIN_EMAIL` gate and "no access" page for pages. `/admin` is now a redirect hub (sign-in, sign-up, Google and email links still land there): it sends you to your soonest event, or shows "No events yet". `next.config.ts` redirects old `/admin/*` bookmarks to `/admin`; middleware covers `/dashboard/*`.

### ✅ T-310 · Events list + create event page · M

- `/dashboard` lists the user's events. Point sign-in, sign-up, Google and email callbacks there instead of `/admin`, and replace the `/admin` redirect hub (T-309) with a redirect to `/dashboard`.
- `/dashboard/events/new` has a form for the basic fields and auto-generates the slug.
- **Files:** ~8
- **As built:** `POST /api/events` lets any signed-in user create an event they own (`createEventSchema` converts the datetime-local values from the event's zone via `src/lib/timezones.ts`; the RSVP deadline must be before the start). `createEvent()` slugifies the title ("Pamela & Oscar" → `pamela-and-oscar`, accents stripped, `event` if nothing is left) and retries `-2`, `-3`... on the unique index, so concurrent creates are safe. `/dashboard` lists events with times on the event's own clock; the form defaults to the browser's zone. `/admin` (page deleted) and `/admin/*` redirect to `/dashboard` in `next.config.ts`; sign-in, sign-up, Google and email callbacks point to `/dashboard`.

### ✅ T-311 · Tenant isolation tests · S

User A cannot read, update, delete, or list user B's events or invitations, through any route.

- **Depends on:** T-307
- **Files:** ~3
- **As built:** `src/app/api/tenant-isolation.db.test.ts` finds every `route.ts` with `import.meta.glob` and requires each route/method in `ROUTE_POLICY`, so new routes can't skip it. Two attackers (the `ADMIN_EMAIL` account, which also passes the old admin routes, and an ordinary account) call every handler against a victim's event and invitation; "victim" routes must answer 403/404, no response may contain the victim's titles, names or ids, and a full snapshot of the victim's events and invitations must be unchanged. Calls aimed at the victim run before the attacker's "own" calls, since `POST /api/events` gives the attacker a second event and the old routes then refuse with 409 before reaching the scoped queries. It also checks the event dashboard layout 404s for other accounts and that `/dashboard` (T-310) lists only the caller's events. Verified by breaking `requireEventOwner`, the repository's event scoping, the layout check and `listByOwner`'s owner filter: each made the test fail.

### ✅ T-312 · Cleanup: drop old columns and `/admin` routes · S

Drop `Invitation.eventDate` and `Invitation.venue`. Delete the old `/admin` pages and the old API routes. Update the middleware matcher.

- **Depends on:** T-309, T-310, T-311
- Split into four PRs to stay under the file limit, with the column drop done in two deploys so no request fails while the old container is still serving:

### ✅ T-312a · Remove the old API routes · S

- **As built:** deleted `/api/admin`, `/api/admin/status`, `/api/invitations` (GET/POST), `/api/invitations/bulk` and the `requireCurrentEvent()` bridge. `/api/invitations/[id]` keeps only the PIN guest's GET/PATCH, guarded by the new `requireGuest()` (account sessions get 401; hosts use `/api/events/...`). Middleware now covers `/dashboard` and `/api/events` for accounts and `/api/invitations` for guests only; `/admin` is redirected by `next.config.ts` before middleware runs. The tenant isolation policy dropped the deleted routes and accepts 401 for the guest route.

### ✅ T-312b · Remove `ADMIN_EMAIL` · S

- Remove the env var (`env.ts`, `vitest.config.mts`, `docker-compose.yml`, `DEPLOYMENT.md`), `isAdminEmail` / `requireAdminUser`, and the account page's email lock and `isAdmin` prop; nothing after T-312a needs it. The seed and the T-303 backfill read `ADMIN_EMAIL` as their own input and keep doing so. Collapse the tenant isolation test's two attackers into one.
- **As built:** as above. With email configured, every account can now change its email on `/account`. The seed is documented as an optional way to create an account; `ADMIN_EMAIL` stays only as its (and the backfill's) input.

### ✅ T-312c · Stop writing `eventDate` / `venue` · S

- Make both columns nullable and stop copying the event's date and venue into them in `invitation.repo.ts`. Deploy this before T-312d: the old container keeps writing them until it's replaced, which nullable columns allow.
- **As built:** migration `20261030090000_make_legacy_invitation_columns_nullable` only drops the NOT NULL constraints (instant, no rewrite). Checked that the previous release's insert (with both columns) and this release's (without) both succeed on the migrated schema. `createInvitation` now only needs the event's id.

### ✅ T-312d · Drop `eventDate` / `venue` · S

- Drop the two columns, and delete the finished T-303 backfill (`prisma/backfill-wedding-event.ts`, `src/server/backfill/`, `db:backfill-wedding`). Deploy after T-312c is live.
- **As built:** migration `20261030100000_drop_legacy_invitation_columns` refuses to run if the database has invitations and T-312c's migration finished under 10 minutes ago (i.e. both arrived in one deploy, while the previous release may still be writing the columns); fresh databases pass straight through. The backfill and its `DEPLOYMENT.md` section are deleted.

---

## Phase 4 — Remove hard-coded content / theming

### ✅ T-401 · Event content fields · S

Add to `Event`: `hostNames`, `headline`, `tagline`, `familyLines` (JSON), `dressCode`, `colorPalette` (JSON), `coverImageUrl`, `notes`.

- **Files:** ~3
- **As built:** the text fields are nullable; `familyLines` (`[{ name, detail? }]`) and `colorPalette` (`[{ name, hex }]`) are `JSONB NOT NULL DEFAULT '[]'`, so "unset" is an empty list rather than Prisma's `DbNull`/`JsonNull`. Their zod shapes live in `src/lib/event-content.ts` (client-safe, for T-402's form and T-403's page). `eventRepo` now returns its own `Event` type with those two fields typed, parsing them on every read; a stored value that doesn't match reads as `[]` rather than breaking the page. `hostNames` empty means "use the title"; `headline` empty means "use the type's wording" (T-407). Nothing reads the fields yet.

### ✅ T-402 · Event settings page · M

`/dashboard/events/[eventId]/settings`, a form to edit all the event fields.

- **Depends on:** T-401
- **Files:** ~6
- **As built:** `PUT /api/events/[eventId]` (owner only, via `requireEventOwner`) replaces the event's settings: the form sends every field, and blank or missing optional ones are cleared (`updateEventSchema`, which shares the title/type/date/zone/deadline rules with `createEventSchema`). The slug can't be edited, since shared links and QR codes point at it. `coverImageUrl` isn't on the form: the CSP only allows images from `'self'`, so it waits for T-406's upload. The page is server-rendered: it checks ownership itself (it loads the event; the layout check isn't enough on its own) and prefills dates on the event's clock with the new `utcToZonedLocal()`. Families and colours are add/remove lists, and fully empty rows are dropped on save. The new event form's type list, select style and error mapping moved to `src/components/events/event-form.ts`. The dashboard header has a Settings button, and the tenant isolation test covers the route and the page.

### ✅ T-403 · Public event page reads from DB · M

Replace the hard-coded `src/app/page.tsx` with `/e/[slug]`. The hero, details, countdown, and footer receive the `event` as props. Remove the names, date, and colors from `src/components/home/*`.

- Show dates and times in the event's `timezone`, not the viewer's (today the invite, success and edit pages format in the browser's zone).

- **Depends on:** T-401
- **Files:** ~10
- **As built:** `/e/[slug]` is public (outside the middleware matcher) and 404s for an unknown slug. The hero splits host names written as "A & B" or "A and B" into the two-name layout with a monogram, and shows anything else as written. The hero uses the title when `hostNames` is empty and "You're invited to celebrate" when `headline` is empty (until T-407). The fixed church and reception cards are now a "when" card (with the RSVP deadline) and a "where" card. Dress code, colours of the day and notes ("Good to Know") only appear when set. The countdown counts to `event.date`. The theme colours are still the fixed brand palette (T-405). `/` redirects to `/dashboard` (signed-out visitors land on `/login`) until T-409. Invitations now carry `eventTimezone`, and the guest invite, success and edit pages format with the new `formatEventDate()` / `formatEventTime()` / `formatEventDateTime()`. Any event is public to anyone who knows or guesses its slug, which comes from the title.

### ✅ T-404 · Dynamic metadata · S

Use `generateMetadata` on `/e/[slug]` (title, description, OG image). Make the root `layout.tsx` metadata generic.

- **Files:** ~3
- **As built:** the title is the host names (or the event title), and the description is the tagline plus when and where, on the event's clock. The OG image is generated per event by `src/app/e/[slug]/opengraph-image.tsx` (`next/og`, 1200×630, no storage needed). Next adds it to `og:image` and `twitter:image` as an absolute URL from `BETTER_AUTH_URL`. Event pages are `noindex, nofollow`: anyone with the link can open them, but search shouldn't list hosts' dates and venues. The page, its metadata and the image share `src/server/events/public-event.ts`, and React `cache` keeps it to one query per page render. The root layout is "Attendly" with a `%s · Attendly` title template. An unknown slug's metadata says only "Event not found". Checked in a running dev server: tags, a 200 PNG, and a 404 for an unknown slug.

### ✅ T-405 · Theme presets · M

Store `theme` on `Event` (accent color, font pairing). Apply it with CSS variables at the event page root. Start with 3–4 presets, with `#C07A54` as the default.

- **Files:** ~8
- **As built:** `Event.theme` is a preset id (`TEXT NOT NULL DEFAULT 'terracotta'`), not an enum, so adding a preset needs no migration. An id that's no longer in the code reads as the default. `src/lib/themes.ts` has four presets: Terracotta (the original look), Sage garden, Midnight navy and Blush. Each has nine colour roles and a heading/body font pair. `themeStyle()` sets them as `--event-*` variables on the `/e/[slug]` root, and the `src/components/home/*` components read those variables instead of hex values. White text on each accent is at least as readable as on the original. Playfair Display and Montserrat are self-hosted with `next/font` and not preloaded, so a page only downloads the fonts its theme uses (CSP unchanged). The settings page has a theme picker (swatches, keyboard focus ring), and the generated preview image (T-404) uses the theme's colours.

### ✅ T-406 · Cover image upload · M

Upload to S3, R2, or UploadThing and store the URL. Validate size and type.

- **Files:** ~6
- **As built:** images are stored in Postgres (`event_images`, `bytea`, cascading from the event) rather than S3, R2, UploadThing or a disk volume. That means no new paid service, no volume (a Railway volume would mean root-owned mounts and downtime on every redeploy), images are included in database backups, and deleting an event or account deletes its covers. Storage goes through `imageRepo` (`src/server/repositories/image.repo.ts`), so moving to S3/R2 later changes only that plus a one-off copy. `POST /api/events/[eventId]/cover` (owner only, multipart `file`) refuses bodies over 5 MB, decodes with sharp and accepts only JPEG/PNG/WebP by content (an SVG or GIF labelled as a PNG is refused). It refuses decompression bombs (40 MP limit), applies the photo's orientation, resizes to at most 2000px wide and re-encodes as WebP, which drops EXIF including GPS. The new image, the event's `coverImageUrl` (`/uploads/<uuid>.webp`) and deleting the previous image happen in one transaction. `DELETE .../cover` clears the cover. `GET /uploads/[file]` serves images by id with immutable caching (a new cover gets a new id), so each visitor's browser fetches an image once. The settings page uploads and removes straight away (separate from Save), and `/e/[slug]` shows the cover as a banner above the hero. Because images are same-origin, the CSP is unchanged. Not done: covers in the generated preview image. Move to object storage if images reach tens of thousands or traffic gets heavy.

### ✅ T-407 · Copy by event type · S

Wedding, birthday, and corporate events get different default wording ("Solemnly request…" vs "You're invited to…").

- **Files:** ~4
- **As built:** `src/lib/event-copy.ts` holds each type's wording (`copyFor(type)`, unknown types read as OTHER): the event page headline when the host leaves it empty, the countdown label, the subtitle on a guest's invitation (it said "Wedding Celebration" for every event), and the share email/WhatsApp text on the invite success page (it said "our wedding"). Invitations now carry `eventType` alongside `eventTimezone`. The settings page's headline placeholder shows the type's default, which is what guests see while it's empty. The generated invite image's wording is left for T-408.

### ✅ T-408 · Generated invite image uses event data · S

Update the image generation in `utils.ts` (names, date, venue, colors) to read from `Event`.

- **Files:** ~3
- **As built:** moved out of `utils.ts` into `src/lib/invitation-image.ts`. `invitationCardContent()` (pure, unit-tested) decides what's on the card: a monogram for a wedding couple, otherwise the names written out; date and time on the event's clock; the type's invitation and closing wording (T-407); venue name and address; colours of the day; and the tagline in place of the hard-coded hashtag, all in the event's theme colours (T-405). Sections the event doesn't have are left out. The canvas now sizes itself to what it draws (drawn on a scratch canvas, then cropped) instead of a hand-kept height sum. The event dashboard layout provides the event's card details through `EventCardProvider` / `useEventCard()`, so the invitations table and invite success page need no extra request, and saving settings refreshes it. Also fixed: a non-wedding title containing "and" was shown as a couple ("Acme Gala and Awards Night" → "A & A") on the event page hero too; couples are now weddings only, with at most three words a side. Checked by rendering cards with a Node canvas.

### ✅ T-409 · Product landing page at `/` · M

Marketing page: what it is, how it works, sign-up CTA.

- **Files:** ~6
- **As built:** `/` is a landing page (it redirected to `/dashboard`): a hero with a sample invitation drawn in HTML (a made-up couple and a fake QR pattern, so there's no image to keep up to date), what the product does today, four "how it works" steps, a closing call to action and a footer, in `src/components/landing/`. Visitors get "Create your event" (`/signup`) and "Log in"; signed-in hosts get "Go to your events" (`/dashboard`) instead. Like middleware, it only checks that the session cookie is present, and `/dashboard` sends a stale cookie to `/login`. It makes no pricing claims, since billing is Phase 9.

### ✅ T-410 · Link to the public event page from the dashboard · S

Hosts had no way to find or share their event page (`/e/[slug]`, T-403): nothing in the app showed the slug.

- **Files:** ~4
- **As built:** the event layout shows a bar above every page of an event's dashboard (dashboard, settings, create/edit/bulk) with the page's path, **View** (opens it in a new tab) and **Copy link** (copies the full URL from the browser's origin, and says so if the clipboard is refused). It's not on the `/dashboard` events list, whose cards are already links. The tenant isolation test checks the owner's layout includes it; other accounts still get a 404 before anything renders.

---

## Phase 5 — Guest tickets & door check-in

An invitation is a ticket. The guest's link and QR code only show their invitation; they can't confirm or check themselves in. At the venue, the host or a door helper scans the QR code and admits the guest, and each invitation admits at most its number of people (the guest plus their plus-ones). If a guest sends their QR code to a friend outside after going in, the scan shows "Already checked in" with the time and who admitted them. Door helpers get a check-in link that does nothing else, so the host never shares their password or the dashboard.

Online RSVP (guests confirming or declining before the event) is out of scope for now; see T-911.

The original wedding has passed, so no live event depends on the shared PIN flow while these tickets land. Until T-508 removes it, the PIN flow keeps working for QR codes made before T-503.

### ✅ T-501 · Per-invitation `accessToken` · S

Add `accessToken` (unique, random 32 bytes, base64url) to `Invitation`. Backfill existing rows. Generated on create (single and bulk).

- **Files:** ~3
- **As built:** `newAccessToken()` in `invitation.repo.ts` (`randomBytes(32)`, base64url, 43 characters) is set by `createInvitation`, which bulk creation also goes through. The migration backfills existing rows in SQL with the same format, from two `gen_random_uuid()` values (cryptographically random, no `pgcrypto` needed), then makes the column `NOT NULL` and unique. API responses are built field by field (`convertToInviteDetails`, `getAdminInvitations`), so the token stays out of them; a test checks every read and write function. Nothing uses the token yet (T-502).

### ✅ T-502 · Read-only guest ticket page `/e/[slug]/i/[token]` · M

Look up the invitation by token and the event by slug (a token from another event is a 404). The token is the credential, so there's no PIN. The page shows the guest's name, how many people it admits, the date and time (event time zone), the venue, the QR code and "Show this QR code at the entrance", in the event's theme. It has no confirm, decline or check-in buttons. A cancelled invitation (`RESCINDED`) says so instead of showing the QR code.

- `noindex` and `Referrer-Policy: no-referrer`, so the token doesn't leak to search engines or other sites.
- **Depends on:** T-501, T-403
- **Files:** ~6
- **As built:** `src/app/e/[slug]/i/[token]/page.tsx` looks the event up by slug, then the invitation by `invitationRepo.getTicket(eventId, token)` (name, plus-ones and status only); a token that isn't 43 base64url characters is a 404 without a query. The QR code is generated on the page from the ticket's own URL (`absoluteUrl()`, now shared with `generateQRCode`); stored codes and invitation images still point at `/invite/[id]` until T-503. Declined and cancelled invitations get a message instead of the QR code; until check-in (T-504), a `CONFIRMED` invitation shows its ticket like a pending one. The page title has the event, not the guest's name, so a shared link preview doesn't show it. `Referrer-Policy: no-referrer` comes from `next.config.ts` for these URLs and a `<meta name="referrer">` tag. The theme fonts moved to `src/app/e/[slug]/fonts.ts`, shared with the event page.

### ✅ T-503 · QR codes encode the ticket link · S

New QR codes, the downloaded/shared invitation image and the success page point to `/e/[slug]/i/[token]`. Regenerate codes for existing invitations.

- **Depends on:** T-502
- **Files:** ~4
- **As built:** QR codes aren't stored any more. Owner reads and writes in `invitation.repo.ts` return `ticketUrl` and a QR code made from the slug and token on every read (`ticketPath()` + `generateQRCode(path)` in `utils.ts`), so there was nothing to regenerate and a domain change can't leave stale codes. The migration makes `qrCode` nullable and clears it (the old codes pointed at `/invite/[id]`), keeping the column so the previous release still runs after a rollback; T-508 drops it. The invite success page shares, copies and opens the ticket link; the dashboard table and invitation images use the new codes. The PIN guest reads (`getInvitationForGuest`, `updateRsvpStatusForGuest`) return no ticket link or QR code, since a PIN guest can read any invitation by id.

### ✅ T-504 · Check-in model and API · M

Add `admittedCount` (default 0) to `Invitation` and a `CheckIn` table (invitation, event, count, time, who: the host's user id or a door link from T-506) as the audit trail. `POST /api/events/[eventId]/check-in` (owner only) takes the scanned token and how many people are entering.

- One conditional update, so two helpers scanning the same code at the same moment can't admit more than allowed: admit only if the invitation is in this event, isn't `DECLINED`/`RESCINDED`, and `admittedCount + count <= plusOne + 1`.
- Results: admitted (name, now X of N), already full (when and by whom, from the last `CheckIn`), not valid (cancelled or declined), not found (unknown token or another event's).
- Checking in sets the status to `CONFIRMED`, so the dashboard's "confirmed" keeps meaning "arrived", as it did with the PIN flow. Revisit when online RSVP lands (T-911).
- **Depends on:** T-501
- **Files:** ~7
- **As built:** `checkInRepo.checkIn(eventId, token, count, by)` (`src/server/repositories/check-in.repo.ts`) reads the invitation for the result message, then admits with one raw SQL `UPDATE … WHERE "admittedCount" + n <= "plusOne" + 1 AND status NOT IN (DECLINED, RESCINDED)`. If a simultaneous scan got there first, the update matches nothing, nothing is written, and it reads again (up to 3 times), so the result reflects the other scan. The `CheckIn` row is written in the same transaction. Without `count`, everyone left on the invitation is admitted. The route takes `{ code, count? }`, where `code` is whatever the QR code held: `ticketTokenFrom()` in `utils.ts` accepts a ticket URL on any host or the bare token, and anything else is `not_found`. Responses always carry a `result`: `admitted` 200, `full` / `too_many` / `not_valid` 409, `not_found` 404. `CheckIn.checkedInByUserId` is set null if the account is deleted; T-506 adds the door link column. Tests cover concurrent scans (10 at once admit once; they fail if the SQL guard is removed), and the tenant isolation test also scans a victim's ticket through the attacker's own event.

### ✅ T-505 · Check-in scanner screen in the dashboard · M

`/dashboard/events/[eventId]/check-in`: the camera scanner (`html5-qrcode`, as the current home page scanner uses) calls the T-504 API. A full-screen result in green or red shows the guest's name and "Admits N"; when more than one person can enter, the helper picks how many are entering now (default: everyone left). Then "Scan next". If the camera is unavailable, paste or type the code.

- Shared result and scanner components, reused by the door helper screen (T-507).
- **Depends on:** T-504
- **Files:** ~6
- **As built:** `src/components/check-in/`: `QrCamera` (html5-qrcode, back camera, reports one code and stops when unmounted) and `CheckInFlow` (takes the API `endpoint` and the event's time zone, so T-507 reuses it with the door link's endpoint). To ask how many are coming in before anyone is admitted, the API gained `preview: true` (`checkInRepo.preview()`, result `ready`), sharing its lookup with the admit path. A scan previews; with one place left it admits straight away, otherwise the helper picks a count (default: everyone left). Results are a full-screen green or red screen with a vibration; the wording for each result is `checkInMessage()` in `src/lib/check-in.ts` (unit-tested), along with the response types. Without a camera, the helper pastes or types the ticket link or code. The page is a "Check in" button in the dashboard header; admitting invalidates the event's RTK Query tags. The header's buttons now wrap on phones (they overflowed the screen).

### ✅ T-506 · Door helper links: create, name, revoke · M

A `DoorLink` table: event, name ("Ben, front gate"), the SHA-256 hash of a random token (the token itself is shown once), created, revoked, expires (default: the day after the event). On the event dashboard the host creates a link, copies it, sees each link's check-in count, and revokes it. Owner-only API under `/api/events/[eventId]/door-links`.

- **Depends on:** T-504
- **Files:** ~7
- **As built:** `door_links` (`DoorLink`) stores the SHA-256 of a random 32-byte token; `POST /api/events/[eventId]/door-links` returns the link's URL (`/door/<token>`, the T-507 page) once, and the list and revoke responses never include it. `doorLinkRepo` (`src/server/repositories/door-link.repo.ts`) is scoped by event like the other repositories: revoking another event's link is a 404 even for the same host. Revoking (`DELETE …/door-links/[linkId]`) sets `revokedAt` and keeps the row, so past check-ins still name who admitted whom; `CheckIn.doorLinkId` (set null on delete) records it. Links expire a day after the event starts, or a day from now for an event already under way or past (`defaultDoorLinkExpiry()`); there's no custom expiry yet. The host manages them at `/dashboard/events/[eventId]/door-helpers`, linked from the check-in page, with each link's count of people checked in. RTK Query hooks and a `DoorLinks` tag are in `eventInvitationApi.ts`. Both routes are in the tenant isolation test, which now gives the victim a door link too.

### ✅ T-507 · Door helper scanner `/door/[token]` · M

No sign-in: the link is the credential, and it can only check people in for its event. The page shows the event's name and the T-505 scanner; `POST /api/door/[token]/check-in` runs the same check-in as T-504, recording the link as who admitted the guest. A revoked or expired link shows "This check-in link no longer works; ask the host for a new one". No guest list, search or other data, `noindex`.

- Add the new routes to `ROUTE_POLICY` in the tenant isolation test (a link must not check in another event's guests).
- **Depends on:** T-505, T-506
- **Files:** ~6
- **As built:** `doorLinkRepo.findByToken()` hashes the token and answers active, inactive (revoked or expired) or unknown. `/door/[token]` shows the event's names, "Checking in as <link name>" and the T-505 `CheckInFlow`; an inactive link shows "This check-in link no longer works", an unknown one is a 404. Both check-in routes now call `scan()` (`src/server/check-in/scan.ts`), which parses the body and previews or admits within one event; `checkInRepo` takes `{ userId }` or `{ doorLinkId }`, and "already checked in … by" names the link for helper check-ins. A revoked, expired or unknown link gets `{ result: "link_inactive" }` (403), which the scanner shows as a red screen, so a helper whose link is revoked mid-shift finds out on their next scan. The page sends `Referrer-Policy: no-referrer` (`next.config.ts`) and is `noindex`. The tenant isolation harness gives the attacker a door link for their own event and scans the victim's ticket with it.

### ✅ T-508a · Remove the shared PIN flow · M

Split from T-508 (about 35 files). Delete `invite-pin/`, `api/invite/verify-pin`, the guest cookie logic in middleware, `invite/[id]/`, `api/invitations/[id]/`, the PIN guest endpoints in `invitationApi.ts`, the scanner on the public event page (door check-in replaced it), and `invitationRepo.getInvitationForGuest` / `updateRsvpStatusForGuest` (T-306), the last unscoped invitation queries.

- **Depends on:** T-503, T-507
- **Files:** ~20
- **As built:** middleware now only covers `/dashboard` and `/api/events`: a session cookie or a redirect to `/login` (401 for the API). `invitationApi.ts` keeps the slice (base URL, tags) with no endpoints of its own; everything is injected from `eventInvitationApi.ts`. `invitationRepo`'s update always returns the ticket link now that only owners call it. `InviteNotFound` and `InvitePageProps` went with the invite page. Old `/invite/<id>` and `/invite-pin` URLs are now 404s (the original wedding is over, and its QR codes pointed there). The guest-token code itself (`session.ts`, `guards.ts`) and the `INVITE_PIN` / `AUTH_SECRET` env vars are unused from here and removed in T-508b.

### ✅ T-508b · Remove the guest token code, PIN env vars and `qrCode` column · S

- Delete `src/server/auth/session.ts` (the T-101 token code, used only by guest tokens) and `src/server/auth/guards.ts` (`requireGuest()`), with their tests; the remaining tests that sign tokens go with them.
- Remove the `INVITE_PIN` and `AUTH_SECRET` env vars (`env.ts`, tests, `docker-compose.yml`, `DEPLOYMENT.md`); Better Auth has its own `BETTER_AUTH_SECRET`.
- Delete `public/free-qr.png` (only the removed scanner used it).
- Drop the unused `invitations.qrCode` column (nullable since T-503).
- **Depends on:** T-508a
- **Files:** ~15
- **As built:** also deleted `src/server/auth/compare.ts` (the constant-time PIN comparison, unused once the PIN went). `getEnv()` no longer knows `AUTH_SECRET` or `INVITE_PIN`, and a deployment that still sets them keeps starting (tested), so removing them from the host's env can happen any time. The events API test still checks that an old `invite_token` cookie gets a 401. The migration drops `invitations.qrCode`; since T-503 nothing reads or writes it, so a rollback to T-503 or later still works.

### ✅ T-509 · Check-in dashboard: arrived vs expected · S

On the event dashboard: people admitted vs expected, invitations checked in, the latest check-ins (who, when, by whom), and an undo for a check-in made by mistake (host only).

- **Depends on:** T-504
- **Files:** ~5
- **As built:** a "Check-ins" card on the event dashboard (`src/components/admin/check-in-panel.tsx`), refreshed every 30 seconds while open since helpers check people in from their own phones: people in vs expected (guest + plus-ones on invitations that aren't declined or cancelled) with a progress bar, invitations checked in, and the 10 latest check-ins with the time and who admitted them (host or door link), each with Undo. `GET /api/events/[eventId]/check-ins` returns `{ summary, recent }` (`checkInRepo.summary()` / `.recent()`); `DELETE …/check-ins/[checkInId]` (`checkInRepo.undo()`) deletes the check-in and takes its people off `admittedCount` in one transaction, so the ticket admits them again; once nobody on the invitation is in, a `CONFIRMED` status goes back to `PENDING`. Door helpers can't undo. Every invitation write (`staleAfterWrite`) also refreshes the card, since plus-ones change who's expected. Both routes are in the tenant isolation test, whose victim now has a check-in.

### ✅ T-510 · "Add to calendar" (ICS) on the ticket page · S

- **Depends on:** T-502
- **Files:** ~3
- **As built:** an "Add to calendar" link on valid tickets downloads `/e/[slug]/i/[token]/calendar.ics`, built by `toIcs()` (`src/lib/ics.ts`: RFC 5545 escaping, CRLF, lines folded at 75 bytes without splitting characters, times in UTC). The entry is about the event, not the guest: the names or title, the venue, and the ticket's link in the URL and description so the guest can open their QR code from the calendar. Its UID is the invitation id, so downloading again updates the entry. Events have no end time yet, so entries last three hours. Declined, cancelled and unknown tickets are 404s; responses are `Cache-Control: private, no-store` since they carry the ticket link. The ticket lookup moved to `getGuestTicket()` in `src/server/events/public-event.ts`, shared by the page and the file. No Google Calendar link: it would put the ticket link in a Google URL.

---

## Phase 6 — App redesign

Replace the plain look with the "Admit One" design: the ticket is the main visual idea, with notched cards, tear lines and mono labels, on ink and paper with ember and lime accents. Hosts get a more interactive app, and the door scanner gets a clearer full-screen answer. Guest pages keep each host's theme.

**Design reference:** the [Attendly Redesign canvas](https://claude.ai/artifact/CvNvBPaDHDmbCG8esViPUX), a clickable prototype of every screen. It's private until shared from its Share menu. Its guests and numbers are samples.

These rules apply to every ticket in this phase:

- **No feature is lost.** The prototype leaves out some things the app does today. Where a ticket lists one, keep it and style it to match.
- **Wording stays unless a ticket changes it.** Door results stay in `src/lib/check-in.ts`, and event-type wording stays in `copyFor()`.
- **Motion is CSS only**, with no animation library, and every animation stops under `prefers-reduced-motion`.
- **App screens use the tokens from T-601. Guest pages use `var(--event-*)`**, as they do today.
- **Controls are real elements**, at least 44px tall, and text meets 4.5:1 contrast.
- Pages change one at a time, so old and new screens sit side by side until the phase finishes. `main` stays deployable throughout.

Order: T-601 to T-604 come first. After that, the screens can land in any order their dependencies allow. T-615 removes the old pages once their replacements are in, and T-622 closes the phase.

### ✅ T-601 · Design tokens, fonts and brand assets · M

Add the design's tokens to `globals.css` with Tailwind 4's `@theme`: Ink `#16141D`, Paper `#F6F4EF`, Card `#FFFFFF`, Line `#E3DFD6`, Slate `#5F5B68`, Ember `#FF6A3D` (ink text on it, never white), Lime `#CDF25C` and Danger `#B3261E`. Load Bricolage Grotesque, Instrument Sans and DM Mono with `next/font`, which self-hosts them, so the CSP doesn't change.

- Inter goes: the app's body font becomes Instrument Sans, and so does the `inter` body font in `themes.ts`.
- Set the body background from the token, not the inline `#FFF9F4` in `layout.tsx`. Remove the unused legacy colour variables from `globals.css`, including the blue focus ring.
- Add a global `prefers-reduced-motion` rule.
- New favicons in `public/`, and the auth email link in `auth-emails.ts` moves off `#C07A54`. Ember fails contrast as link text on white, so use Ink.
- **Files:** ~10
- **As built:** tokens are in an `@theme` block, so `bg-ink`, `text-slate`, `border-line`, `font-display` and `font-mono` are real utilities. `font-sans` is Instrument Sans. Only Instrument Sans is preloaded; Bricolage Grotesque and DM Mono load when a page uses them, so guest pages don't download them. The focus ring is an ink outline with a paper halo, so it shows on light and dark surfaces. `.font-inter` stays as an alias for the body font, because removing it touches 16 files of pages that are about to be rebuilt; T-622 removes it. The inline `fontFamily: "Inter"` on the create and edit pages had to go now, or they'd fall back to the browser's default font. Favicons, including `src/app/favicon.ico`, are an ember ticket on an ink tile.

### ✅ T-602 · Shared UI components · M

Build the pieces every screen reuses, in `src/components/ui/`:

- `Button`: primary (ember), secondary (ink), outline and danger, replacing the blue and `attendly` variants in `src/components/button.tsx` and updating its callers.
- `TextField`, moved from `src/components/auth/` and restyled.
- `StatusChip`: colour, icon and label for each RSVP status, replacing `getTableStatusColor()`. Status is never shown by colour alone.
- `TicketCard`: the notches and dashed tear line, horizontal or vertical. The notch colour comes from a prop, since it has to match what's behind the card.
- `SegmentedControl`, used for tabs and switches.
- `SidePanel`: built on `<dialog>`, so it traps focus, closes on Escape and returns focus when it closes.
- `Toast`: announced with `role="status"`.

- **Depends on:** T-601
- **Files:** ~20
- **As built:** all in `src/components/ui/`, with tests in `ui.test.ts`. `buttonClasses()` gives a link the button's look. The old custom-style `Button` props are gone; the gray `secondary` callers became `outline`, and `attendly` became `primary`. To stay under the file limit, `src/components/button.tsx` and `src/components/auth/text-field.tsx` re-export the new ones, so importers didn't have to change. `TicketCard` takes CSS colours, so guest pages can pass `var(--event-*)`. `SidePanel` unmounts its children when closed, so each opening starts fresh; its focus trap, Escape, focus return and backdrop click were tested in Chrome, since `<dialog>` doesn't run in the Node test setup. `Toast` stays mounted so its live region exists before a message arrives, and clears itself after 6 seconds. Added a `sand` colour token (`#E9E5DB`) for tracks, switches and the pending chip, and `animate-pop` and `animate-panel-in`.

### ✅ T-603 · Fix theme accent contrast · S

White text on two theme accents falls short of 4.5:1. Change terracotta's accent from `#C07A54` to `#A5613D` and sage's from `#5E7F5E` to `#56755A` in `themes.ts`, and update the two assertions in `event-page.db.test.ts`.

- Events store a preset id, so existing events change with no migration. Link previews and invitation images follow, since both read the theme.
- **Files:** ~4
- **As built:** white on the accent goes from 3.41 to 4.80 for terracotta and from 4.49 to 5.14 for sage; navy and blush already passed. `themes.test.ts` checks all four, both under white text and as text on the page background, so a new preset can't fall below 4.5:1. The event page test's expected accent changed with it.

### ✅ T-604 · App header and event navigation · M

The dark header for signed-in pages: the logo, Account and Log out. The event layout adds the event's type, date and venue, its title, days to go, Copy event link, Add guests, and tabs for Overview, Scanner, Door helpers and Settings. Each tab is its own route, as today.

- Add `daysUntil(date, timezone)` to `src/lib/timezones.ts`, counting on the event's clock, with unit tests. T-608 uses it too.
- Replaces `DashboardHeader` and `EventPageLink`. Add guests can link to the existing create page until T-614.
- `VerifyEmailBanner` becomes the lime bar, shown under the same conditions as now.
- **Depends on:** T-602
- **Files:** ~16
- **As built:** `src/app/dashboard/layout.tsx` now owns the sign-in check, `VerifyEmailBanner` and `AppHeader` for every dashboard page, so the new event form gets them too; `/account` renders `AppHeader` itself. `AppHeader` is a server component that logs out with a server action, and its logo goes to `/dashboard`. `EventHeader` (`src/components/admin/event-header.tsx`) replaces `DashboardHeader` and `EventPageLink`, keeping the View page link and the copy failure message. It also has a temporary Upload a list link, since `DashboardHeader` held the only link to bulk upload. Pages without a tab, like adding a guest, highlight Overview. `daysUntil()` compares calendar days on the event's clock, and the header shows "Today" on the day and "3 days ago" afterwards. `EVENT_TYPE_LABELS` moved to `event-copy.ts`, shared with `/dashboard`. Pages under the tabs lost their cream background so the active tab joins the page.

### ✅ T-605 · Landing page · M

Rebuild `src/components/landing/` from the prototype: the dark hero, the ticket that restyles by event type and tilts with the pointer, four feature tiles, the interactive "How it works" and the closing call to action.

- Add "Check-in at the door" as the fourth feature tile, in place of "Any kind of event", which the hero's event type switch now shows.
- Signed-in hosts keep "Your events" and "Go to your events".
- The tilt only runs on devices with a fine pointer. The sample QR code stays fake, so nobody scans it.
- No new claims, numbers or testimonials. "Track replies" labels its counter as sample data.
- **Depends on:** T-602
- **Files:** ~9
- **As built:** the hero is a client component, since the event type switch and the ticket sit in different columns; it's still rendered on the server. `how-it-works.tsx` holds the steps, and `sample-qr.tsx` draws the fake code. Sample ticket colours come from `THEMES`, so they follow the presets. The tilt checks `(pointer: fine)` and reduced motion when the pointer moves, and the sample reply counter doesn't run under reduced motion. Added `mist` and `graphite` tokens for text and raised surfaces on ink, and `light` and `ghost` `Button` variants for dark backgrounds. Use a variant rather than overriding colours through `className`: `cn()` only joins classes, so which one wins depends on CSS order, and an override left the Sign up button ink on ink.

### ✅ T-606 · Sign-in, sign-up and password screens · M

The split layout with the form on one side and the stacked tickets on the other, for `/login`, `/signup`, `/forgot-password` and `/reset-password`. These stay separate routes: the Log in / Sign up switch is links, not client state.

- Add show/hide password, and an 8-character progress hint on sign-up and reset.
- Keep: Google sign-in hidden when it isn't configured, the reset page's `?error=` state, and the current error messages.
- The art panel stacks below the form on phones.
- **Depends on:** T-602
- **Files:** ~11
- **As built:** `AuthCard` is now the split layout, keeping its name so importers didn't change, with `subtitle` and `switcher` props. `PasswordField` (`src/components/auth/password-field.tsx`) adds show/hide to any password input, and `showProgress` adds the 8-character hint. `TextField` gained `trailing` and `hint`; the hint is linked to the input for screen readers. Google moved above the form, and "Forgot your password?" moved under the password field. Headings follow the prototype ("Welcome back", "Create your account"), but the prototype's sign-up line about a verification email is left out, since it isn't true when email isn't configured. `FormError` and `SubmitButton` are shared, so the new event, settings and account pages pick up their new style.

### ✅ T-607 · Reply counts for the events list · S

Event cards show "86 of 120 replied". Add `eventRepo.listByOwnerWithReplies(ownerId)`, which returns each event with `invited` and `replied` (invitations that aren't `PENDING`). Use one grouped query, not one query per event.

- Tests cover the counts, an event with no invitations, and that only the owner's events come back.
- **Files:** ~2
- **As built:** the events and one `groupBy` on event and status run together, whatever the number of events; a test checks that. `RESCINDED` counts as replied, matching the dashboard's "total minus pending". Nothing calls it until T-608.

### ✅ T-608 · Your events page · M

Ticket cards with a tear-off stub showing days to go, on `/dashboard`: the type, title, date, venue and reply progress. Search and an Upcoming / Past switch run in the browser, since a host's events are already all loaded. Past events show "days ago".

- The card's colour strip is the event's theme accent, not a colour per event type.
- An event with no invitations shows no progress bar.
- Keep the empty state for hosts with no events. Add one for a search with no matches.
- **Depends on:** T-604, T-607
- **Files:** ~4
- **As built:** the page prepares each card on the server and `EventsList` (`src/components/admin/events-list.tsx`) handles the switch and search. An event happening today counts as upcoming and its stub says "Today". The list opens on Past when nothing is coming up, and past events run most recent first. Dates use the existing long format, not the prototype's short one.

### ✅ T-609 · New event wizard · M

Turn `/dashboard/events/new` into three steps (kind, details, look) beside a live phone preview built from `themes.ts` and `copyFor()`. The preview shows the page address that will be generated from the title.

- `POST /api/events` gains an optional `theme`, defaulting to terracotta, and `createEventSchema` validates it. Add an API test.
- Keep the RSVP deadline field, which the prototype leaves out, and the time zone default.
- A server error on a field returns the host to the step holding that field.
- After creating, the event page starts at the top. Since T-604 both pages share the dashboard layout, so Next keeps the form's scroll position and the header starts off-screen.
- **Depends on:** T-602, T-603
- **Files:** ~10
- **As built:** `EventPreview` uses the real `themeStyle()`, theme fonts and `copyFor()`, so it shows what guests will get. `slugify()` moved from `create-event.ts` to `src/lib/slug.ts` so the preview can use it in the browser. Continue is the submit button until the last step, so Enter in a field moves on and can't create the event early. Title and date are checked before leaving the details step, a field's error clears as soon as it's edited, and focus moves to each step's heading. `firstStepWithError()` picks the step to return to after a server error. The preview has one days-to-go tile rather than the prototype's days, hours and minutes; the real countdown is T-620. `selectClass` is shared, so the settings page picks up the new select style.

### ✅ T-610 · Dashboard replies and check-ins · M

Rebuild the top of the event dashboard: a dark Replies card and a restyled Check-ins panel.

- Replies: the replied count, invitations, guests, and a stacked bar of confirmed, pending and declined (rescinded counts as declined) with a legend. Segments and legend items are buttons; hovering or focusing one shows its count and share. Colours follow the prototype, and every segment has a text label.
- Check-ins: keep the 30-second refresh, the "invitations checked in" line and the existing API. Show the latest check-ins and Undo.
- Undo happens straight away with a toast, instead of `window.confirm`.
- Remove the Status updates card, the counter and the old chart from the page. T-615 deletes the code.
- Replace the page's loading and error screens with ones in the new style, without the blue Retry button.
- **Depends on:** T-604
- **Files:** ~7
- **As built:** `RepliesCard` (`src/components/admin/replies-card.tsx`) takes optional `selected` and `onSelect`. Without them, as here, the bar and legend are plain text with hover detail, so nothing looks clickable before T-612 connects the filter. `metricsRepo` now counts `RESCINDED` in `declinedRsvps`, because those invitations were in no count and the bar didn't add up to the total. `CheckInPanel` scrolls past a few check-ins, keeping all 10, and tells the host if an undo fails. The page no longer rewrites `declined` to `rescinded`, so declined guests show as Declined. The hover detail is `min-h-6`, so the card doesn't jump.

### ✅ T-611 · Filter invitations by status in the API · S

The guest list is paginated on the server, so filtering has to happen there too. `GET /api/events/[eventId]/invitations` gains an optional `status`: `confirmed`, `pending` or `declined`, where `declined` includes `RESCINDED` to match the dashboard's count.

- Add it to the repository function, the query schema and the RTK Query arguments, so each filter caches separately.
- Tests cover each value, status combined with search, pagination totals, and an invalid value.
- **Files:** ~6
- **As built:** `status` takes the dashboard's reply groups rather than raw statuses, so `rescinded` on its own is a 400. `REPLY_GROUP_STATUSES` in `invitation.repo.ts` maps each group to its statuses. Nothing sends `status` until T-612.

### ✅ T-612 · Guest table · M

Rebuild `InvitationsTable`: name, status chip, admits and Open ticket, with debounced search, Previous / Next (10 per page) and Clear filter. Choosing a status in the Replies card (T-610) filters the table. Search or a filter that matches nobody shows a message and a way back.

- The QR code column goes. The code and its download move to the guest panel (T-613).
- Wide tables scroll inside their own box on phones.
- Pass `selected` and `onSelect` to `RepliesCard`, which turns its bar and legend into filter buttons.
- **Depends on:** T-610, T-611
- **Files:** ~6
- **As built:** rows keep plain Download QR and Edit actions until the guest panel arrives, so merging this ticket alone doesn't lose the QR download; the code itself left the table, as planned. The filter and search both go back to page 1, choosing the selected group again clears it, and old rows stay dimmed while a new page or filter loads. `RepliesCard` now gets `selected` and `onSelect`, and its 24px bar has a 44px target.

### ✅ T-613 · Guest panel: ticket, sharing and editing · M

Opening a guest shows a `SidePanel` with their ticket and QR code, and replaces the edit and success pages.

- The guest's name in the table becomes the button that opens the panel, so it's in reach on phones, where the Actions column needs a sideways scroll. Open ticket replaces the row's temporary Download QR and Edit actions (T-612).
- Sharing keeps everything the success page has: copy link, download image, native share, WhatsApp and email (`handleWhatsAppShare` and the `mailto:` link in `content.tsx`), with messages from `copyFor()`.
- Editing: status chips from the prototype, plus name and plus-ones fields, which the prototype leaves out and `edit-invite` has today.
- Saving goes through the existing update mutation, so the counts and table refresh themselves.
- The open guest is in the URL (`?guest=<id>`), so a refresh or a shared link keeps it open.
- **Depends on:** T-612
- **Files:** ~7
- **As built:** `GuestPanel` (`src/components/admin/guest-panel.tsx`) loads the guest by id, so a link to a guest in another event, or one who's gone, says "We couldn't find this guest" and shows nothing else. Opening a guest adds a history entry, so Back closes the panel. WhatsApp and Email are plain links built by `shareLinks()` (`src/lib/share-links.ts`). WhatsApp used to try a native image share first, which saved a file on desktop instead of opening WhatsApp, so that moved to its own Share image button. The success and edit pages stay until T-615, because the create flow still goes through them until T-614.

### ✅ T-614 · Add guests panel · M

A `SidePanel` with One guest and A whole list, replacing the create and bulk upload pages.

- One guest: name, plus-ones and status. Status isn't in the prototype, but the create page has it today. On success, open the new guest in the T-613 panel.
- A whole list: paste CSV or choose a file, then preview the rows. Keep from the bulk upload page: initial status, the CSV format help, the warning for rows that can't be read, and the results for rows that succeeded or failed.
- Add guests in the header (T-604) opens this panel, and the temporary Upload a list link goes.
- **Depends on:** T-613
- **Files:** ~9
- **As built:** Add guests in the header links to `?add=guests`, so it works from any tab and lands on Overview with `AddGuestsPanel` open, like `?guest=`. Paste and file both fill the same text box, so there's one preview. The CSV parser moved to `src/lib/guest-csv.ts` with tests, and now handles the byte order mark Excel adds, which used to turn the header into a guest named "name". It also skips a row with over 50 plus-ones, since the API rejects the whole list over one. `guest-fields.tsx` holds the plus-ones and status fields shared with `GuestPanel`. `SidePanel` only calls `onClose` for a close the user made: closing because `open` went false was clearing the URL, which lost `?guest=` when one panel handed over to the other. The old create and bulk pages are unlinked now, and T-615 deletes them.

### ✅ T-615 · Remove the old pages and dashboard code · S

Delete what the redesign replaced:

- The `create-invite` (and `success`), `edit-invite` and `bulk-upload` pages.
- `invitation-counter.tsx`, `metrics-chart.tsx` and `status-updates.tsx`.
- The Status updates feed: `GET /api/events/[eventId]/status`, `metricsRepo.getRecentStatusUpdates()`, its test, its RTK Query hook and its `ROUTE_POLICY` entry.
- The `src/components/button.tsx` re-export (T-602).
- **Depends on:** T-610, T-613, T-614
- **Files:** ~21
- **As built:** also removes what those deletions left unused: `src/components/qr-code.tsx`, `formatTimeAgo()`, `getStatusColor()`, the `StatusUpdate`, `StatusUpdateSelect`, `EditInviteForm` and `BaseComponentProps` types, and the `EventStatus` cache tag. It's one over the ~20 file limit, and nearly all of it is deletions. Exports that were already unused before this phase, like `formatDate()`, stay out of this PR.

### ✅ T-616 · Event settings · M

Split the 445-line settings form into Details, Invitation page and Theme tabs, with one Save.

- Keep the fields the prototype leaves out: headline, families, cover image upload and removal.
- Theme cards show each preset's real colours and heading font.
- Unsaved changes survive switching tabs. Validation errors mark the tab they're on.
- **Depends on:** T-604
- **Files:** ~13
- **As built:** the form is split into `details-tab.tsx`, `invitation-page-tab.tsx`, `theme-tab.tsx` and `cover-image-field.tsx`, with the state kept in `settings-form.tsx`. Hidden tabs stay mounted, so the cover image, which saves on its own, survives switching. After a rejected save, `firstTabWithError()` picks the tab, it gets a red dot (`invalid` on `SegmentedControl`), and focus moves to the first invalid field, which may be below the fold. Each field's error clears as it's edited. Theme cards use the event's title and date in each preset's real colours and font, which needed `eventFontVariables` on this page. `formatEventDateShort()` is shared with the wizard's preview. The family placeholder no longer uses a real name, and new colours default to the current terracotta.

### ✅ T-617 · Door helpers page · S

Restyle `/dashboard/events/[eventId]/door-helpers`: the create form, the lime "copy it now" card with the link shown once, and the list with Revoke. It stays its own route under the event tabs, not a tab inside Settings as the prototype shows.

- Keep each link's count of people checked in, which the prototype leaves out, and its expiry.
- **Depends on:** T-604
- **Files:** ~2
- **As built:** a restyle with the same behaviour. Revoke keeps its confirmation, because unlike undoing a check-in it can't be reversed, and now says so if it fails: it used to fail silently, leaving a host thinking a link was off. The "Check in guests" back link went, since the event tabs cover it.

### ✅ T-618 · Account page · S

Three cards on `/account`: name, email and password, with the existing behaviour and messages.

- **Depends on:** T-604
- **Files:** ~2
- **As built:** the same three forms in a dark-headed page, three columns on wide screens. Password fields use `PasswordField`, so they gain show/hide, and the new password gets the 8-character hint. A field's error clears as it's edited. Saves use the ink button, keeping one ember action to a screen elsewhere.

### ✅ T-619 · Door scanner · M

Restyle `CheckInFlow` and `QrCamera`, which serve both the host's scanner and `/door/[token]`: a dark full-screen page, a viewfinder with a sweeping line, the how-many step with large plus and minus buttons, and full-screen results that stamp in. Lime with ink text lets people in; red `#C4281C` with white text stops them.

- Keep the vibration, the typed-code fallback and every message in `src/lib/check-in.ts`.
- The "18 let in" count is kept in the browser and counts this device's session only. Door helpers must not get any event data from the server (T-507).
- Style the "This check-in link no longer works" screen to match.
- The prototype's sample ticket buttons aren't built.
- **Depends on:** T-602
- **Files:** ~5

**As built:** `CheckInFlow` now renders the whole page, with `label`, `title`, `back` and `footer` props, and `CheckInResult` is the full-screen answer, also used for a link that no longer works. The host's scanner hides the dashboard headers (`HideOnScanner`), so it's full-screen too; "← Dashboard" goes back. The count is in `sessionStorage` per device and tab (`useLetInCount`). The camera keeps its 240px scan area and the video keeps its shape, so the frame sits exactly over what's read; a landscape video shows as a band inside the viewfinder. Wording stays as it was, so the button says "Admit 3" rather than the prototype's "Admit 3 people".

### ✅ T-620 · Public event page · M

Rebuild `src/components/home/` for phones first: a dark hero with the cover image, large names, a live countdown in seconds, details cards, and colours of the day that show their name when tapped. Everything uses `var(--event-*)`, across all four themes and all event types.

- Handle what the prototype doesn't show: no cover image, names that `splitCouple()` can't split, non-wedding events, and a countdown that has finished.
- Keep family lines, notes, dress code and the custom headline. Hide any section with no content.
- Small text uses `--event-text`, since `--event-muted` fails contrast on these backgrounds.
- The "See a sample ticket" button is a prototype link and isn't built. Guests reach tickets through their personal links.
- **Depends on:** T-601, T-603
- **Files:** ~7

**As built:** The words sit on solid ink below the cover, so any photo stays readable; with no cover the hero is the theme's accent glowing on ink. The heading shrinks until the longest word fits. The countdown renders on the server, shows `countdownToday` from `copyFor()` once the event starts, and goes away the day after, on the event's own calendar (`src/lib/countdown.ts`). The swatches list every name until one is tapped. The date stays in the hero, and the monogram and family lines stay though the prototype leaves them out; family lines are now a card. "Have your ticket?" stays without its button.

### ✅ T-621 · Guest ticket page · M

The ticket on `/e/[slug]/i/[token]` shows the guest, admits line and QR code on the front, and flips to the date, venue, Add to calendar and the event page link.

- The QR code is on the front, so a guest never has to flip it at the door. It always sits on white, whatever the theme.
- The hidden side is `inert`. Under reduced motion it swaps without the flip.
- Declined and cancelled invitations show their message in place of the QR code, and Add to calendar stays hidden for them.
- `noindex` and `no-referrer` stay.
- **Depends on:** T-602, T-603
- **Files:** ~4

**As built:** `TicketFlip` holds both sides in one grid cell, so the card is as tall as its taller side, however long the address. The flip button sits below the card; for declined and cancelled invitations it says "Date and venue", as there's no calendar to add. The date and venue only show on the back, so guests need JavaScript to reach them. `TicketCard` gained `cardColor` for theme colours. The QR code is drawn at twice its display size so it stays sharp on phone screens.

### ✅ T-622 · Error pages and final pass · S

Add `not-found.tsx` and `error.tsx` in the new style; the app has neither, and a 404 is what other accounts see for an event they don't own. Then close the phase:

- No leftover `#C07A54`, `#FFF9F4`, blue or gray classes outside `themes.ts` and test fixtures.
- Remove the `.font-inter` alias (T-601) and any uses left.
- Remove the `src/components/auth/text-field.tsx` re-export (T-602), importing from `src/components/ui/` instead.
- Check every screen at phone width, by keyboard and with reduced motion on.
- On phones the event tabs scroll sideways, so the current tab can be off-screen (Settings, for example). Scroll it into view.
- Update `CLAUDE.md`: stack, brand colours, project structure and the components list.
- **Depends on:** T-605, T-606, T-608, T-609, T-615, T-616, T-617, T-618, T-619, T-620, T-621
- **Files:** ~6

**As built:** `ErrorScreen` is a ticket card on ink, used by `not-found.tsx` and `error.tsx`; it names no event, so a 404 reads the same for a missing event and someone else's. An error in the root layout itself isn't covered, as that needs `global-error.tsx`. Every screen was checked at 320 and 390 wide, by keyboard and with reduced motion. That found three problems, now fixed: `SegmentedControl` overflowed at 320, so its labels wrap; the colour name field in Settings shrank to two letters, so Remove drops to its own line; and "Log in" and "Sign up" wrapped on the landing page. The unused `.attendly-scan-button` and the duplicate `.font-*` rules went from `globals.css` too. The replies bar's segments measure 24px but have a larger hit area.

---

## Phase 7 — Operator console

Attendly's own staff need a place to run the platform: approve vendor documents, suspend listings, grant placements, find a user who can't sign in, and see how the product is doing. Until now every account has had the same powers, so none of this exists. This phase adds an operator role, a staff console at `/dashboard/operator`, and staff roles.

It is built in two halves. **The foundation (T-701 to T-703) comes before vendors**, because vendor registration (Phase 8) needs someone who can review verification documents. **The rest (T-704 to T-707) comes after vendors**, because staff roles, an audit viewer and platform metrics are pointless while the staff is one person. In calendar order: T-701 to T-703, then Phase 8, then T-704 to T-707.

**Decisions:**

- **Better Auth's `admin` plugin provides the role.** It adds `role`, `banned`, `banReason` and `banExpires` to `users`, with list-users, ban and impersonation endpoints and an access-control helper for custom roles. An env allowlist would be quicker but gives no roles, no impersonation and no column other features can check.
- **Three staff roles**, defined once in `src/lib/operator-roles.ts` (shared with the auth client) with the plugin's access control: **owner** (everything, plus managing staff, pricing and refunds), **admin** (verify, suspend, grant placements, ban users) and **support** (read everything, reply to reports, impersonate to reproduce a problem). Ordinary accounts have the plugin's default `user` role, which the app never checks for anything.
- **One guard.** `requireOperator(permission?, headers?)` next to `requireUser()`: 401 signed out, 404 for a non-operator (a staff console shouldn't announce itself), 403 for an operator without the permission. Every operator page, server action and route handler calls it; permission checks never live in components.
- **Every operator write is audited.** An `OperatorAction` row per action, written by the same code that performs it, so the trail can't be skipped.

**Rules for every ticket in this phase:**

- Console pages live under `/dashboard/operator/*` and their API under `/api/operator/*`. The middleware matcher gains `/api/operator` (session cookie present, like `/api/events`).
- `ROUTE_POLICY` in `src/app/api/tenant-isolation.db.test.ts` gets a new value, `"operator"`: the test signs in as a plain account and expects a 404 from every route under `/api/operator/`.
- Console screens use the design tokens and `src/components/ui/`; dense tables are fine, the console is a tool, not a brochure. Controls still meet the 44px rule. **Design reference:** the "Operator console" row of the [Attendly Redesign canvas](https://claude.ai/artifact/CvNvBPaDHDmbCG8esViPUX): verifications, users and staff, and overview with placements, reports and audit.
- Impersonation is for support, time-limited, shows a banner on every page while active, and is audited with the target user. Operators can never impersonate another operator.

### ✅ T-701 · Operator role: Better Auth admin plugin, guard and first owner · M

- Add the `admin` plugin to `getAuth()` (server) and `createAuthClient()` (client) with the three roles from the decisions. Migration adds the plugin's columns to `users`.
- `requireOperator(permission?, headers?)` in `src/server/auth/`, plus `getOperator()` for pages that only change what they show.
- `npm run db:seed` gains `OPERATOR_EMAIL`: when set, the matching account (created by the seed or already existing) becomes an `owner`. Documented in `README.md` and `CLAUDE.md` as a script input, not an app setting.
- Middleware matcher gains `/api/operator/:path*`; `ROUTE_POLICY` gains the `"operator"` value and the test case for it.
- Unit and DB tests for the guard: signed out, plain user, each role with and without the permission.
- **Files:** ~9

### ✅ T-702 · Console shell and the audit table · M

- `/dashboard/operator/layout.tsx` calls `requireOperator()` (404 otherwise) and renders the console navigation: Overview, Users, Vendors, Verifications, Placements, Reports, Staff, Audit. Sections whose ticket hasn't landed are left out of the nav, not stubbed.
- An empty Overview page with the operator's role and a note of what each role may do. The app header shows an "Operator" link to anyone with an operator role.
- `OperatorAction` (`operator_actions`): id, operatorId → User (set null), role (at the time), targetType (USER | VENDOR | PLACEMENT | REVIEW | REPORT | STAFF), targetId, action (short verb, e.g. `vendor.verify`, `user.ban`), note?, metadata (Json), createdAt. Index on `(targetType, targetId)` and `(operatorId, createdAt)`. `recordOperatorAction()` in `src/server/operator/audit.ts` is the only writer, and later tickets call it inside the same transaction as the change.
- **Depends on:** T-701
- **Files:** ~10

### ✅ T-703 · Users: search, ban and impersonate · M

- `/dashboard/operator/users`: search by email or name (the plugin's list-users endpoint, paginated), each row showing sign-up date, verified email, number of events, whether they have a vendor profile and their role.
- A user page with ban / unban (reason and optional expiry, through the plugin, audited), which signs the user out everywhere, and "Impersonate" for admin and owner: a one-hour session with a banner across the app and an "End" control, audited at start and end. Banned users see a plain message on sign-in, not the login error.
- Support can search and view but not ban or impersonate.
- **Depends on:** T-702
- **Files:** ~10

### ✅ T-704 · Staff: invite operators and set roles · M

- `/dashboard/operator/staff` (owner only): the list of operators with their role and last sign-in; add a staff member by the email of an existing account, or send a sign-up link that grants the role on first sign-in (a `StaffInvite` table with a hashed token and expiry, like door links); change a role; remove the role. There must always be at least one owner, and an owner can't demote themself when they're the last.
- Both sides get an email through `sendEmail()`. Every change is audited.
- **Depends on:** T-702
- **Files:** ~9

### ✅ T-705 · Audit log viewer · S

`/dashboard/operator/audit`: the `OperatorAction` table newest first, filtered by operator, target type, action and date range, with a link from each row to its target (user, vendor, placement). Paginated. Read-only for every role; nothing deletes audit rows, including account deletion (the operator id goes null, the row stays).

- **Depends on:** T-702, T-703
- **Files:** ~5

### ✅ T-706 · Platform overview · S (#95, #111)

The Overview page gets numbers for the last 30 days against the 30 before: sign-ups, events created, invitations sent, replies, check-ins, vendor profiles by status, inquiries, active placements and placement revenue. Server-rendered from the repositories, no third-party script; charts are CSS bars, no chart library. Product analytics for behaviour (T-1008) is a separate concern.

- **Depends on:** T-702, Phase 8
- **Files:** ~6
- **As built:** in two PRs. The first (#95) put sign-ups, events, invitations, replies (from `Invitation.respondedAt`, added for this) and check-ins on the Overview as `MetricTile`s. The second, after Phase 8, adds inquiries (by when they were sent) and placement revenue (PAID orders' `amount` by `paidAt`, a tile per currency, formatted with `formatMoney()`; refunds are bank transfers noted in the audit log, so they aren't taken off) as tiles, and a "Vendors now" row with two states rather than periods: profiles by status, each linking to `/dashboard/operator/vendors?status=`, and placements running now (paid, free, and the vendors they cover), linking to Placements. All in `platformMetricsRepo` (`overview()`, `placementRevenue()`, `vendorsByStatus()`, `activePlacements()`); every role sees them.

### ✅ T-707 · Reports queue · S (#112)

A `Report` table (reporterUserId?, reporterEmail, targetType, targetId, reason, status NEW | RESOLVED | DISMISSED, resolution?, createdAt) replacing the email from "Report this listing" (T-813), with a queue at `/dashboard/operator/reports` that links to the target and offers the matching action (suspend the vendor, hide the review). Resolving is audited; the reporter gets a short email.

- **Depends on:** T-702, T-813
- **Files:** ~7
- **As built:** migration `20261206120000_add_reports`: `Report` (`reports`: `reporterUserId?` → User set null, recorded when the reporter is signed in; `reporterEmail?` lowercased, since anonymous reports stay allowed; `targetType` (`ReportTargetType`, VENDOR only until T-817 adds REVIEW) and `targetId` without a foreign key, so a report outlives a deleted listing; `reason` (a `REPORT_REASONS` value), `details`, `status`, `resolution?`, `decidedAt?`, `decidedByUserId?` → User set null; a CHECK that a decided report has a note and a time and a new one has neither). `POST /api/vendors/[slug]/reports` now stores the report, then still emails the staff with `report: ["resolve"]`, the link pointing at the report in the queue rather than the vendor. `/dashboard/operator/reports` (Reports in the console nav, `report: ["read"]`, so every role): New / Resolved / Dismissed tabs (new oldest first, with the count), `?id=` for one report (the audit trail and staff emails link there) and `?vendor=` for every report about one listing; each card shows the listing and its status, links to the vendor's console page (where suspend and revoke live) and public page, notes other new reports about the same listing, the reason, details and reporter. Resolve or Dismiss with a staff-only note is one server action (`report: ["resolve"]`) through `reportRepo.decide()`: only a NEW report can be decided (two operators can't both), an operator can't decide a report about their own business, and the decision is audited in the same transaction (`report.resolve` / `report.dismiss`, the note, the listing and reason in metadata). The reporter, when they left an address, is emailed that it was looked at and whether action was taken, never the note. The operator vendor page links "N new reports about this listing". "Hide the review" waits for reviews (T-817).

---

## Phase 8 — Vendors

Attendly so far serves hosts and their guests. This phase adds the third party at every event: the photographer, caterer, DJ, planner, florist, venue, cake maker, MC. Vendors get a verified profile in a public directory, a dashboard with a calendar of their bookings, and inquiries from hosts. Hosts get a place to find vendors and attach them to an event. Paid placement on the landing page becomes the first vendor revenue. It comes before the remaining host features because the directory is the growth channel: vendors bring hosts.

**Launch market:** Nigeria first, then the rest of Africa, then anywhere. Nothing in the schema is Nigeria-only, but the defaults are: country `NG`, currency `NGN`, a list of Nigerian states for the service area, and WhatsApp as the first contact method. Payment providers that work for a Nigerian business are not the same as elsewhere (see T-1101), which is why paid placement waits for Phase 10.

**Scope decisions, made here so the tickets don't reopen them:**

- **A vendor is a `User` with a `VendorProfile`, not a new kind of account.** Sign-up, sessions, password reset and Google sign-in stay as they are. The same person can host their own wedding and run a catering business, so "Become a vendor" is a page under the dashboard, not a second sign-up form. One profile per user to start; several people managing one vendor business (an owner plus staff) is T-818, after teams for hosts (T-908) settle the pattern.
- **Operators come from Phase 7.** Attendly's own staff (not a vendor's staff) review verification documents, suspend listings, grant placements and handle reports, through the console and `requireOperator()` that T-701 to T-703 provide. Those three tickets are merged before T-806; the vendor screens in the console (verifications, vendors, placements) are built here and plug into that shell.
- **Publishing requires verification.** A vendor uploads business proof (a CAC certificate for a registered business, or a government ID for a sole trader, see T-806), an operator approves it, and only then can the profile go live. This is a compliance and anti-fraud requirement, not a badge. Documents are stored privately and never served by `/uploads`.
- **"Book" means "inquire" in v1.** A host sends a message with their event's date and venue, the vendor replies by email, and the vendor records the booking in their calendar themselves. Deposits, contracts and payments through Attendly are out of scope until there is demand and a payment provider (Phase 10).
- **Placement is sold per category per month, and everyone who pays is shown.** The homepage section has a tab per category; each tab lists every vendor with an active placement in that category, in random order per request, so no paying vendor is ever hidden behind a cap. A `VendorPlacement` row (vendor, category, month, source) drives it. Today an operator creates placements by hand (launch partners, free months); later a successful payment creates the same row with `source: PAID`. The homepage never needs to know the difference and the schema doesn't change.
- **Reviews come from anyone with an account, and Attendly bookings are marked.** Hosts who hired a vendor outside Attendly can still review them, so vendors aren't held back by a young platform. A review tied to an accepted Attendly booking on a past event carries a "Verified booking" label, sorts first, and is counted separately ("23 reviews, 9 from Attendly events"). T-817 has the rules.
- **Public pages are indexable.** Unlike `/e/[slug]` (noindex, a private event), `/vendors` and `/vendors/[slug]` exist to be found. They get metadata, a sitemap entry and an Open Graph image.
- **A vendor never sees guest data.** When a host attaches a vendor to an event, the vendor sees the event's title, date, venue and expected headcount. Never the guest list, replies or check-ins.

**Rules that apply to every ticket in this phase:**

- Every new API route goes into `ROUTE_POLICY` in `src/app/api/tenant-isolation.db.test.ts`, or the test fails. Vendor-owned routes (`/api/vendor/...`) are "victim" routes: another account must get a 404, exactly as `requireEventOwner()` does for events. Add `requireVendorProfile(headers?)` in `src/server/vendors/` as the one place that resolves the caller's profile (401 signed out, 404 no profile). Operator routes (`/api/operator/...`) use `requireOperator()` from T-701 and the `"operator"` policy value.
- The vendor dashboard lives under `/dashboard/vendor/*` and its API under `/api/vendor/*`, so the middleware matcher only grows by one API prefix (Phase 7 added `/api/operator`). Vendor screens for staff go under `/dashboard/operator/*` inside the Phase 7 shell. Public reads (`/vendors`, `/api/vendors`) stay outside the middleware and never require a session.
- App screens (dashboard, directory, landing section) use the design tokens and `src/components/ui/`, not `--event-*` theme variables. **Design reference:** the [Attendly Redesign canvas](https://claude.ai/artifact/CvNvBPaDHDmbCG8esViPUX) has two vendor rows: the public pages and the host's Vendors tab, and the vendor app (dashboard, onboarding and verification, calendar, inquiries and promote), plus the vendor section on the landing page and the Vendor card on Account. Its vendors and numbers are samples.
- Links to a vendor's website or Instagram are plain `<a>` tags. Embedding anything external (maps, Instagram feeds, booking widgets) means a CSP change in `next.config.ts` and is its own decision.
- Vendor times use the same UTC + IANA timezone pattern as events (`src/lib/timezones.ts`). Money is an integer amount in minor units plus an ISO currency code, never a float.
- Wording: "vendor" in the UI everywhere (not "supplier" or "provider"). The directory copy must not assume weddings; categories, event types and country or state names come from tables in `src/lib/`, not hard-coded strings.

**Order:** Two prerequisites come first: the Phase 7 foundation (T-701 to T-703), and T-1005 (privacy policy and terms), pulled forward from Phase 10 because T-803 asks vendors to accept the terms and T-806 collects identity documents, which needs a published privacy policy. Then T-801 → T-802 → T-803, and T-804 to T-813 in any order their dependencies allow. T-814 (paid placement) is split: T-814a sells placements by bank transfer now, T-814b adds the payment provider once Phase 11 has one. T-815 to T-818 are follow-ups once the directory has real vendors.

### ✅ T-801 · Decide the vendor data model · decision doc

Decided in `docs/decisions/vendors.md`: the category enum with labels and URL values (no placements in `OTHER`), a supported-country table (Nigeria only at launch) with regions as ISO 3166-2 codes, document rules per country and business kind (no ID numbers stored), documents deleted 30 days after a decision, and a price band relative to the category. Retention and the sole-trader documents are defaults until the compliance adviser confirms them.

A short doc (`docs/decisions/vendors.md`) that settles:

- **Categories.** A fixed `VendorCategory` enum (PHOTOGRAPHY, VIDEOGRAPHY, CATERING, VENUE, DJ_MUSIC, LIVE_BAND, PLANNING, DECOR_FLORALS, CAKE_DESSERTS, MAKEUP_HAIR, ATTIRE_TAILORING, ASO_EBI_FABRICS, TRANSPORT, MC_HOST, RENTALS, SECURITY_USHERS, OTHER) with a free-text `specialty`. A fixed enum keeps filters, placement sales and URLs clean; "other" plus specialty covers the long tail. A vendor picks one primary category (what their placement is sold in) and up to two secondary ones.
- **Geography.** `country` as an ISO 3166 code with a dropdown that lists Nigeria first, `region` as free text validated against a list when the country has one (the 36 states plus FCT for `NG`), and `serviceArea` as free text ("Lagos, Ogun and destination weddings"). Radius or city-level search is a later ticket.
- **Verification requirements by business kind.** Registered business: CAC certificate or status report, plus the RC or BN number. Sole trader: a government ID (NIN slip, driver's licence, passport or voter's card) and a selfie, or whatever the compliance adviser says. Other countries: the local registration document, so the document kind list is per country, not global. Decide retention: how long documents are kept after approval or after the account is deleted.
- **Pricing display.** Optional price band (1–4) in the profile's currency, or a `priceFrom` amount. Recommendation: the band, since exact prices go stale and vendors dislike publishing them.
- **Files:** 1

### ✅ T-802 · Vendor schema: profile, images, documents, placements · M

- **As built:** migration `20261203120000_add_vendors` with CHECK constraints for the price band (1–4), secondary categories (at most two, never the primary) and placements (never `OTHER`, ends after it starts). `description` defaults to `""` so a draft needs none. `vendorRepo` has `create` (currency from the country; P2002 for a second profile or a taken slug), `findById`, `getByUserId`, `getBySlug(slug, viewer?)`, `update`, `list(filters, page)` (cards without private fields; placed vendors first when filtering by category) and `listPlacedNow(category?)`. `publicVendorWhere()` is the one definition of "listed": PUBLISHED and the owner not banned (an expired ban counts as lifted). `imageRepo.findById` serves vendor images through `/uploads`.

Additive migration, no code paths change yet.

- `VendorProfile` (`vendor_profiles`): id (cuid), userId → User (unique, cascade delete), slug (unique), businessName, businessKind (REGISTERED | SOLE_TRADER), registrationNumber? (normalised, `RC1234567`), category (enum, primary), secondaryCategories (enum array), specialty?, description (text), country (ISO code), region (ISO 3166-2 code), serviceArea?, currency (ISO code, from the country), priceBand?, eventTypes (`EventType[]`, which event types they serve), phone?, whatsapp?, website?, instagram?, contactEmail? (shown to the vendor only; inquiries relay through Attendly), showPhonePublicly (boolean), status (DRAFT | PENDING_REVIEW | VERIFIED | PUBLISHED | REJECTED | SUSPENDED), verifiedAt?, verifiedByUserId? → User (set null), publishedAt?, createdAt, updatedAt. Index on `(status, category)` and `(status, country)`.
- `VendorDocument` (`vendor_documents`): id (uuid), vendorId → VendorProfile (cascade), kind (CAC_CERTIFICATE | GOVERNMENT_ID | SELFIE | OTHER), bytes, contentType, reviewedAt?, reviewNote?, createdAt. Private: read only by the owner and operators through an authenticated route, never by `/uploads/[file]`. Images are re-encoded like covers; PDFs are kept as uploaded under a size limit.
- `VendorImage` (`vendor_images`): mirrors `EventImage` (uuid, vendorId → VendorProfile cascade, bytes WebP, contentType, position, createdAt). The first image by position is the cover. Served by the existing `/uploads/[file]` route; extend `image.repo.ts` to look up both tables, or add a `vendor-image.repo.ts` and a second lookup.
- `VendorPlacement` (`vendor_placements`): id, vendorId → VendorProfile (cascade), category (enum, the tab it appears in), startsAt, endsAt (a calendar month in v1), source (MANUAL | PAID), paymentRef?, amountPaid?, currency?, createdByUserId? → User (set null), createdAt. Index on `(category, startsAt, endsAt)`. "On the homepage now" is `startsAt <= now < endsAt` and the profile is PUBLISHED.
- `src/lib/vendor-categories.ts` (labels and URL values) and `src/lib/vendor-countries.ts` (currency, regions and document rules; Nigeria only), per T-801.
- Repository: `vendor.repo.ts` with create, update, `getBySlug` (published only unless the caller owns it or is an operator), `getByUserId`, `list(filters, page)`, and `listPlacedNow(category?)`.
- `User` gains `vendorProfile VendorProfile?`, and the account deletion ticket (T-1006) must note that a cascade removes the listing, images, documents, placements and inquiries.
- **Depends on:** T-801
- **Files:** ~9

### ✅ T-803 · Become a vendor: registration and the vendor dashboard shell · M

- **As built:** the profile records the terms it accepted (`termsVersion`, `termsAcceptedAt`, migration `20261203180000_add_vendor_terms`). The form links to `/terms` until T-813 adds the vendor section. Sections whose page hasn't landed show as "soon" in the vendor nav (`VENDOR_SECTIONS`); each ticket flips its own. The status card's first step is DRAFT until T-804 defines a complete profile. The landing page looks up the account only when a session cookie is present. `slugify()` takes a fallback (`vendor` for names with nothing URL-safe). `ConflictError` (409) is new in `src/server/http/errors.ts`.

- `/dashboard/vendor/new`: a form for business name, business kind, primary category, country (Nigeria first) and region, a short description, and the event types served, plus acceptance of the vendor terms (T-1005). Creates a `DRAFT` profile (POST `/api/vendor`) and generates the slug from the business name the way events do from their title. Signed-out visitors land on `/signup?next=/dashboard/vendor/new`.
- `/dashboard/vendor`: the vendor's home, with a status card that walks through the steps (Complete your profile → Submit for verification → Under review → Verified, publish when ready → Live), a "View public page" link once published, and navigation to Profile, Verification, Calendar, Inquiries. The app header shows "Vendor" next to "Your events" when the user has a profile, and the landing page's "Your events" link for signed-in users gets a "Vendor dashboard" sibling.
- `/account` gets a "Vendor" section: a link to create or open the profile.
- `requireVendorProfile()` and the `ROUTE_POLICY` entries.
- **Depends on:** T-802, T-1005
- **Files:** ~14

### ✅ T-804 · Vendor profile editor · M

- **As built:** the rules live in `src/lib/vendor-profile.ts` (limits, `slugError()`, `publishGaps()`, `changeNeedsReview()`, `isProfileComplete()`), shared by the form and the server; the writes are in `src/server/vendors/update-vendor-profile.ts`. Publish / Unpublish is `POST` / `DELETE /api/vendor/profile/publish`. The once-only slug change is recorded in `slugChangedAt` (migration `20261203200000_add_vendor_slug_changed_at`); `src/lib/reserved-slugs.ts` is shared with event slugs, and a generated slug that's reserved starts at `-2`. Besides the business name and registration number, a change of business kind or country also sends a verified profile back to PENDING_REVIEW (they decide which documents were checked); the server asks with a 409 (`details.requiresReview`) unless the body has `acknowledgeReview: true`. A SUSPENDED profile can't change those fields. A PUBLISHED profile can't save a description under 80 characters or drop its last contact method. A contact method is a phone, WhatsApp, website or Instagram; `showPhonePublicly` covers phone and WhatsApp. Publishing already requires a photo, so a verified vendor can't publish until T-805 lands. Status changes are conditional on the status read (`vendorRepo.update(..., { status })`), so they never overwrite an operator's decision made meanwhile. The dashboard's status card moves a complete draft (`isProfileComplete()`: what publishing needs plus a registered business's number) to "Submit for verification". Re-review after a name change doesn't email the operators yet: T-806 adds that with the queue.

`/dashboard/vendor/profile`: every public field from T-802 (description with a character limit, contacts and whether to show the phone, price band, event types, categories, specialty, service area). Server validation with zod, like event settings. PUT `/api/vendor/profile`.

- Publish / Unpublish is only offered once the status is VERIFIED or PUBLISHED. Publishing requires a description, at least one image (after T-805) and at least one contact method. Unpublishing goes back to VERIFIED, not DRAFT, so re-publishing needs no new review.
- Changing the business name or registration number after verification sets the status back to PENDING_REVIEW, with a warning before saving; other fields don't.
- Slug is editable once, with a uniqueness check and a reserved-word list (`new`, `vendors`, `api`, and so on). Event slugs have no such list yet; add one in `src/lib/` that both use.
- **Depends on:** T-803
- **Files:** ~10

### ✅ T-805 · Vendor gallery uploads · S

- **As built:** a Photos card at the top of `/dashboard/vendor/profile`, saved straight away like an event cover. `POST /api/vendor/images` (multipart `file`, added last), `PATCH /api/vendor/images` (`{ ids }`, the whole gallery in its new order; the first is the cover, and "Make cover" moves a photo first) and `DELETE /api/vendor/images/[id]`; each answers with the gallery. Limits: 12 photos and 24 MB of re-encoded bytes per profile (`MAX_VENDOR_IMAGES`, `MAX_GALLERY_BYTES` in `src/lib/vendor-profile.ts`). `vendorImageRepo` locks the profile row for every write, so concurrent uploads can't pass the limits together; publishing (T-804) now takes the same lock, so deleting the last photo can't race it. A published profile can't delete its last photo (409). The cover's upload helpers moved to `src/server/uploads/images.ts`, shared by both. Photos are served by `/uploads` like covers, so a draft's photo is reachable by anyone who has its (random) URL. Photos have no captions: T-808 writes alt text from the business name.

Up to 12 images per profile through the existing `sharp` → WebP path in `src/server/uploads/`. Reorder (position), delete, pick the cover. POST / DELETE / PATCH under `/api/vendor/images`. Reuse the cover-image size limits; a profile gallery stays under a fixed total so the Postgres-stored bytes don't grow unbounded.

- **Depends on:** T-803
- **Files:** ~8

### ✅ T-806 · Verification: document upload and the operator review queue · M

- **As built:** vendor side at `/dashboard/vendor/verification` (`POST /api/vendor/documents` with `kind` + `file`, `GET`/`DELETE /api/vendor/documents/[id]`, `POST /api/vendor/verification` to submit); operator side at `/dashboard/operator/verifications` (server actions `approveVendor` / `rejectVendor`, documents at `GET /api/operator/vendors/[id]/documents/[docId]`). The rules are in `src/lib/vendor-documents.ts`; reads and writes in `vendor-document.repo.ts`, which locks the profile row like the gallery (`lockVendorProfile()`, now shared). Migration `20261204090000_add_vendor_review_fields` adds `submittedAt` (the queue's order) and `rejectionReason` (shown to the vendor on the dashboard and the verification page until they resubmit). A document counts towards a submission while unreviewed; a decision marks every unreviewed document reviewed, which starts its 30 days. Uploads are allowed in DRAFT, REJECTED and PENDING_REVIEW (a profile sent back by a reviewed change needs fresh ones); deletes only in DRAFT and REJECTED, so an operator never loses a document mid-review. Submitting also needs a registered business's registration number. The Verifications section, the documents and the decisions all need `vendor: ["verify"]` (owners and admins); support doesn't see identity documents. An operator can't review their own business. The audit row's metadata keeps the business name, kind, registration number and the document kinds checked. Verifiers (owners and admins) are emailed on a submission and when a reviewed change (T-804) sends a profile back, which now also sets `submittedAt`. Retention: `npm run vendors:purge-documents` (`scripts/purge-vendor-documents.ts`) until T-904, and the queue shows the overdue count. Deviation from the decision doc: a rejected submission's documents are deleted 30 days after the rejection even if the vendor resubmits (the clock doesn't restart); they no longer count once reviewed, so keeping them longer had no use. The privacy policy has a Vendors section (`#vendors`) and a retention line; `LEGAL.privacyVersion` is `2026-12-04`. Virus scanning is still a follow-up.

- Vendor side, `/dashboard/vendor/verification`: shows which documents the country and business kind require (from T-801's table), uploads them (POST `/api/vendor/documents`, images and PDFs, size-limited, virus scanning noted as a follow-up), and a "Submit for review" button that moves the profile to PENDING_REVIEW and emails the operators. Documents are viewable by the owner at `/api/vendor/documents/[id]` only.
- Operator side, `/dashboard/operator/verifications`: the queue of PENDING_REVIEW profiles, oldest first, with the profile summary and documents inline (`/api/operator/vendors/[id]/documents/[docId]`). Approve sets VERIFIED, `verifiedAt` and `verifiedByUserId`; reject sets REJECTED with a reason the vendor sees and can fix before resubmitting. Both email the vendor.
- Every approval and rejection goes through `recordOperatorAction()` (T-702), with the `admin` permission.
- Retention: a scheduled job (or a documented manual step until T-904's job runner exists) deletes documents 30 days after approval or rejection, per T-801's decision. The privacy policy gains a "Vendors" section on the documents and their retention.
- **Depends on:** T-702, T-804
- **Files:** ~14, split into vendor side and operator side if it grows

### ✅ T-807 · Public vendor directory `/vendors` · M

- **As built:** `src/app/vendors/page.tsx`, server-rendered, with a plain GET search form (search, category, state, event type) and category chips, so every filter is a URL and works without JavaScript. `src/lib/vendor-directory.ts` parses and builds those URLs (`?category=catering&eventType=wedding&region=NG-LA&q=&page=`; a region implies its country, and values that aren't ours are dropped rather than refused). Cards (`src/components/vendors/vendor-card.tsx`, for T-809 too) show the cover or initials, the verified mark (a tooltip explains it), category, specialty, state, a description excerpt (`excerptOf()`, new on `VendorCard`) and the price band; the whole card links to `/vendors/[slug]`, which T-808 builds. A lime "List your business" card closes the last page. Text-search results are `noindex, follow` (the filtered views are canonical and indexable). `GET /api/vendors` returns the same page with `coverImageUrl`, cached for a minute. `src/app/sitemap.ts` (built per request: `vendorRepo.listPublicSlugs()`) and `src/app/robots.ts` are new. `SiteHeader` (`src/components/vendors/site-header.tsx`) is the header of public pages outside the landing page, which gains a Vendors link. No ratings until T-817.

Server-rendered, indexable list of PUBLISHED profiles with filters in the URL (`?category=&eventType=&country=&region=&q=`) and pagination (10 per page, the project default). Each card: cover, business name, category, region, price band, a "Verified" mark (every published vendor is verified, so the mark explains itself on hover rather than distinguishing vendors), and later the rating from T-817. Vendors with an active placement in the filtered category sort first with a small "Sponsored" label, so the ordering is honest; without a category filter the order is newest first.

- `GET /api/vendors` for the same list (public, "not tenant data" in `ROUTE_POLICY`), used by the landing section and any future client-side filtering.
- Empty states: no vendors yet in a category or region ("Be the first" linking to T-803), and no results for a search.
- `robots`: index, follow. Add `/vendors` and each published profile to a `sitemap.ts`.
- **Depends on:** T-804, T-805, T-806
- **Files:** ~12

### ✅ T-808 · Vendor detail page `/vendors/[slug]` · M

- **As built:** `src/app/vendors/[slug]/page.tsx` with `getVendorPage()` (`src/server/vendors/public-vendor.ts`, shared with the metadata) and a client `VendorGallery` (the chosen photo large, the others as thumbnails). It shows the categories (each linking to the directory filtered to it in the vendor's state), the verified chip with its month, region, specialty, service area and price band, the description, event types, and a "Get in touch" card: website and Instagram always, WhatsApp (`wa.me`) and phone only when `showPhonePublicly` is on; outbound links are `noopener nofollow ugc` in a new tab. Until T-811 adds the inquiry form, a vendor with nothing public to show gets a line saying inquiries through Attendly are coming soon. The owner and operators see any status behind a "Preview, not published" banner that says why (a ban on a live page included), marked `noindex`; everyone else gets a 404. `opengraph-image.tsx` draws only listed vendors (link previews have no session). The profile editor's publish card links to the page as "Preview your page" before it's live.

Gallery, description, categories and event types, region and service area, price band, verified mark with the verification date, links (website, Instagram), WhatsApp and phone when `showPhonePublicly` is on, and a Contact button that opens the inquiry form (T-811). Anything but PUBLISHED is a 404 to everyone but its owner and operators, who see a "Preview, not published" banner.

- `opengraph-image.tsx` like the event page's, on the design tokens.
- An availability strip comes in T-810 if the vendor exposes it; reviews come in T-817.
- **Depends on:** T-807
- **Files:** ~8

### ✅ T-809 · Homepage vendor section and manual placements · M

- **As built:** the landing page loads `vendorRepo.listPlacedNow()` (shuffled per request) and hands the card fields to a client `LandingVendors` (`src/components/landing/landing-vendors.tsx`): a tab per category with an active placement plus All (each vendor once), every placed vendor with the Sponsored label, and no "List your business" card while there are placements (the line under the grid links there). Without placements it shows the 7 newest listed vendors and the card; without vendors, the card alone. The operator tool is `/dashboard/operator/placements?month=YYYY-MM` (Placements in the console nav, `placement: ["read"]`, so support reads too): what's on the homepage now per category, the month's placements (category, vendor, free or paid, who granted it, dates, state), and for `placement: ["grant"]` a "Grant a free month" form (vendor page address or pasted link, one of the vendor's categories, never OTHER, this month or the next 11) and End now / Cancel. Months run on Lagos time (`src/lib/placement-months.ts`, `PLACEMENT_TIME_ZONE`). A VERIFIED vendor can be granted a month ahead of publishing (shown once listed). A second placement for the same vendor, category and month is refused under the profile lock. Ending a running placement sets `endsAt` to now; cancelling one that hasn't started deletes it; both are audited (`placement.create`, `placement.end`, `placement.cancel`, targetType PLACEMENT, which the audit viewer now links to the Placements page).

- Landing page: a "Vendors for your day" section between How it works and the closing CTA. A row of category tabs (only categories with an active placement this month, plus "All"), each listing every placed vendor in that category in random order per request, as cards that link to the detail page. No cap and no tiers: a vendor who paid is shown. When no category has a placement yet, the section shows the newest PUBLISHED vendors with a "List your business" card; when there are no vendors at all, just the card. The section ends with "See all vendors" to `/vendors`.
- Operator tool: `/dashboard/operator/placements`: create a placement for a vendor by slug with a category and a month, end one early, see what's active per category. Every placement is reversible and dated, so a launch partner's free month ends on its own. Actions are audited (T-702).
- **Depends on:** T-806, T-807
- **Files:** ~10

### ✅ T-810 · Vendor calendar: bookings model and UI · M

- **As built:** migration `20261204120000_add_vendor_bookings` (`VendorBooking`, the `vendor_booking_status` enum, a CHECK that a booking ends after it starts, and `VendorProfile.showAvailability`, default off). Day logic is in `src/lib/vendor-bookings.ts`: a booking covers every local date it touches on its own zone's clock (not the day it ends at midnight of), lasts at most 14 days, and months lay out Monday to Sunday. `/dashboard/vendor/calendar` (any vendor, verified or not) has a month grid (a table, chips coloured by status, an Attendly event's confirmed booking in ink), the selected booking with Confirm / Edit / Cancel booking (and Delete once cancelled), the next 90 days, and the availability toggle; adding and editing happen in a side panel with times typed on the booking's clock (default zone from the country table, which gains `timeZone`). Days with two or more live bookings are outlined and named, and a save answers with the other bookings that day (`sameDay`), a warning only. API: `GET`/`POST /api/vendor/bookings` (`?from=&to=` as dates, at most 200 days), `PUT`/`DELETE /api/vendor/bookings/[id]`, `PUT /api/vendor/availability`. With availability on, `/vendors/[slug]` shows the next six months with CONFIRMED and TENTATIVE days in ink (INQUIRY and CANCELLED aren't taken), dates only; each month reads as one sentence to a screen reader. The ICS subscribe link waits for T-816.

- `VendorBooking` (`vendor_bookings`): id, vendorId → VendorProfile (cascade), eventId? → Event (set null; an Attendly event when the booking came from T-812), title, startsAt, endsAt, timezone, venueName?, status (INQUIRY | TENTATIVE | CONFIRMED | CANCELLED), notes? (private to the vendor), createdAt, updatedAt. Index on `(vendorId, startsAt)`.
- `/dashboard/vendor/calendar`: a month view (CSS grid, no calendar library) and a list view for the next 90 days. Add, edit and cancel bookings by hand, so gigs that didn't come through Attendly count too. Overlapping bookings on the same day get a warning, not a block (a DJ can't be in two places; a bakery can deliver twice).
- `GET/POST/PUT/DELETE /api/vendor/bookings`.
- Optional "Show my availability publicly" toggle on the profile: when on, the detail page (T-808) shows which days are taken in the next six months, with no titles or clients. Default off.
- **Depends on:** T-803
- **Files:** ~14

### ✅ T-811 · Inquiries: hosts contact vendors, Attendly relays by email · M

- **As built:** migration `20261204150000_add_vendor_inquiries` (`VendorInquiry` with the ticket's fields plus `venue` and `guests`, copied from the form or the picked event so the vendor keeps them if the event changes; `eventDate` is a date only; `VendorBooking.inquiryId` (unique, set null) so "Add to calendar" makes one booking per inquiry). The form is in the "Get in touch" card on `/vendors/[slug]` (a Contact button above jumps to it; previews say it works once published): name and email prefilled for a signed-in sender, WhatsApp encouraged, date, guests, venue, message, and for a host with events from yesterday on a picker that fills the date, venue and guests (invited and not declined, with plus-ones; never names). `POST /api/vendors/[slug]/inquiries` (public; 404 unless listed): a honeypot field (`website`; a bot gets a fake success), `createRequestLimiter` (new, counts every request) at 10 an hour per IP and 30 a day per vendor, in memory (Redis follow-up for several instances), message 10 to 2,000 characters, and an `eventId` only if it's the sender's own (400 otherwise). The vendor's email (to `contactEmail`, else the account address) carries the whole inquiry with `Reply-To` the sender (`Email.replyTo` is new, sent to Resend as `reply_to`); the sender's receipt never repeats the message, so the form can't relay someone else's words to an address of the sender's choosing. `/dashboard/vendor/inquiries`: tabs New / Replied / Archived / All with counts, 10 a page, each with contacts (mailto, WhatsApp), date, venue, guests, message, Mark replied, Archive (or back to new) and Add to calendar (`POST /api/vendor/inquiries/[id]/booking`: an INQUIRY booking 10:00 to 18:00 on the vendor's clock, notes from the inquiry; 400 without a date), status via `PATCH /api/vendor/inquiries/[id]`. `vendorRepo.ownerEmail()` replaces direct Prisma reads in the vendor emails (T-806's review too).

- `VendorInquiry` (`vendor_inquiries`): id, vendorId → VendorProfile (cascade), eventId? → Event (set null), fromUserId? → User (set null), name, email, phone?, eventDate?, message, status (NEW | REPLIED | ARCHIVED), createdAt. Index on `(vendorId, status)`.
- The form on `/vendors/[slug]`: name, email, phone (WhatsApp is how most Nigerian vendors reply, so the field is encouraged, not required), event date, message; when the sender is signed in and has events, a picker pre-fills date, venue and expected headcount from one of them and sets `eventId`. POST `/api/vendors/[slug]/inquiries` (public, "not tenant data").
- Anti-abuse: a honeypot field, a per-IP and per-vendor rate limit (an in-memory limiter is enough for one container; note the Redis follow-up for multi-instance), and a maximum message length.
- Delivery: `sendEmail()` to the vendor's `contactEmail` (or account email) with the message and a `Reply-To` of the sender, so the conversation continues in email. The host gets a confirmation email. The vendor's address is never shown on the page.
- `/dashboard/vendor/inquiries`: a list with status chips, mark as replied or archived, and "Add to calendar" which creates an INQUIRY booking (T-810) pre-filled from the inquiry.
- **Depends on:** T-808, T-810
- **Files:** ~14

### ✅ T-812 · Attach vendors to an event (the host side) · M

- **As built:** migration `20261204180000_add_event_vendors` (`EventVendor` as specified, plus `bookingId` (unique, set null) pointing at the booking attaching made, so the answer updates both). The Vendors tab (`/dashboard/events/[eventId]/vendors`, in the event header after Door helpers) lists attached vendors with an editable role (saved on blur or Enter), their answer (Invited, Confirmed, Declined) and remove, beside a directory search that uses the public `GET /api/vendors?q=`. `POST /api/events/[eventId]/vendors` takes `{ slug, role? }`, attaches only listed vendors (404 otherwise, 409 twice) and creates a TENTATIVE booking with the event's title, start, time zone and venue, lasting six hours from the start (events have no end; the vendor adjusts it); `PATCH`/`DELETE /api/events/[eventId]/vendors/[id]` set the role and detach (the link goes; the booking is cancelled, not deleted). In the vendor's calendar an event booking shows Accept / Decline instead of Confirm / Cancel: `POST /api/vendor/bookings/[id]/respond` sets ACCEPTED + CONFIRMED or DECLINED + CANCELLED. `GET /api/vendor/bookings` returns each event booking's `eventLink` (status, role, and once accepted the headcount: confirmed invitations plus their plus-ones); no guest names reach the vendor. Emails: the vendor when attached and when removed, the host when the vendor answers. A booking's copy of the event isn't updated if the host later changes the event's date or venue.

- `EventVendor` (`event_vendors`): eventId → Event (cascade), vendorId → VendorProfile (cascade), role? (free text: "Photographer", "Day-of coordinator"), status (INVITED | ACCEPTED | DECLINED), createdAt; unique on `(eventId, vendorId)`.
- A "Vendors" tab in the event dashboard: search the directory, attach, set the role, remove. Attaching creates a TENTATIVE `VendorBooking` for the event's date and emails the vendor; the vendor confirms or declines from their calendar, which updates both sides. A vendor accepted on an event sees that event's title, date, venue and `confirmed + plusOne` headcount on their booking, and nothing else.
- API under `/api/events/[eventId]/vendors` (owner only, "victim") and `/api/vendor/bookings/[id]/respond`.
- Event deletion cascades the link and nulls the booking's `eventId`, so the vendor keeps their calendar history.
- **Depends on:** T-810, T-811
- **Files:** ~14

### ✅ T-813 · Operator moderation: listings and reports · M

- **As built:** `/dashboard/operator/vendors` (Vendors in the console nav, `vendor: ["read"]`, so support reads too) lists every profile newest first with status, place, created date and inquiry count, searchable by business name, page address or owner's email and filterable by status; each opens `/dashboard/operator/vendors/[vendorId]` with its facts, the owner (linked to their account for those who can open accounts), a link to the public page (a preview for operators) and the moves its status allows. Suspend (`vendor: ["suspend"]`, any status but DRAFT, a reason the vendor sees on their dashboard, `publishedAt` cleared), reinstate (to VERIFIED, or to DRAFT for a business that was never verified, so a suspension can't skip verification) and revoke verification (`vendor: ["verify"]`, VERIFIED or PUBLISHED to PENDING_REVIEW with `submittedAt` now) are server actions writing through `operatorVendorRepo` under the profile lock, each audited (`vendor.suspend`, `vendor.reinstate`, `vendor.revoke`, now linked from the audit viewer) and emailed to the vendor; an operator can't moderate their own business. Migration `20261204200000_add_vendor_suspension_reason`. "Report this listing", folded away at the foot of a listed vendor's page: a reason from a fixed list, details, an optional email, the honeypot, 5 an hour per IP; `POST /api/vendors/[slug]/reports` emails every staff member with `report: ["resolve"]` (owners, admins, support; `operatorUserRepo.staffEmailsWith()`, which the verification emails use now too), with Reply-To the reporter when given. Nothing is stored until T-707. The terms gain "Listing as a vendor" (`#vendors`: accuracy, genuine documents, hosts' details and no guest lists, fair dealing, bookings between vendor and host, suspension and verification, placement refunds), linked from the sign-up form; `LEGAL.termsVersion` is `2026-12-04`. Suspension doesn't end active placements: a suspended vendor simply isn't listed, so the homepage drops them.

- `/dashboard/operator/vendors`: every profile with status, country, created date, inquiry count; suspend / reinstate (SUSPENDED profiles vanish from the directory and the homepage, and the owner sees why on their dashboard); revoke verification, which sends the profile back to PENDING_REVIEW. Every action is audited (T-702).
- A "Report this listing" link on `/vendors/[slug]` that emails the operator address with the slug and a reason, rate limited like inquiries. T-707 replaces the email with a queue.
- Vendor terms: T-1005's terms page gains a vendor section (listing accuracy, document truthfulness, no guest-data misuse, placement refunds), which T-803's form links to.
- **Depends on:** T-806, T-809
- **Files:** ~10

### ✅ T-814a · Paid placement by bank transfer: orders, the promote page, confirming payments · M

Split from T-814 because there's no payment provider yet (T-1101, T-1103): everything but the checkout ships now, with vendors paying by bank transfer and an operator confirming the payment. T-814b adds the provider.

- **As built:** migration `20261205120000_add_placement_orders`: `PlacementOrder` (`placement_orders`: vendorId → VendorProfile cascade, `reference` unique like `ATT-7K3QX2`, category, months 1–6, `startNextMonth`, `monthlyPrice` and `amount` in minor units at the price when ordered, currency, status AWAITING_PAYMENT | PAID | CANCELLED, `expiresAt` 7 days on, `paymentRef?`, `paidAt?`, `confirmedByUserId?` → User set null, `cancelledAt?`; CHECKs: never OTHER, 1–12 months, amount = months × price) and `VendorPlacement.orderId?` (set null). One flat price for every category, per currency, in `src/lib/placement-pricing.ts` (`PLACEMENT_MONTHLY_PRICE`, ₦25,000 a month to start), with the month logic: `orderMonths()` takes the first N months from this month (or next, with `startNextMonth`) that the vendor doesn't already have in that category, so renewals stack and a free month is skipped; the current month runs from the moment the payment is confirmed, at the full price. The bank account comes from `PLACEMENT_BANK_NAME` / `_ACCOUNT_NAME` / `_ACCOUNT_NUMBER` (all three or none); without them the promote page says buying opens soon and the API refuses with 409. `/dashboard/vendor/promote` (Promote in the vendor nav): the price, a category per primary and secondary (not OTHER) with the number of vendors in that tab now, 1–6 months, this month or next, a live preview of the months; once ordered, the transfer instructions (amount, reference, bank details) with Cancel order, the vendor's placements from this month on, their orders, and inquiries in the last 30 days (T-815 adds views and impressions). Verified or published vendors only; one order awaiting payment at a time (an expired one doesn't block). API: `POST /api/vendor/placement-orders` (201; 403 before verification; 409 not on sale, not their category, an order already waiting), `DELETE /api/vendor/placement-orders/[id]` (the vendor cancels before paying; another vendor's is a 404). Ordering emails the vendor the instructions and every staff member with `placement: ["grant"]`. The operator Placements page lists orders awaiting payment (expired ones too: a late transfer can still be matched) above the month; owners and admins mark one paid with the bank's reference or cancel it with a note, both audited (`placement.order.paid`, `placement.order.cancel`, targetType PLACEMENT, targetId the order). Marking paid goes through `fulfilPlacementOrder()` in `placement-order.repo.ts`, the one place an order becomes PAID placements (one per month, `paymentRef`, `amountPaid`, `orderId`), which T-814b's webhook calls too; it's refused when the vendor is no longer verified or the category is no longer theirs (refund instead). The vendor is emailed the months. Suspending a vendor (T-813) now ends their placements in the same transaction: running ones end now, upcoming ones are deleted, all listed in the `vendor.suspend` audit row's `placementsEnded` (paid ones with their reference and amount) for the refund, which stays a bank transfer noted in the audit log.
- **Depends on:** T-809, T-813

### T-814b · Paid placement: pay through the payment provider · S

- A "Pay now" button on `/dashboard/vendor/promote` for an order awaiting payment, through the provider chosen in T-1101 and integrated in T-1103 (card, bank transfer and USSD with Paystack or Flutterwave). The webhook verifies the payment (amount and currency against the order) and calls `fulfilPlacementOrder()` with the provider's reference and no operator; it's idempotent on the order's status. Bank transfer can stay as a second way to pay.
- A webhook for a vendor who can no longer be placed (suspended meanwhile) marks the order for an operator to refund rather than placing it.
- Refunds stay an operator action in the provider's dashboard plus an audit note.
- **Depends on:** T-1103, T-814a
- **Files:** ~6

### ✅ T-815 · Vendor metrics: views, impressions, inquiries · S

Daily counters per vendor (`vendor_stats_daily`: vendorId, day, profileViews, homepageImpressions, directoryImpressions, inquiries) incremented from the server-rendered pages, with no third-party script. A small "This month" card on the vendor dashboard and a 90-day sparkline. These are the numbers that sell T-814a's placements; the promote page shows inquiries only until this lands.

- **Depends on:** T-808, T-809
- **Files:** ~8
- **As built:** migration `20261207120000_add_vendor_stats_daily`: `VendorStatsDaily` (`vendor_stats_daily`, keyed on `(vendorId, day)`, cascade with the profile) with `profileViews`, `homepageImpressions` and `directoryImpressions`. `day` is the date on Lagos time, like placement months (`STATS_TIME_ZONE` in `src/lib/vendor-stats.ts`). Inquiries have no column: they're read from `vendor_inquiries` by the Lagos day they were sent, so there's one source of truth and the history before this ticket counts. `countVendorStat(metric, vendorIds)` (`src/server/vendors/vendor-stats.ts`) is called while a page renders and writes with Next's `after()`, once the response is sent, so a failed write is logged and never breaks the page; `vendorStatsRepo.record()` is one `INSERT ... ON CONFLICT` for every vendor shown, skipping one deleted meanwhile. Not counted: bots, link previews and scripts by user agent (a missing one included, `isLikelyBot()`), prefetches (`isPrefetch()`), and on `/vendors/[slug]` the owner and operators. Every render counts; there's no cookie, so a visitor reloading counts twice. Impressions: the landing page counts every vendor it sends to the section (all are in the All tab, or the newest shown), `/vendors` every vendor on the page of results. The vendor dashboard shows a "This month" card (views, both impressions and inquiries this month so far) with a 90-day sparkline of daily profile views (CSS bars, the day and value on hover, a sentence for screen readers) once the profile has been published. The promote page's "Your last 30 days" shows the four numbers instead of inquiries only; `vendorInquiryRepo.countSince()` went with it.

### ✅ T-816 · ICS feed for the vendor calendar · S

A tokened `/vendor-calendar/[token]/calendar.ics` the vendor subscribes to from Google or Apple Calendar, built on T-510's ICS code, listing CONFIRMED and TENTATIVE bookings. The token is stored hashed like door-link tokens and can be regenerated. Later the reverse (importing the vendor's own calendar for availability) can be considered.

- **Depends on:** T-810
- **Files:** ~6
- **As built:** migration `20261208120000_add_vendor_calendar_feed` adds `calendarTokenHash` (unique, SHA-256 of the token) and `calendarFeedCreatedAt` to `VendorProfile`, both null while the feed is off; one feed per vendor. `POST /api/vendor/calendar-feed` turns it on or replaces the link (201 with `url`, a `webcal:` twin and `createdAt`; the only time the link is returned), `DELETE` turns it off; both through `requireVendorProfile()`, "victim" in `ROUTE_POLICY`. `GET /vendor-calendar/[token]/calendar.ics` (no sign-in, outside the middleware) is a 404 for an unknown or replaced token and while the owner is banned; `Cache-Control: private, no-store` and `X-Robots-Tag: noindex`. It lists CONFIRMED and TENTATIVE bookings that ended at most 90 days ago, at most 1,000 (`src/server/vendors/vendor-calendar-feed.ts`): the booking's title (tentative ones say so, with `STATUS:TENTATIVE`), venue, private notes (the feed is the vendor's own, behind the secret link), whether it came from an Attendly event, and a link to the dashboard calendar; UIDs are the booking ids and `LAST-MODIFIED` its `updatedAt`, so edits update the entry. The calendar is named after the business (`X-WR-CALNAME`) and asks for an hourly refresh (`REFRESH-INTERVAL`, `X-PUBLISHED-TTL`); Google refetches on its own schedule. `src/lib/ics.ts` gains `toIcsCalendar(events, options)` (`toIcs()` wraps it) and per-event `status` and `lastModified`, and now escapes semicolons in text (`"\\;"`, which was `";"` since T-510). The calendar page's side column has "See bookings in your calendar app": get a link (shown once, with Copy and "Open in my calendar app"), get a new one, or turn it off. Importing the vendor's own calendar is still for later.

### ✅ T-817 · Reviews: open to any account, Attendly bookings marked · M → split into T-817a to T-817d

- `VendorReview` (`vendor_reviews`): id, vendorId → VendorProfile (cascade), authorUserId → User (cascade), eventVendorId? → EventVendor (set null; present when the review comes from an Attendly booking), rating (1–5), text, eventDate?, vendorReply?, vendorRepliedAt?, hiddenAt?, hiddenReason?, createdAt, updatedAt. Unique on `(vendorId, authorUserId, eventVendorId)` so a person can review a vendor once in general and once per Attendly event they hired them for.
- Who can review: any signed-in account with a verified email, except the vendor's own account. An outside review asks for the event date and type, so it reads like a real hire. A review is "Verified booking" when `eventVendorId` points at an ACCEPTED link on an event whose date has passed; the detail page offers to write one from the host's event dashboard after the event.
- Display: average and count on directory cards and the detail page, with the verified count called out ("4.6 · 23 reviews · 9 verified Attendly bookings"). Verified reviews sort first, then newest. Vendors can reply once per review. Operators can hide a review with a reason; the author sees it was hidden, and the public doesn't.
- Anti-abuse: rate limits per author, an automatic flag for operators when a vendor gets several reviews from accounts created the same week, and no reviews at all on an unpublished profile.
- **Depends on:** T-808, T-812, T-813
- **Files:** ~14, split in two because it's well over 20

### ✅ T-817a · Reviews: writing and showing them · M

- **As built:** migration `20261209120000_add_vendor_reviews`: `VendorReview` as above, plus `eventType?` (an outside review asks for it, an Attendly one copies it from the event); CHECKs on the rating (1–5) and that a reply and a hiding each come with their time. The unique index on `(vendorId, authorUserId, eventVendorId)` gives one review per Attendly event; Postgres treats NULLs as distinct, so "one general review per person" is checked in `vendorReviewRepo.create()` under an advisory lock on (vendor, author). It isn't a database constraint because removing a vendor from an event sets `eventVendorId` to null, which would clash with the author's general review; such a person can end up with two general reviews, both real. "Verified booking" is worked out on every read (the link is ACCEPTED and its event's date has passed), so a later change to the link or the event updates the label. Who can write (open question 3: a verified email is enough, with operator hiding and the new-accounts flag in T-817b): `POST /api/vendors/[slug]/reviews` (`writeReview()` in `src/server/vendors/vendor-reviews.ts`) needs a signed-in account with a verified email (403 otherwise), not the vendor's own (403), on a listed vendor (404), five a day per author (in memory, like inquiries; 429), and answers 409 for a second review of the same kind. An Attendly review names one of the author's past events the vendor accepted (`eventVendorId`; anything else is a 400 on that field) and takes its date (on the event's clock) and type; an outside review needs an event date in the last five years, not in the future, and a type. Rules and wording in `src/lib/vendor-reviews.ts` (text 20–2,000 characters, `ratingLine()`, `reviewerName()`: first name and last initial). The vendor's page has a Reviews section under the details: "★ 4.6 · 23 reviews · 9 verified Attendly bookings", the first 10 reviews (verified first, then newest; `?reviews=all` for up to 100), each with stars, "Verified booking", the shortened name, the event's type and month, and the vendor's reply once T-817b lets them write one. Beside it the form, which offers the author's reviewable Attendly events first, then "Outside Attendly" while their general review is still open; signed-out visitors get a log-in link, unverified ones are asked to verify. Directory and homepage cards show "★ 4.6 · 23 reviews · 9 verified" (`VendorCard.rating`, one query per page through `vendorReviewRepo.summaries()`). Hidden reviews are left out of everything public already. Replies and the host's link landed in T-817b, hiding and the flag in T-817c, reporting a review in T-817d.

### ✅ T-817b · Reviews: vendor replies and "Write a review" for hosts · S

Split from the original T-817b (about 30 files): replies and the host's link here, moderation in T-817c.

- **As built:** `/dashboard/vendor/reviews` (Reviews in the vendor nav): the summary hosts see and how many wait for a reply, then every visible review, unanswered first, then newest (`vendorReviewRepo.listForOwner()`, at most 500), each with stars, "Verified booking", the shortened name, the event and the reply or a folded "Reply" form. `POST /api/vendor/reviews/[id]/reply` (`{ reply }`, 1–1,000 characters, `replyToReview()` in `src/server/vendors/vendor-reviews.ts`) saves the one reply with a conditional update (no reply yet, not hidden), so a second is a 409 and another vendor's or a hidden review a 404; the author is emailed (`reviewReplyEmail`) with a link to the vendor's page, where the reply already showed under the review (T-817a). On the host's event Vendors page, each vendor who accepted, is listed, and whose event has passed shows "Write a review" (`GET /api/events/[eventId]/vendors` adds `review: "open" | "done" | null`, from `eventVendorRepo.reviewStates()`), linking to `/vendors/<slug>?event=<link id>#reviews`, where the form starts on that event; once reviewed it reads "Reviewed". A suspended vendor can still reply; nobody sees it until they're reinstated.
- **Depends on:** T-817a

### ✅ T-817c · Reviews: hiding and the new-accounts flag · M

Split from the original T-817c (about 25 files): hiding and the flag here, reporting a review in T-817d.

- **As built:** the console's vendor page (`/dashboard/operator/vendors/[vendorId]`) has a Reviews section for every role: all of the vendor's reviews, newest first and hidden ones included (`vendorReviewRepo.listForOperator()`, at most 200), each with stars, "Verified booking", "New accounts", "Hidden" and the reason, the author's name, email (linking to their account for roles that can open users) and sign-up date, the event, and the vendor's reply. Owners and admins (`vendor: ["suspend"]`) hide a review with a reason (500 characters) or show it again (server actions `hideReview` / `unhideReview`, through `vendorReviewRepo.setHidden()`: conditional on the current state, refused for a review of the operator's own business, audited in the same transaction as `review.hide` / `review.unhide`, targetType REVIEW, the vendor and author in metadata, so the audit trail links to `/dashboard/operator/vendors/<vendorId>#review-<id>`). A hidden review is out of the vendor's page, summary and cards (T-817a already left it out); its author still sees it on the vendor's page, marked "Only you can see this review" with the reason (`listForVendor(..., viewerId)`); the vendor sees it last on their Reviews page as "Hidden by Attendly", without the reason and without a reply form (a reply to it was already a 404). The new-accounts flag (`newAccountReviewIds()` in `src/lib/vendor-reviews.ts`): reviews written by accounts at most 7 days old, in a run of 3 or more within 7 days of each other, are marked "New accounts" in the console; when a new review starts such a run (no flagged review in the week before), `writeReview()` emails the staff with `report: ["resolve"]` (`newAccountReviewsEmail`), once per run.
- **Depends on:** T-817b

### ✅ T-817d · Reviews: report a review · S

- **As built:** migration `20261210120000_add_review_reports` adds REVIEW to `ReportTargetType`. Reviews have their own reasons (`REVIEW_REPORT_REASONS` in `src/lib/vendor-reports.ts`: fake, abusive, private details, about a different business, other); `reportReasonLabel()` reads both lists, and the schema checks the reason against the list for what's reported. Each visible review on a vendor's page has "Report this review" (`ReportListing` with `review`, its field ids now unique per form), posting to `POST /api/vendors/[slug]/reports` with `reviewId`; a review that isn't visible on that vendor's page (hidden, another vendor's) is a 404, and the per-IP limit and honeypot are shared with listing reports. Staff get "Review reported: <business>". `reportRepo` takes a `target` (type and id) and resolves both kinds: a review report's row has the review as it is now and its vendor as the target; `?vendor=` in the queue and the console vendor page's "N new reports" cover the vendor's listing and its reviews. The queue shows a review report as "Review of <business>" with the review (stars, text, author, date, hidden or not) and a link to it on the console vendor page; for owners and admins, while the review is visible, "Hide the review" resolves the report and hides the review in one transaction (`reportRepo.decide(..., hideReview)` calling `setReviewHidden()`, extracted from T-817c's `setHidden()`), the note becoming the reason the author sees; audited as `report.resolve` (with `hidReview` in metadata) and `review.hide`. The reporter is emailed as before, worded for a review.
- **Depends on:** T-817c, T-707

### T-818 · Vendor teams: staff accounts for one vendor business · L → split when started

An owner invites staff by email to manage the same vendor profile, calendar and inquiries, with roles (owner, manager, staff) deciding who can edit the profile, buy placements or only update the calendar. Waits for host co-hosts (T-908) so both use the same membership mechanism (Better Auth `organization` plugin or an own `Member` table). Vendor staff roles are separate from the operator roles in Phase 7: those are Attendly's staff. Until then, one account per vendor, and a business shares its login if it must.

**Open questions for the owner** (none block T-801 to T-803):

1. Which documents does the compliance adviser want for sole traders without a CAC registration, and how long may Attendly keep documents after approval? T-801 set defaults (ID plus a selfie holding it; 30 days); the adviser confirms them before T-806 ships.
2. ~~How much does a month in a category cost in NGN, and is it the same for every category?~~ One flat price for every category for now (T-814a, `PLACEMENT_MONTHLY_PRICE`); the amount is still to confirm.
3. ~~Do outside reviews need anything beyond a verified email (for example, an account older than a day), or is operator hiding plus the new-accounts flag enough to start?~~ A verified email is enough to start, with operator hiding and the new-accounts flag (T-817a, T-817c).
4. Does a host attaching a vendor to their event imply the vendor can see the public event page link? Harmless (it's public already), but worth deciding.

---

## Phase 9 — Product features

### T-901 · CSV export of guest list · S

### T-902 · Email invitations to guests (single + bulk) · M — needs `email` on `Invitation`, uses T-206

### T-903 · RSVP reminder emails (manual trigger) · S — needs T-911

### T-904 · Scheduled reminders (cron / job queue) · M

### T-905 · Notify host on new RSVP (email) · S — needs T-911

### T-906 · ~~Check-in mode~~ · moved to Phase 5 (T-504, T-505)

### T-907 · ~~Check-in dashboard~~ · moved to Phase 5 (T-509)

### T-908 · Co-hosts: invite another user to manage an event (consider Better Auth `organization` plugin vs own `EventMember` + roles) · L → split into model/API and UI tickets when started

Door helpers who only check guests in use T-506 links, not co-host accounts.

### T-909 · WhatsApp share link per guest · S

### T-910 · Duplicate event / archive event · S

### T-911 · Online RSVP from the ticket page · L → split when started

Guests confirm or decline before the event from their ticket page (`PATCH /api/rsvp/[token]`), optionally with how many are coming, meal choice and dietary notes, and the form turns read-only after `rsvpDeadline`. Check-in (T-504) currently sets `CONFIRMED` to mean "arrived"; with online RSVP, "confirmed" (intends to come) and "checked in" (arrived) become separate counts in the dashboard and metrics.

---

## Phase 10 — Ops, compliance, launch

### T-1001 · Managed Postgres + hosting setup (Neon/Supabase + Vercel/Fly) · M

### T-1002 · Sentry error tracking (client + server) · S

### T-1003 · Structured logging (pino), remove `console.error` · S

### T-1004 · Automated DB backups + restore runbook · S

### ✅ T-1005 · Privacy policy + terms pages · S

Pulled forward for Phase 8 (see its order). `/privacy` and `/terms`, written from what the app actually collects (accounts, sessions, events, guests, door helpers; Resend and Google as the only outside services; no analytics or tracking cookies). The operator's name, contact email, governing law and each document's version live in `src/lib/legal.ts`; both pages say they're a draft while those are placeholders. Linked from the landing footer, sign-up ("By signing up you agree…") and the event page footer. T-813 adds the vendor section to the terms; T-806 adds verification documents to the policy.

### T-1006 · Account deletion (cascades events/invitations) · S

Deleting an account also removes its vendor listing by cascade (T-802): the profile, gallery images, verification documents and placements, and inquiries once T-811 adds them. Say so in the confirmation step for accounts with a vendor profile. Audit rows and listings the account verified as an operator stay (set null).

### T-1007 · Guest data deletion on request / event auto-purge after N months · M

### T-1008 · Basic analytics (PostHog/Plausible) · S

### T-1009 · Health check includes DB + migrations status · S

### T-1010 · Update README, DEPLOYMENT.md, CLAUDE.md for new architecture · S

---

## Phase 11 — Billing

### T-1101 · Decide pricing model and payment provider · decision doc

Per-event vs subscription and free tier limits for hosts, plus the price of a vendor placement (T-814a sells it at a flat config price meanwhile). Also the provider: Stripe does not list Nigeria as a supported business country at the time of writing (confirm before deciding), so a Nigerian entity means Paystack or Flutterwave (both do card, bank transfer and USSD in NGN, with webhooks); an entity elsewhere can use Stripe. Pick one, and keep the checkout and webhook behind a small `payments` module so the other can be added for a second market.

### T-1102 · `Plan`/`Subscription` fields + plan limits helper (`assertCanAddGuests`) · M

### T-1103 · Payment provider checkout + webhook (per T-1101) · M

### T-1104 · Enforce limits in create/bulk-create invitation and create event · S

### T-1105 · Billing page (current plan, upgrade, payment history) · S

---

## Suggested order for the first 10 PRs

1. T-001 → T-002 → T-004 → T-003 (foundations)
2. T-101 → T-102 → T-103 (closes the critical security holes)
3. T-105 → T-104 → T-106
